import { describe, it, expect, afterEach } from 'vitest';
import { startTestApp, samplePdf, demoCert, multipartBody, pdfFile, p12File, http, type TestContext } from './helpers.js';

let ctx: TestContext | null = null;
afterEach(async () => {
  await ctx?.cleanup();
  ctx = null;
});

async function signedSample(): Promise<Buffer> {
  const pdf = await samplePdf();
  const cert = demoCert();
  const { body, contentType } = multipartBody(
    { name: 'Maria Silva', passphrase: cert.passphrase },
    { pdf: pdfFile(pdf), p12: p12File(cert.p12) },
  );
  const res = await http(ctx!, 'POST', '/api/v1/sign', {
    headers: { 'content-type': contentType },
    body,
  });
  expect(res.status).toBe(200);
  return res.bytes;
}

describe('POST /api/v1/verify', () => {
  it('valida um PDF assinado por esta API', async () => {
    ctx = await startTestApp();
    const signed = await signedSample();
    const { body, contentType } = multipartBody({}, { pdf: pdfFile(signed, 'assinado.pdf') });
    const res = await http(ctx, 'POST', '/api/v1/verify', {
      headers: { 'content-type': contentType },
      body,
    });
    expect(res.status).toBe(200);
    const report = res.json<{
      valid: boolean;
      hasSignature: boolean;
      digestAlgorithm: string;
      certificate: { selfSigned: boolean; subject: string } | null;
      checks: Array<{ name: string; passed: boolean }>;
      warnings: string[];
    }>();
    expect(report.valid).toBe(true);
    expect(report.hasSignature).toBe(true);
    expect(report.digestAlgorithm).toBe('SHA-256');
    expect(report.certificate?.selfSigned).toBe(true);
    expect(report.checks.every((c) => c.passed)).toBe(true);
    expect(report.checks.map((c) => c.name)).toContain('resumo');
    expect(report.checks.map((c) => c.name)).toContain('assinatura_criptografica');
    expect(report.warnings.some((w) => w.includes('autoassinado'))).toBe(true);
  });

  it('detecta documento alterado depois da assinatura', async () => {
    ctx = await startTestApp();
    const signed = await signedSample();
    // Adultera 1 byte dentro da primeira faixa assinada (offset 15,
    // dentro do cabeçalho do PDF). O texto do PDF é comprimido pelo
    // pdf-lib, então não dá para procurar a palavra no conteúdo.
    const tampered = Buffer.from(signed);
    tampered[15] ^= 0x01;
    const { body, contentType } = multipartBody({}, { pdf: pdfFile(tampered, 'alterado.pdf') });
    const res = await http(ctx, 'POST', '/api/v1/verify', {
      headers: { 'content-type': contentType },
      body,
    });
    expect(res.status).toBe(200);
    const report = res.json<{ valid: boolean; checks: Array<{ name: string; passed: boolean }> }>();
    expect(report.valid).toBe(false);
    expect(report.checks.find((c) => c.name === 'resumo')?.passed).toBe(false);
  });

  it('informa que PDF sem assinatura não tem assinatura', async () => {
    ctx = await startTestApp();
    const pdf = await samplePdf();
    const { body, contentType } = multipartBody({}, { pdf: pdfFile(pdf) });
    const res = await http(ctx, 'POST', '/api/v1/verify', {
      headers: { 'content-type': contentType },
      body,
    });
    expect(res.status).toBe(200);
    const report = res.json<{ valid: boolean; hasSignature: boolean }>();
    expect(report.valid).toBe(false);
    expect(report.hasSignature).toBe(false);
  });

  it('recusa arquivo que não é PDF', async () => {
    ctx = await startTestApp();
    const { body, contentType } = multipartBody(
      {},
      { pdf: pdfFile(Buffer.from('não é pdf'), 'falso.pdf') },
    );
    const res = await http(ctx, 'POST', '/api/v1/verify', {
      headers: { 'content-type': contentType },
      body,
    });
    expect(res.status).toBe(422);
  });
});
