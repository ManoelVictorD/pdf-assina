# SLO do pdf-assina

Serviço medido: a API auto-hospedada de assinatura PAdES e verificação
(Docker, `GET /health`), que recebe o PDF e o certificado `.p12` do
usuário e devolve o documento assinado sem ele sair do servidor dele.

## Alvos (SLO)

- **Disponibilidade: 99,5%** das sondas de `GET /health` a cada minuto
  em janela móvel de 30 dias, na hospedagem do operador.
- **Assinatura e verificação corretas: 99,9%** das requisições com PDF
  e certificado válidos terminam com PDF assinado verificável, ou com
  a verificação respondida. Entrada inválida responde erro nomeado e
  não conta contra o alvo; documento aceito e devolvido sem assinatura
  válida conta em dobro, porque o usuário só descobre depois.
- **Latência:** p95 de até 5 s para assinar PDF de até 10 MB e de até
  2 s para verificar, medidos na API sem contar a rede do cliente.

## Error budget

Error budget de disponibilidade: 0,5% da janela de 30 dias, cerca de
3,6 h. Error budget de correção: 0,1% das requisições válidas. Queimar
metade de qualquer um em 7 dias congela funcionalidade nova até a causa
ser corrigida com teste; estourar, ou assinar errado por defeito da
versão, aciona o procedimento de ROLLBACK de `docs/ROLLBACK.md`:
reverter para a imagem da release anterior boa, subir, assinar um PDF
de teste e verificar a assinatura antes de reabrir o serviço.
Certificado ou documento retido além da operação é incidente de
privacidade, fora de qualquer orçamento.

## Medição e revisão

Sonda do operador sobre `/health` e contadores da trilha de auditoria
local (sem conteúdo de documento). Sem medição registrada, o SLO é
não comprovado no período. Revisão a cada release maior.

## Alerta de queima em múltiplas janelas (A196, ESP-10)

Sobre os alvos acima, com sonda de `GET /health` a cada minuto e
orçamento de disponibilidade de 0,5% em 30 dias: taxa de queima é
a taxa de erro observada dividida pela admitida. Chamado imediato
para queima rápida, acima de 14,4 em 1 h confirmada em 5 min e
acima de 6 em 6 h confirmada em 30 min. Tarefa priorizada para
queima acima de 3 em 24 h confirmada em 2 h. Revisão de orçamento
para queima acima de 1 em 72 h confirmada em 6 h. A janela curta
é um doze avos da longa e as duas precisam estar acima do limiar
ao mesmo tempo. O mesmo desenho vale para o orçamento de correção
de 0,1%, com a diferença de que documento aceito e devolvido sem
assinatura válida chama na hora em qualquer janela. Cada disparo
registra precisão, cobertura, tempo de detecção e tempo de rearme;
sem essas medidas o limiar é declarado não calibrado. Método:
Google SRE Workbook, capítulo 5, Alerting on SLOs.

## Quando chamar uma pessoa (ESP-20, 2026-12-31)

Pessoa chamada apenas com a API recusando assinatura valida,
aceitando assinatura que nao confere ou fora do ar, existindo acao
imediata (reverter a versao, corrigir a verificacao, tirar o servico
do ar) e documento dependendo da assinatura naquele momento. Erro
isolado de sonda abre tarefa: chamado sem urgencia real desgasta a
resposta ao alerta de verificacao errada, que e o dano maior aqui.
