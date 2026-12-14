/**
 * Assinatura e verificação PAdES básica (ETSI.CAdES.detached).
 *
 * Assinar: carrega o PDF com pdf-lib, adiciona o campo de assinatura
 * (placeholder) com @signpdf/placeholder-pdf-lib e assina o ByteRange
 * com o PKCS#7 destacado gerado a partir do .p12 do usuário
 * (@signpdf/signpdf + @signpdf/signer-p12). A chave privada é usada
 * só em memória, dentro da requisição. O pdf-lib re-serializa o PDF —
 * por isso o placeholder funciona com qualquer PDF (inclusive os com
 * xref stream, que o placeholder "plain" não aceita).
 *
 * Verificar: extrai o ByteRange e o PKCS#7, recalcula o resumo
 * criptográfico sobre os bytes cobertos e confere (1) se o resumo
 * bate com o atributo messageDigest, (2) se a assinatura RSA PKCS#1
 * v1.5 confere com a chave pública do certificado e (3) se o
 * certificado era válido na data da assinatura. A verificação é feita
 * navegando a árvore ASN.1 diretamente: o `verify()` do node-forge
 * NÃO é implementado (lança exceção) e o `messageFromAsn1` dele não
 * popula `signers` nem `authenticatedAttributes`.
 * Avisos (autoassinado, expirado, algoritmo fraco, conteúdo fora do
 * ByteRange) NÃO invalidam a assinatura criptográfica — aparecem como
 * avisos, explicados.
 *
 * LIMITES HONESTOS (também no README): assinatura invisível (sem
 * aparência visual na página); sem carimbo de tempo de autoridade
 * (sem LTV); sem validação de cadeia contra raízes confiáveis — o
 * certificado é validado só em formato e datas; um documento por
 * assinatura (não assina PDF que já tenha assinatura); PDF
 * criptografado/protegido não é aceito (o pdf-lib não consegue abrir).
 */
import { createHash } from 'node:crypto';
import forge from 'node-forge';
import { PDFDocument } from 'pdf-lib';
import { SignPdf } from '@signpdf/signpdf';
import { P12Signer } from '@signpdf/signer-p12';
import { pdflibAddPlaceholder } from '@signpdf/placeholder-pdf-lib';
import { SUBFILTER_ETSI_CADES_DETACHED, extractSignature } from '@signpdf/utils';
import { badRequest, unprocessable } from '../errors.js';
import type { SignForm } from '../schemas.js';
import { certificadoAutoassinado, type CertInfo } from './cert.js';

export const PDF_MAGIC = Buffer.from('%PDF-');

export interface VerificationCheck {
  name: string;
  passed: boolean;
  detail: string;
}

export interface VerificationReport {
  valid: boolean;
  hasSignature: boolean;
  digestAlgorithm: string | null;
  signingTime: string | null;
  certificate: CertInfo | null;
  byteRange: number[] | null;
  checks: VerificationCheck[];
  warnings: string[];
}

const OID_MESSAGE_DIGEST = '1.2.840.113549.1.9.4';
const OID_SIGNING_TIME = '1.2.840.113549.1.9.5';

const DIGEST_ALGORITHMS: Record<string, { node: string; forge: string; label: string; weak: boolean }> = {
  '1.3.14.3.2.26': { node: 'sha1', forge: 'sha1', label: 'SHA-1', weak: true },
  '2.16.840.1.101.3.4.2.1': { node: 'sha256', forge: 'sha256', label: 'SHA-256', weak: false },
  '2.16.840.1.101.3.4.2.2': { node: 'sha384', forge: 'sha384', label: 'SHA-384', weak: false },
  '2.16.840.1.101.3.4.2.3': { node: 'sha512', forge: 'sha512', label: 'SHA-512', weak: false },
};

/** Nó ASN.1 parseado pelo forge. */
type Asn1Node = forge.asn1.Asn1;

/**
 * Classes de tag ASN.1 como o parser do forge as devolve: bits crus do
 * byte de tag (UNIVERSAL 0x00, CONTEXT_SPECIFIC 0x80). O enum
 * forge.asn1.Class usa 0/1/2/3 (valor antes do shift) e NÃO bate com
 * o que vem do parse — comparar com o enum nunca casa.
 */
