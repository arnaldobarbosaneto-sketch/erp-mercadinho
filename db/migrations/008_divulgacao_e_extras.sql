-- ERP Mercadinho — migração 008: divulgação e extras.
-- Reajuste de preços em massa, vitrine pública (consulta de preço, pedido pelo WhatsApp e TV de ofertas)
-- e checklist da loja.
-- Rode UMA vez no SQL Editor do Supabase (depois da 007).

begin;

-- ============ VITRINE PÚBLICA ============
-- Só aparece para quem não tem login se a loja ligar a vitrine (desligada por padrão).
alter table public.lojas
  add column vitrine boolean not null default false,
  add column whatsapp text check (whatsapp is null or whatsapp ~ '^[0-9]{10,13}$'),
  add column endereco text;

-- preço que vale hoje para 1 unidade (promoção de preço sem quantidade mínima)
create function public._preco_hoje(p_produto produtos, p_dia date) returns numeric
language sql stable set search_path = public, pg_temp as $$
  select least(p_produto.preco_venda, coalesce((
    select min(pr.preco) from promocoes pr
    where pr.produto_id = p_produto.id and pr.user_id = p_produto.user_id and pr.ativo and pr.tipo = 'preco' and pr.a_partir_de <= 1
      and pr.inicio <= p_dia and (pr.fim is null or pr.fim >= p_dia)), p_produto.preco_venda))
$$;

-- tudo o que a vitrine mostra: nome, preço, promoção, foto e se tem na loja. Nada de custo nem estoque exato.
create function public.vitrine(p_loja_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  l lojas;
  v_dia date := (now() at time zone 'America/Fortaleza')::date;
begin
  select * into l from lojas where id = p_loja_id and ativo and vitrine;
  if l.id is null then raise exception 'Vitrine não encontrada ou desligada'; end if;
  return jsonb_build_object(
    'loja', jsonb_build_object('nome', l.nome, 'whatsapp', l.whatsapp, 'endereco', l.endereco),
    'produtos', (select coalesce(jsonb_agg(x order by x.nome), '[]'::jsonb) from (
      select p.id, p.nome, p.categoria, p.unidade, p.codigo_barras, p.foto_url, p.preco_venda,
             _preco_hoje(p, v_dia) as preco,
             (select pr.fim from promocoes pr where pr.produto_id = p.id and pr.user_id = l.user_id and pr.ativo and pr.tipo = 'preco' and pr.a_partir_de <= 1
                and pr.inicio <= v_dia and (pr.fim is null or pr.fim >= v_dia) order by pr.preco limit 1) as promo_ate,
             coalesce((select e.quantidade > 0 from estoques e where e.produto_id = p.id and e.loja_id = l.id and e.user_id = l.user_id), false)
               or exists (select 1 from kit_itens k where k.kit_id = p.id and k.user_id = l.user_id) as disponivel
      from produtos p
      where p.user_id = l.user_id and p.ativo) x));
end $$;

-- ============ REAJUSTE EM MASSA ============
-- modo 'percentual': preço atual + p_valor %; modo 'margem': custo + p_valor % (markup).
-- p_final99: arredonda para terminar em ,99 / ,49 (abaixo do valor calculado, nunca abaixo do custo).
create function public.reajustar_precos(p_produtos uuid[], p_modo text, p_valor numeric, p_final99 boolean default false) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_n int;
begin
  if p_modo not in ('percentual', 'margem') then raise exception 'Modo inválido'; end if;
  if p_valor is null or p_valor < -90 or p_valor > 1000 then raise exception 'Percentual fora do limite (-90%% a 1000%%)'; end if;
  if p_modo = 'margem' and p_valor < 0 then raise exception 'Margem não pode ser negativa'; end if;
  with novo as (
    select p.id, p.preco_custo,
           round(case when p_modo = 'percentual' then p.preco_venda else p.preco_custo end * (1 + p_valor / 100), 2) as bruto
    from produtos p
    where p.user_id = v_uid and p.id = any(p_produtos) and (p_modo = 'percentual' or p.preco_custo > 0)
  ), final as (
    select id, case
      when not p_final99 or bruto < 1 then bruto
      -- maior ,49 ou ,99 que não passa do calculado
      else greatest(case when bruto - floor(bruto) >= 0.99 then floor(bruto) + 0.99
                         when bruto - floor(bruto) >= 0.49 then floor(bruto) + 0.49
                         else floor(bruto) - 0.01 end, preco_custo) end as preco
    from novo
  )
  update produtos p set preco_venda = f.preco from final f where p.id = f.id and f.preco > 0;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ============ CHECKLIST DA LOJA ============
create table public.checklist_itens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  loja_id uuid not null references public.lojas on delete cascade,
  momento text not null default 'abrir' check (momento in ('abrir', 'fechar', 'semana')),
  texto text not null check (length(trim(texto)) > 0),
  ordem int not null default 0,
  ativo boolean not null default true
);
create table public.checklist_feitos (
  item_id uuid not null references public.checklist_itens on delete cascade,
  dia date not null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  feito_em timestamptz not null default now(),
  primary key (item_id, dia)
);
alter table public.checklist_itens enable row level security;
alter table public.checklist_feitos enable row level security;
create policy dono_tudo on public.checklist_itens for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and exists (select 1 from lojas l where l.id = loja_id and l.user_id = auth.uid()));
create policy dono_tudo on public.checklist_feitos for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and exists (select 1 from checklist_itens i where i.id = item_id and i.user_id = auth.uid()));
grant select, insert, update, delete on public.checklist_itens, public.checklist_feitos to authenticated;

-- ============ PERMISSÕES ============
revoke execute on function public._preco_hoje(produtos, date) from public, anon, authenticated;
revoke execute on function public.reajustar_precos(uuid[], text, numeric, boolean) from public, anon;
grant execute on function public.reajustar_precos(uuid[], text, numeric, boolean) to authenticated;
-- a vitrine é a única função aberta para quem não tem login
revoke execute on function public.vitrine(uuid) from public;
grant execute on function public.vitrine(uuid) to anon, authenticated;

commit;
