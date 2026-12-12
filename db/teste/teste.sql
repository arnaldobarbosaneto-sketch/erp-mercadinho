\set ON_ERROR_STOP on
\set QUIET on

create function pg_temp.deve_falhar(p_sql text, p_trecho text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'ERA PRA FALHAR: %', p_sql;
exception when others then
  if sqlerrm like 'ERA PRA FALHAR%' or position(p_trecho in sqlerrm) = 0 then
    raise exception 'Erro errado em [%]: %', p_sql, sqlerrm;
  end if;
end $$;

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

-- cadastros (direto, como o app faz)
insert into produtos (codigo_barras, nome, unidade, preco_custo, preco_venda, estoque, estoque_minimo)
values ('7891', 'Arroz 1kg', 'UN', 3.50, 5.00, 10, 3),
       ('2001', 'Queijo coalho', 'KG', 28.00, 40.00, 2.5, 1),
       ('7892', 'Feijão (inativo)', 'UN', 5, 8, 5, 0);
update produtos set ativo = false where codigo_barras = '7892';
insert into clientes (nome, telefone, limite_fiado) values ('Dona Maria', '84999990000', 30), ('Seu João', null, null);

create temp table ids as
select (select id from produtos where codigo_barras = '7891') arroz,
       (select id from produtos where codigo_barras = '2001') queijo,
       (select id from produtos where codigo_barras = '7892') feijao,
       (select id from clientes where nome = 'Dona Maria') maria,
       (select id from clientes where nome = 'Seu João') joao;

-- 1. sem caixa aberto não vende
select pg_temp.deve_falhar(format($q$select finalizar_venda('[{"produto_id":"%s","quantidade":1}]', 'pix')$q$, arroz), 'Abra o caixa') from ids;

-- 2. caixa
select abrir_caixa(100);
select pg_temp.deve_falhar('select abrir_caixa(50)', 'Já existe um caixa aberto');

-- 3. venda em dinheiro, mesmo produto bipado 2x, queijo por kg
create temp table v1 as
select finalizar_venda(format('[{"produto_id":"%s","quantidade":1},{"produto_id":"%s","quantidade":1},{"produto_id":"%s","quantidade":0.350}]',
                              arroz, arroz, queijo)::jsonb, 'dinheiro', 0, null, 50) id from ids;
do $$ declare v vendas; begin
  select * into v from vendas where id = (select id from v1);
  assert v.subtotal = 24.00 and v.total = 24.00, 'total errado ' || v.total;
  assert v.troco = 26.00, 'troco errado ' || v.troco;
  assert (select count(*) from venda_itens where venda_id = v.id) = 2, 'itens não agrupados';
  assert (select estoque from produtos where codigo_barras = '7891') = 8, 'estoque arroz';
  assert (select estoque from produtos where codigo_barras = '2001') = 2.150, 'estoque queijo';
end $$;

-- 4. validações do PDV
select pg_temp.deve_falhar(format($q$select finalizar_venda('[{"produto_id":"%s","quantidade":1.5}]', 'pix')$q$, arroz), 'Quantidade inválida') from ids;
select pg_temp.deve_falhar(format($q$select finalizar_venda('[{"produto_id":"%s","quantidade":0}]', 'pix')$q$, arroz), 'Quantidade inválida') from ids;
select pg_temp.deve_falhar(format($q$select finalizar_venda('[{"produto_id":"%s","quantidade":1}]', 'pix')$q$, feijao), 'desativado') from ids;
select pg_temp.deve_falhar($q$select finalizar_venda('[{"produto_id":"00000000-0000-0000-0000-000000000000","quantidade":1}]', 'pix')$q$, 'não encontrado');
select pg_temp.deve_falhar($q$select finalizar_venda('[]', 'pix')$q$, 'não tem itens');
select pg_temp.deve_falhar(format($q$select finalizar_venda('[{"produto_id":"%s","quantidade":1}]', 'pix', 6)$q$, arroz), 'Desconto inválido') from ids;
select pg_temp.deve_falhar(format($q$select finalizar_venda('[{"produto_id":"%s","quantidade":1}]', 'boleto')$q$, arroz), 'Forma de pagamento') from ids;
select pg_temp.deve_falhar(format($q$select finalizar_venda('[{"produto_id":"%s","quantidade":2}]', 'dinheiro', 0, null, 5)$q$, arroz), 'Valor recebido menor') from ids;

-- 5. fiado com limite (Dona Maria: limite 30)
select pg_temp.deve_falhar(format($q$select finalizar_venda('[{"produto_id":"%s","quantidade":1}]', 'fiado')$q$, arroz), 'Escolha o cliente') from ids;
create temp table vf as
select finalizar_venda(format('[{"produto_id":"%s","quantidade":5}]', arroz)::jsonb, 'fiado', 0, maria) id from ids;   -- 25,00
select pg_temp.deve_falhar(format($q$select finalizar_venda('[{"produto_id":"%s","quantidade":2}]', 'fiado', 0, '%s')$q$, arroz, maria), 'Limite de fiado excedido') from ids;
do $$ begin
  assert (select saldo from vw_fiado_saldos where nome = 'Dona Maria') = 25, 'saldo fiado';
end $$;

-- 6. recebimento de fiado
select receber_fiado(maria, 10, 'dinheiro') from ids;
select pg_temp.deve_falhar(format($q$select receber_fiado('%s', 20, 'pix')$q$, maria), 'maior que a dívida') from ids;
select pg_temp.deve_falhar(format($q$select receber_fiado('%s', 0, 'pix')$q$, maria), 'maior que zero') from ids;
do $$ begin
  assert (select saldo from vw_fiado_saldos where nome = 'Dona Maria') = 15, 'saldo após pagamento';
end $$;

-- 7. venda pix com desconto e cancelamento
create temp table vp as
select finalizar_venda(format('[{"produto_id":"%s","quantidade":2}]', arroz)::jsonb, 'pix', 1) id from ids;   -- 10 - 1 = 9
do $$ begin
  assert (select total from vendas where id = (select id from vp)) = 9, 'desconto';
  assert (select estoque from produtos where codigo_barras = '7891') = 1, 'estoque antes de cancelar';
end $$;
select cancelar_venda(id) from vp;
select pg_temp.deve_falhar(format('select cancelar_venda(%L)', id), 'já cancelada') from vp;
do $$ begin
  assert (select estoque from produtos where codigo_barras = '7891') = 3, 'estoque não voltou';
end $$;

-- 8. sangria e suprimento; esperado = 100 + 24 (venda dinheiro) + 10 (fiado em dinheiro) + 5 - 20 = 119
select movimentar_caixa('sangria', 20, 'pagou entregador');
select movimentar_caixa('suprimento', 5);
select pg_temp.deve_falhar($q$select movimentar_caixa('retirada', 5)$q$, 'Tipo inválido');
do $$ declare r jsonb := resumo_caixa(); begin
  assert (r->>'dinheiro_esperado')::numeric = 119, 'esperado ' || (r->>'dinheiro_esperado');
  assert (r->>'qtd_vendas')::int = 2, 'qtd vendas no caixa';
  assert (r->'por_forma'->>'fiado')::numeric = 25, 'por forma';
end $$;

-- 9. painel do dia
do $$ declare p jsonb := painel(current_date - 1, current_date + 1); begin
  assert (p->>'faturamento')::numeric = 49, 'faturamento ' || (p->>'faturamento');           -- 24 + 25 (pix cancelado fora)
  assert (p->>'qtd_vendas')::int = 2, 'qtd';
  -- custo: arroz 7 un x 3,50 = 24,50; queijo 0,35 x 28 = 9,80 -> lucro = 49 - 34,30 = 14,70
  assert (p->>'lucro_bruto')::numeric = 14.70, 'lucro ' || (p->>'lucro_bruto');
  assert (p->>'fiado_a_receber')::numeric = 15, 'fiado a receber';
  assert (p->>'clientes_devendo')::int = 1, 'clientes devendo';
  assert jsonb_array_length(p->'abaixo_minimo') = 1, 'abaixo do mínimo (arroz 3 <= 3) ' || (p->'abaixo_minimo')::text;
end $$;

-- 10. o app não grava direto nas tabelas de dinheiro
select pg_temp.deve_falhar(format($q$insert into vendas (caixa_id, forma_pagamento, subtotal, total) values ('%s','pix',1,1)$q$,
                                  (select id from caixas)), 'permission denied');
select pg_temp.deve_falhar('update vendas set total = 0', 'permission denied');
select pg_temp.deve_falhar('delete from produtos', 'permission denied');
do $$ begin
  assert (select total from vendas where id = (select id from v1)) = 24, 'update direto alterou venda';
end $$;
select pg_temp.deve_falhar($q$select _saldo_fiado(null)$q$, 'permission denied');

-- 11. fechar caixa
do $$ declare r jsonb := fechar_caixa(118); begin
  assert (r->>'diferenca')::numeric = -1, 'diferença ' || (r->>'diferenca');
end $$;
select pg_temp.deve_falhar(format('select cancelar_venda(%L)', id), 'caixa aberto') from v1;
select pg_temp.deve_falhar(format($q$select receber_fiado('%s', 5, 'dinheiro')$q$, maria), 'Abra o caixa') from ids;
select receber_fiado(maria, 5, 'pix') from ids;   -- pix sem caixa pode

-- 12. outro usuário não vê nada
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin
  assert (select count(*) from produtos) = 0 and (select count(*) from vendas) = 0
     and (select count(*) from vw_fiado_saldos) = 0, 'vazou dado entre usuários';
  assert (painel(current_date - 1, current_date + 1)->>'faturamento')::numeric = 0, 'painel vazou';
end $$;
select pg_temp.deve_falhar(format('select cancelar_venda(%L)', id), 'não encontrada') from v1;

-- 13. sem login
reset request.jwt.claim.sub;
select pg_temp.deve_falhar('select painel(current_date, current_date)', 'Faça login');
reset role;

-- 14. BI: bi_leitura lê as visões, não as tabelas
set role bi_leitura;
do $$ begin
  assert (select count(*) from bi.vendas) = 3, 'bi.vendas';
  assert (select sum(receita) from bi.itens_vendidos) = 49, 'bi.itens_vendidos';
  assert (select saldo from bi.fiado_saldos where cliente = 'Dona Maria') = 10, 'bi.fiado_saldos';
  assert (select diferenca from bi.caixas) = -1, 'bi.caixas';
end $$;
select pg_temp.deve_falhar('select * from public.vendas', 'permission denied');
reset role;
set role anon;
select pg_temp.deve_falhar('select * from bi.vendas', 'permission denied');
select pg_temp.deve_falhar('select painel(current_date, current_date)', 'permission denied');
reset role;

\echo TODOS OS TESTES PASSARAM
