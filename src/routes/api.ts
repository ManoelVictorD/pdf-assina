/**
 * Rotas da API v1.
 *
 * POST /api/v1/sign             — assina um PDF com o .p12 do usuário
 * POST /api/v1/sign/demo        — demonstração: gera PDF + cert demo e assina
 * POST /api/v1/verify           — verifica a assinatura de um PDF
 * POST /api/v1/certificates/demo — gera um certificado de demonstração (.p12)
 * GET  /api/v1/sample.pdf       — baixa o PDF de exemplo (sem assinatura)
 * GET  /api/v1/signatures       — lista a trilha de auditoria (só metadados)
 * GET  /health                  — saúde do serviço
 *
 * Segurança aplicada aqui: validação Zod de todo campo (A9), magic bytes
 * do PDF e do .p12 em vez de extensão (B11), limite de tamanho por
 * arquivo, rate limiting por IP (B8), timeout (A20), erros genéricos
 * (A8), nada de chave/senha em log ou em banco (A11/B5).
 */
import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyRequest, FastifyError } from 'fastify';
import { z } from 'zod';
import { generateDemoCertificate, readP12Info, DEMO_PASSPHRASE } from '../crypto/cert.js';
import { signPdf, verifyPdf, assertPdf, type VerificationReport } from '../crypto/pades.js';
import { generateSamplePdf, recordAudit, sha256Hex } from '../services/signatures.js';
import { AppError, badRequest, tooLarge, unprocessable } from '../errors.js';
import { listQuerySchema, safeDownloadName, signFormSchema } from '../schemas.js';
import type { AppConfig } from '../config.js';
import type { AuditStore } from '../db.js';

const PDF_MIME = 'application/pdf';

interface RouteContext {
  audit: AuditStore;
  config: AppConfig;
}

interface UploadedFile {
  filename: string;
  buffer: Buffer;
}

async function readMultipart(
  request: FastifyRequest,
  config: AppConfig,
): Promise<{ fields: Record<string, string>; files: Record<string, UploadedFile> }> {
  const fields: Record<string, string> = {};
  const files: Record<string, UploadedFile> = {};
  const parts = request.parts();
  for await (const part of parts) {
    if (part.type === 'file') {
      if (part.fieldname !== 'pdf' && part.fieldname !== 'p12') {
        throw badRequest('CAMPO_DESCONHECIDO', `Campo de arquivo desconhecido: ${part.fieldname}.`);
      }
      if (files[part.fieldname]) {
        throw badRequest('CAMPO_DUPLICADO', `Campo de arquivo duplicado: ${part.fieldname}.`);
      }
      const maxBytes = part.fieldname === 'p12' ? config.MAX_P12_BYTES : config.MAX_PDF_BYTES;
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of part.file) {
        size += chunk.length;
        if (size > maxBytes) {
          throw tooLarge(
            'ARQUIVO_MUITO_GRANDE',
            `O arquivo excede o tamanho máximo permitido (${Math.round(maxBytes / 1024 / 1024)} MB).`,
          );
        }
        chunks.push(chunk as Buffer);
      }
      if ((part.file as unknown as { truncated?: boolean }).truncated) {
        throw tooLarge('ARQUIVO_MUITO_GRANDE', 'O arquivo excede o tamanho máximo permitido.');
      }
      files[part.fieldname] = {
        filename: (part.filename ?? 'arquivo').split(/[\\/]/).pop()?.slice(0, 120) || 'arquivo',
        buffer: Buffer.concat(chunks),
      };
    } else {
      // Campo de texto: limite de 1 KB por campo (nada aqui precisa de mais).
      const value = typeof part.value === 'string' ? part.value : String(part.value ?? '');
      if (value.length > 1024) {
        throw badRequest('CAMPO_MUITO_LONGO', 'Um dos campos enviados é longo demais.');
      }
      fields[part.fieldname] = value;
    }
  }
  return { fields, files };
}

function requirePdfFile(files: Record<string, UploadedFile>): UploadedFile {
  const pdf = files.pdf;
  if (!pdf || pdf.buffer.length === 0) {
    throw badRequest('PDF_OBRIGATORIO', 'Envie o PDF no campo "pdf".');
  }
  assertPdf(pdf.buffer);
  return pdf;
}

const verifyResponseSchema = z.object({
  valid: z.boolean(),
  hasSignature: z.boolean(),
  digestAlgorithm: z.string().nullable(),
  signingTime: z.string().nullable(),
  certificate: z
    .object({
      subject: z.string(),
      issuer: z.string(),
      validFrom: z.string(),
      validTo: z.string(),
      serialNumber: z.string(),
      selfSigned: z.boolean(),
    })
    .nullable(),
  byteRange: z.array(z.number()).nullable(),
  checks: z.array(z.object({ name: z.string(), passed: z.boolean(), detail: z.string() })),
  warnings: z.array(z.string()),
});

