# Runbook de operação: pdf-assina

Procedimento derivado do README, dos workflows em `.github/workflows/`
e de `docs/SLO.md` e `docs/ROLLBACK.md` deste repositório. Nada aqui
foi inventado: sem endpoint, contato ou etapa que o repositório não
tenha. O canário de segurança do repositório nunca é acessado nem
citado por endereço neste roteiro.

## Escopo

API mínima de assinatura de PDF auto-hospedada: assinatura PAdES
básica, verificação de assinatura e painel de demonstração. O
usuário envia o PDF e o certificado digital .p12 e recebe o PDF
assinado de volta, com trilha de auditoria local, sem conta e sem o
documento sair do servidor dele.

## Subida local

```bash
docker compose up --build
npm ci
npm run build
npm start
```

O painel sobe em http://127.0.0.1:3000 e a documentação da API em
/docs, como mostra o README. Requer Node 24.24.0 ou maior.

## Publicação

Push na branch principal dispara `ci.yml`, `canary-trava.yml`,
`dependency-review.yml`, `fuzz.yml`, `pre-commit.yml`,
`scorecard.yml`, `secret-scan.yml` e `socket.yml`. O workflow
`release.yml` cuida das releases. Não há site publicado: quem opera
hospeda a API no próprio servidor.

## Saúde e verificação

O `docs/SLO.md` fixa disponibilidade de 99,5% das sondas de
`GET /health` a cada minuto em janela móvel de 30 dias, assinatura e
verificação corretas em 99,9% das requisições válidas e latência p95
de até 5 s para assinar PDF de até 10 MB e de até 2 s para verificar.
Confira o `/health`, o painel com console limpo e um PDF de teste
assinado e verificado de ponta a ponta.

## Incidente

- Documento aceito e devolvido sem assinatura válida é o incidente
  mais grave: pare de assinar, preserve o caso sintético que
  reproduz e só volte com a verificação provada por teste.
- Certificado ou senha em log ou issue: trate como segredo exposto,
  siga `SECURITY.md` e oriente revogar o certificado.
- Registre o observado, o commit em produção e o horário antes de
  corrigir. Correção entra pelo fluxo normal, com CI verde, nunca por
  edição direta no artefato publicado.
- Vulnerabilidade ou segredo exposto nunca vai para issue pública:
  siga o canal privado de `SECURITY.md`.
- Roteiro geral em `docs/INCIDENT-RESPONSE.md`.

## Rollback

- Identifique a última release ou tag boa em GitHub Releases.
- Restaure o artefato dela, a imagem da release, sem tocar documento
  nem certificado do usuário.
- Verifique depois: `/health` respondendo, painel com console limpo
  e suíte verde no commit restaurado.
- Registre causa e correção no `CHANGELOG.md` antes de nova release.
- Exercite este roteiro a cada release maior, como pede
  `docs/ROLLBACK.md`.

## Contatos e papéis

- Mantenedor: conta `ManoelVictorD` no GitHub, dona do repositório.
- Dúvida de uso e bug: templates de issue do repositório, sem dado
  pessoal nem segredo, conforme `SUPPORT.md`.
- Segurança: somente o relato privado descrito em `SECURITY.md`.
- Não há plantão, telefone nem e-mail de suporte publicados neste
  repositório; não prometa prazo fora de `SUPPORT.md` e `docs/SLO.md`.
