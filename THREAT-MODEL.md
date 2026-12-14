# Modelo de ameaças — pdf-assina

> Nenhuma exceção registrada aqui vale como cumprimento da baseline:
> cada item abaixo é uma mitigação **aplicada e verificada**, não uma
> dispensa. O que não pode ser mitigado está em "Riscos residuais" com
> o motivo e a orientação de uso.

## Ativos

| Ativo | Onde | Sensibilidade |
| ----- | ---- | ------------- |
| Chave privada + senha do `.p12` do usuário | Em memória, só durante a requisição | **Alta** — nunca persistida, nunca logada |
| PDF enviado pelo usuário | Em memória, só durante a requisição | **Alta** — conteúdo de contrato; nunca persistido nem logado |
| PDF assinado (resposta) | Em trânsito (download) | Alta — só vai para quem fez a requisição |
| Trilha de auditoria (SQLite) | `data/` (volume Docker) | Média — só metadados (nome, SHA-256, signatário, motivo, resultado) |
| Certificado de demonstração | Gerado em memória, 1 ano, autoassinado | Baixa — sem valor jurídico, só para testes |
| Código-fonte e imagem Docker | GitHub / registry | Baixa — público por desenho |

## Ameaças e mitigações

| # | Ameaça | Mitigação (baseline) | Verificação |
| - | ------ | -------------------- | ----------- |
| T1 | Upload malicioso (executável, script) disfarçado de PDF | Magic bytes `%PDF-` conferidos antes de qualquer processamento; extensão ignorada (B11) | Teste: arquivo falso → 422 |
| T2 | Path traversal no nome do arquivo | O nome do arquivo nunca é usado como caminho; o download usa nome fixo `assinado.pdf` | Teste: `../../etc/passwd.pdf` → 200, `Content-Disposition` sem `..` |
| T3 | Caracteres de controle / campos gigantes | Zod com limites de tamanho e rejeição de caracteres de controle em todos os campos (A9) | Testes: `\u0000` e nome de 5000 chars → 400 |
| T4 | Senha/chave fraca ou errada do `.p12` | Leitura com `node-forge` em memória; erro genérico `CERTIFICADO_INVALIDO`, sem detalhe | Teste: `.p12` de texto → 400 sem vazar `forge`/`asn1`/`pkcs12` |
| T5 | Documento adulterado após a assinatura | Verificação manual: resumo SHA-256 do ByteRange + RSA PKCS#1 v1.5 sobre os atributos autenticados + certificado válido na data | Teste: 1 byte alterado → `valid: false`, check `resumo` falha |
| T6 | PDF já assinado (segunda assinatura inválida) | Rejeição 422 antes de assinar (uma assinatura por documento) | Teste: assinar o assinado → 422 |
| T7 | DoS por payload gigante | Limites por arquivo (PDF 10 MB, .p12 1 MB), corpo JSON 1 MB, timeout 30 s (A20) | Teste: PDF acima do limite → 413 |
| T8 | DoS por volume de requisições | Rate limiting por IP: 300/min global, 20/min assinar, 60/min verificar (B8) | Teste: 4ª assinatura em 1 min → 429 |
| T9 | Vazamento de detalhe interno em erro | Error handler central: erros genéricos com código + requestId; stack e caminhos só no log do servidor (A8) | Testes: 404, multipart quebrado e `.p12` inválido sem `stack`/`node_modules` |
| T10 | Logs com dado sensível | O logger nunca recebe body, campo de formulário, senha ou conteúdo de PDF (A11) | Revisão de código + grep por `request.body` no log |
| T11 | XSS / clickjacking no painel | CSP restritiva por **header** (`default-src 'self'`, `frame-ancestors 'none'`, sem `unsafe-inline`), `X-Frame-Options: DENY`, `nosniff` (A7/A39) | Teste de headers + console-check: 0 mensagens |
| T12 | Segredo commitado | Gitleaks no CI (histórico completo) + push protection no GitHub; nenhum segredo no código | CI bloqueante |
| T13 | Dependência comprometida/vulnerável | `npm audit --audit-level=high`, dependency-review em PRs, Dependabot, Trivy (fs + imagem) | CI bloqueante |
| T14 | Código vulnerável (SAST) | Semgrep (`--config auto --error`) + CodeQL (javascript-typescript) no CI, SARIF no GitHub | CI bloqueante |
| T15 | Falha silenciosa na assinatura | Defesa em profundidade: depois de assinar, o servidor verifica a própria assinatura; falha → erro genérico | Teste de integração + smoke ao vivo |
| T16 | Certificado demo com caracteres não-ASCII quebra o PKCS#12 | Assunto do cert demo só com ASCII (o forge calcula o MAC sobre o DER e o em-dash quebra a leitura) | Teste de round-trip do cert demo |
| T17 | Exposição pública sem controle de acesso | **Sem auth embutida por desenho**: documentado no README/SECURITY; o deploy correto é atrás de reverse proxy com chave de API | Documentação (ver "Riscos residuais") |

