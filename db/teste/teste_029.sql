-- Roda DEPOIS da migração 029 (usa as contas criadas no teste da 026).
\set ON_ERROR_STOP on
\set QUIET on
insert into mensalidades (dono_id, valor, meses, status, confirmado_em, obs) values
  ('77777777-7777-7777-7777-777777777777', 35, 1, 'confirmado', '2026-12-31 23:30-03', 'InfinitePay'),
  ('77777777-7777-7777-7777-777777777777', 99, 1, 'informado', null, null);
set role anon;
do $$ begin perform plataforma_recebimentos(); raise exception 'ERA PRA FALHAR'; exception when insufficient_privilege then null; end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '77777777-7777-7777-7777-777777777777', false) \g /dev/null
do $$ begin perform plataforma_recebimentos(); raise exception 'ERA PRA FALHAR'; exception when others then if sqlerrm not like 'Só o dono do sistema%' then raise; end if; end $$;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false) \g /dev/null
do $$
declare r jsonb := (select x from jsonb_array_elements(plataforma_recebimentos()) x where x->>'loja' = 'Loja Sete' and x->>'origem' = 'InfinitePay');
begin
  assert r->>'dia' = '2026-12-31', 'o dia é o de Fortaleza: ' || coalesce(r::text, 'nulo');
  assert (r->>'valor')::numeric = 35;
  assert not exists (select 1 from jsonb_array_elements(plataforma_recebimentos()) x where (x->>'valor')::numeric = 99), 'só o confirmado conta';
end $$;
reset role;
\echo TODOS OS TESTES DA 029 PASSARAM
