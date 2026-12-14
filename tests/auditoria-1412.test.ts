import { request } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateDemoCertificate } from '../src/crypto/cert.js';
import { demoCert, http, multipartBody, pdfFile, p12File, samplePdf, startTestApp, type TestContext } from './helpers.js';

// Regressões da auditoria quíntupla 14/12/2026 (bloco C) — A69.
let ctx: TestContext;
beforeAll(async () => { ctx = await startTestApp(); });
afterAll(async () => { await ctx.cleanup(); });

function rawPost(path: string, headers: Record<string, string>): Promise<number> {
  const url = new URL(ctx.baseUrl);
  return new Promise((resolve, reject) => {
    const req = request(
      { host: url.hostname, port: url.port, path, method: 'POST', headers },
      (res) => { res.resume(); res.on('end', () => resolve(res.statusCode ?? 0)); },
    );
    req.on('error', reject);
    req.end();
  });
}

describe('auditoria 14/12 — Origin/Host', () => {
  it('POST cross-origin para /api/v1/certificates/demo é 403', async () => {
    const res = await http(ctx, 'POST', '/api/v1/certificates/demo', {
      headers: { origin: 'https://evil.example' },
    });
    expect(res.status).toBe(403);
  });
  it('POST com Origin de outra porta local é 403', async () => {
    const res = await http(ctx, 'POST', '/api/v1/certificates/demo', {
      headers: { origin: 'http://127.0.0.1:9999' },
    });
    expect(res.status).toBe(403);
  });
  it('Host estranho (DNS rebinding) é 403', async () => {
    expect(await rawPost('/api/v1/certificates/demo', { host: 'evil.example' })).toBe(403);
  });
  it('POST same-origin e sem Origin continuam funcionando', async () => {
    const same = await http(ctx, 'POST', '/api/v1/certificates/demo', {
      headers: { origin: ctx.baseUrl },
    });
    expect(same.status).toBe(200);
    const sem = await http(ctx, 'POST', '/api/v1/certificates/demo');
    expect(sem.status).toBe(200);
  });
});

describe('auditoria 14/12 — auditoria mascarada e demo', () => {
  it('listagem não expõe detail/reason/location crus', async () => {
    const pdf = await samplePdf();
    const cert = demoCert();
    const { body, contentType } = multipartBody(
      { name: 'Maria Silva', reason: 'Contrato sigiloso XYZ', location: 'Belo Horizonte MG', passphrase: cert.passphrase },
      { pdf: pdfFile(pdf), p12: p12File(cert.p12) },
    );
    const signed = await http(ctx, 'POST', '/api/v1/sign', {
      headers: { 'content-type': contentType }, body,
    });
    expect(signed.status).toBe(200);
    const lista = await http(ctx, 'GET', '/api/v1/signatures?limit=5');
    expect(lista.status).toBe(200);
    expect(lista.text).not.toContain('Contrato sigiloso XYZ');
    expect(lista.text).not.toContain('Belo Horizonte MG');
    expect(lista.text).not.toContain('DEMONSTRACAO');
    const json = lista.json<{ items: Array<{ detail: string | null }> }>();
    expect(json.items.every((i) => i.detail === null)).toBe(true);
  });

  it('certificado demo é cacheado por processo (sem RSA a cada POST)', () => {
    const a = generateDemoCertificate();
    const b = generateDemoCertificate();
    expect(a.p12.equals(b.p12)).toBe(true);
    expect(a.info.selfSigned).toBe(true);
  });

  it('verify traz aviso de cadeia/revogação não validadas', async () => {
    const pdf = await samplePdf();
    const demo = await http(ctx, 'POST', '/api/v1/sign/demo');
    expect(demo.status).toBe(200);
    void pdf;
    const { body, contentType } = multipartBody({}, { pdf: pdfFile(demo.bytes, 'assinado.pdf') });
    const res = await http(ctx, 'POST', '/api/v1/verify', {
      headers: { 'content-type': contentType }, body,
    });
    expect(res.status).toBe(200);
    const json = res.json<{ valid: boolean; warnings: string[]; checks: Array<{ name: string; passed: boolean }> }>();
    expect(json.valid).toBe(true);
    expect(json.warnings.join(' ')).toMatch(/Cadeia de certificação e revogação/);
    expect(json.checks.find((c) => c.name === 'key_usage')?.passed).toBe(true);
    expect(json.checks.find((c) => c.name === 'certificado_do_signatario')?.passed).toBe(true);
  });
});
