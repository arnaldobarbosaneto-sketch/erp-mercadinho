# ERP Mercadinho

Sistema de gestão para mercadinho, feito para usar no celular:

- **Painel**: faturamento, nº de vendas, ticket médio, lucro bruto e fiado a receber, por dia, semana, mês ou período.
- **Vender (PDV)**: leitor de código de barras (USB/Bluetooth ou câmera do celular), produtos por unidade ou por kg, desconto, troco, Pix/cartão/fiado e comprovante para impressora térmica (não fiscal).
- **Produtos**: cadastro com código de barras, preços, margem e estoque.
- **Fiado**: clientes, limite, saldo, extrato e recebimento.
- **Caixa**: abertura, sangria, suprimento, fechamento com conferência e cancelamento de venda.
- **Lojas**: várias lojas, cada uma com seu estoque e seu caixa (produtos, preços e clientes valem para todas).
- **Estoque e compras**: entrada de mercadoria com fornecedor e validade (atualiza o custo médio), inventário/ajuste, transferência entre lojas, estoque mínimo, histórico de cada produto e alertas de estoque baixo e de vencimento no painel.
- **Vendas avançadas**: pagamento dividido (ex.: parte no Pix, parte em dinheiro com troco, parte no fiado), promoções (preço promocional, atacado a partir de X unidades/kg, leve X pague Y), leitura da etiqueta da balança (preço ou peso, configurada por loja), devolução de itens (em dinheiro pela gaveta, Pix/cartão ou crédito no fiado, com a mercadoria voltando ao estoque), lista de vendas do dia, comprovante e cobrança de fiado pelo WhatsApp.
- **Vender e cobrar**: teclas rápidas no PDV, QR code do Pix com o valor da venda, kits e cestas (baixam os itens do estoque), troca de mercadoria (devolução que paga a venda nova), cliente identificado em qualquer venda, autorizados na conta do fiado, convênio com empresas (extrato do mês por funcionário), rancho do mês, avise quando chegar, ficha do cliente com limite de fiado sugerido, clientes sumidos, cobrança de fiado em lote, resumo do dia no fechamento do caixa e importação de produtos e clientes por planilha (células coladas ou CSV).
- **Comprar e estocar**: XML da nota do fornecedor (NF-e) preenche a entrada, código de caixa/fardo que vira unidades (na compra, no PDV e no inventário), histórico de custo por compra com a margem de cada uma, perdas (vencido, quebrado, consumo), devolução de avaria ao fornecedor com crédito, sugestão de compra por fornecedor com pedido pelo WhatsApp, inventário pela câmera ou leitor, aviso de estoque negativo, rebaixa de 30% para o que vai vencer, localização na loja, variações (grupo) e foto dos produtos.
- **Financeiro**: contas a pagar e a receber (com parcelas; a nota de compra já gera a conta), boleto lido pela câmera ou colando a linha digitável, pagamento pela gaveta do caixa, fluxo de caixa do mês e resultado do mês (vendas − descontos − custo das mercadorias − taxas da maquininha − perdas − despesas), com as retiradas do dono separadas. Extrato do banco (.ofx) conferido com as contas.
- **Relatórios**: curva ABC, produtos parados, lucro por categoria e por loja, vendido no prejuízo, fiado por tempo sem pagar, ponto de equilíbrio e previsão de caixa e de vendas para 30 dias, todos exportáveis para o Excel. Pacote do contador (zip com as planilhas do mês) e backup completo.
- **Divulgação**: reajuste de preços em massa (por % ou por margem sobre o custo, com final ,49/,99), calculadora de preço, etiquetas de gôndola com código de barras (A4), arte das ofertas para o status/Instagram e resumo da semana pelo WhatsApp.
- **Vitrine na internet** (desligada até você ligar em Lojas): catálogo para o cliente montar o pedido e mandar pelo WhatsApp, consulta de preço para um tablet com leitor na loja e TV de ofertas. Mostra nome, preço, oferta e se tem; nunca custo nem quantidade em estoque.
- **Contas fixas, atacado e satisfação**: contas fixas (aluguel, luz, internet, salários) lançadas sozinhas todo mês ao abrir o app; tabelas de preço de atacado por cliente (desconto geral e preço especial por produto, aplicado também pelo banco na venda); pesquisa de satisfação por link no WhatsApp, com nota média e comentários no painel.
- **Visual personalizável** (em Ajustes): cor principal (8 temas ou a cor da sua marca), logo no topo e no comprovante, cantos retos/suaves/redondos, as 4 telas da barra de baixo do celular (o app abre na primeira), tela Início com blocos coloridos que você escolhe e ordena, e em cada aparelho: claro/escuro, tamanho da letra e PDV em lista ou em grade com o carrinho ao lado. Cor, logo, barra e blocos ficam salvos no seu login e valem em todos os aparelhos.
- **Equipe e segurança** (em Equipe): convite por código para quem trabalha no caixa, que entra com a própria conta. O caixa vende, recebe fiado, troca, devolve, cancela e dá desconto até o limite da loja (10% se você não mudar); preços, estoque, compras, financeiro e relatórios ficam só com o dono, e quem garante isso é o banco. Cada pessoa tem o próprio caixa. Histórico "Quem fez o quê" com descontos, cancelamentos, trocas, sangrias, fechamentos (com sobra ou falta), ajustes de estoque e mudanças de preço.
- **Vender sem internet**: o PDV guarda produtos, preços, clientes e o caixa aberto no aparelho. Se a internet cair, a venda fica guardada no aparelho (fiado conferido pelo último saldo guardado) e sobe sozinha quando ela volta, sem duplicar. Troca e devolução precisam de internet.
- **Financeiro avançado** (Bancos e cartões, Orçamento e metas): saldo de cada banco/cofre, transferências e extrato, agenda do cartão com valor líquido, conferência e antecipação, empréstimos (Price/SAC) que viram contas a pagar, rateio de contas entre lojas, orçamento × gasto, metas da loja e de cada pessoa, resultado de 12 meses e por loja, imposto estimado (Simples/MEI) com lançamento do DAS, fechamento do mês, capital de giro, prazos médios, simulador "e se" e calendário financeiro.
- **Pessoal e operação**: ponto com espelho, banco de horas, atrasos e faltas; escala, folgas, férias e atestados; salário, comissão e vales com folha do mês e recibo; ranking da equipe; mural de comunicados com leitura, tarefas e livro de ocorrências.
- **Análises e alertas**: 45 análises (vendas, clientes, produtos, financeiro, previsões e sugestões, sinais para conferir na equipe) exportáveis para o Excel, central de alertas com os principais na tela inicial e resumo do dia para o WhatsApp.
- **Mensagens e importação**: mensagens do dia (aniversário, cobrança, sumidos, produto que chegou, tarefas da equipe) com modelos próprios, lista de transmissão com filtros e oferta personalizada, contatos para o celular; importação de fornecedores, contas, estoque, custos do fornecedor e vendas antigas. A lista completa está em [FUNCOES.md](FUNCOES.md).
- **Notificações**: no celular (push, mesmo com o app fechado; no iPhone, pelo ícone da Tela de Início) e no programa do Windows (enquanto aberto): alertas às 8h, resumo às 21h, o que a equipe faz na hora (caixa com falta, cancelamento, desconto grande, sangria, devolução, ponto) e, para a equipe, tarefa nova, comunicado e lembrete de ponto. Quem entrega é a Edge Function `supabase/functions/notificar` (Verify JWT desligado), chamada a cada minuto pelo `pg_cron` (migração 017).
- **Extras**: checklist de abrir/fechar a loja e da semana, modo escuro, PIN para abrir o app no celular do balcão e balança ligada ao computador (Chrome/Edge, cabo USB/serial, protocolo Toledo/Filizola).
- **Catálogo aberto**: no cadastro de produto novo, procure por nome, marca ou código no catálogo de produtos brasileiros (alimentos, higiene, limpeza), gerado todo mês pelo GitHub Actions (`.github/workflows/catalogo.yml` + `scripts/catalogo.py`) a partir do Open Food Facts e guardado em `catalogo/br.tsv.gz`. Os dados são do Open Food Facts, sob a licença ODbL, e o arquivo gerado segue a mesma licença. Código que não está no arquivo ainda é procurado ao vivo no Open Food Facts.

