-- Roda DEPOIS da migração 028 (e dos testes anteriores, que criam a conta 1111, dona do sistema).
\set ON_ERROR_STOP on
\set QUIET on
create function pg_temp.deve_falhar(p_sql text, p_trecho text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'ERA PRA FALHAR: %', p_sql;
exception when others then
  if sqlerrm like 'ERA PRA FALHAR%' or position(p_trecho in sqlerrm) = 0 then raise exception 'Erro errado em [%]: %', p_sql, sqlerrm; end if;
end $$;
create function pg_temp.como(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;
update planos set ativo = true, preco = 35 where id = (select min(id) from planos);
insert into auth.users (id, email) values ('b2828282-2828-2828-2828-282828282828', 'paga@teste.com');
insert into assinaturas (dono_id, plano_id, status, vence_em) values ('b2828282-2828-2828-2828-282828282828', (select min(id) from planos), 'teste', current_date - 20);
create temp table t (n int, j jsonb); grant all on t to authenticated;

set role authenticated;
select pg_temp.como('b2828282-2828-2828-2828-282828282828');
select pg_temp.deve_falhar('select cobranca_criar(1, (select min(id) from planos))', 'desligado');
select pg_temp.deve_falhar($q$select plataforma_config_salvar_infinite('x')$q$, 'Só o dono do sistema');
select pg_temp.como('11111111-1111-1111-1111-111111111111');
select pg_temp.deve_falhar($q$select plataforma_config_salvar_infinite('com espaço')$q$, 'InfiniteTag');
select plataforma_config_salvar_infinite(' $loja-exemplo ');
do $$ begin assert plataforma_config_ver()->>'infinite_tag' = 'loja-exemplo', 'tira o $ e os espaços'; end $$;

select pg_temp.como('b2828282-2828-2828-2828-282828282828');
select pg_temp.deve_falhar('select cobranca_criar(0, (select min(id) from planos))', '1 a 12');
select pg_temp.deve_falhar('select cobranca_criar(1, -1)', 'Plano');
insert into t select 1, cobranca_criar(2, (select min(id) from planos));
insert into t select 2, cobranca_criar(1, (select min(id) from planos));
do $$ begin
  assert (minha_assinatura()->>'online')::boolean and minha_assinatura()->>'situacao' = 'bloqueada', 'ligado e vencida';
  assert (select (j->>'centavos')::int % 7000 = 0 and j->>'tag' = 'loja-exemplo' from t where n = 1), (select j::text from t where n = 1);
end $$;
-- a loja não confirma sozinha nem lê a tabela
select pg_temp.deve_falhar($q$select cobranca_paga((select (j->>'id')::uuid from t where n = 1), 'a', 'b', 999999)$q$, 'permission denied');
select pg_temp.deve_falhar('select * from cobrancas', 'permission denied');

reset role;
select pg_temp.como('');
select pg_temp.deve_falhar($q$select cobranca_paga((select (j->>'id')::uuid from t where n = 1), 'T1', 'F1', 100)$q$, 'menor');
select pg_temp.deve_falhar($q$select cobranca_paga(gen_random_uuid(), 'T1', 'F1', 999999)$q$, 'não encontrada');
do $$
declare a jsonb := (select j from t where n = 1); v int := (a->>'centavos')::int;
begin
  assert cobranca_paga((a->>'id')::uuid, 'T1', 'F1', v), 'primeira vez libera';
  assert not cobranca_paga((a->>'id')::uuid, 'T1', 'F1', v), 'aviso repetido não soma';
  assert not cobranca_paga((a->>'id')::uuid, 'T9', 'F9', v), 'cobrança vale uma vez';
  assert (select status = 'ativa' and vence_em = (current_date + interval '2 months')::date from assinaturas where dono_id = 'b2828282-2828-2828-2828-282828282828'), 'soma 2 meses a partir de hoje';
  assert (select count(*) from mensalidades where obs = 'InfinitePay' and status = 'confirmado') = 1;
end $$;
-- o mesmo pagamento não libera outra cobrança, nem trocando maiúsculas
select pg_temp.deve_falhar($q$select cobranca_paga((select (j->>'id')::uuid from t where n = 2), 't1', 'F2', 999999)$q$, 'duplicate');
select pg_temp.deve_falhar($q$select cobranca_paga((select (j->>'id')::uuid from t where n = 2), 'T2', 'f1', 999999)$q$, 'duplicate');
-- vazio desliga e volta o Pix manual
set role authenticated;
select pg_temp.como('11111111-1111-1111-1111-111111111111');
select plataforma_config_salvar_infinite('');
do $$ begin assert not (minha_assinatura()->>'online')::boolean, 'desligou'; end $$;
reset role;
-- conta nova nasce sem teste: só consulta até pagar
insert into auth.users (id, email) values ('b2929292-2929-2929-2929-292929292929', 'nova28@teste.com');
set role authenticated;
select pg_temp.como('b2929292-2929-2929-2929-292929292929');
do $$ begin assert minha_assinatura()->>'status' = 'teste' and minha_assinatura()->>'situacao' = 'bloqueada', minha_assinatura()::text; end $$;
reset role;
\echo TESTES DA 028 PASSARAM
