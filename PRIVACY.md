# Privacidade — pdf-assina

- **Telemetria de terceiros: nenhuma.** Sem analytics, pixel ou fonte
  externa rastreável na demonstração.
- **Dado local fica local.** O que a interface guarda no navegador
  (localStorage/IndexedDB, quando usa) serve só ao funcionamento no
  próprio dispositivo, com expiração e caminho de apagar/exportar na
  própria interface quando há dado do usuário.
- **Minimização:** só o campo necessário à tarefa; nada de CPF, senha
  ou dado sensível em log, URL ou armazenamento em claro.
- **Base legal e finalidade:** execução da tarefa pedida pelo usuário;
  nenhum compartilhamento com terceiros além do serviço que o próprio
  usuário configurar explicitamente.
- **Direitos:** apagar os dados locais do navegador encerra o
  tratamento local; dúvidas pelo canal do SECURITY.md.

## Sigilo depois do término do tratamento (A196, ESP-13)

Dado pessoal em jogo neste produto: o PDF assinado, o certificado .p12 e a senha dele, além dos metadados da trilha de auditoria. Quem pode tocar nesse
dado: quem opera a API auto-hospedada e quem assina; a chave privada nunca sai da memória da requisição. A obrigação de sigilo do artigo 47 da LGPD vale
durante o tratamento e continua depois dele, para controlador,
operador e qualquer pessoa interveniente, inclusive quem só ajudou
numa manutenção pontual.

Quando o tratamento termina (a assinatura termina e a resposta é entregue, ou o operador encerra a hospedagem), o acesso de quem saiu da
função ou do contrato é encerrado no mesmo ato, sem período de
graça. Cópia do PDF assinado guardada pelo operador fica só para a finalidade combinada com quem assinou, com prazo nomeado; certificado e senha nunca são copiados para depois, e cópia encontrada é incidente com apagamento registrado. Cópia que precise continuar guardada por obrigação
legal ou exercício de direito fica só para essa finalidade, sob as
mesmas medidas de segurança, com prazo e responsável nomeados, e
nunca volta a alimentar uso novo. Quem descobre cópia esquecida
trata como incidente pelo canal do SECURITY.md, apaga ou recolhe
com registro e confirma o recolhimento antes de encerrar o caso.
