# ERP Mercadinho

Sistema de gestão para mercadinho, feito para usar no celular:

- **Painel**: faturamento, nº de vendas, ticket médio, lucro bruto e fiado a receber, por dia, semana, mês ou período.
- **Vender (PDV)**: leitor de código de barras (USB/Bluetooth ou câmera do celular), produtos por unidade ou por kg, desconto, troco, Pix/cartão/fiado e comprovante para impressora térmica (não fiscal).
- **Produtos**: cadastro com código de barras, preços, margem e estoque.
- **Fiado**: clientes, limite, saldo, extrato e recebimento.
- **Caixa**: abertura, sangria, suprimento, fechamento com conferência e cancelamento de venda.

App: **https://arnaldobarbosaneto-sketch.github.io/erp-mercadinho/**
No celular, abra o link e use "Adicionar à tela inicial" para ele virar um app.

## Como funciona

- **Banco de dados**: PostgreSQL no Supabase (projeto `tqdwveirghuvjivlstje`). O schema completo está em [`db/schema.sql`](db/schema.sql).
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
| `bi.itens_vendidos` | uma linha por item vendido: data, produto, categoria, quantidade, receita, custo, lucro, forma de pagamento |
| `bi.vendas` | uma linha por venda (inclui canceladas, com a coluna `cancelada`) |
| `bi.produtos` | cadastro, estoque e valor do estoque a custo |
| `bi.fiado_saldos` / `bi.fiado_lancamentos` | quanto cada cliente deve e o histórico |
| `bi.caixas` | aberturas e fechamentos, com diferença |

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
npm test         # testes das contas (dinheiro, kg, carrinho, períodos)
npm run build    # confere os tipos e gera docs/ (o que vai para o ar)
```

Testes do banco (precisa de um PostgreSQL local): `db/teste/supabase_stub.sql`, depois `db/schema.sql`, depois `db/teste/teste.sql`.

Para trocar o nome que aparece no topo e no comprovante, edite `NOME_LOJA` em `src/config.ts`.