App: **https://arnaldobarbosaneto-sketch.github.io/erp-mercadinho/**
No celular, abra o link e use "Adicionar à tela inicial" para ele virar um app.

## Programa para Windows

Instalador em **https://github.com/arnaldobarbosaneto-sketch/erp-mercadinho/releases/latest** (arquivo `ERP-Mercadinho-Setup-*.exe`).
O programa abre o mesmo sistema do site (os dados continuam no Supabase) e libera: comprovante direto na impressora térmica,
balança no cabo serial sem pedir permissão, câmera e abrir ao ligar o computador (escolhidos em Ajustes → Este computador).
Atualizações do sistema chegam sozinhas; atualizações do próprio programa são baixadas e instaladas ao fechar.
O código fica em [`desktop/`](desktop) (Electron) e o instalador é gerado pelo GitHub Actions (`.github/workflows/desktop.yml`)
sempre que a pasta `desktop/` muda; para lançar versão nova do programa, aumente `version` em `desktop/package.json`.
Sem certificado de assinatura, o Windows avisa "editor desconhecido" na primeira instalação: "Mais informações" → "Executar assim mesmo".

## Como funciona

- **Banco de dados**: PostgreSQL no Supabase (projeto `tqdwveirghuvjivlstje`). As mudanças estão em [`db/migrations/`](db/migrations), em ordem: `001_inicial.sql`, `002_lojas_estoque_compras.sql`, `003_financeiro.sql`, `004_vendas_avancadas.sql`, `005_vender_e_cobrar.sql`, `006_comprar_e_estocar.sql`, `007_dinheiro_e_relatorios.sql`, `008_divulgacao_e_extras.sql`, `009_fixas_atacado_avaliacao.sql`, `010_equipe.sql`, `011_vender_sem_internet.sql`, `012_financeiro_avancado.sql`, `013_equipe_operacao.sql`, `014_analises.sql`, `015_mensagens_importacao.sql`, `016_notificacoes.sql`, `017_notificacoes_relogio.sql` (esta depois de criar a função `notificar`). Cada arquivo é rodado uma vez no SQL Editor do Supabase.
- **Segurança**: cada conta só vê os próprios dados (RLS). Vendas, caixa e fiado só mudam pelas funções do banco (`finalizar_venda`, `cancelar_venda`, `abrir_caixa`, `fechar_caixa`, `receber_fiado`...), que conferem preço, estoque, limite de fiado e caixa aberto. A chave que está no código é a chave pública do Supabase; ela não dá acesso a nada sem login.
- **Site**: React + Vite, publicado pelo GitHub Pages a partir da pasta `docs/`.

