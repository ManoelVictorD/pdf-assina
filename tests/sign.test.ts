import { describe, it, expect, afterEach } from 'vitest';
import { startTestApp, samplePdf, demoCert, multipartBody, pdfFile, p12File, http, type TestContext } from './helpers.js';

let ctx: TestContext | null = null;
afterEach(async () => {
  await ctx?.cleanup();
  ctx = null;
});

describe('POST /api/v1/sign', () => {
  it('assina um PDF e devolve um PDF assinado (PAdES)', async () => {
    ctx = await startTestApp();
    const pdf = await samplePdf();
    const cert = demoCert();
    const { body, contentType } = multipartBody(
      { name: 'Maria Silva', reason: 'Aprovação', location: 'BH — MG', passphrase: cert.passphrase },
      { pdf: pdfFile(pdf), p12: p12File(cert.p12) },
    );
    const res = await http(ctx, 'POST', '/api/v1/sign', {
      headers: { 'content-type': contentType },
      body,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/pdf');
    const signed = res.bytes;
    expect(signed.subarray(0, 5).toString()).toBe('%PDF-');
    expect(signed.includes(Buffer.from('/ByteRange'))).toBe(true);
    expect(signed.includes(Buffer.from('ETSI.CAdES.detached'))).toBe(true);
    expect(signed.length).toBeGreaterThan(pdf.length);
  });

  it('recusa PDF que não é PDF (magic bytes)', async () => {
    ctx = await startTestApp();
    const cert = demoCert();
    const { body, contentType } = multipartBody(
      { name: 'Maria Silva', passphrase: cert.passphrase },
      { pdf: pdfFile(Buffer.from('isto não é um pdf'), 'falso.pdf'), p12: p12File(cert.p12) },
    );
    const res = await http(ctx, 'POST', '/api/v1/sign', {
      headers: { 'content-type': contentType },
      body,
    });
    expect(res.status).toBe(422);
    const data = res.json<{ error: { code: string; message: string } }>();
    expect(data.error.code).toBe('ARQUIVO_NAO_E_PDF');
    expect(data.error.message).not.toContain('stack');
  });

  it('recusa quando falta o nome do signatário', async () => {
    ctx = await startTestApp();
    const pdf = await samplePdf();
    const cert = demoCert();
    const { body, contentType } = multipartBody(
      { name: '', passphrase: cert.passphrase },
      { pdf: pdfFile(pdf), p12: p12File(cert.p12) },
    );
    const res = await http(ctx, 'POST', '/api/v1/sign', {
      headers: { 'content-type': contentType },
      body,
    });
    expect(res.status).toBe(400);
  });

  it('recusa senha errada do .p12 sem vazar detalhe', async () => {
    ctx = await startTestApp();
    const pdf = await samplePdf();
    const cert = demoCert();
    const { body, contentType } = multipartBody(
      { name: 'Maria Silva', passphrase: 'senha-errada' },
      { pdf: pdfFile(pdf), p12: p12File(cert.p12) },
    );
    const res = await http(ctx, 'POST', '/api/v1/sign', {
      headers: { 'content-type': contentType },
      body,
    });
    expect(res.status).toBe(400);
    expect(res.text).not.toMatch(/forge|asn1|pkcs12|stack/i);
  });

  it('recusa PDF que já tem assinatura', async () => {
    ctx = await startTestApp();
    const pdf = await samplePdf();
    const cert = demoCert();
    const first = multipartBody(
      { name: 'Maria Silva', passphrase: cert.passphrase },
      { pdf: pdfFile(pdf), p12: p12File(cert.p12) },
    );
    const signed = await http(ctx, 'POST', '/api/v1/sign', {
      headers: { 'content-type': first.contentType },
      body: first.body,
    });
    expect(signed.status).toBe(200);
    const second = multipartBody(
      { name: 'Maria Silva', passphrase: cert.passphrase },
      { pdf: pdfFile(signed.bytes), p12: p12File(cert.p12) },
    );
    const res = await http(ctx, 'POST', '/api/v1/sign', {
      headers: { 'content-type': second.contentType },
      body: second.body,
    });
    expect(res.status).toBe(422);
    expect(res.json<{ error: { code: string } }>().error.code).toBe('PDF_JA_ASSINADO');
  });

  it('registra a assinatura na trilha de auditoria (só metadados)', async () => {
    ctx = await startTestApp();
    const pdf = await samplePdf();
    const cert = demoCert();
    const { body, contentType } = multipartBody(
      { name: 'Maria Silva', passphrase: cert.passphrase },
      { pdf: pdfFile(pdf), p12: p12File(cert.p12) },
    );
    const sign = await http(ctx, 'POST', '/api/v1/sign', {
      headers: { 'content-type': contentType },
      body,
    });
    expect(sign.status).toBe(200);
    const list = await http(ctx, 'GET', '/api/v1/signatures');
    const data = list.json<{ total: number; items: Array<{ action: string; signerName: string; fileSha256: string }> }>();
    expect(data.total).toBe(1);
    expect(data.items[0].action).toBe('sign');
    expect(data.items[0].signerName).toBe('Ma•••'); // mascarado na listagem (LGPD)
    expect(data.items[0].fileSha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('POST /api/v1/sign/demo', () => {
  it('demonstração de ponta a ponta devolve PDF assinado', async () => {
    ctx = await startTestApp();
    const res = await http(ctx, 'POST', '/api/v1/sign/demo');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/pdf');
    expect(res.bytes.includes(Buffer.from('/ByteRange'))).toBe(true);
  });
});
