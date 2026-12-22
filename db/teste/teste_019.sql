-- Roda DEPOIS de teste_018.sql e da migração 019.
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

create temp table ids as
select (select id from lojas where nome = 'Loja principal' and user_id = '11111111-1111-1111-1111-111111111111') l1;
grant select on ids to authenticated;

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

-- produtos: novo com NCM sem o zero da frente (Excel), CEST e ICMS 500; existente sem NCM na linha mantém o que tinha
do $$
declare r jsonb;
begin
  r := importar_produtos((select l1 from ids), '[
    {"linha":2,"nome":"Queijo coalho","codigo_barras":"9900019","preco_venda":39.9,"unidade":"KG","ncm":"4069090","cest":"1702600","csosn":"500"},
    {"linha":3,"nome":"Arroz","codigo_barras":"7891","preco_venda":6.49},
    {"linha":4,"nome":"Feijão","codigo_barras":"9900020","preco_venda":8.5,"ncm":"0713.33.19"}]');
  assert r = '{"criados": 2, "atualizados": 1}', r::text;
  assert (select ncm || cest || csosn || cfop from produtos where codigo_barras = '9900019') = '04069090' || '1702600' || '500' || '5405', 'queijo';
  assert (select ncm || csosn || cfop from produtos where codigo_barras = '9900020') = '07133319' || '102' || '5102', 'feijão';
  assert (select ncm from produtos where codigo_barras = '7891') = '10063021', 'linha sem NCM não apaga';
end $$;
select pg_temp.deve_falhar(format($q$select importar_produtos('%s', '[{"linha":5,"nome":"X","preco_venda":1,"ncm":"1006"}]')$q$, (select l1 from ids)), 'Linha 5: o NCM tem 8 números');
select pg_temp.deve_falhar(format($q$select importar_produtos('%s', '[{"linha":6,"nome":"X","preco_venda":1,"csosn":"101"}]')$q$, (select l1 from ids)), 'Linha 6: ICMS (CSOSN)');
do $$ begin assert not exists (select 1 from produtos where nome = 'X'), 'linha com erro não entra'; end $$;

-- dados fiscais dos que já existem: pelo código ou pelo nome
do $$
declare r jsonb;
begin
  r := importar_fiscais('[{"linha":2,"codigo_barras":"7891","ncm":"10063021","csosn":"500"},{"linha":3,"nome":"feijão","cest":"1709500"}]');
  assert r = '{"criados": 0, "atualizados": 2}', r::text;
  assert (select csosn || cfop from produtos where codigo_barras = '7891') = '5005405', 'arroz passou para 500';
  assert (select ncm || cest from produtos where codigo_barras = '9900020') = '07133319' || '1709500', 'feijão ganhou CEST';
end $$;
select pg_temp.deve_falhar($q$select importar_fiscais('[{"linha":4,"codigo_barras":"7891"}]')$q$, 'Linha 4: falta o NCM');
select pg_temp.deve_falhar($q$select importar_fiscais('[{"linha":5,"codigo_barras":"000","ncm":"10063021"}]')$q$, 'Linha 5: produto não encontrado');

-- só o dono
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select pg_temp.deve_falhar($q$select importar_fiscais('[{"codigo_barras":"7891","ncm":"10063021"}]')$q$, 'Só o dono');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select pg_temp.deve_falhar($q$select importar_fiscais('[{"codigo_barras":"7891","ncm":"10063021"}]')$q$, 'produto não encontrado');
select pg_temp.deve_falhar($q$select _codigo_fiscal('1', 8, 'NCM', '1')$q$, 'permission denied');
reset role;
do $$ begin assert (select csosn from produtos where codigo_barras = '7891' and user_id = '11111111-1111-1111-1111-111111111111') = '500', 'outro dono não mexe'; end $$;

\echo TESTES DA 019 PASSARAM
