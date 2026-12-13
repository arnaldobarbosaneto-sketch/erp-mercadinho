-- Roda DEPOIS de teste_010.sql e da migração 011.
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
       (select id from produtos where codigo_barras = '7891') arroz,
       gen_random_uuid() chave, gen_random_uuid() chave2;

-- mesma venda enviada duas vezes = uma venda só
create temp table v1 as
select finalizar_venda_chave(chave, now() - interval '2 hours', true, l1, format('[{"produto_id":"%s","quantidade":1}]', arroz)::jsonb, '[{"forma":"pix"}]'::jsonb) id from ids;
create temp table v2 as
select finalizar_venda_chave(chave, now() - interval '2 hours', true, l1, format('[{"produto_id":"%s","quantidade":1}]', arroz)::jsonb, '[{"forma":"pix"}]'::jsonb) id from ids;
do $$ begin
  assert (select id from v1) = (select id from v2), 'mesmo id';
  assert (select count(*) from vendas where chave = (select chave from ids)) = 1, 'gravada uma vez';
  assert (select criado_em from vendas where id = (select id from v1)) between now() - interval '2 hours 1 minute' and now() - interval '119 minutes', 'hora da venda';
end $$;
-- relógio do aparelho no futuro ou muito atrasado
create temp table v3 as
select finalizar_venda_chave(gen_random_uuid(), now() + interval '3 days', false, l1, format('[{"produto_id":"%s","quantidade":1}]', arroz)::jsonb, '[{"forma":"pix"}]'::jsonb) id from ids;
create temp table v4 as
select finalizar_venda_chave(gen_random_uuid(), now() - interval '90 days', false, l1, format('[{"produto_id":"%s","quantidade":1}]', arroz)::jsonb, '[{"forma":"pix"}]'::jsonb) id from ids;
do $$ begin
  assert (select criado_em from vendas where id = (select id from v3)) <= now(), 'nunca no futuro';
  assert (select criado_em from vendas where id = (select id from v4)) >= now() - interval '7 days 1 minute', 'no máximo 7 dias atrás';
end $$;

-- fiado acima do limite: online recusa, sem internet entra e fica registrado
insert into clientes (nome, limite_fiado) values ('Cliente com limite', 5);
select pg_temp.deve_falhar(format($q$select finalizar_venda_chave(gen_random_uuid(), now(), false, '%s', '[{"produto_id":"%s","quantidade":1}]'::jsonb, '[{"forma":"fiado"}]'::jsonb, 0, '%s')$q$,
  l1, arroz, (select id from clientes where nome = 'Cliente com limite')), 'Limite de fiado') from ids;
create temp table v5 as
select finalizar_venda_chave(chave2, now() - interval '1 hour', true, l1, format('[{"produto_id":"%s","quantidade":1}]', arroz)::jsonb, '[{"forma":"fiado"}]'::jsonb, 0,
                             (select id from clientes where nome = 'Cliente com limite')) id from ids;
do $$ begin
  assert (select count(*) from auditoria where acao = 'Fiado acima do limite (venda sem internet)') = 1, 'registrado';
  assert (select criado_em from fiado_lancamentos where venda_id = (select id from v5)) < now() - interval '59 minutes', 'fiado com a hora da venda';
  assert current_setting('erp.venda_offline', true) is distinct from '1', 'não vaza para a próxima venda';
end $$;
select pg_temp.deve_falhar($q$select finalizar_venda_chave(null, now(), false, gen_random_uuid(), '[]'::jsonb, '[]'::jsonb)$q$, 'sem código');
reset role;
set role anon;
select pg_temp.deve_falhar($q$select finalizar_venda_chave(gen_random_uuid(), now(), false, gen_random_uuid(), '[]'::jsonb, '[]'::jsonb)$q$, 'permission denied');
reset role;

\echo TESTES DA 011 PASSARAM
