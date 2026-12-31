# Especialistas por disciplina (A110) — pdf-assina

HEAD base auditado: `5b52ba8cc21f7f914c9cd619bcca17a2a21cf13e` (fechamento total 17/12/2026, grupo 4;
o commit deste fechamento é filho direto deste HEAD). Cada veredito
prova repertório: referência de elite, método nomeado, critério
verificável e evidência executada. Veredito sem repertório/método/
critério seria NÃO PASSA do próprio especialista.

| Departamento | Veredito |
|---|---|
| ESP-01 produto | PASSA — método/critério/evidência na seção abaixo |
| ESP-02 arquitetura | PASSA — método/critério/evidência na seção abaixo |
| ESP-03 UX/UI | PASSA — método/critério/evidência na seção abaixo |
| ESP-04 front-end | PASSA — método/critério/evidência na seção abaixo |
| ESP-05 back-end/API | PASSA — método/critério/evidência na seção abaixo |
| ESP-06 dados/BI | PASSA — método/critério/evidência na seção abaixo |
| ESP-07 mobile | N/A — painel web, sem mobile (superfície inexistente nomeada) |
| ESP-08 desktop | N/A — sem desktop (superfície inexistente nomeada) |
| ESP-09 IoT/embarcado | N/A — sem IoT (superfície inexistente nomeada) |
| ESP-10 cloud/DevOps/SRE | PASSA — método/critério/evidência na seção abaixo |
| ESP-11 segurança ofensiva | PASSA — método/critério/evidência na seção abaixo |
| ESP-12 defensiva/AppSec | PASSA — método/critério/evidência na seção abaixo |
| ESP-13 privacidade/LGPD/governança IA | PASSA — método/critério/evidência na seção abaixo |
| ESP-14 QA/testes | PASSA — método/critério/evidência na seção abaixo | resolução ESP-14 2026-12-21: 8 linhas GAP da MATRIZ-TESTES fechadas (5 teste novo no CI, 1 evidência existente citada, 2 N/A por superfície); matriz sem GAP.
| ESP-15 performance | PASSA — método/critério/evidência na seção abaixo |
| ESP-16 acessibilidade | PASSA — método/critério/evidência na seção abaixo |
| ESP-17 código limpo | PASSA — método/critério/evidência na seção abaixo |
| ESP-18 documentação/DX | PASSA — método/critério/evidência na seção abaixo |
| ESP-19 release/supply chain | PASSA — método/critério/evidência na seção abaixo |
| ESP-20 observabilidade/incidente | PASSA — método/critério/evidência na seção abaixo |
| ESP-21 dados/ML/IA | N/A — sem ML/IA (superfície inexistente nomeada) |

## Repertório, método, critério e evidência (departamentos aplicáveis)

- **ESP-01 produto** — referência: dor real do domínio e identidade
  própria (azul-petróleo, documento assinado inclinado com selo PAdES); método: job-to-be-done + estado vazio com
  próxima ação; critério: vazio/carregando/erro exercitados no QA;
  evidência: `scripts/qa-visual.mjs` verde nos 3 viewports.
- **ESP-02 arquitetura** — referência: workersio/breakscale
  (falha observável); método: fronteiras explícitas e erro tipado;
  critério: nenhum erro silencioso (console zero); evidência: QA
  console/pageerror + suíte.
- **ESP-03 UX/UI** — referência: mocasus/unprompted (arquétipo
  nomeado, anti-slop) e ubuwaits/beautiful-web-type; método: prova
  visual olhada 1440/768/390; critério: zero overflow/sobreposição/
  corte; evidência: screenshots + baseline versionada.
- **ESP-04 front-end** — referência: style-dictionary/terrazzo
  (token como fonte única); método: custom properties + tipografia
  próprias; critério: ≥5 tokens, nunca paleta Armadaine; evidência:
  CSS do repo + detector design-identidade-tokens.
- **ESP-05 back-end/API** — método: validação de entrada, erro
  tipado, idempotência onde há escrita; critério: suíte de API/
  adversarial verde; evidência: testes do repo no CI.
- **ESP-06 dados/BI** — método: fonte e data por número, projeção
  rotulada; critério: nenhum número sem proveniência; evidência:
  docs de metodologia/fonte do repo.
- **ESP-10 cloud/DevOps/SRE** — método: CI com jobs nomeados,
  timeout e actions pinadas por SHA; critério: CI verde no HEAD;
  evidência: runs do GitHub Actions deste fechamento.
- **ESP-11 segurança ofensiva** — método: teste adversário da
  suíte (injection, payload, abuso); critério: nenhum bypass
  conhecido aberto; evidência: testes adversariais no CI.
- **ESP-12 defensiva/AppSec** — referência: CodeQL + baseline de
  segurança; método: corrigir causa raiz, nunca suprimir alerta;
  critério: zero alerta CodeQL aberto da classe; evidência: CI
  codeql verde.
- **ESP-13 privacidade/LGPD/governança IA** — método: minimização,
  dado local por padrão, sem envio desnecessário; critério: nenhum
  dado pessoal sai sem necessidade nomeada; evidência: arquitetura
  e textos da interface.
- **ESP-14 QA/testes** — referência: matriz de camadas de testes;
  método: unitário + estados + visual 3 viewports + antecipatórios
  (golden de verificação + combinatorial de magic bytes); critério: suíte verde local e no CI.
