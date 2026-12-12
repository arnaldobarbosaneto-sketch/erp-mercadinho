-- Roda DEPOIS de teste_005.sql e da migração 006.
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

create temp table ids as
select (select id from lojas where nome = 'Loja principal') l1,
       (select id from produtos where codigo_barras = '9001') sabao,      -- custo 2,00
       (select id from produtos where codigo_barras = '7891') arroz,
       (select id from fornecedores limit 1) forn;
create function pg_temp.est(p uuid) returns numeric language sql as $$
  select coalesce((select quantidade from estoques where produto_id = p and loja_id = (select l1 from ids)), 0) $$;
create temp table antes as select pg_temp.est(sabao) sabao from ids;

-- ===== perdas =====
select registrar_perda(l1, sabao, 2, 'Embalagem rasgada') from ids;
do $$ begin
  assert pg_temp.est((select sabao from ids)) = (select sabao from antes) - 2, 'perda baixa o estoque';
  assert (select custo_unitario = 2 and motivo = 'Embalagem rasgada' from estoque_movimentos where tipo = 'perda'), 'perda pelo custo';
end $$;
select pg_temp.deve_falhar(format($q$select registrar_perda('%s', '%s', 1.5, 'x')$q$, l1, sabao), 'Quantidade inválida') from ids;
select pg_temp.deve_falhar(format($q$select registrar_perda('%s', '%s', 1, ' ')$q$, l1, sabao), 'motivo') from ids;

-- ===== devolução ao fornecedor vira crédito =====
select devolver_ao_fornecedor(l1, sabao, 3, forn, 'Avaria') from ids;
do $$ begin
  assert pg_temp.est((select sabao from ids)) = (select sabao from antes) - 5, 'devolução baixa o estoque';
  assert (select tipo = 'receber' and valor = 6 and categoria = 'Devolução a fornecedor' from contas where descricao like 'Crédito com %Sabão%'), 'crédito com o fornecedor';
end $$;
select devolver_ao_fornecedor(l1, sabao, 1, forn, null, false) from ids;
do $$ begin assert (select count(*) from contas where descricao like 'Crédito com %') = 1, 'sem crédito quando pedir'; end $$;

-- ===== embalagens, custos e sugestão =====
insert into embalagens (codigo_barras, produto_id, fator, descricao) select '17891', arroz, 12, 'Fardo' from ids;
select pg_temp.deve_falhar(format($q$insert into embalagens (codigo_barras, produto_id, fator) values ('17892', '%s', 0)$q$, arroz), 'check') from ids;
do $$ declare s jsonb := sugestao_compra((select l1 from ids), 7); begin
  assert jsonb_typeof(s) = 'array', 'sugestão';
  assert (select count(*) from vw_custos) > 0, 'histórico de custos';
end $$;
select definir_estoque_minimo(l1, arroz, 1000) from ids;
do $$ declare s jsonb := sugestao_compra((select l1 from ids), 7); r jsonb; begin
  select x into r from jsonb_array_elements(s) x where x->>'produto_id' = (select arroz from ids)::text;
  assert (r->>'comprar')::numeric >= 1000 - pg_temp.est((select arroz from ids)), format('sugestão do arroz %s', r);
  assert (r->>'comprar')::numeric = trunc((r->>'comprar')::numeric), 'unidade inteira';
end $$;
select pg_temp.deve_falhar(format('select sugestao_compra(%L, 0)', l1), 'Dias de estoque') from ids;

-- ===== segurança =====
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from embalagens) + (select count(*) from vw_custos) = 0, 'vazou'; end $$;
select pg_temp.deve_falhar(format($q$select registrar_perda(l.id, '%s', 1, 'x') from lojas l$q$, sabao), 'Produto não encontrado') from ids;
reset role;
set role bi_leitura;
do $$ begin assert (select count(*) from bi.perdas) = 3, 'bi.perdas'; end $$;
reset role;

\echo TESTES DA 006 PASSARAM
