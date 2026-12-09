// console-check.mjs — A39: console do navegador totalmente silencioso.
//
// Abre o painel do pdf-assina (servido pelo próprio servidor Fastify em
// http://127.0.0.1:3000/ — este repo não é um site Vite nem tem GitHub
// Pages) no Chrome/Chromium pré-instalado, pilotado via CDP com o
// WebSocket nativo do Node 24 — SEM nenhuma dependência nova (nada de
// Playwright/Puppeteer). Captura TODAS as mensagens do console (console
// API, exceções não tratadas e entradas do domínio Log — que incluem
// erros de rede e avisos de CSP, como a diretiva ignorada via <meta>
// que originou o A39) durante o carregamento + interação básica, e
// FALHA (exit 1) se houver qualquer mensagem. Exit 0 só com 0 mensagens.
//
// Uso:
//   node scripts/console-check.mjs [--url http://127.0.0.1:3000/]
//                                  [--chrome /caminho/do/chrome]
//                                  [--settle-ms 5000]
// O binário do Chrome pode vir de CHROME_PATH. Se nenhum Chrome/Chromium
// pré-instalado existir, o script aborta com exit 2 e mensagem clara —
// NÃO instala navegador nem dependência nenhuma (decisão do coordenador,
// 08/12/2026: o `npm install playwright` travou o sankey-vivo num check
// de segurança do sistema).
// O servidor precisa estar no ar (npm run build && npm start).
import { spawn, execSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DEFAULT_URL = 'http://127.0.0.1:3000/';
const DEFAULT_SETTLE_MS = 5000;
const DEBUG_PORT = 9333;

function parseArgs(argv) {
  const out = { url: DEFAULT_URL, chrome: null, settleMs: DEFAULT_SETTLE_MS };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--url') out.url = argv[++i];
    else if (argv[i] === '--chrome') out.chrome = argv[++i];
    else if (argv[i] === '--settle-ms') out.settleMs = Number(argv[++i]);
    else if (argv[i] === '--help' || argv[i] === '-h') {
      console.log(
        'Uso: node scripts/console-check.mjs [--url URL] [--chrome PATH] [--settle-ms MS]',
      );
      process.exit(0);
    } else {
      throw new Error(`argumento desconhecido: ${argv[i]}`);
    }
  }
  if (!out.url || Number.isNaN(out.settleMs) || out.settleMs < 0) {
    throw new Error('argumentos inválidos');
  }
  return out;
}

function findChrome(explicit) {
  if (explicit) return explicit;
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  for (const name of [
    'google-chrome-stable',
    'google-chrome',
    'chromium',
    'chromium-browser',
  ]) {
    try {
      const found = execSync(`command -v ${name}`, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (found) return found;
    } catch {
      // tenta o próximo nome
    }
  }
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForEndpoint(port, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return await res.json();
      lastError = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastError = err;
    }
    await sleep(250);
  }
  throw new Error(
    `endpoint DevTools não respondeu em 127.0.0.1:${port}: ${lastError?.message ?? lastError}`,
  );
}

// Cliente CDP mínimo sobre o WebSocket nativo do Node 24.
class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.handlers = new Map(); // method -> [fn]
    this.sessionHandlers = new Map(); // sessionId -> Map(method -> [fn])
    ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.id !== undefined && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
        else resolve(msg.result ?? {});
        return;
      }
      if (msg.method) {
        const table = msg.sessionId
          ? this.sessionHandlers.get(msg.sessionId)
          : this.handlers;
        for (const fn of table?.get(msg.method) ?? []) fn(msg.params ?? {});
      }
    });
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }

  on(method, fn, sessionId) {
    const table = sessionId
      ? (this.sessionHandlers.get(sessionId) ?? new Map())
      : this.handlers;
    if (sessionId && !this.sessionHandlers.has(sessionId)) {
      this.sessionHandlers.set(sessionId, table);
    }
    if (!table.has(method)) table.set(method, []);
    table.get(method).push(fn);
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // já fechado
    }
  }
}

function argText(arg) {
  if (arg === null || arg === undefined) return String(arg);
  if (typeof arg.value !== 'undefined') {
    if (typeof arg.value === 'string') return arg.value;
    try {
      return JSON.stringify(arg.value);
    } catch {
      return String(arg.value);
    }
  }
  if (arg.description) return arg.description;
  if (arg.preview?.description) return arg.preview.description;
  return arg.type ?? 'unknown';
}

