/**
 * Testes adversários (A21, versão automatizada): entradas hostis não
 * podem quebrar o servidor, vazar detalhe interno, nem contornar os
 * limites. Cada caso aqui é um vetor tentado — todos têm que ser
 * bloqueados ou tratados com erro genérico.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { startTestApp, samplePdf, demoCert, multipartBody, pdfFile, p12File, http, type TestContext } from './helpers.js';

let ctx: TestContext | null = null;
afterEach(async () => {
  await ctx?.cleanup();
  ctx = null;
});

describe('adversário — entradas hostis', () => {
  it('nome com caracteres de controle é rejeitado (400)', async () => {
    ctx = await startTestApp();
    const pdf = await samplePdf();
    const cert = demoCert();
    const { body, contentType } = multipartBody(
      { name: 'Maria\u0000Silva', passphrase: cert.passphrase },
      { pdf: pdfFile(pdf), p12: p12File(cert.p12) },
    );
    const res = await http(ctx, 'POST', '/api/v1/sign', {
      headers: { 'content-type': contentType },
      body,
    });
    expect(res.status).toBe(400);
  });

  it('nome gigante é rejeitado (400), sem processar', async () => {
    ctx = await startTestApp();
    const pdf = await samplePdf();
    const cert = demoCert();
    const { body, contentType } = multipartBody(
      { name: 'A'.repeat(5000), passphrase: cert.passphrase },
      { pdf: pdfFile(pdf), p12: p12File(cert.p12) },
    );
    const res = await http(ctx, 'POST', '/api/v1/sign', {
      headers: { 'content-type': contentType },
      body,
    });
    expect(res.status).toBe(400);
  });

  it('nome de arquivo com path traversal não vaza para o download', async () => {
    ctx = await startTestApp();
    const pdf = await samplePdf();
    const cert = demoCert();
    const { body, contentType } = multipartBody(
      { name: 'Maria Silva', passphrase: cert.passphrase },
      { pdf: pdfFile(pdf, '../../etc/passwd.pdf'), p12: p12File(cert.p12) },
    );
    const res = await http(ctx, 'POST', '/api/v1/sign', {
      headers: { 'content-type': contentType },
      body,
    });
    expect(res.status).toBe(200);
    const disposition = res.headers.get('content-disposition') ?? '';
    expect(disposition).not.toContain('..');
    expect(disposition).not.toContain('/etc/');
  });

  it('PDF com extensão .pdf mas conteúdo executável é rejeitado', async () => {
    ctx = await startTestApp();
    const cert = demoCert();
    const fake = Buffer.concat([Buffer.from('#!/bin/sh\necho pwned'), Buffer.alloc(100)]);
    const { body, contentType } = multipartBody(
      { name: 'Maria Silva', passphrase: cert.passphrase },
      { pdf: pdfFile(fake, 'malicioso.pdf'), p12: p12File(cert.p12) },
    );
    const res = await http(ctx, 'POST', '/api/v1/sign', {
      headers: { 'content-type': contentType },
      body,
    });
    expect(res.status).toBe(422);
  });

  it('.p12 que é texto comum é rejeitado sem vazar detalhe interno', async () => {
    ctx = await startTestApp();
    const pdf = await samplePdf();
    const { body, contentType } = multipartBody(
      { name: 'Maria Silva', passphrase: 'x' },
      { pdf: pdfFile(pdf), p12: p12File(Buffer.from('não é um p12'), 'cert.p12') },
    );
    const res = await http(ctx, 'POST', '/api/v1/sign', {
      headers: { 'content-type': contentType },
      body,
    });
    expect(res.status).toBe(400);
    // Checa os campos do erro, não o texto bruto: o JSON sempre traz a
    // chave "error", que um regex ingênuo confundiria com vazamento.
    const data = res.json<{ error: { code: string; message: string } }>();
    expect(data.error.code).toBe('CERTIFICADO_INVALIDO');
    expect(data.error.message).not.toMatch(/forge|asn1|pkcs12|stack|node_modules/i);
  });

  it('payload gigante é cortado (413), nunca processado', async () => {
    ctx = await startTestApp({ MAX_PDF_BYTES: 1024 });
    const pdf = await samplePdf();
    expect(pdf.length).toBeGreaterThan(1024);
    const cert = demoCert();
    const { body, contentType } = multipartBody(
      { name: 'Maria Silva', passphrase: cert.passphrase },
      { pdf: pdfFile(pdf), p12: p12File(cert.p12) },
    );
    const res = await http(ctx, 'POST', '/api/v1/sign', {
      headers: { 'content-type': contentType },
      body,
    });
    expect([400, 413]).toContain(res.status);
  });

  it('rota inexistente devolve 404 genérico, sem detalhe', async () => {
    ctx = await startTestApp();
    const res = await http(ctx, 'GET', '/api/v1/nao-existe');
    expect(res.status).toBe(404);
    expect(res.text).not.toMatch(/stack|node_modules|Error:/i);
  });

  it('rate limiting responde 429 depois do teto', async () => {
    ctx = await startTestApp({ RATE_LIMIT_SIGN_PER_MIN: 2, RATE_LIMIT_GLOBAL_PER_MIN: 1000 });
    const results: number[] = [];
    for (let i = 0; i < 4; i++) {
      const res = await http(ctx, 'POST', '/api/v1/sign/demo');
      results.push(res.status);
    }
    expect(results).toContain(429);
    expect(results.slice(0, 2)).toEqual([200, 200]);
  });

  it('erro interno nunca vaza stack trace nem caminho', async () => {
    ctx = await startTestApp();
    // Força um erro interno: verify com multipart malformado.
    const res = await http(ctx, 'POST', '/api/v1/verify', {
      headers: { 'content-type': 'multipart/form-data; boundary=----quebrado' },
      body: Buffer.from('----quebrado\r\nconteudo invalido'),
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.text).not.toMatch(/stack|node_modules|\/home\/|at\s+\w+\s+\(/i);
  });
});

describe('health e metadados', () => {
  it('GET /health responde ok', async () => {
    ctx = await startTestApp();
    const res = await http(ctx, 'GET', '/health');
    expect(res.status).toBe(200);
    expect(res.json<{ status: string }>().status).toBe('ok');
  });

  it('GET /api/v1/openapi.json devolve a especificação', async () => {
    ctx = await startTestApp();
    const res = await http(ctx, 'GET', '/api/v1/openapi.json');
    expect(res.status).toBe(200);
    const spec = res.json<{ openapi: string; paths: Record<string, unknown> }>();
    expect(spec.openapi).toMatch(/^3\./);
    expect(spec.paths['/api/v1/sign']).toBeDefined();
    expect(spec.paths['/api/v1/verify']).toBeDefined();
  });

  it('GET /api/v1/signatures valida limit/offset', async () => {
    ctx = await startTestApp();
    const bad = await http(ctx, 'GET', '/api/v1/signatures?limit=500');
    expect(bad.status).toBe(400);
    const ok = await http(ctx, 'GET', '/api/v1/signatures?limit=10&offset=0');
    expect(ok.status).toBe(200);
    expect(ok.json<{ total: number }>().total).toBe(0);
  });

  it('o painel é servido com CSP restritiva por header', async () => {
    ctx = await startTestApp();
    const res = await http(ctx, 'GET', '/');
    expect(res.status).toBe(200);
    const csp = res.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).not.toContain('unsafe-inline');
    // ESP-04 18/12: script-src exatamente 'self', sem unsafe-eval.
    const scriptSrc = csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src')) ?? '';
    expect(scriptSrc).toBe("script-src 'self'");
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.text).not.toContain('frame-ancestors');
  });
});