## Configuração do Supabase (uma vez)

1. **Authentication → URL Configuration**
   - Site URL: `https://arnaldobarbosaneto-sketch.github.io/erp-mercadinho/`
   - Redirect URLs: adicione o mesmo endereço.
2. Entre no app e crie sua conta em **Criar conta** (confirme o e-mail).
3. Opcional: depois de criar sua conta, em **Authentication → Sign In / Providers**, desligue **Allow new users to sign up** para ninguém mais se cadastrar.

## Conectar um BI (Power BI, Looker Studio, Metabase)

O BI lê só as visões do schema `bi`, com um usuário que **só pode ler**:

| Visão | O que tem |
| --- | --- |
| `bi.itens_vendidos` | uma linha por item vendido: data, loja, produto, categoria, quantidade, receita, custo, lucro, forma de pagamento, desconto de promoção |
| `bi.vendas` | uma linha por venda (inclui canceladas, com a coluna `cancelada`) |
| `bi.pagamentos` | quanto entrou em cada forma de pagamento, por venda |
| `bi.produtos` | cadastro de produtos e preços |
| `bi.estoque` | estoque de cada produto em cada loja, mínimo e valor a custo |
| `bi.movimentos_estoque` | todas as entradas e saídas de estoque (vendas, compras, ajustes, transferências) |
| `bi.compras` | itens de cada entrada de mercadoria, com fornecedor e validade |
| `bi.lojas` | as lojas |
| `bi.contas` | contas a pagar e a receber, com situação (em aberto, vencida, paga) |
| `bi.devolucoes` | itens devolvidos: data, loja, produto, quantidade, valor devolvido, custo, forma, motivo |
| `bi.fiado_saldos` / `bi.fiado_lancamentos` | quanto cada cliente deve e o histórico |
| `bi.caixas` | aberturas e fechamentos, com diferença |
| `bi.perdas` | perdas e devoluções ao fornecedor, com valor a custo e motivo |
| `bi.extrato` | lançamentos do extrato do banco e a conta conferida |
| `bi.avaliacoes` | notas e comentários da pesquisa de satisfação |

1. **Defina a senha do usuário de leitura** (Supabase → SQL Editor):
   ```sql
   alter role bi_leitura with login password 'TROQUE-POR-UMA-SENHA-FORTE';
   ```
2. **Dados de conexão** (Supabase → botão **Connect** → **Session pooler**, copie o host):
   - Host: o do Session pooler (algo como `aws-0-sa-east-1.pooler.supabase.com`)
   - Porta: `5432` · Banco: `postgres`
   - Usuário: `bi_leitura.tqdwveirghuvjivlstje`
   - Senha: a do passo 1 · SSL: ligado
3. **Looker Studio** (grátis, abre no celular): Criar → Fonte de dados → PostgreSQL → preencha os dados acima, marque **Ativar SSL** → **Consulta personalizada**: `select * from bi.itens_vendidos` (o Looker só lista tabelas do schema `public`, por isso a consulta).
4. **Power BI Desktop**: Obter dados → Banco de dados PostgreSQL → Servidor `HOST:5432`, Banco `postgres` → credenciais em **Banco de dados** → escolha as visões do schema `bi`.

## Desenvolvimento

```bash
npm install
npm run dev      # abre local
npm test         # testes das contas (dinheiro, kg, carrinho, períodos, promoções, etiqueta da balança, WhatsApp, Pix, planilha)
npm run build    # confere os tipos e gera docs/ (o que vai para o ar)
```

Testes do banco (precisa de um PostgreSQL local), nesta ordem: `db/teste/supabase_stub.sql`, `db/migrations/001_inicial.sql`, `db/teste/teste.sql`, `db/migrations/002_lojas_estoque_compras.sql`, `db/teste/teste_002.sql`, `db/migrations/003_financeiro.sql`, `db/teste/teste_003.sql`, `db/migrations/004_vendas_avancadas.sql`, `db/teste/teste_004.sql`, `db/migrations/005_vender_e_cobrar.sql`, `db/teste/teste_005.sql`, e da mesma forma 006 a 016 com seus testes.

O nome de cada loja (que aparece no topo e no comprovante) é editado no próprio app, em **Mais → Lojas**.
