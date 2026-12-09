/**
 * Verificação da regra 24 / A39: abre o painel num navegador headless
 * de verdade (chromium_headless_shell do Playwright), navega pelas
 * abas, clica nos botões de demonstração e lê TODAS as mensagens do
 * console. Qualquer mensagem (erro, warning, info ou log) é falha.
 *
 * Uso: npm run console-check [-- url]
 * O servidor precisa estar no ar (npm run dev ou docker-compose up).
 */
import { execSync } from 'node:child_process';
import { chromium } from 'playwright-core';

function findChromiumHeadlessShell(): string {
  const out = execSync(
    'ls -d ~/.cache/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell 2>/dev/null | head -1',
    { encoding: 'utf8' },
  ).trim();
  if (!out) throw new Error('chromium_headless_shell não encontrado em ~/.cache/ms-playwright');
  return out;
}

async function main(): Promise<void> {
  const url = process.argv[2] ?? 'http://127.0.0.1:3000/';
  const messages: string[] = [];
  const failures: string[] = [];
  const browser = await chromium.launch({
    executablePath: findChromiumHeadlessShell(),
    args: ['--no-sandbox'],
  });
  const page = await browser.newPage();
  page.on('console', (msg) => messages.push(`${msg.type()}: ${msg.text()}`));
  page.on('pageerror', (err) => failures.push(`pageerror: ${err.message}`));
  page.on('requestfailed', (req) => failures.push(`requestfailed: ${req.url()} (${req.failure()?.errorText ?? '?'})`));

  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);

  // Interação básica: trocar de aba, abrir a demonstração e atualizar a auditoria.
  await page.click('#aba-verificar');
  await page.waitForTimeout(300);
  await page.click('#aba-demo');
  await page.waitForTimeout(300);
  await page.click('#botao-atualizar-auditoria');
  await page.waitForTimeout(500);
  await page.click('#aba-assinar');
  await page.waitForTimeout(300);

  await browser.close();

  const all = [...messages, ...failures];
  if (all.length > 0) {
    process.stdout.write(`CONSOLE NAO SILENCIOSO — ${all.length} mensagem(ns):\n${all.map((m) => `  - ${m}`).join('\n')}\n`);
    process.exit(1);
  }
  process.stdout.write('CONSOLE SILENCIOSO — 0 mensagens.\n');
}

main().catch((error: unknown) => {
  process.stderr.write(`console-check falhou: ${error instanceof Error ? error.message : 'erro desconhecido'}\n`);
  process.exit(1);
});
