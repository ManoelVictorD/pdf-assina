// Teclado em uso (ESP-16): skip link, foco visivel, movimento reduzido,
// ordem natural de tabulacao. Falha (exit 1) se regredir.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const pular = new Set(['node_modules','.git','coverage','dist']);
let alvo = null;
(function andar(d){ if (alvo) return; for (const n of readdirSync(d)) { if (pular.has(n)) continue;
  const p = join(d,n); if (statSync(p).isDirectory()) andar(p);
  else if (n === 'index.html' && !alvo) alvo = p; } })('.');
if (!alvo) { console.error('sem index.html'); process.exit(1); }
const html = readFileSync(alvo, 'utf8');
const cssExt = (() => { try { return readFileSync(join(alvo, '..', 'a11y-elevacao.css'), 'utf8'); } catch { return ''; } })();
const tudo = html + cssExt;
const erros = [];
if (!html.includes('skip-link')) erros.push('sem skip link');
if (!tudo.includes(':focus-visible')) erros.push('sem foco visivel');
if (!tudo.includes('prefers-reduced-motion')) erros.push('sem movimento reduzido');
const focaveis = [...html.matchAll(/<(a|button|input|select|textarea)\b[^>]*>/gi)]
  .filter(m => !/tabindex\s*=\s*"-1"/.test(m[0]) && !/\bdisabled\b/.test(m[0]));
if (focaveis.some(m => /tabindex\s*=\s*"[1-9]/.test(m[0]))) erros.push('tabindex positivo');
if (erros.length) { console.error('teclado:', erros.join('; ')); process.exit(1); }
console.log(`teclado ok (${alvo}): ${focaveis.length} focaveis em ordem natural`);