const TAG_UNIVERSAL = 0x00;
const TAG_CONTEXT_SPECIFIC = 0x80;

/** Codificação DER do comprimento (forma curta ou longa). */
function derLengthBytes(len: number): Buffer {
  if (len < 128) return Buffer.from([len]);
  const bytes: number[] = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

/**
 * Re-codifica o SET OF dos atributos autenticados em DER, na mesma ordem
 * em que foram assinados. Detalhe do CMS: no SignerInfo os atributos
 * vêm com tag [0] (0xA0), mas o que foi assinado é o SET OF com tag
 * universal 0x31 — por isso o re-envolvimento aqui.
 */
function derEncodeSetOf(children: Asn1Node[]): Buffer {
  const parts = children.map((c) => Buffer.from(forge.asn1.toDer(c).getBytes(), 'binary'));
  const content = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([0x31]), derLengthBytes(content.length), content]);
}

function nodeChildren(node: Asn1Node): Asn1Node[] {
  return Array.isArray(node.value) ? (node.value as Asn1Node[]) : [];
}

function nodeString(node: Asn1Node): string {
  return typeof node.value === 'string' ? node.value : '';
}

/**
 * Verifica a assinatura RSA PKCS#1 v1.5 sobre o SET DER dos atributos
 * autenticados, com a chave pública do certificado.
 */
function verifyRsaSignature(
  authAttrsSetDer: Buffer,
  signature: Buffer,
  cert: forge.pki.Certificate,
  digestInfo: { forge: string },
): boolean {
  try {
    const md = (forge.md as unknown as Record<string, { create: () => forge.md.MessageDigest }>)[digestInfo.forge].create();
    md.update(authAttrsSetDer.toString('binary'));
    const digestBytes = md.digest().getBytes();
    const publicKey = cert.publicKey as forge.pki.rsa.PublicKey;
    return publicKey.verify(digestBytes, signature.toString('binary'), 'RSASSA-PKCS1-V1_5');
  } catch {
    return false;
  }
}

