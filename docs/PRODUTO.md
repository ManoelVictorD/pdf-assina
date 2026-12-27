# Produto — pdf-assina

API mínima de assinatura de PDF auto-hospedada — PAdES básica, verificação de assinatura e painel de demonstração. Sem conta, sem nuvem, sem custo.

## Persona
Quem sente a dor que este projeto resolve, no contexto de uso real
descrito no README. Sem persona inventada além do uso documentado.

## Métrica de sucesso
A tarefa principal conclui sem erro e sem vazamento: suíte verde,
console limpo, demonstração abrindo e fluxo principal executável de
ponta a ponta por um usuário novo seguindo o "Como usar".

## Critérios de aceite
- Fluxo principal funciona como documentado, com estados de erro claros.
- Nenhum dado sai do dispositivo/serviço sem necessidade declarada
  (ver PRIVACY.md quando aplicável).
- Acessível por teclado, com foco visível e movimento reduzido.
- Regressão coberta por teste automatizado no CI.

## ESP-01 Produto: práticas vigentes (passada de 27/12/2026)

Registro de produto sem número inventado: hipótese aparece como hipótese, sem amostra, usuário ou métrica afirmada. Medição é local quando existir, sem telemetria de terceiros.

### Feature toggles com ciclo de vida

Fonte: Hodgson e Fowler, Feature Toggles. Todo toggle admitido tem tipo, dono, prazo ou condição de remoção e teste nos dois estados; experimento só liga com hipótese e métrica de guarda registradas antes.

| Toggle | Tipo | Dono | Remoção | Teste nos dois estados |
|---|---|---|---|---|
| certificado de demonstração autoassinado de 1 ano só na aba de demonstração | experimento | mantenedor | remover se a demonstração passar a exigir certificado próprio por decisão registrada | demonstração com certificado gerado e assinatura com certificado próprio testadas |
| limites RATE_LIMIT_SIGN_PER_MIN e RATE_LIMIT_VERIFY_PER_MIN por rota | ops | mantenedor | sem remoção, são tetos de operação revisados a cada mudança de rota | assinatura e verificação acima do limite respondendo recusa testadas |

### Árvore de oportunidade e solução (OST)

North Star (definição registrada, sem telemetria afirmada): PDFs assinados em PAdES e verificados na própria instância, com relatório de integridade e trilha local, sem o documento nem o certificado saírem do servidor do dono. Definição registrada sem telemetria coletada hoje; medição local quando existir, como hipótese de instrumentação futura, sem inventar dado.

Oportunidades a partir da dor real:
- pequeno negócio paga por assinatura ou imprime, assina à mão e escaneia por dias
- documento sensível sai para a nuvem de terceiro só para receber assinatura
- PDF assinado chega e ninguém sabe conferir se a assinatura é íntegra
- certificado e senha circulam fora do controle de quem assina

Soluções comparadas:

| Solução | Decisão | Motivo |
|---|---|---|
| API auto-hospedada de assinar e verificar com painel de demonstração | adotada | controle total sem a complexidade de plataforma completa |
| plataforma completa de fluxo de assinatura com contas | descartada | é a complexidade que o produto mínimo evita |
| guardar o PDF e o certificado para reutilizar depois | descartada | documento e certificado não ficam retidos além da operação |
| assinar com certificado do serviço em nome da pessoa | descartada | assinatura é ato de quem detém o certificado |

Hipótese e teste de suposição com limiar antes de construir: assinar e verificar na mesma instância faz o pequeno negócio dispensar a ferramenta paga no contrato da semana. Teste: PDF de exemplo assinado na demonstração e verificado em seguida; limiar hipotético de concluir os dois passos sem sair do painel. Sem amostra coletada.

### Kano (hipótese, sem amostra)

Classificação hipotética nas classes obrigatória, desempenho, atrativa, indiferente e reversa, sem questionário aplicado e sem coeficiente inventado. Regra de decisão: obrigatória incompleta reprova lançamento; indiferente e reversa só permanecem ou são recusadas com a justificativa registrada.

| Funcionalidade | Classe Kano | Justificativa |
|---|---|---|
| documento e certificado não saem do servidor do dono | obrigatória | é a promessa central do auto-hospedado |
| verificação com resumo SHA-256, assinatura e certificado no relatório | obrigatória | assinar sem conferir não fecha o ciclo |
| painel de demonstração sem certificado próprio | desempenho | quanto mais rápido o primeiro teste, mais cedo a decisão de adotar |
| limite de tamanho de PDF e de certificado declarado | desempenho | recusa clara em vez de falha muda no meio da assinatura |
| trilha de auditoria local de cada operação | atrativa | prova do que foi assinado sem a pessoa pedir |
| motivo e local da assinatura no pedido | atrativa | contexto da assinatura registrado no próprio PDF |
| tema visual do painel | indiferente | não muda a assinatura; justificativa registrada |
| exportar o relatório de verificação em imagem | indiferente | o relatório na tela resolve; mantida só se custo baixo |
| guardar a senha do certificado para assinar depois | reversa | senha retida vira assinatura sem o dono; recusada |
| afirmar validade jurídica plena de qualquer assinatura gerada | reversa | PAdES básica e certificado de demonstração têm limite declarado; recusada |

### CD3: custo de atraso dividido pela duração

Custo de atraso por semana em ordem de grandeza declarada como estimativa de produto deste repo, unidade relativa própria, sem dado financeiro medido e sem padrão numérico reaproveitado de outro repo. Duração até resultado utilizável em semanas, também estimada. Fila ordenada da maior para a menor razão; dependência obrigatória e item de data fixa não são substituídos pela razão.

