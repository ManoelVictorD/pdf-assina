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
