# Arquitetura — pdf-assina

API mínima de assinatura de PDF auto-hospedada (PAdES básica), com
verificação própria e painel de demonstração. Um único processo Node,
sem dependência externa de runtime além do SQLite local.

## Visão geral

```
                    ┌──────────────────────────────┐
                    │  Painel web (vanilla JS)     │
                    │  /  (arquivos estáticos)     │
                    └──────────────┬───────────────┘
                                   │ fetch
                    ┌──────────────▼───────────────┐
                    │  Fastify 5 + TypeScript      │
                    │  helmet · rate-limit ·       │
                    │  multipart · swagger         │
                    └──────┬───────────────┬───────┘
                           │               │
              ┌────────────▼──────┐ ┌──────▼─────────┐
              │  crypto/pades.ts  │ │  db.ts (SQLite)│
              │  assinar/verificar│ │  trilha de     │
              │  (forge + signpdf)│ │  auditoria     │
              └───────────────────┘ └────────────────┘
```

## Decisões

### Por que Fastify + TypeScript + SQLite

- **Fastify 5**: validação de schema nativa (AJV), plugins oficiais de
  segurança (helmet, rate-limit, multipart) e performance sem custo de
  operação.
- **TypeScript estrito** (`tsconfig.json` com `noEmitOnError`): o build
  falha em erro de tipo — nada de erro de runtime por tipo errado.
- **SQLite (better-sqlite3)** para a trilha de auditoria: um arquivo
  local, sem servidor de banco para operar. A trilha é **append-only**:
  não existe endpoint de UPDATE/DELETE; o registro guarda só
  metadados (nome do arquivo, SHA-256, nome do signatário, motivo,
  resultado) — nunca conteúdo do PDF, nunca senha, nunca chave.

### Por que `pdfkit` e `@signpdf/placeholder-plain` foram REMOVIDOS

O `@signpdf/signpdf` traz o `@signpdf/placeholder-pdfkit010`, que
declara `pdfkit ~0.10.0` como peer dep — e o `npm ci` (estrito, usado
no CI) falhava com "Missing: pdfkit@0.10.0 from lock file". A primeira
tentativa foi declarar o `pdfkit` como dependência direta — mas o
`pdfkit` traz o `crypto-js` 3.3.0, com CVEs **críticas sem correção
disponível** (PBKDF2 fraco, entropia insuficiente), e o `npm audit` e
o Trivy passaram a falhar. A correção certa foi remover a raiz: o
`@signpdf/placeholder-plain` (que puxa o `placeholder-pdfkit010` →
`pdfkit` → `crypto-js`) **não é usado pelo código** — a assinatura usa
só o `pdflibAddPlaceholder` do `@signpdf/placeholder-pdf-lib`. Sem o
`placeholder-plain` na árvore, o peer dep do `pdfkit` some junto e o
`npm ci` passa sem o `pdfkit`. Lição: satisfazer peer dep instalando
o pacote pode importar vulnerabilidade sem correção — verificar a
árvore inteira antes.

### Por que `@fastify/static` 11 e `@fastify/swagger-ui` 6

O Trivy (CI) encontrou CVEs de path traversal no `@fastify/static`
8.3.0 e 9.3.0 (corrigidas a partir da 10.1.2) e de DoS no `glob`
11/13 (corrigido a partir da 14.0.6). O upgrade para static 11 +
swagger-ui 6 (que usa static 10.1.12) removeu os dois caminhos
vulneráveis — o static 10/11 nem depende mais de `glob`. O upgrade
exigiu uma correção: o `setHeaders` do static 11 recebe
`FastifyReply` (método `.header()`), não o `ServerResponse` cru
(`.setHeader()`).

### Por que a validação é Zod manual no handler

Os schemas JSON das rotas multipart existem para **documentar** o
multipart no OpenAPI. O `@fastify/multipart` entrega os arquivos como
streams, e o AJV rejeitaria o corpo parseado. Por isso as rotas
multipart usam `attachValidation: true` e validam tudo com Zod no
handler (campos, tamanhos, magic bytes). O
`fastify-type-provider-zod` foi **removido**: o `validatorCompiler`
dele quebra com schemas JSON comuns de multipart (lança
`TypeError: Cannot read properties of undefined (reading 'run')`).

### Por que não há autenticação embutida

A API foi desenhada para ser **auto-hospedada atrás de um reverse
proxy com chave de API** (ou rede interna). Embutir uma auth fraca
(token fixo no código) seria pior que documentar o limite com
honestidade: quem expõe na internet sem esse controle assume o risco
conscientemente (ver `THREAT-MODEL.md`).

## Assinatura (PAdES básica)

1. O cliente envia o PDF + o `.p12` (com senha) + os dados da
   assinatura (nome, motivo, local, contato).
2. O servidor lê o `.p12` em memória com `node-forge` (nunca persiste
   a chave nem a senha), gera o placeholder da assinatura com
   `@signpdf/placeholder-pdf-lib` (o `plainAddPlaceholder` exige tabela
   xref clássica e falha em PDFs do pdf-lib, que usam xref streams) e
   assina com `@signpdf/signpdf` + `@signpdf/signer-p12`
   (SubFilter `ETSI.CAdES.detached`, assinatura **invisível**).
3. **Depois de assinar, o servidor verifica a própria assinatura**
   (defesa em profundidade): se a verificação interna falhar, a
   resposta é erro genérico e o PDF não é entregue.
4. O PDF assinado volta como download; a assinatura é registrada na
   trilha de auditoria (só metadados).

