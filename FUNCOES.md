# Atualização das 150 funções

Migrações `012_financeiro_avancado.sql`, `013_equipe_operacao.sql`, `014_analises.sql` e `015_mensagens_importacao.sql` (rodar depois da 010 e da 011).

## Financeiro avançado (Bancos e cartões · Orçamento e metas · Financeiro)
1. Contas de banco, cofre, maquininha e outras, com saldo inicial
2. Saldo de cada conta calculado sozinho (lançamentos + contas pagas/recebidas + cartão que caiu)
3. Total do dinheiro nas contas ativas
4. Lançar entrada ou saída avulsa (tarifa, rendimento, depósito)
5. Transferência entre contas (ex.: cofre → banco), com as duas pontas ligadas
6. Extrato de cada conta por período, com saldo anterior e saldo dia a dia
7. Desativar e reativar conta
8. Pagar conta dizendo de qual banco saiu
9. Receber conta dizendo em qual banco entrou
10. Valor com multa e juros sugerido ao pagar conta vencida
11. Multa e juros de atraso configuráveis
12. Agenda do cartão: cada venda no débito/crédito vira um recebível com a data em que cai
13. Recebível já com o valor líquido (sem a taxa da maquininha)
14. Prazo do débito e do crédito por loja
15. Venda cancelada sai da agenda do cartão
16. Recebíveis que já estavam para cair entram na agenda ao instalar
17. Conferir o que caiu no banco (por venda ou o dia inteiro de uma vez)
18. Simular antecipação do cartão (custo e quanto recebe hoje)
19. Antecipar recebíveis, com o custo registrado
20. Taxa de antecipação configurável
21. Simulador de empréstimo pela tabela Price
22. Simulador de empréstimo pelo SAC
23. Juros totais e total pago no simulador
24. Lançar empréstimo: cada parcela vira conta a pagar, com juros e amortização na observação
25. Registrar no banco o dinheiro que entrou do empréstimo
26. Ratear uma conta entre lojas por porcentagem (aluguel do depósito, contador)
27. Orçamento mensal por categoria
28. Orçado × gasto, com barra e aviso de estouro
29. Copiar o orçamento para o próximo mês
30. Metas de venda por loja ou para todas as lojas
31. Acompanhamento da meta: vendido, falta, quanto vender por dia e projeção pelo ritmo
32. Resultado (DRE) de 12 meses lado a lado
33. Resultado (DRE) por loja lado a lado
34. Imposto estimado do Simples Nacional (Anexo I, alíquota efetiva pelos 12 meses anteriores)
35. Regra de início de atividade (média × 12) no Simples
36. MEI: DAS fixo e limite anual (R$ 81 mil em 2026, R$ 110 mil em 2027, R$ 140 mil a partir de 2028)
37. Aviso ao passar de 80% do limite do MEI e ao estourar
38. Lançar o DAS em Contas a pagar (vence dia 20; não duplica)
39. Fechar o mês: nada pago até a data pode ser mudado, estornado ou apagado
40. Reabrir o financeiro, com registro no histórico
41. Capital de giro (estoque + a receber + bancos − a pagar)
42. Prazos médios: estoque (PME), recebimento (PMR), pagamento (PMP) e ciclo do dinheiro
43. Simulador "e se": vender mais/menos e custo mais caro/barato → lucro
44. Calendário financeiro do mês (a pagar, a receber e cartão por dia)
45. Margem desejada padrão e por categoria
46. Visões novas no BI: bancos, movimentos, recebíveis, orçamentos e metas

## Equipe e operação (Meu ponto · Pessoal · Mural)
47. Bater ponto: entrada, saída e volta do intervalo, saída (na ordem certa)
48. Sair sem intervalo
49. Espelho de ponto do mês (a pessoa vê o dela; o dono vê de todos)
50. Horas trabalhadas por dia
51. Banco de horas do mês
52. Atrasos pela escala (5 minutos de tolerância)
53. Faltas automáticas (dia de trabalho sem batida)
54. Acertar ponto esquecido, com motivo, marcado e no histórico
55. Imprimir o espelho
56. Escala semanal por pessoa (com desconto automático de 1h de intervalo)
57. Quem trabalha hoje e como está (chegou, no intervalo, saiu, de folga)
58. Folgas, faltas, atestados e férias
59. Salário, jornada, comissão, aniversário e WhatsApp de cada pessoa
60. Comissão sobre o que cada pessoa vendeu
61. Vales e adiantamentos
62. Folha do mês: salário + comissão − vales − faltas
63. Lançar a folha em Contas a pagar (dia 5; não duplica)
64. Recibo de pagamento para imprimir e assinar
65. Meta de venda para cada pessoa do caixa (e ela vê a dela)
66. Ranking de desempenho da equipe
67. Ticket médio e itens por venda de cada pessoa
68. Vendas por hora de caixa aberto
69. Minutos entre uma venda e outra
70. Sobra e falta de caixa por pessoa
71. Descontos e cancelamentos por pessoa
72. Mural de comunicados
73. Fixar comunicado no topo
74. Confirmação de leitura ("Li") e quem já leu
75. Tarefas com responsável e prazo
76. Marcar tarefa como feita (fica quem fez)
77. Tarefas atrasadas em destaque
78. Livro de ocorrências (ocorrência, recado de turno, quebra, manutenção, cliente)
79. Quem trabalha no caixa também usa Meu ponto, Mural, Mensagens e Alertas
80. Visões novas no BI: ponto, equipe, vales e ocorrências