| Item candidato | Custo de atraso por semana (estimativa) | Duração até utilizável (semanas, estimativa) | CD3 |
|---|---:|---:|---:|
| guia de certificado próprio com erro comum nomeado por etapa | 10 | 1 | 10,00 |
| aviso de certificado perto do vencimento na verificação | 6,5 | 1 | 6,50 |
| relatório de verificação copiável para anexar ao processo | 8 | 1,5 | 5,33 |
| assinatura em lote de PDFs do mesmo contrato | 7 | 2 | 3,50 |
| exemplo trabalhado de contrato fictício do começo ao fim | 4 | 1,5 | 2,67 |

### Pré-mortem

Premissa: daqui a um ano o produto fracassou de forma espetacular e pública. Causas plausíveis específicas, cada uma convertida em mitigação, sinal de alerta precoce ou decisão registrada, com dono:

- Causa: certificado de demonstração é confundido com certificado válido. Resposta: mitigação: demonstração rotulada e limite declarado no relatório; dono: mantenedor.
- Causa: senha do certificado vaza em log ou erro. Resposta: sinal precoce: caso de teste com senha plantada conferindo log e resposta; decisão: formato novo de erro entra com teste; dono: mantenedor.
- Causa: PDF malicioso quebra o leitor e derruba a instância. Resposta: mitigação: limites de tamanho e recusa declarada antes do processamento; dono: mantenedor.
- Causa: assinatura gerada não verifica em outro leitor. Resposta: sinal precoce: verificação cruzada no teste de exemplo; decisão: divergência vira correção antes de feature; dono: mantenedor.
- Causa: trilha local cresce e ninguém confere. Resposta: decisão: verificação da trilha entra na rotina do operador com comando nomeado; dono: mantenedor.

### Mapeamento de suposições

Cada crença classificada em desejabilidade, viabilidade ou factibilidade e posicionada por importância e evidência observável. O quadrante importante e sem evidência é testado primeiro pelo teste mais barato nomeado; opinião sem observação conta como ausência de evidência.

| Suposição | Tipo | Importância | Evidência | Teste mais barato do quadrante importante sem evidência | Decisão registrada |
|---|---|---|---|---|---|
| pequeno negócio prefere assinar no próprio servidor a pagar por assinatura | desejabilidade | alta | baixa | assinar o PDF de exemplo e observar onde a dúvida aparece | perseverar se a demonstração fechar; pivotar o guia se travar |
| PAdES básica cobre o contrato semanal de quem adota | viabilidade | alta | média | contrato fictício assinado e verificado em leitor externo | nomear o limite onde a verificação externa falhar |
| subir com Docker cabe sem operação dedicada | factibilidade | média | média | subir do zero seguindo o README e assinar o exemplo | simplificar o começo rápido onde travar |
| relatório de verificação é entendido por quem não é técnico | desejabilidade | alta | baixa | ler o relatório do exemplo e repetir o veredito com as próprias palavras | reescrever o trecho que travar |
| SQLite local basta para a trilha do porte declarado | viabilidade | média | baixa | carga sintética local de assinaturas medida | declarar o limite se saturar, sem inventar uso real |
| manutenção criptográfica cabe sem depender de serviço externo | factibilidade | média | média | revisar dependência de assinatura e medir o esforço | perseverar se o ciclo for curto |

### Mapa de impacto

Objetivo mensurável no centro, atores que podem ajudar ou bloquear, impacto como mudança de comportamento observável, entregável ligado a impacto nomeado e suposição testável, sem entrega órfã. Fonte: Gojko Adzic, Impact Mapping. Replanejamento registrado quando o impacto for atingido ou a entrega não mover o comportamento.

Objetivo: PDFs assinados em PAdES e verificados na própria instância, com relatório de integridade e trilha local, sem o documento nem o certificado saírem do servidor do dono.

| Ator | Impacto (comportamento observável) | Entregável | Suposição testável |
|---|---|---|---|
| dono do pequeno negócio | assina o contrato da semana na própria instância | painel de demonstração e API de assinatura | o exemplo fecha assinar e verificar sem sair do painel |
| quem recebe o PDF assinado | confere integridade e certificado antes de aceitar | relatório de verificação com resumo e avisos | o relatório do exemplo é repetido sem jargão |
| operador da instância | respeita limites de tamanho e de taxa sem derrubar o serviço | tetos por rota declarados | acima do limite a recusa é clara e testada |
| mantenedor | recusa atalho que retenha documento, certificado ou senha | limite honesto publicado | o limite dito evita confiança excessiva |

### Teste de porta falsa

Fonte: Testing Business Ideas, seção Fake Door. Protocolo registrado antes de qualquer exposição, sem resultado inventado: a porta ainda não foi exposta, nenhum clique, pedido ou amostra é afirmado aqui.

- Funcionalidade candidata: assinatura em lote de vários PDFs, ainda não construída.
- Ponto de entrada e aviso honesto: ponto de entrada honesto no painel dizendo que o lote está em estudo, com pedido de aviso opcional e sem receber documento nenhum. O clique leva a aviso de que ainda não existe, sem cobrar por algo inexistente.
- Hipótese registrada antes: hipótese: quem assina contrato toda semana quer assinar o lote de uma vez.
- Limiar de decisão definido antes da exposição: limiar definido antes da exposição: construir só se pelo menos 1 em cada 4 instâncias expostas pedir aviso na janela registrada, hipótese declarada sem tráfego medido hoje.
- Registro do resultado: campo a preencher ao fim da janela com expostos, cliques e pedidos de aviso contados localmente, decisão de construir ou não construir e data da decisão; enquanto a janela não rodar, o resultado é declarado como não executado.
- Retirada do artefato: a porta é retirada ao fim da janela registrada, qualquer que seja o resultado, e só volta como funcionalidade construída se o limiar prévio for atingido; dono da retirada: mantenedor.