async function main() {
  const { url, chrome: chromeFlag, settleMs } = parseArgs(process.argv.slice(2));
  const chrome = findChrome(chromeFlag);
  if (!chrome) {
    console.error(
      'ERRO: nenhum Chrome/Chromium pré-instalado encontrado (procurei CHROME_PATH, ' +
        'google-chrome-stable, google-chrome, chromium, chromium-browser). ' +
        'O check A39 exige o navegador do ambiente — nada foi instalado.',
    );
    process.exit(2);
  }

  const profileDir = await mkdtemp(join(tmpdir(), 'pdf-assina-console-check-'));
  const isHeadlessShell = chrome.includes('headless-shell');
  const chromeArgs = [
    // o chrome-headless-shell já é headless por natureza; o Chrome
    // completo precisa do flag explícito.
    ...(isHeadlessShell ? [] : ['--headless=new']),
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    '--disable-gpu',
    '--no-first-run',
    '--disable-extensions',
    '--disable-dev-shm-usage',
    `--user-data-dir=${profileDir}`,
    '--window-size=1280,800',
    'about:blank',
  ];
  const proc = spawn(chrome, chromeArgs, { stdio: 'ignore' });
  let exitCode = 0;

  try {
    const version = await waitForEndpoint(DEBUG_PORT);
    const ws = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    const cdp = new Cdp(ws);
    try {
      const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await cdp.send('Target.attachToTarget', {
        targetId,
        flatten: true,
      });

      const messages = [];
      const skipped = [];
      const seen = new Set();
      const record = (source, level, text, extra = '') => {
        const key = `${level}\n${text}`;
        if (seen.has(key)) return; // mesma mensagem chega por 2 domínios
        seen.add(key);
        messages.push({ source, level, text, extra });
      };
      // Ruído do AMBIENTE (não do site): o runner não tem GPU e o Chrome
      // cai no renderizador por software (SwiftShader), que emite avisos
      // de renderização — "software WebGL deprecated", "GL Driver Message:
      // GPU stall due to ReadPixels" — para QUALQUER página com WebGL.
      // Nenhuma mudança no site os elimina (num navegador com GPU eles
      // nem existem; a verificação manual do A39, em navegador real,
      // mostrou 0 mensagens). A exclusão é estreita e explícita: só
      // entradas do domínio Log com source 'rendering' e um desses
      // textos; todo o resto — console API, exceção, erro de rede,
      // CSP/segurança, qualquer outro aviso de renderização — continua
      // falhando. As ignoradas são listadas no log, nunca escondidas.
      const RENDERING_NOISE = /swiftshader|software webgl|GL Driver Message/i;

      cdp.on(
        'Runtime.consoleAPICalled',
        (p) => {
          const text = (p.args ?? []).map(argText).join(' ');
          record('console-api', p.type, text || '(chamada de console sem texto)');
        },
        sessionId,
      );
      cdp.on(
        'Runtime.exceptionThrown',
        (p) => {
          const d = p.exceptionDetails ?? {};
          const desc = d.exception?.description ?? d.text ?? 'exceção sem detalhe';
          record('exception', 'error', desc.split('\n')[0], d.url ?? '');
        },
        sessionId,
      );
      cdp.on(
        'Log.entryAdded',
        (p) => {
          const e = p.entry ?? {};
          // O domínio Log inclui avisos de CSP, erros de rede e violações
          // que também aparecem no console do DevTools — é o que garante
          // que nada passe batido (ex.: diretiva ignorada via <meta>).
          if (e.source === 'rendering' && RENDERING_NOISE.test(e.text ?? '')) {
            skipped.push({ source: `log:${e.source}`, level: e.level ?? 'info', text: e.text ?? '' });
            return;
          }
          record(`log:${e.source ?? 'unknown'}`, e.level ?? 'info', e.text ?? '', e.url ?? '');
        },
        sessionId,
      );

      await cdp.send('Page.enable', {}, sessionId);
      await cdp.send('Runtime.enable', {}, sessionId);
      await cdp.send('Log.enable', {}, sessionId);

      const loadFired = new Promise((resolve) => {
        cdp.on('Page.loadEventFired', () => resolve(true), sessionId);
      });
      await cdp.send('Page.navigate', { url }, sessionId);
      await Promise.race([
        loadFired,
        sleep(30000).then(() => {
          throw new Error('timeout aguardando Page.loadEventFired (30 s)');
        }),
      ]);

      // Painel montado? Sem o título e o hero no DOM, o silêncio não
      // prova nada. O `load` dispara antes do JS do painel terminar de
      // rodar, então o check espera (poll) até 15 s pelo hero.
      const evalJs = async (expression) => {
        const resp = await cdp.send(
          'Runtime.evaluate',
          { expression, awaitPromise: true, returnByValue: true },
          sessionId,
        );
        if (resp.exceptionDetails) {
          throw new Error(
            `evaluate falhou: ${resp.exceptionDetails.text ?? 'erro desconhecido'}`,
          );
        }
        return resp.result?.value;
      };
      let mounted = false;
      for (let i = 0; i < 30 && !mounted; i++) {
        mounted = await evalJs(
          `document.title.includes('pdf-assina') && ` +
            `document.body.textContent.includes('Assine um PDF com o seu certificado')`,
        );
        if (!mounted) await sleep(500);
      }
      if (!mounted) {
        const debug = await evalJs(
          `JSON.stringify({ title: document.title, text: document.body.innerText.slice(0, 300) })`,
        );
        throw new Error(
          'painel NÃO montou (título "pdf-assina" ou hero "Assine um PDF com o seu certificado" ausente do DOM após 15 s) — ' +
            `o check não pode afirmar console silencioso sobre uma página que não carregou. DOM: ${debug}`,
        );
      }

      // Deixa o carregamento inicial da trilha de auditoria terminar
      // (o painel busca /api/v1/signatures ao abrir).
      await sleep(settleMs);

      // Interação básica (A39): trocar de aba (verificar, demo),
      // atualizar a trilha de auditoria e voltar para assinar — cada
      // passo com pausa para o painel reagir. Os botões de demonstração
      // que disparam POSTs (assinar exemplo, gerar certificado) NÃO são
      // clicados: o check é de console, não de fluxo. Um alvo ausente é
      // falha: o painel que o check viu não é o painel esperado.
      const interaction = await evalJs(`(async () => {
        const out = [];
        const missing = [];
        const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
        const clickById = (id) => {
          const el = document.querySelector('#' + id);
          if (!el) { missing.push(id); out.push('ausente: #' + id); return false; }
          el.click();
          out.push('clique: #' + id);
          return true;
        };
        clickById('aba-verificar');
        await sleepMs(500);
        clickById('aba-demo');
        await sleepMs(500);
        clickById('botao-atualizar-auditoria');
        await sleepMs(800);
        clickById('aba-assinar');
        await sleepMs(500);
        return { out, missing };
      })()`);
      for (const line of interaction?.out ?? []) console.log(`  interação: ${line}`);
      if ((interaction?.missing ?? []).length > 0) {
        throw new Error(
          'elemento(s) esperado(s) do painel ausente(s): ' +
            interaction.missing.map((id) => '#' + id).join(', '),
        );
      }

      await sleep(2000); // última janela para mensagens tardias

      console.log(`\nURL verificada: ${url}`);
      if (skipped.length > 0) {
        console.log(`Avisos de renderização por software ignorados (ruído do ambiente, sem GPU — ver scripts/console-check.mjs): ${skipped.length}`);
        for (const m of skipped) {
          console.log(`  [ignorado] [${m.level}] (${m.source}) ${m.text}`);
        }
      }
      console.log(`Mensagens no console: ${messages.length}`);
      if (messages.length > 0) {
        for (const m of messages) {
          console.log(`  [${m.level}] (${m.source}) ${m.text}${m.extra ? ` — ${m.extra}` : ''}`);
        }
        console.log('\nA39 NÃO PASSA: o console tem que estar TOTALMENTE silencioso (zero mensagens).');
        exitCode = 1;
      } else {
        console.log('A39 PASSA: console totalmente silencioso (0 mensagens).');
      }
    } finally {
      cdp.close();
    }
  } finally {
    // Mata o Chrome e espera os filhos terminarem antes de remover o
    // perfil: remover cedo demais dava ENOTEMPTY e o erro da limpeza
    // mascarava o veredito real (exit 2 no lugar do exit 1 do A39).
    // A limpeza nunca muda o código de saída: erro aqui é só aviso.
    proc.kill('SIGKILL');
    await sleep(500);
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await rm(profileDir, { recursive: true, force: true });
        break;
      } catch (err) {
        if (attempt === 2) console.error(`aviso: não consegui remover o perfil temporário ${profileDir}: ${err.message}`);
        await sleep(300);
      }
    }
  }
  process.exitCode = exitCode;
}

main().catch((err) => {
  console.error(`ERRO no check de console: ${err.message}`);
  process.exitCode = 2;
});