## Relatórios e BI (Análises)
81. Vendas por hora do dia
82. Vendas por dia da semana
83. Ticket e itens por venda, dia a dia
84. Formas de pagamento dia a dia
85. Comparar com o período anterior (7 indicadores)
86. Comparar com o mesmo período do ano passado
87. Comparar lojas (faturamento, ticket, lucro, margem)
88. Faturamento de 12 meses com variação mês a mês
89. Descontos dados (por dia e pessoa)
90. Cancelamentos (quem, quando e quanto tempo depois)
91. Devoluções e trocas por forma e motivo
92. Melhores clientes
93. Curva ABC de clientes
94. Clientes novos × antigos por mês
95. Fiado mês a mês (vendido × recebido)
96. Avaliações mês a mês (nota média e notas ruins)
97. Margem por produto
98. Vendas e lucro por categoria
99. Giro de estoque
100. Cobertura: para quantos dias o estoque dá
101. Quanto vale o estoque por loja (a custo e a preço de venda; negativos)
102. Perdas por produto e motivo
103. Vendas por fornecedor
104. Compras por fornecedor
105. Despesas mês a mês por categoria, com o orçado
106. Contas atrasadas com multa e juros de hoje
107. Quanto devo a cada fornecedor (vencido e próxima)
108. Período (7 dias a 1 ano) e loja ou todas em qualquer análise
109. Exportar qualquer análise para o Excel
110. Vendas antigas importadas entram nos gráficos e previsões
111. Visões novas no BI: histórico de vendas, margens desejadas e mensagens enviadas

## Inteligência e previsões
112. Previsão de vendas dos próximos 7 dias (dia fraco, médio e forte)
113. Como o mês vai fechar e quanto da meta vai bater
114. Meses fortes e fracos (sazonalidade)
115. Horas fracas (para promoção relâmpago) e de pico
116. Produtos em alta
117. Produtos em queda
118. Vendendo e sem estoque, com venda perdida estimada
119. Quando pedir cada produto e quanto comprar
120. Estoque mínimo e máximo ideais
121. Aplicar o mínimo sugerido em todos os produtos de uma vez
122. Vai vencer sem vender: perda prevista por validade
123. Preço sugerido pela margem desejada (terminando em ,x9)
124. Produtos com margem abaixo da desejada
125. Efeito de cada mudança de preço nas vendas
126. Dinheiro dos próximos 90 dias, semana a semana, a partir do saldo dos bancos
127. Clientes frequentes que sumiram
128. Risco de não pagar o fiado (alto, médio, baixo)
129. Produtos comprados juntos
130. Sinal: desconto acima do normal
131. Sinal: muitos cancelamentos
132. Sinal: falta no caixa repetida
133. Sinal: venda abaixo do custo
134. Sinal: sangrias frequentes
135. Sinal: muitos ajustes e perdas de estoque
136. Sinal: devoluções pagas em dinheiro
137. Central de alertas (contas vencidas e vencendo, cartão atrasado, saldo negativo previsto, orçamento estourado, meta em risco, estoque mínimo, sem estoque, validade, margem, fiado acima do limite, risco no fiado, clientes sumidos, falta no caixa, sinais da equipe, tarefas atrasadas, ponto não batido, limite do MEI)
138. Os 3 alertas mais importantes na tela inicial
139. Resumo inteligente do dia pronto para o WhatsApp