export async function registerApiRoutes(app: FastifyInstance, ctx: RouteContext): Promise<void> {
  const { audit, config } = ctx;

  app.get('/health', async () => ({
    status: 'ok',
    service: 'pdf-assina',
    version: '1.0.0',
    uptimeSeconds: Math.round(process.uptime()),
  }));

  app.get(
    '/api/v1/openapi.json',
    {
      // Sem `response` schema: o fast-json-stringify cortaria as chaves
      // da especificação (só serializa propriedades declaradas). A spec
      // é devolvida crua como JSON.
      schema: {
        description: 'Especificação OpenAPI 3.1 desta API.',
      },
    },
    async () => app.swagger(),
  );

  app.post(
    '/api/v1/certificates/demo',
    {
      config: { rateLimit: { max: config.RATE_LIMIT_VERIFY_PER_MIN, timeWindow: '1 minute' } },
      schema: {
        description:
          'Gera um certificado de demonstração autoassinado (.p12) válido por 1 ano. Só para testes — sem valor jurídico.',
        response: {
          200: {
            description: 'Certificado de demonstração.',
            type: 'object',
            properties: {
              p12Base64: { type: 'string', description: 'Conteúdo do .p12 em base64.' },
              passphrase: { type: 'string', description: 'Senha do .p12 (fixa, só para demonstração).' },
              certificate: {
                type: 'object',
                properties: {
                  subject: { type: 'string' },
                  issuer: { type: 'string' },
                  validFrom: { type: 'string' },
                  validTo: { type: 'string' },
                  serialNumber: { type: 'string' },
                  selfSigned: { type: 'boolean' },
                },
              },
            },
          },
        },
      },
    },
    async () => {
      const demo = generateDemoCertificate();
      recordAudit(audit, {
        action: 'certificate_demo',
        fileName: null,
        fileSha256: sha256Hex(demo.p12),
        signerName: null,
        reason: null,
        location: null,
        result: 'ok',
        detail: 'certificado de demonstracao gerado (autoassinado, 1 ano)',
      });
      return {
        p12Base64: demo.p12.toString('base64'),
        passphrase: DEMO_PASSPHRASE,
        certificate: demo.info,
      };
    },
  );

  app.get(
    '/api/v1/sample.pdf',
    {
      config: { rateLimit: { max: config.RATE_LIMIT_VERIFY_PER_MIN, timeWindow: '1 minute' } },
      schema: {
        description: 'Baixa o PDF de exemplo (sem assinatura) usado na demonstração.',
        response: { 200: { description: 'PDF de exemplo.', type: 'string', format: 'binary' } },
      },
    },
    async (_request, reply) => {
      const pdf = await generateSamplePdf();
      return reply
        .header('Content-Type', PDF_MIME)
        .header('Content-Disposition', 'attachment; filename="pdf-assina-exemplo.pdf"')
        .send(pdf);
    },
  );

  app.post(
    '/api/v1/sign',
    {
      // attachValidation: o schema `body` existe só para documentar o
      // multipart no OpenAPI; o @fastify/multipart entrega os arquivos
      // como streams e o AJV rejeitaria o corpo. A validação real é
      // Zod manual no handler (campos + magic bytes).
      attachValidation: true,
      config: { rateLimit: { max: config.RATE_LIMIT_SIGN_PER_MIN, timeWindow: '1 minute' } },
      schema: {
        description:
          'Assina um PDF com o certificado (.p12) enviado. A chave é usada só em memória e descartada. Retorna o PDF assinado.',
        consumes: ['multipart/form-data'],
        body: {
          type: 'object',
          properties: {
            pdf: { type: 'string', format: 'binary', description: 'PDF a assinar (máx. 10 MB).' },
            p12: { type: 'string', format: 'binary', description: 'Certificado .p12/.pfx (máx. 1 MB).' },
            name: { type: 'string', description: 'Nome do signatário (obrigatório).' },
            reason: { type: 'string', description: 'Motivo da assinatura.' },
            location: { type: 'string', description: 'Local da assinatura.' },
            contactInfo: { type: 'string', description: 'Contato do signatário.' },
            passphrase: { type: 'string', description: 'Senha do .p12.' },
          },
          required: ['pdf', 'p12', 'name'],
        },
        response: { 200: { description: 'PDF assinado.', type: 'string', format: 'binary' } },
      },
    },
    async (request, reply) => {
      const { fields, files } = await readMultipart(request, config);
      const pdfFile = requirePdfFile(files);
      const p12File = files.p12;
      if (!p12File || p12File.buffer.length === 0) {
        throw badRequest('CERTIFICADO_OBRIGATORIO', 'Envie o certificado no campo "p12" (.p12/.pfx).');
      }
      const form = signFormSchema.parse({
        name: fields.name ?? '',
        reason: fields.reason ?? '',
        location: fields.location ?? '',
        contactInfo: fields.contactInfo ?? '',
        passphrase: fields.passphrase ?? '',
      });
      // Lê os metadados do certificado antes de assinar (senha errada ou
      // arquivo inválido falha aqui, com mensagem genérica).
      const certInfo = readP12Info(p12File.buffer, form.passphrase);
      const { signedPdf } = await signPdf(pdfFile.buffer, p12File.buffer, form, certInfo);
      recordAudit(audit, {
        action: 'sign',
        fileName: pdfFile.filename,
        fileSha256: sha256Hex(signedPdf),
        signerName: form.name,
        reason: form.reason || null,
        location: form.location || null,
        result: 'ok',
        detail: `certificado: ${certInfo.subject}`,
      });
      return reply
        .header('Content-Type', PDF_MIME)
        .header('Content-Disposition', `attachment; filename="${safeDownloadName(pdfFile.filename)}"`)
        .header('X-Pdf-Assina-Signer', encodeURIComponent(form.name))
        .send(signedPdf);
    },
  );

  app.post(
    '/api/v1/sign/demo',
    {
      config: { rateLimit: { max: config.RATE_LIMIT_SIGN_PER_MIN, timeWindow: '1 minute' } },
      schema: {
        description:
          'Demonstração de ponta a ponta: gera um PDF de exemplo, assina com um certificado de demonstração autoassinado e retorna o PDF assinado.',
        response: { 200: { description: 'PDF de exemplo assinado.', type: 'string', format: 'binary' } },
      },
    },
    async (_request, reply) => {
      const demo = generateDemoCertificate();
      const pdf = await generateSamplePdf();
      const { signedPdf } = await signPdf(pdf, demo.p12, {
        name: 'pdf-assina — Demonstração',
        reason: 'Demonstração da assinatura PAdES básica',
        location: 'Brasil',
        contactInfo: '',
        passphrase: DEMO_PASSPHRASE,
      }, demo.info);
      recordAudit(audit, {
        action: 'sign_demo',
        fileName: 'pdf-assina-exemplo.pdf',
        fileSha256: sha256Hex(signedPdf),
        signerName: 'pdf-assina — Demonstração',
        reason: 'Demonstração da assinatura PAdES básica',
        location: 'Brasil',
        result: 'ok',
        detail: 'certificado de demonstracao autoassinado',
      });
      return reply
        .header('Content-Type', PDF_MIME)
        .header('Content-Disposition', 'attachment; filename="pdf-assina-exemplo-assinado.pdf"')
        .send(signedPdf);
    },
  );

  app.post(
    '/api/v1/verify',
    {
      // attachValidation: idem /sign — o schema `body` é só documentação
      // OpenAPI do multipart; a validação real é Zod manual + magic bytes.
      attachValidation: true,
      config: { rateLimit: { max: config.RATE_LIMIT_VERIFY_PER_MIN, timeWindow: '1 minute' } },
      schema: {
        description:
          'Verifica a assinatura PAdES de um PDF: resumo criptográfico, assinatura e validade do certificado na data da assinatura.',
        consumes: ['multipart/form-data'],
        body: {
          type: 'object',
          properties: {
            pdf: { type: 'string', format: 'binary', description: 'PDF a verificar (máx. 10 MB).' },
          },
          required: ['pdf'],
        },
        response: {
          200: {
            description: 'Relatório de verificação.',
            type: 'object',
            properties: {
              valid: { type: 'boolean' },
              hasSignature: { type: 'boolean' },
              digestAlgorithm: { type: ['string', 'null'] },
              signingTime: { type: ['string', 'null'] },
              certificate: {
                type: ['object', 'null'],
                properties: {
                  subject: { type: 'string' },
                  issuer: { type: 'string' },
                  validFrom: { type: 'string' },
                  validTo: { type: 'string' },
                  serialNumber: { type: 'string' },
                  selfSigned: { type: 'boolean' },
                },
              },
              byteRange: { type: ['array', 'null'], items: { type: 'number' } },
              checks: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    passed: { type: 'boolean' },
                    detail: { type: 'string' },
                  },
                },
              },
              warnings: { type: 'array', items: { type: 'string' } },
            },
          },
        },
      },
    },
    async (request) => {
      const { files } = await readMultipart(request, config);
      const pdfFile = files.pdf;
      if (!pdfFile || pdfFile.buffer.length === 0) {
        throw badRequest('PDF_OBRIGATORIO', 'Envie o PDF no campo "pdf".');
      }
      if (pdfFile.buffer.length < 5 || !pdfFile.buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
        throw unprocessable('ARQUIVO_NAO_E_PDF', 'O arquivo enviado não é um PDF válido.');
      }
      const report: VerificationReport = verifyPdf(pdfFile.buffer);
      recordAudit(audit, {
        action: 'verify',
        fileName: pdfFile.filename,
        fileSha256: createHash('sha256').update(pdfFile.buffer).digest('hex'),
        signerName: null,
        reason: null,
        location: null,
        result: report.valid ? 'valida' : report.hasSignature ? 'invalida' : 'sem_assinatura',
        detail: report.certificate ? `certificado: ${report.certificate.subject}` : null,
      });
      return verifyResponseSchema.parse(report);
    },
  );

  app.get(
    '/api/v1/signatures',
    {
      config: { rateLimit: { max: config.RATE_LIMIT_VERIFY_PER_MIN, timeWindow: '1 minute' } },
      schema: {
        description: 'Lista a trilha de auditoria (só metadados — nunca o conteúdo do PDF nem chaves).',
        querystring: {
          type: 'object',
          properties: {
            limit: { type: 'number', default: 50 },
            offset: { type: 'number', default: 0 },
          },
        },
        response: {
          200: {
            description: 'Entradas da trilha de auditoria.',
            type: 'object',
            properties: {
              total: { type: 'number' },
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    createdAt: { type: 'string' },
                    action: { type: 'string' },
                    fileName: { type: ['string', 'null'] },
                    fileSha256: { type: ['string', 'null'] },
                    signerName: { type: ['string', 'null'] },
                    reason: { type: ['string', 'null'] },
                    location: { type: ['string', 'null'] },
                    result: { type: 'string' },
                    detail: { type: ['string', 'null'] },
                  },
                },
              },
            },
          },
        },
      },
    },
    async (request) => {
      const query = listQuerySchema.parse(request.query ?? {});
      // Sem autenticação por desenho (loopback): nomes pessoais são
      // mascarados na listagem (LGPD) — a trilha completa fica no banco local.
      const mask = (v: string | null) =>
        v === null ? null : v.length <= 2 ? '••' : `${v.slice(0, 2)}•••`;
      const items = audit.list(query.limit, query.offset).map((it) => ({
        ...it,
        signerName: mask(it.signerName),
        fileName: mask(it.fileName),
        // detail carrega o subject do certificado (CPF/CNPJ em
        // ICP-Brasil): nunca sai na listagem sem auth (14/12).
        detail: null,
        reason: mask(it.reason),
        location: mask(it.location),
      }));
      return { total: audit.count(), items };
    },
  );

  // Mapeia ZodError de validação manual para 400 genérico (sem detalhe interno).
  app.setErrorHandler((error: FastifyError, request, reply) => {
    const requestId = (request as FastifyRequest & { id: string }).id;
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        error: { code: error.code, message: error.message, requestId: error.requestId },
      });
    }
    if (error instanceof z.ZodError) {
      const fields = error.issues.map((i) => i.path.join('.')).filter(Boolean);
      return reply.status(400).send({
        error: {
          code: 'ENTRADA_INVALIDA',
          message:
            fields.length > 0
              ? `Entrada inválida nos campos: ${fields.join(', ')}.`
              : 'Entrada inválida.',
          requestId,
        },
      });
    }
    if (error.validation) {
      return reply.status(400).send({
        error: { code: 'ENTRADA_INVALIDA', message: 'Entrada inválida.', requestId },
      });
    }
    // Erro de multipart (ex.: arquivo acima do limite do plugin).
    if (error.code === 'FST_REQ_FILE_TOO_LARGE' || error.code === 'FST_MULTIPART_FILE_TOO_LARGE') {
      return reply.status(413).send({
        error: { code: 'ARQUIVO_MUITO_GRANDE', message: 'O arquivo excede o tamanho máximo permitido.', requestId },
      });
    }
    // Rate limiting (B8): o plugin lança erro 429 — preserva o status
    // com mensagem genérica, sem vazar o detalhe interno.
    if (error.statusCode === 429) {
      return reply.status(429).send({
        error: { code: 'LIMITE_EXCEDIDO', message: 'Muitas requisições. Aguarde um pouco e tente de novo.', requestId },
      });
    }
    // Qualquer outro erro 4xx do framework vira genérico com o mesmo status.
    if (typeof error.statusCode === 'number' && error.statusCode >= 400 && error.statusCode < 500) {
      return reply.status(error.statusCode).send({
        error: { code: 'REQUISICAO_INVALIDA', message: 'Requisição inválida.', requestId },
      });
    }
    request.log.error({ err: error, requestId }, 'erro interno');
    return reply.status(500).send({
      error: {
        code: 'ERRO_INTERNO',
        message: 'Ocorreu um erro interno. Tente de novo; se persistir, anote este ID e reporte.',
        requestId,
      },
    });
  });
}