export function assertPdf(pdf: Buffer): void {
  if (pdf.length < 5 || !pdf.subarray(0, 5).equals(PDF_MAGIC)) {
    throw unprocessable('ARQUIVO_NAO_E_PDF', 'O arquivo enviado não é um PDF válido.');
  }
  // Detecção estrutural (não substring): nomes PDF com escapes hex
  // (/Byte#52ange) são normalizados e só conta ByteRange com os 4
  // números ou campo /FT /Sig — texto comum citando /ByteRange não bloqueia.
  const texto = pdf.toString('latin1').replace(/\/([A-Za-z0-9#]+)/g, (_m, nome: string) =>
    '/' + nome.replace(/#([0-9A-Fa-f]{2})/g, (_h, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16))),
  );
  if (/\/ByteRange\s*\[\s*\d+\s+\d+\s+\d+\s+\d+\s*\]/.test(texto) || /\/FT\s*\/Sig\b/.test(texto)) {
    throw unprocessable(
      'PDF_JA_ASSINADO',
      'Este PDF já tem uma assinatura. A v1 assina um documento por vez — gere um PDF sem assinatura e tente de novo.',
    );
  }
}

export interface SignResult {
  signedPdf: Buffer;
  certificate: CertInfo;
}

/**
 * Assina o PDF com o .p12 informado. Depois de assinar, verifica o
 * próprio resultado (defesa em profundidade): se a verificação interna
 * falhar, nada é devolvido — erro genérico 500.
 */
export async function signPdf(
  pdf: Buffer,
  p12: Buffer,
  form: SignForm,
  certificate: CertInfo,
): Promise<SignResult> {
  assertPdf(pdf);
  const signingTime = new Date();
  let withPlaceholder: Buffer;
  try {
    const doc = await PDFDocument.load(pdf, { ignoreEncryption: false });
    pdflibAddPlaceholder({
      pdfDoc: doc,
      reason: form.reason || 'Assinatura digital',
      contactInfo: form.contactInfo,
      name: form.name,
      location: form.location,
      signingTime,
      signatureLength: 8192,
      subFilter: SUBFILTER_ETSI_CADES_DETACHED,
    });
    withPlaceholder = Buffer.from(await doc.save({ useObjectStreams: false }));
  } catch (err) {
    if (err instanceof Error && /encrypt/i.test(err.message)) {
      throw unprocessable(
        'PDF_PROTEGIDO',
        'Este PDF é protegido por senha ou criptografado e não pode ser assinado.',
      );
    }
    throw unprocessable(
      'PDF_SEM_ESPACO_PARA_ASSINATURA',
      'Não foi possível preparar o PDF para assinatura. Verifique se o arquivo não está corrompido ou protegido.',
    );
  }

  let signed: Buffer;
  try {
    const signer = new P12Signer(p12, { passphrase: form.passphrase });
    signed = await new SignPdf().sign(withPlaceholder, signer, signingTime);
  } catch {
    throw badRequest(
      'ASSINATURA_FALHOU',
      'Não foi possível assinar. Confira o certificado (.p12) e a senha, e tente de novo.',
    );
  }

  // Defesa em profundidade: a assinatura recém-criada tem que verificar.
  const check = verifyPdf(signed);
  if (!check.valid) {
    throw new Error('verificacao interna da assinatura falhou');
  }
  return { signedPdf: signed, certificate };
}

export function verifyPdf(pdf: Buffer): VerificationReport {
  const checks: VerificationCheck[] = [];
  const warnings: string[] = [];
  const report: VerificationReport = {
    valid: false,
    hasSignature: false,
    digestAlgorithm: null,
    signingTime: null,
    certificate: null,
    byteRange: null,
    checks,
    warnings,
  };

  if (pdf.length < 5 || !pdf.subarray(0, 5).equals(PDF_MAGIC)) {
    checks.push({ name: 'formato', passed: false, detail: 'O arquivo não é um PDF válido.' });
    return report;
  }

  let extracted: ReturnType<typeof extractSignature>;
  try {
    extracted = extractSignature(pdf);
  } catch {
    checks.push({
      name: 'assinatura_presente',
      passed: false,
      detail: 'Nenhuma assinatura PAdES encontrada neste PDF.',
    });
    return report;
  }
  report.hasSignature = true;
  report.byteRange = extracted.ByteRange;
  checks.push({ name: 'assinatura_presente', passed: true, detail: 'Assinatura PAdES encontrada.' });

  const [startA, lenA, startB, lenB] = extracted.ByteRange;
  // Layout: [0, fim da 1ª faixa, início da 2ª faixa, resto]. Entre as
  // faixas ficam os bytes '<' + hex da assinatura + '>' — o gap é o
  // próprio conteúdo assinado, nunca zero.
  const gapStart = startA + lenA;
  const gapEnd = startB;
  const byteRangeWellFormed =
    startA === 0 &&
    lenA > 0 &&
    lenB > 0 &&
    gapEnd > gapStart &&
    startB + lenB <= pdf.length &&
    pdf[gapStart] === 0x3c && // '<'
    pdf[gapEnd - 1] === 0x3e; // '>'
  checks.push({
    name: 'byterange',
    passed: byteRangeWellFormed,
    detail: byteRangeWellFormed
      ? 'ByteRange bem formado e dentro do arquivo.'
      : 'ByteRange malformado — o documento pode ter sido alterado.',
  });
  const uncovered = startB + lenB < pdf.length;
  checks.push({
    name: 'cobertura_total',
    passed: !uncovered,
    detail: uncovered
      ? 'Há conteúdo depois da assinatura que NÃO está coberto por ela (atualização incremental) — o documento visível pode ter mudado.'
      : 'A assinatura cobre o arquivo inteiro.',
  });
  if (uncovered) {
    warnings.push(
      'Há conteúdo depois da assinatura que não está coberto por ela (atualização incremental posterior).',
    );
  }
  if (!byteRangeWellFormed) return report;

  // --- Navegação na árvore ASN.1 do PKCS#7 ---
  // ContentInfo SEQ { OID signedData, [0] { SignedData SEQ } }
  // SignedData SEQ { version, digestAlgos SET, contentInfo, [0] certs?, signerInfos SET }
  // SignerInfo SEQ { version, issuerAndSerial, digestAlgo, [0] authAttrs?, digestEncAlgo, signature }
  let signerInfo: Asn1Node;
  let certNodes: Asn1Node[] = [];
  try {
    const root = forge.asn1.fromDer(forge.util.createBuffer(extracted.signature.toString('binary')));
    const signedData = nodeChildren(root)[1];
    const signedDataChildren = nodeChildren(nodeChildren(signedData)[0]);
    const certsNode = signedDataChildren.find(
      (n) => n.tagClass === TAG_CONTEXT_SPECIFIC && n.type === 0,
    );
    if (certsNode) certNodes = nodeChildren(certsNode);
    const signerInfosNode = signedDataChildren[signedDataChildren.length - 1];
    const signerInfos = nodeChildren(signerInfosNode);
    if (signerInfos.length === 0) throw new Error('sem signerInfo');
    if (signerInfos.length > 1) {
      warnings.push(
        `PKCS#7 com ${signerInfos.length} signatários — só o primeiro foi avaliado nesta verificação.`,
      );
    }
    signerInfo = signerInfos[0];
  } catch {
    checks.push({
      name: 'pkcs7',
      passed: false,
      detail: 'O bloco PKCS#7 da assinatura não pôde ser lido.',
    });
    return report;
  }
  checks.push({ name: 'pkcs7', passed: true, detail: 'Bloco PKCS#7 lido.' });

  const siChildren = nodeChildren(signerInfo);
  if (siChildren.length < 5) {
    checks.push({ name: 'signatario', passed: false, detail: 'SignerInfo incompleto no PKCS#7.' });
    return report;
  }
  // digestAlgorithm SEQ -> OID (elemento 2); signature OCTET STRING; authAttrs [0].
  const digestAlgoNode = siChildren[2];
  const digestAlgoOid = forge.asn1.derToOid(nodeString(nodeChildren(digestAlgoNode)[0]));
  const signatureNode = siChildren.find(
    (n) => n.tagClass === TAG_UNIVERSAL && n.type === forge.asn1.Type.OCTETSTRING,
  );
  const authAttrsNode = siChildren.find(
    (n) => n.tagClass === TAG_CONTEXT_SPECIFIC && n.type === 0,
  );
  if (!signatureNode || !authAttrsNode) {
    checks.push({
      name: 'signatario',
      passed: false,
      detail: 'SignerInfo sem atributos autenticados ou sem assinatura.',
    });
    return report;
  }
  const authAttrs = nodeChildren(authAttrsNode);
  const signature = Buffer.from(nodeString(signatureNode), 'binary');
  // Atributos autenticados duplicados são recusados (ambiguidade).
  const attrOids = authAttrs.map((a) => {
    const c = nodeChildren(a);
    return c.length >= 1 ? forge.asn1.derToOid(nodeString(c[0])) : '';
  });
  if (new Set(attrOids).size !== attrOids.length) {
    checks.push({ name: 'atributos', passed: false, detail: 'Atributos autenticados duplicados no PKCS#7.' });
    return report;
  }
  const contentTypeAttr = authAttrs.find((a) => {
    const c = nodeChildren(a);
    return c.length >= 2 && forge.asn1.derToOid(nodeString(c[0])) === '1.2.840.113549.1.9.3';
  });
  if (contentTypeAttr) {
    const valueNode = nodeChildren(nodeChildren(contentTypeAttr)[1])[0];
    const oid = valueNode ? forge.asn1.derToOid(nodeString(valueNode)) : '';
    if (oid !== '1.2.840.113549.1.7.1') {
      checks.push({ name: 'content_type', passed: false, detail: 'contentType assinado não é data (1.2.840.113549.1.7.1).' });
      return report;
    }
  }

  const digestInfo = DIGEST_ALGORITHMS[digestAlgoOid];
  const digestLabel = digestInfo?.label ?? digestAlgoOid;
  report.digestAlgorithm = digestLabel;
  if (!digestInfo) {
    checks.push({
      name: 'resumo',
      passed: false,
      detail: `Algoritmo de resumo não suportado: ${digestLabel}.`,
    });
    return report;
  }
  if (digestInfo.weak) {
    checks.push({
      name: 'algoritmo_forte',
      passed: false,
      detail: `Algoritmo de resumo fraco (${digestLabel}) — assinatura não é considerada válida.`,
    });
    warnings.push(`Algoritmo de resumo fraco (${digestLabel}) — prefira SHA-256 ou superior.`);
  }

  // Atributos autenticados: cada um é SEQ { OID, SET { valor } }.
  const findAttribute = (oid: string): Asn1Node | undefined =>
    authAttrs.find((a) => {
      const attrChildren = nodeChildren(a);
      return attrChildren.length >= 2 && forge.asn1.derToOid(nodeString(attrChildren[0])) === oid;
    });
  const attributeValueNode = (attr: Asn1Node | undefined): Asn1Node | undefined => {
    if (!attr) return undefined;
    const setNode = nodeChildren(attr)[1];
    return nodeChildren(setNode)[0];
  };

  // (1) O resumo dos bytes cobertos bate com o messageDigest assinado?
  const computed = createHash(digestInfo.node).update(extracted.signedData).digest();
  const mdNode = attributeValueNode(findAttribute(OID_MESSAGE_DIGEST));
  const mdMatches =
    mdNode !== undefined &&
    mdNode.type === forge.asn1.Type.OCTETSTRING &&
    Buffer.from(nodeString(mdNode), 'binary').equals(computed);
  checks.push({
    name: 'resumo',
    passed: mdMatches,
    detail: mdMatches
      ? `Resumo ${digestLabel} dos bytes assinados confere com o messageDigest.`
      : `Resumo ${digestLabel} NÃO confere — o documento foi alterado depois da assinatura.`,
  });
  if (!mdMatches) return report;

  // Certificado amarrado ao SignerInfo: issuer (DER) + serial precisam
  // casar com um certificado embutido. Sem fallback (14/12): serial
  // divergente ou issuer divergente = nenhum certificado do signatário.
  let cert: forge.pki.Certificate | undefined;
  try {
    const issuerAndSerial = nodeChildren(siChildren[1]);
    const issuerNode = issuerAndSerial[0];
    const serialNode = issuerAndSerial[1];
    const issuerDer = issuerNode
      ? Buffer.from(forge.asn1.toDer(issuerNode).getBytes(), 'binary')
      : null;
    const serialHex = serialNode
      ? Buffer.from(nodeString(serialNode), 'binary').toString('hex')
      : '';
    for (const node of certNodes) {
      const candidate = forge.pki.certificateFromAsn1(node);
      const candSerial = candidate.serialNumber.toLowerCase().replace(/^0+/, '');
      if (candSerial !== serialHex.toLowerCase().replace(/^0+/, '')) continue;
      // Issuer do TBSCertificate: [versão?], serial, assinatura, issuer.
      const tbs = nodeChildren(node)[0];
      const tbsChildren = tbs ? nodeChildren(tbs) : [];
      const issuerIdx =
        tbsChildren[0]?.tagClass === TAG_CONTEXT_SPECIFIC ? 3 : 2;
      const candIssuerNode = tbsChildren[issuerIdx];
      const candIssuerDer = candIssuerNode
        ? Buffer.from(forge.asn1.toDer(candIssuerNode).getBytes(), 'binary')
        : null;
      if (issuerDer !== null && candIssuerDer !== null && issuerDer.equals(candIssuerDer)) {
        cert = candidate;
        break;
      }
    }
  } catch {
    cert = undefined;
  }
  checks.push({
    name: 'certificado_do_signatario',
    passed: cert !== undefined,
    detail: cert
      ? 'Certificado embutido corresponde ao signatário (issuer/serial).'
      : 'Nenhum certificado embutido corresponde ao signatário.',
  });
  if (cert) {
    const subject = cert.subject.attributes
      .map((a) => `${a.shortName ?? a.name}=${a.value}`)
      .join(', ');
    const issuer = cert.issuer.attributes
      .map((a) => `${a.shortName ?? a.name}=${a.value}`)
      .join(', ');
    report.certificate = {
      subject,
      issuer,
      validFrom: cert.validity.notBefore.toISOString(),
      validTo: cert.validity.notAfter.toISOString(),
      serialNumber: cert.serialNumber,
      selfSigned: certificadoAutoassinado(cert),
    };
    if (report.certificate.selfSigned) {
      warnings.push(
        'Certificado autoassinado (autoassinatura criptográfica conferida) — a assinatura prova integridade e autoria declarada, mas não há uma autoridade certificadora atestando a identidade.',
      );
    }
    // keyUsage (14/12): presente sem digitalSignature/nonRepudiation
    // reprova; ausente vira aviso explícito.
    const keyUsage = cert.getExtension('keyUsage') as
      | { digitalSignature?: boolean; nonRepudiation?: boolean }
      | undefined;
    if (keyUsage === undefined) {
      warnings.push('Certificado sem extensão keyUsage — uso para assinatura não declarado no certificado.');
    } else {
      const usoOk = keyUsage.digitalSignature === true || keyUsage.nonRepudiation === true;
      checks.push({
        name: 'key_usage',
        passed: usoOk,
        detail: usoOk
          ? 'keyUsage do certificado permite assinatura (digitalSignature/nonRepudiation).'
          : 'keyUsage do certificado NÃO permite assinatura digital.',
      });
    }
  }
  // Sempre explícito (14/12): cadeia e revogação não são validadas.
  warnings.push(
    'Cadeia de certificação e revogação (CRL/OCSP) NÃO são validadas nesta verificação — confira a cadeia ICP-Brasil em validador oficial para valor jurídico.',
  );

  // (2) A assinatura criptográfica confere com a chave pública?
  const authAttrsSetDer = derEncodeSetOf(authAttrs);
  const signatureOk = cert !== undefined && verifyRsaSignature(authAttrsSetDer, signature, cert, digestInfo);
  checks.push({
    name: 'assinatura_criptografica',
    passed: signatureOk,
    detail: signatureOk
      ? 'Assinatura criptográfica válida para a chave pública do certificado.'
      : 'Assinatura criptográfica NÃO confere com a chave pública do certificado.',
  });
  if (!signatureOk) return report;

  // (3) O certificado era válido na data da assinatura?
  const stNode = attributeValueNode(findAttribute(OID_SIGNING_TIME));
  const signingTime =
    stNode !== undefined && stNode.type === forge.asn1.Type.UTCTIME
      ? forge.asn1.utcTimeToDate(nodeString(stNode))
      : stNode !== undefined && stNode.type === forge.asn1.Type.GENERALIZEDTIME
        ? forge.asn1.generalizedTimeToDate(nodeString(stNode))
        : null;
  if (signingTime) {
    report.signingTime = signingTime.toISOString();
    if (cert) {
      const inWindow = signingTime >= cert.validity.notBefore && signingTime <= cert.validity.notAfter;
      checks.push({
        name: 'certificado_na_data',
        passed: inWindow,
        detail: inWindow
          ? 'Certificado válido na data da assinatura.'
          : 'Certificado NÃO era válido na data da assinatura.',
      });
      if (!inWindow) return report;
    }
    if (cert && new Date() > cert.validity.notAfter) {
      warnings.push('Certificado vencido hoje — era válido na data da assinatura.');
    }
  } else {
    checks.push({
      name: 'data_assinatura',
      passed: true,
      detail: 'Data da assinatura não registrada no PKCS#7; validade do certificado checada para hoje.',
    });
    if (cert) {
      const now = new Date();
      const inWindow = now >= cert.validity.notBefore && now <= cert.validity.notAfter;
      checks.push({
        name: 'certificado_na_data',
        passed: inWindow,
        detail: inWindow ? 'Certificado válido hoje.' : 'Certificado fora da validade hoje.',
      });
      if (!inWindow) return report;
    }
  }

  report.valid = checks.every((c) => c.passed);
  return report;
}
