-- Roda DEPOIS de teste_007.sql e da migração 008.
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
       (select id from produtos where codigo_barras = '7891') arroz;

-- ===== reajuste em massa =====
update produtos set preco_custo = 4, preco_venda = 6 where codigo_barras = '7891';
select reajustar_precos(array[arroz], 'percentual', 10) from ids;
do $$ begin assert (select preco_venda from produtos where codigo_barras = '7891') = 6.60, '+10%'; end $$;
select reajustar_precos(array[arroz], 'percentual', 10, true) from ids;   -- 7,26 → 6,99
do $$ begin assert (select preco_venda from produtos where codigo_barras = '7891') = 6.99, 'final ,99'; end $$;
select reajustar_precos(array[arroz], 'margem', 65, true) from ids;       -- 4 × 1,65 = 6,60 → 6,49
do $$ begin assert (select preco_venda from produtos where codigo_barras = '7891') = 6.49, 'margem com final ,49'; end $$;
select reajustar_precos(array[arroz], 'margem', 0, true) from ids;        -- 4,00 → nunca abaixo do custo
do $$ begin assert (select preco_venda from produtos where codigo_barras = '7891') = 4, 'não fica abaixo do custo'; end $$;
select pg_temp.deve_falhar(format($q$select reajustar_precos(array['%s'::uuid], 'x', 1)$q$, arroz), 'Modo') from ids;
select pg_temp.deve_falhar(format($q$select reajustar_precos(array['%s'::uuid], 'percentual', -95)$q$, arroz), 'limite') from ids;
update produtos set preco_venda = 6.49 where codigo_barras = '7891';

-- ===== vitrine =====
select pg_temp.deve_falhar(format($q$select vitrine('%s')$q$, l1), 'desligada') from ids;
update lojas set vitrine = true, whatsapp = '84999990000' where id = (select l1 from ids);
select pg_temp.deve_falhar($q$update lojas set whatsapp = '(84) 9999' where vitrine$q$, 'whatsapp');
insert into promocoes (produto_id, tipo, preco, inicio, fim) select arroz, 'preco', 5.99, current_date, current_date + 3 from ids;
grant select on ids to anon;
reset role;

set role anon;
do $$
declare
  j jsonb := vitrine((select l1 from ids));
  a jsonb := (select x from jsonb_array_elements(j->'produtos') x where x->>'codigo_barras' = '7891');
begin
  assert j->'loja'->>'whatsapp' = '84999990000', 'whatsapp da loja';
  assert (a->>'preco')::numeric = 5.99 and (a->>'preco_venda')::numeric = 6.49 and (a->>'promo_ate')::date = current_date + 3, 'promoção na vitrine';
  assert not (a ? 'preco_custo') and not (a ? 'quantidade'), 'não mostra custo nem estoque';
  assert (select bool_and(x ? 'disponivel') from jsonb_array_elements(j->'produtos') x), 'disponível';
end $$;
select pg_temp.deve_falhar($q$select reajustar_precos('{}', 'percentual', 1)$q$, 'permission denied');
select pg_temp.deve_falhar($q$select count(*) from produtos$q$, 'permission denied');
reset role;

-- ===== checklist =====
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into checklist_itens (loja_id, momento, texto) select l1, 'abrir', 'Ligar o freezer' from ids;
insert into checklist_feitos (item_id, dia) select id, current_date from checklist_itens;
select pg_temp.deve_falhar($q$insert into checklist_feitos (item_id, dia) select id, current_date from checklist_itens$q$, 'duplicate');
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from checklist_itens) = 0, 'checklist de outro usuário'; end $$;
select pg_temp.deve_falhar(format($q$insert into checklist_itens (loja_id, texto) values ('%s', 'x')$q$, l1), 'row-level security') from ids;
reset role;

\echo TESTES DA 008 PASSARAM
