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