## WhatsApp e importação (Mensagens · Importar planilha)
140. Modelos de mensagem com variáveis ({nome}, {loja}, {valor}, {produto}, {preco}, {tarefas}, {ofertas}) e prévia
141. Modelos prontos para 9 situações (o seu substitui o padrão)
142. Mensagens de hoje: aniversário de cliente
143. Mensagens de hoje: cobrança de fiado parado há mais de 30 dias (no máximo 1 por semana)
144. Mensagens de hoje: cliente frequente que sumiu
145. Mensagens de hoje: o produto que o cliente pediu chegou (o aviso fica atendido)
146. Mensagens de hoje: tarefas do dia para cada pessoa da equipe
147. Mensagens de hoje: aniversário de quem trabalha na loja
148. Não repetir o que já foi mandado
149. Histórico de mensagens enviadas (quem mandou e quando)
150. Lista de transmissão com filtros (gasto, dias sem comprar, categoria, fiado, aniversariantes)
151. Oferta personalizada: o que o cliente mais leva e está em promoção
152. Aniversário e "aceita mensagens" no cadastro do cliente
153. Contatos dos clientes para o celular (.vcf)
154. Planilha do fiado para cobrança
155. Importar fornecedores (completa os que já existem pelo nome ou CNPJ)
156. Importar contas a pagar e a receber (inclusive já pagas)
157. Importar estoque (contagem por loja)
158. Importar custos da tabela do fornecedor
159. Importar vendas antigas (do Viggo ou de outro sistema)
160. Reconhece nomes de coluna de relatórios de outros sistemas ("Cód. de Barras", "Pr. Venda", "Estoque Atual"…)
161. Planilha modelo para baixar em cada tipo
162. Datas no formato brasileiro e aviso de data inválida pela linha

## Nota fiscal de consumidor (NFC-e) — programa do Windows 1.2

163. Emissor próprio de NFC-e (modelo 65) direto na SEFAZ-RN, sem mensalidade por nota
164. Certificado digital A1 guardado só no computador, protegido pelo Windows
165. Ambiente de teste (homologação) e valendo (produção)
166. Nota sai sozinha ao finalizar a venda, com CPF na nota opcional
167. Preço da nota igual ao da venda (promoção, tabela de atacado, desconto rateado nos itens)
168. Sem internet: nota em contingência (offline) com QR Code assinado, transmitida sozinha depois
169. Aviso quando há nota sem internet há mais de 20 horas (a SEFAZ aceita até 24)
170. Se a SEFAZ demorar a responder, consulta antes de emitir de novo (não duplica nota)
171. Se a nota de contingência e a original forem autorizadas, cancela a original por substituição
172. DANFE NFC-e 80 mm com QR Code, impresso direto na térmica
173. Emitir a nota depois, pelo comprovante (venda feita no celular, por exemplo)
174. Nota rejeitada: mostra o motivo e tenta de novo com o mesmo número após corrigir
175. Cancelar nota com justificativa
176. Inutilizar números pulados
177. XMLs do mês numa pasta para o contador
178. Cópia das notas no banco (aparece em qualquer aparelho e no BI)
179. NCM, CEST, ICMS (CSOSN) e origem no cadastro do produto
180. NCM e CEST preenchidos pela nota XML do fornecedor na entrada de mercadoria
181. Dados fiscais da loja (CNPJ, IE, endereço, código IBGE, regime)
182. Teste de conexão com a SEFAZ
183. NCM, CEST e ICMS (CSOSN) na importação de produtos
184. Importação de dados fiscais: completa o NCM dos produtos já cadastrados (pelo código de barras ou nome)

## Planos, mensalidade e painel do sistema (migração 020)
1. **Teste grátis** de 14 dias para toda conta nova; a primeira conta do projeto é a dona do sistema e não paga (cortesia).
2. **Planos** Essencial (1 loja) e Rede (até 5 lojas), com preços editáveis; o plano limita quantas lojas a conta abre.
3. **Pagar com Pix** em Ajustes → Assinatura: QR e copia e cola com o valor de 1, 3, 6 ou 12 meses, e o botão **Já paguei**.
4. **Avisos**: faixa no topo 5 dias antes de vencer; depois de vencer, 10 dias de prazo com aviso vermelho.
5. **Só consulta** depois do prazo: Vender e Caixa ficam fechados, o resto continua aberto (ver vendas, relatórios, exportar). Uma venda já aberta nunca é cortada.
6. **Painel do sistema** (só o dono do sistema): contas, pagantes, em teste, atrasadas e mensalidades por mês; confirmar ou recusar Pix avisado; registrar pagamento recebido por fora; mudar plano, situação, vencimento e anotação; configurar chave Pix, prazos e planos.

## Site público (migração 021)
1. **Páginas em HTML puro**, que o Google lê: Recursos, Planos e preços, Perguntas frequentes e uma página por ramo, com cupom de exemplo dos produtos do ramo. Geradas no build por `site/gerar.ts`.
2. **Preços e dias de teste** vêm do Painel do sistema; **botão de WhatsApp** com o número cadastrado lá.
3. **Formulário "Quero que me liguem"**: os pedidos aparecem no Painel do sistema, com botão de WhatsApp e marcação de atendido.
4. "Testar grátis para padaria" abre o cadastro já com o ramo escolhido.
5. O sistema continua no mesmo endereço; as páginas do site não substituem a cópia guardada para abrir sem internet.