## Riscos residuais (aceitos conscientemente)

1. **Sem autenticação embutida.** Quem expõe a API na internet sem
   reverse proxy + chave de API permite que qualquer pessoa assine
   PDFs com o próprio certificado — o que por si só não vaza nada de
   terceiros, mas consome recursos do servidor. Mitigação: rate
   limiting + documentação explícita; não é defeito, é limite de
   escopo do MVP.
2. **Sem TSA/LTV.** Sem carimbo de tempo, a validade de longo prazo
   depende do certificado estar válido na data da assinatura. Para
   valor probatório de longo prazo, use um serviço com TSA.
3. **Sem validação de cadeia.** A verificação confere formato, resumo,
   assinatura criptográfica e datas — não a âncora numa raiz
   confiável. Um certificado autoassinado passa como "válido, com
   aviso". O aviso está no relatório e no painel.
4. **Assinatura invisível.** Não há carimbo visual no documento; a
   prova é criptográfica, não visual.

## Fora de escopo (não-ameaças deste projeto)

- Segurança física do servidor onde o usuário roda a API.
- Segurança do reverse proxy / chave de API do deploy (responsabilidade
  de quem implanta).
- Validade jurídica da assinatura em cada jurisdição (o projeto entrega
  PAdES básica; a adequação legal é do usuário).

## Canary token (A49)

- **Status: PLANTADA 11/12/2026.** URL: https://canarytokens.com/traffic/articles/1vj64m160ayw15syqal2dqy5y/payments.js — alerta para victorduarterabelo@gmail.com (tipo URL, nunca credencial).
- **Como foi plantada:** token do tipo URL gerado em canarytokens.org em 11/12/2026, com o memo `pdf-assina-readme`; URL colada no README (seção Segurança) e registrada aqui.
- **Gatilho de revisita:** se o alerta não chegar num teste de disparo, revisar o token no canarytokens.org.
- **NUNCA plantar canary do tipo credencial** (chave falsa): ela tripularia o A1 (Gitleaks) e enfraqueceria a detecção de segredos reais.

## Cobertura por catálogo de ameaças (A57–A64) — reescrita 14/12/2026

Superfície real: API HTTP Fastify + painel web + Docker/SQLite locais, recebendo PDF e .p12 não confiáveis por multipart. Cada linha aplicável nomeia prevenção/detecção/teste/evidência deste repo; N/A só onde a superfície não existe (nunca por improbabilidade). Cobertura declarada por catálogo/superfície, não absoluta. ASVS/KEV/SLSA: scans e pinagens citados nas linhas 3/19/21; resposta a incidente em `docs/INCIDENT-RESPONSE.md` quando presente no repo.

