# pdf-assina

**API mínima de assinatura de PDF auto-hospedada — PAdES básica, verificação de assinatura e painel de demonstração. Sem conta, sem nuvem, sem custo.**

## Captura de tela

![Captura de tela da interface do projeto](tests/visual-baselines/desktop.png)

## A dor

Assinar um PDF hoje exige uma ferramenta paga (DocuSign, Adobe Sign)
ou um processo manual: imprimir, assinar à mão, escanear e devolver.
Para um pequeno negócio que assina contratos toda semana, cada
assinatura paga é um custo recorrente — e o processo manual leva dias.

O **pdf-assina** resolve isso com uma API auto-hospedada: você envia o
PDF e o seu certificado digital (`.p12`), e recebe o PDF assinado
(PAdES) de volta. A verificação é feita na hora, e tudo fica
registrado numa trilha de auditoria local. Sem conta, sem mensalidade,
sem o documento sair do seu servidor.

> **Referência de mercado:** [Documenso](https://documenso.com) é a
> referência de assinatura eletrônica open source — o pdf-assina é a
> versão mínima e focada: só a API de assinar e verificar, para quem
> quer o controle total sem a complexidade de uma plataforma completa.

## Como usar

### Docker (recomendado)

```bash
docker compose up --build
# painel em http://127.0.0.1:3000 — Docs em /docs
```

### Node local

```bash
npm ci
npm run build
npm start
# ou, em desenvolvimento: npm run dev
```

Requer **Node ≥ 24.24.0**. Nenhuma outra dependência de runtime: o
banco é SQLite local (arquivo em `data/` por padrão).

### Demonstração rápida (sem certificado próprio)

1. Abra o painel em `http://127.0.0.1:3000`.
2. Aba **Demonstração** → clique em **Assinar o PDF de exemplo**.
   O servidor gera um PDF de exemplo e um certificado de demonstração
   autoassinado (1 ano, só para testes) e devolve o PDF assinado.
3. Aba **Verificar** → envie o PDF assinado e veja o relatório:
   resumo SHA-256, assinatura criptográfica, certificado e avisos.

### Assinar com o seu certificado

```bash
curl -X POST http://127.0.0.1:3000/api/v1/sign \
  -F "pdf=@contrato.pdf" \
  -F "p12=@meu-certificado.p12" \
  -F "name=Maria Silva" \
  -F "reason=Assinatura do contrato 123" \
  -F "location=Sao Paulo, BR" \
  -F "passphrase=sua-senha-do-p12" \
  -o contrato-assinado.pdf
```

### Verificar um PDF assinado

```bash
curl -X POST http://127.0.0.1:3000/api/v1/verify \
  -F "pdf=@contrato-assinado.pdf"
```

Resposta (exemplo resumido):

```json
{
  "valid": true,
  "hasSignature": true,
  "digestAlgorithm": "SHA-256",
  "signingTime": "2026-12-09T05:34:52.000Z",
  "certificate": {
    "subject": "CN=Maria Silva",
    "selfSigned": false,
    "validFrom": "2026-01-01T00:00:00.000Z",
    "validTo": "2027-01-01T00:00:00.000Z"
  },
  "checks": [
    { "name": "resumo", "passed": true, "detail": "Resumo SHA-256 dos bytes assinados confere com o messageDigest." },
    { "name": "assinatura_criptografica", "passed": true, "detail": "Assinatura criptográfica válida para a chave pública do certificado." }
  ],
  "warnings": []
}
```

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

A especificação completa está em [`openapi.json`](openapi.json) e em
`/docs` com o servidor no ar.

## Configuração

Tudo tem padrão seguro; variável de ambiente só ajusta o operacional:

| Variável | Padrão | Descrição |
| -------- | ------ | --------- |
| `HOST` | `127.0.0.1` | Interface de escuta |
| `PORT` | `3000` | Porta |
| `DATA_DIR` | `data` | Diretório do SQLite |
| `MAX_PDF_BYTES` | `10485760` (10 MB) | Tamanho máximo do PDF |
| `MAX_P12_BYTES` | `1048576` (1 MB) | Tamanho máximo do .p12 |
| `REQUEST_TIMEOUT_MS` | `30000` | Timeout por requisição |
| `RATE_LIMIT_SIGN_PER_MIN` | `20` | Assinaturas/min por IP |
| `RATE_LIMIT_VERIFY_PER_MIN` | `60` | Verificações/min por IP |
| `RATE_LIMIT_GLOBAL_PER_MIN` | `300` | Requisições/min por IP |

Configuração inválida derruba o boot (fail-closed) em vez de subir
com padrão inseguro.

## Stack

- **Node ≥ 24.24.0** + **TypeScript** (estrito) + **Fastify 5**
- **SQLite** (better-sqlite3) — trilha de auditoria append-only
- **Zod 4** — validação de entrada
- **node-forge + @signpdf** — PAdES (PKCS#7/CAdES detached)
- **pdf-lib** — geração do PDF de exemplo e do placeholder
- **Vitest 4** — testes HTTP reais
- **Docker Compose** — subir com um comando

## Testes

```bash
npm test            # 24 testes (HTTP real, porta efêmera)
npm run lint        # ESLint
npm run typecheck   # tsc --noEmit
npm run console-check  # CDP + Chrome do ambiente: console do painel tem que ser 0
```

Os testes usam HTTP real com `fetch` (o `app.inject` corrompe corpos
binários de PDF). Cobertura: assinatura, verificação, documento
adulterado depois da assinatura, e entradas hostis (caracteres de
controle, path traversal no nome do arquivo, arquivo falso, senha
errada do .p12, payload gigante, rate limit, 404 genérico, headers
de segurança).

## Segurança

- **Validação com Zod** de todos os campos; PDF conferido por
  **magic bytes** (`%PDF-`), não por extensão.
- **Limites por arquivo** (PDF 10 MB, .p12 1 MB), **timeout de 30 s**,
  **rate limiting por IP** (429 com `LIMITE_EXCEDIDO`).
- **Erros genéricos** (código + requestId): nunca vaza stack trace,
  caminho de arquivo ou detalhe interno.
- **Logs sem dado sensível**: nunca logam senha, chave privada ou
  conteúdo de PDF.
- **CSP restritiva por header** (`default-src 'self'`,
  `frame-ancestors 'none'`, sem `unsafe-inline`) + helmet
  (`X-Frame-Options: DENY`, `nosniff`).
- **Trilha de auditoria append-only** com só metadados (nome do
  arquivo, SHA-256, signatário, motivo, resultado) — o banco nunca
  guarda senha, chave ou conteúdo de documento.
- **Assinar e verificar internamente**: depois de assinar, o servidor
  verifica a própria assinatura antes de entregar o PDF.
- **Sem autenticação embutida**: a API foi desenhada para rodar atrás
  de um reverse proxy com chave de API (ou em rede interna). **Nunca
  exponha a porta 3000 direto na internet sem esse controle.**
- CI bloqueante: build + testes, `npm audit --audit-level=high`,
  Gitleaks (histórico completo), Semgrep, CodeQL, Trivy (filesystem
  + imagem Docker), dependency-review e Scorecard — actions fixadas
  por SHA, permissões mínimas. Dependabot ativo.

Detalhes no [`THREAT-MODEL.md`](THREAT-MODEL.md) e no
[`SECURITY.md`](SECURITY.md).
- **Canary token (A49):** tripwire de detecção — https://canarytokens.com/traffic/articles/1vj64m160ayw15syqal2dqy5y/payments.js — se alguém acessar essa URL, um alerta vai para o e-mail de monitoramento do mantenedor.
## Limites honestos

- Assinatura **invisível** (sem carimbo visual no documento).
- **Sem carimbo de tempo (TSA) e sem LTV**: a validade depende do
  certificado estar válido na data da assinatura.
- **Sem validação de cadeia** contra raízes confiáveis: confere-se
  formato e datas, não a âncora de confiança.
- **Uma assinatura por documento**: PDF que já tem assinatura é
  rejeitado (422).
- PDFs criptografados/protegidos por senha são rejeitados.
- O certificado de demonstração é autoassinado e **não tem valor
  jurídico** — serve só para testar o fluxo.

## Arquitetura

Ver [`docs/architecture.md`](docs/architecture.md): decisões, o
algoritmo de verificação manual (o node-forge não implementa
verificação de PKCS#7), e os detalhes que custaram horas (placeholder
em PDF com xref stream, MAC do PKCS#12 com caracteres não-ASCII,
`tagClass` em bits crus no parser ASN.1).

## Fontes

- [Documenso](https://github.com/documenso/documenso) — referência de
  assinatura eletrônica open source (benchmark do projeto).
- [PAdES / ETSI EN 319 142](https://www.etsi.org/standards) — perfil
  de assinatura PDF (CAdES detached).
- [RFC 5652 — CMS](https://datatracker.ietf.org/doc/html/rfc5652) —
  estrutura do PKCS#7 verificado manualmente.
- [@signpdf](https://github.com/vbuch/node-signpdf) — assinatura PAdES
  em Node.js (pacotes `@signpdf/*` v4).
- [node-forge](https://github.com/digitalbazaar/forge) — PKCS#12 e
  ASN.1 em JavaScript.

## Licença

MIT — ver [`LICENSE`](LICENSE).

## Próximos passos / Roadmap

- Carimbo de tempo de autoridade (LTV) e validação de cadeia ICP-Brasil.
- Assinatura visível (aparência na página) e múltiplas assinaturas.
- Autenticação opcional por chave de API para exposição além do loopback.


Matriz de camadas de testes (baseline A65): [docs/MATRIZ-TESTES.md](docs/MATRIZ-TESTES.md).
