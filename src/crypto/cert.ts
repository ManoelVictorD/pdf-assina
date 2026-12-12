/**
 * Certificados — geração de certificado de demonstração e leitura de
 * informações de um .p12.
 *
 * O certificado de demonstração é AUTOASSINADO, gerado em memória, com
 * validade de 1 ano, e serve SÓ para testar o fluxo de ponta a ponta.
 * Ele NÃO tem valor jurídico e NÃO deve ser usado para assinar documento
 * real — isso está escrito no painel, no README e no próprio certificado
 * (OU "pdf-assina — DEMONSTRACAO"). A chave privada do certificado de
 * demonstração é devolvida ao usuário que pediu (para ele assinar no
 * painel) e NUNCA é persistida no servidor.
 *
 * Leitura de .p12: só extraímos metadados do certificado (sujeito,
 * emissor, validade) para exibir antes de assinar. A chave privada
 * nunca sai da memória da requisição.
 */
import { randomBytes } from 'node:crypto';
import forge from 'node-forge';
import { badRequest } from '../errors.js';

export interface CertInfo {
  subject: string;
  issuer: string;
  validFrom: string;
  validTo: string;
  serialNumber: string;
  selfSigned: boolean;
}

export interface DemoCertificate {
  /** Bytes do .p12 gerado (para download no painel). */
  p12: Buffer;
  /** Senha do .p12 — fixa e documentada, só para demonstração. */
  passphrase: string;
  info: CertInfo;
}

export const DEMO_PASSPHRASE = 'pdf-assina-demo';
// Sujeito só com ASCII: o forge calcula o MAC do PKCS#12 sobre o DER e
// caracteres fora do ASCII no assunto quebram a verificação do MAC na
// leitura (o certificado gerado não abre depois).
const DEMO_SUBJECT = 'pdf-assina - DEMONSTRACAO';

function certToInfo(cert: forge.pki.Certificate): CertInfo {
  const subject = cert.subject.attributes
    .map((a) => `${a.shortName ?? a.name}=${a.value}`)
    .join(', ');
  const issuer = cert.issuer.attributes
    .map((a) => `${a.shortName ?? a.name}=${a.value}`)
    .join(', ');
  return {
    subject,
    issuer,
    validFrom: cert.validity.notBefore.toISOString(),
    validTo: cert.validity.notAfter.toISOString(),
    serialNumber: cert.serialNumber,
    selfSigned: subject === issuer,
  };
}

/** Gera um certificado autoassinado de demonstração (RSA 2048, 1 ano). */
export function generateDemoCertificate(): DemoCertificate {
  const keys = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = `0${randomBytes(8).toString('hex')}`.slice(-16);
  cert.validity.notBefore = new Date();
  const notAfter = new Date();
  notAfter.setFullYear(notAfter.getFullYear() + 1);
  cert.validity.notAfter = notAfter;
  cert.setSubject([
    { name: 'commonName', value: DEMO_SUBJECT },
    { name: 'organizationName', value: 'pdf-assina (demonstracao)' },
    { name: 'organizationalUnitName', value: 'pdf-assina - DEMONSTRACAO' },
  ]);
  cert.setIssuer([
    { name: 'commonName', value: DEMO_SUBJECT },
    { name: 'organizationName', value: 'pdf-assina (demonstracao)' },
    { name: 'organizationalUnitName', value: 'pdf-assina - DEMONSTRACAO' },
  ]);
  cert.setExtensions([
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', digitalSignature: true, nonRepudiation: true },
    { name: 'extKeyUsage', codeSigning: false, emailProtection: false },
  ]);
  cert.sign(keys.privateKey, forge.md.sha256.create());

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(
    keys.privateKey,
    cert,
    DEMO_PASSPHRASE,
    { algorithm: '3des' },
  );
  const p12Der = forge.asn1.toDer(p12Asn1).getBytes();
  const p12 = Buffer.from(p12Der, 'binary');
  return { p12, passphrase: DEMO_PASSPHRASE, info: certToInfo(cert) };
}

/**
 * Lê os metadados do certificado dentro de um .p12 (para exibir antes
 * de assinar). Falha com erro 422 quando o arquivo não é um .p12 válido
 * ou a senha está errada — sem vazar o motivo exato (A8).
 */
export function readP12Info(p12Buffer: Buffer, passphrase: string): CertInfo {
  try {
    const p12Asn1 = forge.asn1.fromDer(forge.util.createBuffer(p12Buffer.toString('binary')));
    const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, false, passphrase);
    const certBags = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag];
    if (!certBags || certBags.length === 0) {
      throw new Error('sem certificado');
    }
    // Escolhe o certificado que casa com a chave privada (não a CA).
    const keyBags = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[
      forge.pki.oids.pkcs8ShroudedKeyBag
    ];
    const privateKey = keyBags?.find((b) => b.key)?.key as
      | forge.pki.rsa.PrivateKey
      | undefined;
    let chosen = certBags.find((b) => b.cert)?.cert;
    if (privateKey) {
      const match = certBags.find((b) => {
        if (!b.cert) return false;
        const pub = b.cert.publicKey as forge.pki.rsa.PublicKey;
        return pub.n?.equals(privateKey.n) && pub.e?.equals(privateKey.e);
      });
      if (match?.cert) chosen = match.cert;
    }
    if (!chosen) throw new Error('sem certificado');
    const now = new Date();
    if (now < chosen.validity.notBefore || now > chosen.validity.notAfter) {
      throw badRequest(
        'CERTIFICADO_FORA_DA_VALIDADE',
        'O certificado está fora da validade hoje e não pode assinar.',
      );
    }
    return certToInfo(chosen);
  } catch {
    throw badRequest(
      'CERTIFICADO_INVALIDO',
      'O arquivo de certificado não pôde ser aberto. Confira se é um .p12/.pfx válido e se a senha está correta.',
    );
  }
}
