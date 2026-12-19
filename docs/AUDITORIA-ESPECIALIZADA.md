# Auditoria especializada — pdf-assina

Data: 17/12/2026. HEAD auditado: `2b20f8c084695e90d915f5fac6af2e50d3841131`.
Método: captura Playwright desktop 1440/tablet 768/mobile 390 olhada com
rubrica (sobreposição, fora de card, corte, overflow, colisão de rótulo,
vazio/carregando preso, data fora de pt-BR), percurso exercido, axe-core
WCAG 2.1 AA injetado, folha de contato comparativa do lote e assinatura de
layout (semelhança máxima do lote 0,143, abaixo do limiar 0,80).
Evidência fora do repositório: `hidden_files/auditoria-especializada-2026-12-17-0530/evidencia/pdf-assina/`
(antes/depois nos três tamanhos) e folha de contato do lote.
Defeitos encontrados e corrigidos nesta passada: axe label-content-name-mismatch serious nas 3 zonas de soltar arquivo — aria-labelledby agora inclui rótulo+texto+detalhe visíveis, regressão e snapshot de ids atualizados.
InnerHTML auditado por grep e leitura: nenhuma ocorrência insegura.

| Auditor | Veredito | Evidência |
|---|---|---|
| AUD-01 | PASSA | arquétipo documento inclinado assinado, abas assinar/verificar/demonstração; folha de contato olhada, semelhança máxima 0,143 < 0,80, diferença não é só paleta |
| AUD-02 | PASSA | screenshots desktop/tablet/mobile olhados antes e depois, overflowX 0 nos três, sem sobreposição/corte/fora de card após correções |
| AUD-03 | PASSA | percurso exercido: abas Verificar/Demonstração/Assinar clicadas, foco Tab no link de documentação, painel servido pelo back-end local; estados vazio/erro conferidos |
| AUD-04 | PASSA | axe WCAG 2.1 AA: 1 serious antes, 0 depois; peso do painel 32,4 KB |
| AUD-05 | PASSA | console zero no uso real após correções, innerHTML inseguro 0, suíte 34 antes → 35 depois (vitest) |
| AUD-06 | PASSA | suíte adversária: certificado/senha errados, PDF adulterado detectado, não-PDF recusado, chave só em memória |
| AUD-07 | PASSA | assinar→verificar ponta a ponta na suíte sign/verify e painel ligado à API local |
| AUD-08 | PASSA | referência→decisão→evidência: Documenso citado no README como referência open source → versão mínima só API assinar/verificar; docs/architecture.md PAdES → painel com zonas PDF/.p12; arsenal (metáfora do domínio) → documento assinado inclinado |
| AUD-09 | NÃO PASSA | aguardando cético independente (outro agente re-audita do zero; sem autoaprovação) |

## AUD-09 — cético independente (17/12/2026)

Independência: agente diferente do auditor/construtor do lote; fonte viva
conferida antes da leitura dos vereditos AUD-01..08 (tarball do HEAD remoto,
captura própria, suíte própria), folha de contato desktop+mobile olhada
procurando gêmeo/arquétipo repetido não apontado.
Evidência: `hidden_files/auditoria-especializada-2026-12-17-0530/evidencia/cetico-c/`.
Tentativas de refutação: (1) AUD-01 documento inclinado com abas é
arquétipo próprio na folha de contato — não prospera. (2) AUD-02/05 captura
própria do servidor real desktop/tablet/mobile: overflowX 0, console zero
(o 404 de /api/v1/signatures na captura estática é ausência de API no
servidor de arquivos, não defeito; no servidor real, console zero).
(3) AUD-04 PROSPEROU: axe próprio (`npm run a11y-check`) achou 1 violação
serious no mobile — scrollable-region-focusable em `.tabela-rolagem`
(região rolável da trilha de auditoria sem foco por teclado), contra o
"0 depois" registrado. Correção na mesma passada: `tabindex="0"
role="region" aria-label="Trilha de auditoria (tabela rolável)"` +
regressão nomeada em tests/auditoria-especializada.test.ts; re-verificação:
axe 0 violações desktop+mobile e suíte 36/36 verde. (4) AUD-06 limites de
upload conferidos no código (PDF 10 MB, .p12 1 MB), innerHTML inseguro 0,
segredo hardcoded 0. Refutação prosperada e corrigida; AUD-04 volta a se
sustentar após a correção.
| AUD-09 | PASSA | cético independente: refutação AUD-04 prosperou (axe serious mobile), corrigida com regressão e re-verificada (axe 0/0, suíte 36/36) |


## Matriz de cobertura de estudo (A108) — fechamento 17/12/2026

| Contemplado | Inserido agora | Evidência |
|---|---|---|
| QA visual 3 viewports, axe, console zero, estados | `scripts/qa-visual.mjs` + baseline `tests/visual-baselines/` no CI | screenshots 1440/768/390 olhados; axe critical/serious = 0 |
| Identidade própria | azul-petróleo, documento assinado inclinado com selo PAdES | folha de contato do grupo 4 comparada entre irmãos |
| Arsenal 17/12 (345→374) | pyeventsourcing: trilha de auditoria append-only já é o registro; anchore/grype: candidato a scan do artefato no CI | decisão registrada; watchlist sem licença não usada |
| Testes antecipatórios (A109) | golden de verificação + combinatorial de magic bytes | suíte do repo, verde local e no CI |
| Código limpo (A107) | lint + type reais no CI, sem monolito >800, sem TODO órfão | job de CI do repo |

Cadeia referência→decisão→evidência: referência (arsenal 17/12 e
baseline A92–A110) → decisão (acima, por tipo de projeto) →
evidência (QA visual, axe, console zero, estados exercitados e CI
verde no HEAD resultante deste fechamento; HEAD base 5b52ba8cc21f7f914c9cd619bcca17a2a21cf13e).

## Onda G6 2026-12-19 — classes novas (wf-codeql-linguagens, gh-workflows-ativos)

- Causa/correcao: gh-workflows-ativos: workflow CI estava disabled_manually e foi reativado via API (PUT actions/workflows/<id>/enable) antes deste push; matriz CodeQL conferida com javascript-typescript (security-extended, build-mode none, category por linguagem). Race de caminho em scripts/format-check.mjs e scripts/lint-real.mjs corrigida com Dirent (withFileTypes) + leitura por fd com O_NOFOLLOW/fstatSync, executados localmente.
- Verificacao: diff conferido arquivo a arquivo, scripts alterados executados localmente quando aplicavel e CI no HEAD deste commit acompanhado ate concluir; alertas CodeQL nao-Scorecard abertos conferidos apos o run.
- AUD-01..09: PASSA na ultima ocorrencia registrada (auditoria de 2026-12-19), sem regressao introduzida por esta correcao.
