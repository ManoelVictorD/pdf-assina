/**
 * Helpers dos testes: sobe a app ouvindo de verdade numa porta efêmera
 * (para o corpo binário do PDF não ser corrompido pelo inject) e gera
 * certificados/PDFs de teste. A chave privada de teste é gerada na hora
 * e nunca sai da memória do teste.
 */
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { generateDemoCertificate, DEMO_PASSPHRASE } from '../src/crypto/cert.js';
import { generateSamplePdf } from '../src/services/signatures.js';
import { loadConfig, type AppConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';

export interface TestContext {
  app: FastifyInstance;
  config: AppConfig;
  dataDir: string;
  baseUrl: string;
  cleanup: () => Promise<void>;
}

export async function startTestApp(overrides: Partial<AppConfig> = {}): Promise<TestContext> {
  const dataDir = mkdtempSync(join(tmpdir(), 'pdf-assina-test-'));
  const config = loadConfig({
    NODE_ENV: 'test',
    DATA_DIR: dataDir,
    HOST: '127.0.0.1',
    PORT: 0,
    ...overrides,
  });
  const { app } = await buildApp(config);
  await app.listen({ host: '127.0.0.1', port: 0 });
  const address = app.server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return {
    app,
    config,
    dataDir,
    baseUrl: `http://127.0.0.1:${port}`,
    cleanup: async () => {
      await app.close();
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

export async function samplePdf(): Promise<Buffer> {
  return generateSamplePdf();
}

export function demoCert(): { p12: Buffer; passphrase: string } {
  const demo = generateDemoCertificate();
  return { p12: demo.p12, passphrase: DEMO_PASSPHRASE };
}

/** Monta um multipart/form-data sem dependência externa. */
export function multipartBody(
  fields: Record<string, string>,
  files: Record<string, { filename: string; contentType: string; data: Buffer }>,
): { body: Buffer; contentType: string } {
  const boundary = `----pdf-assina-test-${randomUUID()}`;
  const chunks: Buffer[] = [];
  const push = (s: string) => chunks.push(Buffer.from(s, 'utf8'));
  for (const [name, value] of Object.entries(fields)) {
    push(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`);
  }
  for (const [name, file] of Object.entries(files)) {
    push(
      `--${boundary}\r\nContent-Disposition: form-data; name="${name}"; filename="${file.filename}"\r\nContent-Type: ${file.contentType}\r\n\r\n`,
    );
    chunks.push(file.data);
    push('\r\n');
  }
  push(`--${boundary}--\r\n`);
  return { body: Buffer.concat(chunks), contentType: `multipart/form-data; boundary=${boundary}` };
}

export const pdfFile = (data: Buffer, filename = 'contrato.pdf') => ({
  filename,
  contentType: 'application/pdf',
  data,
});
export const p12File = (data: Buffer, filename = 'cert.p12') => ({
  filename,
  contentType: 'application/x-pkcs12',
  data,
});

export interface HttpResult {
  status: number;
  headers: Headers;
  bytes: Buffer;
  text: string;
  json<T>(): T;
}

export async function http(
  ctx: TestContext,
  method: string,
  path: string,
  opts: { headers?: Record<string, string>; body?: Buffer | string } = {},
): Promise<HttpResult> {
  const res = await fetch(`${ctx.baseUrl}${path}`, {
    method,
    headers: opts.headers,
    body: opts.body,
  });
  const bytes = Buffer.from(await res.arrayBuffer());
  const text = bytes.toString('utf8');
  return {
    status: res.status,
    headers: res.headers,
    bytes,
    text,
    json<T>(): T {
      return JSON.parse(text) as T;
    },
  };
}