| # | Ameaça | Aplicável? | Prevenção / detecção / teste / evidência nomeados |
|---|---|---|---|
| 1 | Broken Access Control/IDOR | sim | sem contas: superfície local loopback, Origin/Host no hook `src/app.ts`; auditoria mascarada sem auth (linha 29) |
| 2 | Misconfiguration | sim | helmet/CSP sem inline, compose só loopback, Docker não-root com digest; evidência `src/app.ts`, `Dockerfile`, `docker-compose.yml` |
| 3 | Supply chain | sim | lockfile versionado, Dependabot, Socket/OSV e secret-scan em CI; evidência: `package-lock.json`, `.github/workflows/socket.yml` |
| 4 | Injection | sim | SQL só prepared statements em `src/db.ts`; sem shell; campos Zod em `src/schemas.ts` |
| 5 | XSS | sim | painel escapa dado interpolado (`escapar()` em `src/panel/app.js`) e CSP `script-src 'self'` |
| 6 | SSRF | N/A | sem chamada de saída no código: nenhuma URL do usuário é buscada |
| 7 | Auth quebrada | sim | sem auth por desenho local; Origin/Host anti-CSRF/rebinding (14/12) e rate-limit; expor além de loopback exige proxy com auth do operador |
| 8 | Phishing/deepfake | N/A | sem login/credencial de conta para phishar |
| 9 | Segredo vazado | sim | Gitleaks/TruffleHog bloqueantes + canário nominal plantado (URL nunca acessada aqui); evidência: `.github/workflows/secret-scan.yml`, `.gitleaks.toml` ; senha/chave .p12 nunca persistidas nem logadas (`src/routes/api.ts`) |
| 10 | Crypto fraca/JWT | sim | verificação RSA PKCS#1 v1.5, issuer DER+serial sem fallback, selfSigned criptográfico, keyUsage e warnings de cadeia em `src/crypto/pades.ts` |
| 11 | Desserialização/upload/path | sim | multipart com teto, magic bytes %PDF-, nome de download saneado em `schemas.ts:safeDownloadName` |
| 12 | XXE/zip-slip | N/A | sem parser XML nem extração zip no produto (PDF/PKCS#7 apenas) |
| 13 | Rate limit/DoS/custo | sim | rate-limit global/por rota, teto de payload, timeout, cert demo cacheado 1 h (sem RSA por POST) |
| 14 | Prompt injection | N/A | sem LLM/prompt |
| 15 | Excessive agency/MCP | N/A | sem agente/tool MCP |
| 16 | Tool poisoning/memória | N/A | sem tool/memória de agente |
| 17 | Vazamento prompt/PII LLM | N/A | sem LLM recebendo dado |
| 18 | Modelo ML malicioso | N/A | sem modelo ML/pickle |
| 19 | CI/CD poisoning | sim | workflows com permissões mínimas, actions pinadas por SHA (`actions.lock`), sem `pull_request_target`; evidência: `.github/workflows/ci.yml` |
| 20 | Conta bot roubada | sim | token de CI com escopo mínimo por job e PR para mudança; evidência: permissões por job em `.github/workflows/ci.yml` |
| 21 | KEV sem patch | sim | Dependabot + audit no CI cruzam CVE conhecida; sem match aberto no HEAD auditado; evidência: workflows de CI/socket |
| 22 | Container/K8s | sim | Dockerfile não-root, digest pinado, compose loopback; sem K8s |
| 23 | Cloud IAM/rede | N/A | auto-hospedado local, sem cloud/IAM do produto |
| 24 | IoT | N/A | sem IoT/firmware |
| 25 | Mobile | N/A | sem app mobile |
| 26 | Desktop update/binário | N/A | sem instalador desktop/auto-update (container/API) |
| 27 | Insider/offboarding | N/A | sem segregação interna; operador local |
| 28 | Físico | N/A | sem instalação física |
| 29 | Privacidade/LGPD | sim | auditoria SQLite só metadados; listagem mascara nome/arquivo/reason/location e omite detail/subject (14/12) |
| 30 | Webhook replay | N/A | sem webhook/pagamento recebido |
| 31 | Race/TOCTOU | sim | assinatura verificada internamente pós-assinatura; SQLite WAL; sem update/delete exposto na trilha |
| 32 | DNS/domain takeover | N/A | sem domínio/e-mail servido pelo produto |
| 33 | Localhost/DNS rebinding | sim | hook Origin própria/Host loopback em `src/app.ts` em todas as rotas; regressão cross-origin 14/12 |
| 34 | Extensão maliciosa | N/A | sem extensão |
| 35 | Malware chama LLM | N/A | sem runtime LLM |
| 36 | Data poisoning | N/A | sem dataset/modelo |
| 37 | Roubo de modelo | N/A | sem modelo servido |
| 38 | Backup/ransomware | N/A | volume SQLite é do operador; backup/restore drill é gap A65 declarado, sem backup embutido |
| 39 | Log forjado/ausente | sim | trilha de auditoria append-only em SQLite (`src/db.ts`) com hash do arquivo, sem conteúdo/chave |
| 40 | Licença/a11y/performance | sim | MIT; OpenAPI gerada; performance CPU-bound limitada por rate-limit/tetos; a11y do painel é gap A65 na matriz |
