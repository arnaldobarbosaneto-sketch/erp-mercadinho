-- Roda DEPOIS de teste_006.sql e da migração 007.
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

create temp table ids as select (select id from lojas where nome = 'Loja principal') l1;
create temp table d0 as select dre('2000-01-01', '2100-01-01') d;

-- ===== taxas da maquininha =====
update lojas set taxa_debito = 2, taxa_credito = 4.5, taxa_pix = 1;
create temp table esperado as
select coalesce(sum(round(p.valor * case p.forma when 'debito' then 2 when 'credito' then 4.5 when 'pix' then 1 else 0 end / 100, 2)), 0) taxas
from venda_pagamentos p join vendas v on v.id = p.venda_id where v.cancelada_em is null;
create temp table d1 as select dre('2000-01-01', '2100-01-01') d;
do $$ begin
  assert (select taxas from esperado) > 0, 'há vendas no cartão/pix para testar';
  assert (select (d->>'taxas')::numeric from d1) = (select taxas from esperado), 'taxas no resultado';
  assert (select (d->>'resultado')::numeric from d1) = (select (d->>'resultado')::numeric from d0) - (select taxas from esperado), 'taxas reduzem o resultado';
  assert (select (d->>'perdas')::numeric from d1) = (select sum(round(-quantidade * custo_unitario, 2)) from estoque_movimentos where tipo = 'perda'), 'perdas no resultado';
  assert (select (d->>'outras_receitas')::numeric from d1) = (select coalesce(sum(valor), 0) from contas where tipo = 'receber' and categoria <> 'Devolução a fornecedor'),
    'crédito de devolução não é receita';
end $$;
select pg_temp.deve_falhar($q$update lojas set taxa_credito = 50$q$, 'taxa_credito');

-- ===== retirada do dono fica fora das despesas =====
select lancar_contas(p_loja_id => l1, p_tipo => 'pagar', p_descricao => 'Pró-labore', p_valor_total => 500, p_vencimento => current_date,
                     p_parcelas => 1, p_categoria => 'Retirada do dono', p_pago => true, p_forma => 'pix') from ids;
create temp table d2 as select dre('2000-01-01', '2100-01-01') d;
do $$ begin
  assert (select (d->>'despesas')::numeric from d2) = (select (d->>'despesas')::numeric from d1), 'retirada não é despesa';
  assert (select (d->>'retiradas')::numeric from d2) = 500, 'retirada separada';
  assert (select (d->>'resultado')::numeric from d2) = (select (d->>'resultado')::numeric from d1), 'resultado igual';
  assert (select (d->>'sobra')::numeric = (d->>'resultado')::numeric - 500 from d2), 'sobra depois da retirada';
end $$;

-- ===== relatórios =====
do $$
declare a jsonb := relatorio('abc', null, '2000-01-01', '2100-01-01');
begin
  assert jsonb_array_length(a) > 0, 'abc tem produtos';
  assert a->0->>'classe' = 'A', 'o que mais vende é A';
  assert (select sum((x->>'receita')::numeric) from jsonb_array_elements(a) x) =
         (select sum(i.total) from venda_itens i join vendas v on v.id = i.venda_id where v.cancelada_em is null), 'abc soma o faturamento';
  assert (select bool_and((x->>'acumulado')::numeric <= (x->>'total')::numeric) from jsonb_array_elements(a) x), 'acumulado';
end $$;
do $$
declare
  r jsonb := relatorio('parados', null, current_date + 1);   -- "sem venda desde amanhã" = todos com estoque
begin
  assert jsonb_array_length(r) = (select count(*) from (select produto_id from estoques e join produtos p on p.id = e.produto_id
                                   where p.ativo group by produto_id having sum(e.quantidade) > 0) x), 'parados';
  assert jsonb_array_length(relatorio('parados', null, '2000-01-01')) <
         (select count(*) from (select produto_id from estoques group by produto_id having sum(quantidade) > 0) x), 'vendidos não são parados';
end $$;
do $$
declare c jsonb := relatorio('categoria', null, '2000-01-01', '2100-01-01'); l jsonb := relatorio('loja', null, '2000-01-01', '2100-01-01');
begin
  assert (select sum((x->>'receita')::numeric) from jsonb_array_elements(c) x) = (select sum((x->>'receita')::numeric) from jsonb_array_elements(l) x), 'categoria e loja somam igual';
end $$;
-- produto com preço abaixo do custo aparece no prejuízo
update produtos set preco_venda = 1.5 where codigo_barras = '9001';   -- custo 2,00
do $$ begin
  assert (select count(*) from jsonb_array_elements(relatorio('prejuizo')) x where x->>'nome' like 'Sabão%') = 1, 'prejuízo';
end $$;
do $$
declare e jsonb := relatorio('equilibrio');
begin
  assert (e->>'dias_no_mes')::int between 28 and 31 and (e->>'margem') is not null, 'equilíbrio';
end $$;
do $$
declare p jsonb := relatorio('previsao');
begin
  assert jsonb_array_length(p) = 30, 'previsão de 30 dias';
  assert (p->0->>'dia')::date = current_date, 'começa hoje';
end $$;
select pg_temp.deve_falhar($q$select relatorio('xyz')$q$, 'desconhecido');

-- ===== extrato =====
insert into extrato (fitid, data, valor, descricao) values ('A1', current_date, -500, 'PIX ENVIADO'), ('A2', current_date, 120.5, 'REDE');
select pg_temp.deve_falhar($q$insert into extrato (fitid, data, valor) values ('A1', current_date, 1)$q$, 'duplicate');
update extrato set conta_id = (select id from contas where descricao = 'Pró-labore') where fitid = 'A1';

-- outro usuário não vê nada
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin
  assert (select count(*) from extrato) = 0, 'extrato de outro usuário';
end $$;
select pg_temp.deve_falhar(format($q$select relatorio('abc', '%s')$q$, l1), 'Loja') from ids;
reset role;
set role anon;
select pg_temp.deve_falhar($q$select relatorio('abc')$q$, 'permission denied');
reset role;
set role bi_leitura;
do $$ begin assert (select count(*) from bi.extrato where conta = 'Pró-labore') = 1, 'bi.extrato'; end $$;
reset role;

\echo TESTES DA 007 PASSARAM
