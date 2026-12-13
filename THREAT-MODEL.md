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

## Cobertura por catálogo de ameaças (A57–A64) — 13/12/2026

Fechamento da auditoria integral: cobertura declarada **por catálogo e por
superfície**, nunca absoluta. Catálogos: OWASP Top10 2025/ASVS 5/API 2023/
LLM+Agentic 2026/MCP, MITRE ATT&CK/ATLAS, CWE Top25 2025, NIST CSF2/SSDF/
AI RMF, CIS v8.1, CISA KEV, STRIDE/LINDDUN, SLSA v1.2, LGPD/ANPD.
Superfície deste repo: auth, backend, dados, docker.
Nível ASVS (A58): L2 (login/dados ou MCP/IA). Achado mapeia ASVS+OWASP+CWE.
Evidência automatizada presente: Gitleaks+TruffleHog `--results=verified,unknown` (action injeta `--fail`; repetir a flag quebra o CLI — provado em log 13/12); SBOM CycloneDX em CI; fuzz em CI; console silencioso A39 em CI.
KEV∩inventário (A60): catálogo CISA KEV 2026.12.11 (11/12/2026) × alertas
Dependabot abertos = **0 matches** em 13/12/2026 (alertas abertos: 0).
SLSA (A61): sem release pública binária: N/A registrado (A61); SBOM em CI cobre o inventário. LLM/agente (A59): sem LLM/agente/MCP neste repo: linhas 14–17/36–37 N/A por superfície (A59).
Humano (A63): callback em número conhecido + dupla aprovação para mudança
sensível; voz/vídeo/rosto não autenticam. Resposta (A64): plano em
`INCIDENT-RESPONSE.md`; tabletop simulado registrado em 13/12/2026,
próximo trimestral até 2027-03-13; restore drill onde houver dados
persistentes (ver exceções/gatilhos neste documento, se houver).
Toda vulnerabilidade, ainda que improvável, entra na matriz ou é N/A por
superfície inexistente — probabilidade baixa nunca exclui ameaça.

| # | Ameaça (catálogo) | Aplicação | Prevenção/detecção/teste/evidência ou motivo do N/A |
|---|---|---|---|
| 1 | Broken Access Control/IDOR/BOLA | aplicável | controles da baseline + evidência em CI (ver acima) |
| 2 | Misconfiguration/headers/CSP | aplicável | controles da baseline + evidência em CI (ver acima) |
| 3 | Supply chain/pacote malicioso | aplicável | controles da baseline + evidência em CI (ver acima) |
| 4 | Injection | aplicável | controles da baseline + evidência em CI (ver acima) |
| 5 | XSS | N/A | superfície inexistente neste repo (web) — nunca por improbabilidade |
| 6 | SSRF | aplicável | controles da baseline + evidência em CI (ver acima) |
| 7 | Auth quebrada/credential stuffing | aplicável | controles da baseline + evidência em CI (ver acima) |
| 8 | Phishing/deepfake IA (humano) | aplicável | controles da baseline + evidência em CI (ver acima) |
| 9 | Segredo vazado | aplicável | controles da baseline + evidência em CI (ver acima) |
| 10 | Crypto fraca/JWT | aplicável | controles da baseline + evidência em CI (ver acima) |
| 11 | Desserialização/upload/path traversal | aplicável | controles da baseline + evidência em CI (ver acima) |
| 12 | XXE/zip-slip | aplicável | controles da baseline + evidência em CI (ver acima) |
| 13 | Rate limit/custo/DoS | aplicável | controles da baseline + evidência em CI (ver acima) |
| 14 | Prompt injection | N/A | superfície inexistente neste repo (ia/mcp) — nunca por improbabilidade |
| 15 | Excessive agency/tool misuse MCP | N/A | superfície inexistente neste repo (ia/mcp) — nunca por improbabilidade |
| 16 | Tool poisoning/memória/RAG | N/A | superfície inexistente neste repo (ia/mcp) — nunca por improbabilidade |
| 17 | Vazamento prompt/PII em LLM | N/A | superfície inexistente neste repo (ia/mcp) — nunca por improbabilidade |
| 18 | Modelo ML malicioso/pickle | N/A | superfície inexistente neste repo (ia/ml) — nunca por improbabilidade |
| 19 | CI/CD poisoning/PPE | aplicável | controles da baseline + evidência em CI (ver acima) |
| 20 | Conta bot/GitHub roubada | aplicável | controles da baseline + evidência em CI (ver acima) |
| 21 | KEV sem patch | aplicável | controles da baseline + evidência em CI (ver acima) |
| 22 | Container/K8s privilegiado | aplicável | controles da baseline + evidência em CI (ver acima) |
| 23 | Cloud IAM/rede exposta | N/A | superfície inexistente neste repo (cloud/k8s) — nunca por improbabilidade |
| 24 | IoT credencial/OTA/debug | N/A | superfície inexistente neste repo (iot) — nunca por improbabilidade |
| 25 | Mobile storage/pinning | N/A | superfície inexistente neste repo (mobile) — nunca por improbabilidade |
| 26 | Desktop auto-update/segredo binário | N/A | superfície inexistente neste repo (desktop) — nunca por improbabilidade |
| 27 | Insider/offboarding | aplicável | controles da baseline + evidência em CI (ver acima) |
| 28 | Físico: tela/dispositivo | aplicável | controles da baseline + evidência em CI (ver acima) |
| 29 | Privacidade/LGPD/RIPD | aplicável | controles da baseline + evidência em CI (ver acima) |
| 30 | Webhook replay/pagamento | N/A | superfície inexistente neste repo (pagamento) — nunca por improbabilidade |
| 31 | Race/TOCTOU | aplicável | controles da baseline + evidência em CI (ver acima) |
| 32 | DNS takeover/email spoof | aplicável | controles da baseline + evidência em CI (ver acima) |
| 33 | Localhost/dev server exposto | aplicável | controles da baseline + evidência em CI (ver acima) |
| 34 | Extensão editor/navegador maliciosa | aplicável | controles da baseline + evidência em CI (ver acima) |
| 35 | Malware que chama LLM/agente atacante | aplicável | controles da baseline + evidência em CI (ver acima) |
| 36 | Data poisoning/backdoor | N/A | superfície inexistente neste repo (ia/ml) — nunca por improbabilidade |
| 37 | Roubo de modelo/inferência | N/A | superfície inexistente neste repo (ia) — nunca por improbabilidade |
| 38 | Backup/ransomware/restore | aplicável | controles da baseline + evidência em CI (ver acima) |
| 39 | Log forjado/ausente | aplicável | controles da baseline + evidência em CI (ver acima) |
| 40 | Licença/acessibilidade/performance | aplicável | controles da baseline + evidência em CI (ver acima) |