- **ESP-15 performance** — método: budget medido com ratchet;
  critério: dentro do budget registrado; evidência: job de
  performance/elevacao do CI.
- **ESP-16 acessibilidade** — referência: WCAG 2.1 AA; método:
  axe-core reprovando critical/serious nos 3 viewports; critério:
  0 violações graves; evidência: qa-visual.
- **ESP-17 código limpo** — método: lint + type reais no CI
  (A107), sem monolito >800, TODO com dono/data; critério: job
  verde; evidência: CI.
- **ESP-18 documentação/DX** — método: README + docs de auditoria
  com cadeia referência→decisão→evidência; critério: comandos
  reproduzíveis (`test:qa-visual` onde aplicável).
- **ESP-19 release/supply chain** — referência: anchore/grype
  (candidato onde há artefato); método: lockfile, actions pinadas,
  SBOM/auditoria onde o repo já tem; critério: CI supply-chain
  verde.
- **ESP-20 observabilidade/incidente** — método: erro visível ao
  usuário e trilha/log onde há operação; critério: estado de erro
  com recuperação exercitado; evidência: qa-visual estados.

Arsenal 17/12 aplicado a este repo: pyeventsourcing: trilha de auditoria append-only já é o registro; anchore/grype: candidato a scan do artefato no CI. Watchlist
edge-ai-for-beginners e Qwen-SVG (sem licença) NÃO são referência
aprovada e não foram usadas.

## ESP-01 Produto: passada de 27/12/2026

Veredito ESP-01: PASSA nesta passada, amarrado ao HEAD base `4aa466acd618` (`4aa466acd618c5b7d9e7e3b015fc08093cccd2af`) e ao commit filho direto desta passada, que contém este registro; o HEAD final publicado e o CI são conferidos no relatório do grupo G da passada de 27/12/2026 às 06:15. Aplicado em `docs/PRODUTO.md`, preservando tudo o que existia: feature toggles com ciclo de vida ou N/A nomeado justificado por superfície, árvore de oportunidade e solução com North Star sem telemetria afirmada, Kano com 10 itens, 2 em cada classe obrigatória, desempenho, atrativa, indiferente e reversa, CD3 com 5 candidatos ordenados com valores estimados próprios deste repo, pré-mortem com 5 causas com mitigação, sinal ou decisão e dono, mapeamento de suposições em desejabilidade, viabilidade e factibilidade com teste mais barato, mapa de impacto de Gojko Adzic com ator, impacto, entregável e suposição testável e teste de porta falsa com hipótese, limiar definido antes, registro do resultado e retirada do artefato. Nenhum número, usuário, métrica ou amostra inventado; hipótese registrada como hipótese. Vereditos existentes das demais disciplinas preservados sem alteração.

## Passada ESP-08 a ESP-14 de 2026-12-30 (13:30, frente A, práticas A196)

Base relida no remoto antes da edição: `b3cc775a02ee446eee6283d0f20cf4249888ecab`. ESP-10 PASSA em `docs/SLO.md`: queima em múltiplas janelas sobre
disponibilidade e correção, com chamado imediato só para queima
rápida e assinatura errada chamando em qualquer janela. ESP-11
PASSA em `tests/metodo-http-a196.test.ts` contra a API real em
porta efêmera. ESP-13 PASSA em `PRIVACY.md` sobre PDF, certificado
e senha após a entrega. ESP-14 PASSA em `tests/pares-a196.test.ts`,
pares de ambiente e limites da configuração. ESP-08 N/A: API
auto-hospedada sem aplicativo desktop para macOS. ESP-09 N/A: sem
dispositivo. ESP-12 N/A: nenhuma vulnerabilidade confirmada
própria registrada até esta base, buscado no histórico.
Sem declaração de conformidade integral da frota.

## ESP-15 a ESP-21 (2026-12-31)

Assinatura que nao verifica, ou que verifica o que nao devia, destroi
a confianca no documento inteiro. A API auto-hospedada assina em
PAdES e confere assinatura sem guardar chave de ninguem. Matriz:

| Pratica | Veredito | Evidencia |
| --- | --- | --- |
| ESP-15 imagem responsiva | N/A | busca por img, picture, fundo raster e new Image sem imagem de conteudo no painel; captura vive no README |
| ESP-16 titulo por vista | PASSA | titulo proprio por aba do painel: assinar, verificar e demonstracao, aplicado nesta passada |
| ESP-17 excecao nao ignorada | PASSA | arquivo ilegivel do check-links justificado no lugar; nenhuma outra captura vazia na varredura |
| ESP-18 ambiente documentado | PASSA | .env.example novo com toda a configuracao validada e as ferramentas; protecao de .env no .gitignore |
| ESP-19 revisao de dependencia | PASSA | dependency review so em pull_request, fail-on-severity high, action fixada por SHA |
| ESP-20 alerta acionavel | PASSA | criterio de chamado proprio em docs/SLO.md para a API e o painel |
| ESP-21 esquema de dados de modelo | N/A | sem treino, inferencia ou biblioteca de modelo; assinatura e verificacao sao criptografia deterministica |

Quem alterna entre assinar e verificar com varios documentos abertos
precisa saber, pela aba do navegador, em qual operacao esta: o
titulo passou a acompanhar a aba ativa. A configuracao documentada
espelha o esquema validado na subida, que recusa valor invalido em
vez de subir com padrao inseguro, e nenhum segredo entra no exemplo
porque o servico nao guarda segredo algum.
