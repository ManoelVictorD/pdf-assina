# Política de segurança — pdf-assina

## Reportar uma vulnerabilidade

**Não abra issue pública** para vulnerabilidade de segurança.

Abra um [**Security Advisory privado**](https://github.com/ManoelVictorD/pdf-assina/security/advisories/new)
na aba **Security** deste repositório (GitHub → Security → Advisories
→ New draft security advisory), com:

- o que você encontrou e onde (endpoint, arquivo, versão);
- como reproduzir (passo a passo, sem dados reais de ninguém);
- o impacto que você estima.

Você recebe uma confirmação em até **5 dias úteis** e uma primeira
avaliação em até **15 dias úteis**. Correções de severidade alta ou
crítica saem com prioridade e o advisory é publicado junto com a
correção (com crédito, se você quiser).

## Versões suportadas

| Versão | Suporte |
| ------ | ------- |
| `main` (última) | ✅ Correções de segurança |
| tags anteriores | ❌ Atualize para a última |

## Escopo

Este projeto é uma **API auto-hospedada sem autenticação embutida**,
desenhada para rodar atrás de um reverse proxy com chave de API (ou
em rede interna). Expor a porta 3000 direto na internet sem esse
controle **não é um uso suportado** — é um erro de implantação, não
uma vulnerabilidade do projeto (ver `THREAT-MODEL.md`).

## O que o projeto garante

- Nenhum segredo no código (verificado por Gitleaks no CI, histórico
  completo).
- Dependências auditadas (`npm audit --audit-level=high`,
  dependency-review, Dependabot) e imagem Docker escaneada (Trivy).
- SAST bloqueante no CI (Semgrep + CodeQL).
- Erros genéricos e logs sem dado sensível; trilha de auditoria com
  só metadados.
- Limites honestos documentados no README (assinatura invisível, sem
  TSA/LTV, sem validação de cadeia, uma assinatura por documento).