Detalhe que custou horas: o certificado de demonstração gerado com
`node-forge` **não pode ter caracteres fora do ASCII no assunto** —
um em-dash (`—`) no CN quebra a verificação do MAC do PKCS#12 na
leitura. O assunto do cert demo é só ASCII por isso.

## Verificação (manual, sem biblioteca pronta)

O `node-forge` **não implementa** verificação de PKCS#7
(`forge.pkcs7.verify()` lança "not yet implemented") e o
`messageFromAsn1` não preenche `signers` nem `authenticatedAttributes`.
A verificação navega a árvore ASN.1 crua (`ContentInfo → SignedData →
signerInfos → SignerInfo`) e confere, nesta ordem:

1. **assinatura_presente** — existe um dicionário `/Sig` com ByteRange.
2. **byterange** — `[0, fim da 1ª faixa, início da 2ª faixa, resto]`
   bem formado e dentro do arquivo (entre as faixas ficam `<` + hex da
   assinatura + `>`).
3. **pkcs7** — o bloco PKCS#7 é lido como ASN.1.
4. **resumo** — SHA-256 dos bytes cobertos pelo ByteRange confere com
   o atributo autenticado `messageDigest`.
5. **assinatura_criptografica** — RSA PKCS#1 v1.5 sobre o DER do SET
   OF dos atributos autenticados (tag `0x31`, não o `[0]` `0xA0` do
   SignerInfo), com a chave pública do certificado.
6. **certificado_na_data** — o certificado era válido na data da
   assinatura (`signingTime`).

Detalhe: o parser do forge devolve `tagClass` em **bits crus**
(CONTEXT_SPECIFIC = `0x80`), não o enum `forge.asn1.Class` (2) —
comparar com o enum nunca casa.

**Avisos não invalidam, são explicados**: certificado autoassinado,
certificado expirado, algoritmo de resumo fraco, conteúdo após a
assinatura. `valid` só é `false` quando um check falha.

## Limites honestos (também no painel e no README)

- A imagem Docker final **não contém o npm**: ele instala as
  dependências no build e é removido — o npm embutido no Node image
  traz dependências próprias com CVEs HIGH/CRITICAL (undici, tar,
  glob...) e o app nunca o usa em runtime. Os pacotes do Alpine são
  atualizados no build (`apk upgrade`).

- Assinatura **invisível** (sem carimbo visual no documento).
- **Sem carimbo de tempo (TSA) e sem LTV**: a validade depende do
  certificado estar válido na data da assinatura.
- **Sem validação de cadeia** contra raízes confiáveis: confere-se
  formato e datas, não a âncora de confiança.
- **Uma assinatura por documento**: PDF que já tem assinatura é
  rejeitado (422).
- PDFs criptografados/protegidos por senha são rejeitados.
- O certificado de demonstração é autoassinado e **não tem valor
  jurídico**.

## Endpoints

| Método | Rota | Descrição |
| ------ | ---- | --------- |
| GET | `/health` | Saúde do serviço |
| GET | `/api/v1/openapi.json` | Especificação OpenAPI 3.1 |
| GET | `/docs` | Swagger UI |
| POST | `/api/v1/certificates/demo` | Gera certificado demo (.p12, 1 ano) |
| GET | `/api/v1/sample.pdf` | Baixa o PDF de exemplo |
| POST | `/api/v1/sign` | Assina um PDF com o .p12 do usuário |
| POST | `/api/v1/sign/demo` | Assina o PDF de exemplo com o cert demo |
| POST | `/api/v1/verify` | Verifica a assinatura de um PDF |
| GET | `/api/v1/signatures?limit&offset` | Trilha de auditoria (só metadados) |
| GET | `/` | Painel de demonstração |

## Limites operacionais (padrões)

- PDF até 10 MB, `.p12` até 1 MB, corpo JSON até 1 MB.
- Timeout de 30 s por requisição.
- Rate limiting por IP: 300 req/min global, 20 assinaturas/min,
  60 verificações/min (429 com `LIMITE_EXCEDIDO`).

## Testes

24 testes (Vitest), HTTP real com `fetch` contra o servidor ouvindo
em porta efêmera — o `app.inject` corrompe corpos binários de PDF
(o light-my-request serializa o payload como UTF-8). Cobertura:
assinatura, verificação, documento adulterado, entradas hostis
(caracteres de controle, path traversal, arquivo falso, senha errada,
payload gigante, rate limit, 404 genérico, headers de segurança).

O console do painel é verificado de verdade no Chrome do ambiente,
pilotado via CDP com o WebSocket nativo do Node 24
(`scripts/console-check.mjs`, regra 24 / A39): **0 mensagens**.

## Estrutura

```
src/
  config.ts            # env validado com Zod (fail-closed)
  errors.ts            # AppError — erros genéricos, sem detalhe interno
  db.ts                # AuditStore (SQLite append-only)
  schemas.ts           # Zod: campos, arquivos, query
  crypto/
    cert.ts            # certificado demo + leitura de .p12
    pades.ts           # assinar + verificar (ASN.1 manual)
  services/
    signatures.ts      # PDF de exemplo, hash, registro de auditoria
  routes/api.ts        # rotas + error handler
  app.ts               # Fastify: helmet, rate-limit, multipart, swagger
  server.ts            # boot fail-closed
  panel/               # painel de demonstração (vanilla JS, sem deps)
tests/                 # sign, verify, adversarial (HTTP real)
scripts/
  generate-openapi.ts  # gera openapi.json a partir do app
  console-check.mjs    # CDP + Chrome: console do painel tem que ser 0
```
