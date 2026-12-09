/**
 * Gera o openapi.json na raiz do repo a partir da app (fonte única).
 * Uso: npm run openapi
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config.js';
import { buildApp } from '../src/app.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

async function main(): Promise<void> {
  const config = loadConfig({ ...process.env, NODE_ENV: 'test', DATA_DIR: join(root, '.tmp-openapi') });
  const { app } = await buildApp(config);
  await app.ready();
  const spec = app.swagger();
  writeFileSync(join(root, 'openapi.json'), `${JSON.stringify(spec, null, 2)}\n`, 'utf8');
  await app.close();
  process.stdout.write('openapi.json gerado.\n');
}

main().catch((error: unknown) => {
  process.stderr.write(`falha ao gerar openapi.json: ${error instanceof Error ? error.message : 'erro desconhecido'}\n`);
  process.exit(1);
});
