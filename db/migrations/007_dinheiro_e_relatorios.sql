-- Fase 6: dinheiro e relatórios.
-- Taxas da maquininha, retiradas do dono, perdas e taxas no resultado, extrato do banco (OFX) e relatórios.
-- Rode UMA vez no SQL Editor do Supabase (depois da 006).

begin;

-- ============ TAXAS DA MAQUININHA ============
alter table public.lojas
  add column taxa_debito numeric(5,2) not null default 0 check (taxa_debito between 0 and 30),
  add column taxa_credito numeric(5,2) not null default 0 check (taxa_credito between 0 and 30),
  add column taxa_pix numeric(5,2) not null default 0 check (taxa_pix between 0 and 30);

-- taxa estimada de cada pagamento de venda (percentual da loja sobre o valor)
create function public._taxas(p_uid uuid, p_loja uuid, p_inicio date, p_fim date) returns numeric
language sql stable set search_path = public, pg_temp as $$
  select coalesce(sum(round(p.valor * case p.forma when 'debito' then l.taxa_debito when 'credito' then l.taxa_credito
                                                    when 'pix' then l.taxa_pix else 0 end / 100, 2)), 0)
  from venda_pagamentos p
  join vendas v on v.id = p.venda_id
  join lojas l on l.id = v.loja_id
  where v.user_id = p_uid and v.cancelada_em is null and (p_loja is null or v.loja_id = p_loja)
    and (v.criado_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim
$$;

-- ============ RESULTADO (DRE) ============
-- Novidades: taxas da maquininha, perdas, retiradas do dono separadas das despesas,
-- e crédito de devolução a fornecedor fora das "outras receitas" (é dinheiro de volta, não lucro).
create or replace function public.dre(p_inicio date, p_fim date, p_loja_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_bruta numeric;
  v_desc numeric;
  v_dev numeric;
  v_dev_custo numeric;
  v_cmv numeric;
  v_desp numeric;
  v_outras numeric;
  v_retiradas numeric;
  v_taxas numeric;
  v_perdas numeric;
  v_resultado numeric;
begin
  if p_loja_id is not null then perform _exigir_loja(v_uid, p_loja_id); end if;
  select coalesce(sum(subtotal), 0), coalesce(sum(desconto), 0) into v_bruta, v_desc
  from vendas where user_id = v_uid and cancelada_em is null and (p_loja_id is null or loja_id = p_loja_id)
    and (criado_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim;
  select coalesce(sum(valor), 0), coalesce(sum(custo), 0) into v_dev, v_dev_custo
  from devolucoes where user_id = v_uid and (p_loja_id is null or loja_id = p_loja_id)
    and (criado_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim;
  select coalesce(sum(round(i.custo_unitario * i.quantidade, 2)), 0) - v_dev_custo into v_cmv
  from venda_itens i join vendas v on v.id = i.venda_id
  where v.user_id = v_uid and v.cancelada_em is null and (p_loja_id is null or v.loja_id = p_loja_id)
    and (v.criado_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim;
  select coalesce(sum(valor) filter (where tipo = 'pagar' and categoria not in ('Mercadoria', 'Retirada do dono')), 0),
         coalesce(sum(valor) filter (where tipo = 'pagar' and categoria = 'Retirada do dono'), 0),
         coalesce(sum(valor) filter (where tipo = 'receber' and categoria <> 'Devolução a fornecedor'), 0)
    into v_desp, v_retiradas, v_outras
  from contas where user_id = v_uid and (p_loja_id is null or loja_id = p_loja_id) and vencimento between p_inicio and p_fim;
  v_taxas := _taxas(v_uid, p_loja_id, p_inicio, p_fim);
  select coalesce(sum(round(-quantidade * coalesce(custo_unitario, 0), 2)), 0) into v_perdas
  from estoque_movimentos where user_id = v_uid and tipo = 'perda' and (p_loja_id is null or loja_id = p_loja_id)
    and (criado_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim;
  v_resultado := v_bruta - v_desc - v_dev - v_cmv - v_taxas - v_perdas - v_desp + v_outras;

  return jsonb_build_object(
    'receita_bruta', v_bruta,
    'descontos', v_desc,
    'devolucoes', v_dev,
    'receita_liquida', v_bruta - v_desc - v_dev,
    'cmv', v_cmv,
    'lucro_bruto', v_bruta - v_desc - v_dev - v_cmv,
    'taxas', v_taxas,
    'perdas', v_perdas,
    'despesas', v_desp,
    'despesas_por_categoria', (select coalesce(jsonb_agg(x order by x.total desc), '[]'::jsonb) from (
                                 select categoria, sum(valor) as total from contas
                                 where user_id = v_uid and tipo = 'pagar' and categoria not in ('Mercadoria', 'Retirada do dono')
                                   and (p_loja_id is null or loja_id = p_loja_id) and vencimento between p_inicio and p_fim
                                 group by categoria) x),
    'outras_receitas', v_outras,
    'resultado', v_resultado,
    'retiradas', v_retiradas,
    'sobra', v_resultado - v_retiradas);
end $$;

-- ============ EXTRATO DO BANCO (OFX) ============
create table public.extrato (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  fitid text not null,                       -- identificador do lançamento no banco (evita importar duas vezes)
  data date not null,
  valor numeric(12,2) not null,              -- negativo = saiu da conta
  descricao text,
  conta_id uuid references public.contas on delete set null,
  ignorado boolean not null default false,   -- conferido sem conta (ex.: repasse da maquininha)
  criado_em timestamptz not null default now(),
  unique (user_id, fitid)
);
alter table public.extrato enable row level security;
create policy dono_tudo on public.extrato for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.extrato to authenticated;

-- ============ RELATÓRIOS ============
-- Um só ponto de entrada; p_tipo escolhe o relatório. Datas no fuso de Fortaleza (mesmo do RN).
create function public.relatorio(p_tipo text, p_loja_id uuid default null, p_inicio date default null, p_fim date default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_hoje date := (now() at time zone 'America/Fortaleza')::date;
  v_ini date := coalesce(p_inicio, v_hoje - 29);
  v_fim date := coalesce(p_fim, v_hoje);
  v_fixas numeric;
  v_margem numeric;
  v_mes numeric;
begin
  if p_loja_id is not null then perform _exigir_loja(v_uid, p_loja_id); end if;

  if p_tipo = 'abc' then
    -- curva ABC: A = produtos que somam os primeiros 80% do faturamento, B até 95%, C o resto
    return (select coalesce(jsonb_agg(x order by x.receita desc), '[]'::jsonb) from (
      select *, case when acumulado - receita < total * 0.8 then 'A' when acumulado - receita < total * 0.95 then 'B' else 'C' end as classe
      from (
        select i.produto_id, max(i.descricao) as nome, sum(i.quantidade) as quantidade, sum(i.total) as receita,
               sum(i.total - round(i.custo_unitario * i.quantidade, 2)) as lucro,
               sum(sum(i.total)) over (order by sum(i.total) desc, i.produto_id) as acumulado,
               sum(sum(i.total)) over () as total
        from venda_itens i join vendas v on v.id = i.venda_id
        where v.user_id = v_uid and v.cancelada_em is null and (p_loja_id is null or v.loja_id = p_loja_id)
          and (v.criado_em at time zone 'America/Fortaleza')::date between v_ini and v_fim
        group by i.produto_id) s) x);

  elsif p_tipo = 'parados' then
    -- com estoque e sem venda desde v_ini: dinheiro parado na prateleira
    return (select coalesce(jsonb_agg(x order by x.valor_parado desc), '[]'::jsonb) from (
      select p.id as produto_id, p.nome, p.unidade, sum(e.quantidade) as quantidade,
             round(sum(e.quantidade) * p.preco_custo, 2) as valor_parado,
             (select max(v.criado_em) from venda_itens i join vendas v on v.id = i.venda_id
              where i.produto_id = p.id and v.cancelada_em is null and (p_loja_id is null or v.loja_id = p_loja_id)) as ultima_venda
      from produtos p join estoques e on e.produto_id = p.id and (p_loja_id is null or e.loja_id = p_loja_id)
      where p.user_id = v_uid and p.ativo
      group by p.id
      having sum(e.quantidade) > 0 and not exists (
        select 1 from venda_itens i join vendas v on v.id = i.venda_id
        where i.produto_id = p.id and v.cancelada_em is null and (p_loja_id is null or v.loja_id = p_loja_id)
          and (v.criado_em at time zone 'America/Fortaleza')::date >= v_ini)) x);

  elsif p_tipo in ('categoria', 'loja') then
    return (select coalesce(jsonb_agg(x order by x.lucro desc), '[]'::jsonb) from (
      select case when p_tipo = 'categoria' then coalesce(p.categoria, 'Sem categoria') else l.nome end as nome,
             sum(i.total) as receita, sum(round(i.custo_unitario * i.quantidade, 2)) as custo,
             sum(i.total - round(i.custo_unitario * i.quantidade, 2)) as lucro,
             round(100 * sum(i.total - round(i.custo_unitario * i.quantidade, 2)) / nullif(sum(i.total), 0), 1) as margem
      from venda_itens i join vendas v on v.id = i.venda_id
      join produtos p on p.id = i.produto_id join lojas l on l.id = v.loja_id
      where v.user_id = v_uid and v.cancelada_em is null and (p_loja_id is null or v.loja_id = p_loja_id)
        and (v.criado_em at time zone 'America/Fortaleza')::date between v_ini and v_fim
      group by 1) x);

  elsif p_tipo = 'prejuizo' then
    -- vendido abaixo do custo no período (preço, promoção ou desconto de atacado) e preço atual abaixo do custo
    return (select coalesce(jsonb_agg(x order by x.prejuizo desc), '[]'::jsonb) from (
      select p.id as produto_id, p.nome, p.preco_custo, p.preco_venda,
             coalesce(s.quantidade, 0) as quantidade, coalesce(s.prejuizo, 0) as prejuizo
      from produtos p
      left join (
        select i.produto_id, sum(i.quantidade) as quantidade, sum(round(i.custo_unitario * i.quantidade, 2) - i.total) as prejuizo
        from venda_itens i join vendas v on v.id = i.venda_id
        where v.user_id = v_uid and v.cancelada_em is null and (p_loja_id is null or v.loja_id = p_loja_id)
          and (v.criado_em at time zone 'America/Fortaleza')::date between v_ini and v_fim
          and i.total < round(i.custo_unitario * i.quantidade, 2)
        group by i.produto_id) s on s.produto_id = p.id
      where p.user_id = v_uid and p.ativo and (s.produto_id is not null or (p.preco_custo > 0 and p.preco_venda < p.preco_custo))) x);

  elsif p_tipo = 'equilibrio' then
    -- despesas fixas: média mensal dos 3 meses fechados anteriores (sem mercadoria e sem retirada)
    select coalesce(sum(valor), 0) / 3 into v_fixas from contas
    where user_id = v_uid and tipo = 'pagar' and categoria not in ('Mercadoria', 'Retirada do dono')
      and (p_loja_id is null or loja_id = p_loja_id)
      and vencimento >= (date_trunc('month', v_hoje) - interval '3 months')::date and vencimento < date_trunc('month', v_hoje)::date;
    -- margem de contribuição dos últimos 90 dias (já tirando as taxas da maquininha)
    select (sum(i.total) - sum(round(i.custo_unitario * i.quantidade, 2)) - _taxas(v_uid, p_loja_id, v_hoje - 89, v_hoje)) / nullif(sum(i.total), 0)
      into v_margem
    from venda_itens i join vendas v on v.id = i.venda_id
    where v.user_id = v_uid and v.cancelada_em is null and (p_loja_id is null or v.loja_id = p_loja_id)
      and (v.criado_em at time zone 'America/Fortaleza')::date between v_hoje - 89 and v_hoje;
    select coalesce(sum(total), 0) into v_mes from vendas
    where user_id = v_uid and cancelada_em is null and (p_loja_id is null or loja_id = p_loja_id)
      and (criado_em at time zone 'America/Fortaleza')::date between date_trunc('month', v_hoje)::date and v_hoje;
    return jsonb_build_object(
      'despesas_fixas', round(v_fixas, 2),
      'margem', round(100 * coalesce(v_margem, 0), 1),
      'ponto_equilibrio', case when v_margem > 0 then round(v_fixas / v_margem, 2) end,
      'vendido_no_mes', v_mes,
      'dia_do_mes', extract(day from v_hoje)::int,
      'dias_no_mes', extract(day from (date_trunc('month', v_hoje) + interval '1 month - 1 day'))::int);

  elsif p_tipo = 'previsao' then
    -- próximos 30 dias: vendas previstas pela média do mesmo dia da semana nas últimas 8 semanas
    -- (sem fiado, que não entra na hora), mais contas a receber e menos contas a pagar em aberto
    return (select coalesce(jsonb_agg(x order by x.dia), '[]'::jsonb) from (
      select d::date as dia,
             coalesce((select round(sum(p.valor) / 8, 2) from venda_pagamentos p join vendas v on v.id = p.venda_id
                       where v.user_id = v_uid and v.cancelada_em is null and p.forma <> 'fiado'
                         and (p_loja_id is null or v.loja_id = p_loja_id)
                         and (v.criado_em at time zone 'America/Fortaleza')::date between v_hoje - 56 and v_hoje - 1
                         and extract(dow from (v.criado_em at time zone 'America/Fortaleza')) = extract(dow from d)), 0) as vendas,
             coalesce((select sum(valor) from contas where user_id = v_uid and tipo = 'receber' and pago_em is null
                         and (p_loja_id is null or loja_id = p_loja_id)
                         and (vencimento = d::date or (d::date = v_hoje and vencimento < v_hoje))), 0) as receber,
             coalesce((select sum(valor) from contas where user_id = v_uid and tipo = 'pagar' and pago_em is null
                         and (p_loja_id is null or loja_id = p_loja_id)
                         and (vencimento = d::date or (d::date = v_hoje and vencimento < v_hoje))), 0) as pagar
      from generate_series(v_hoje, v_hoje + 29, interval '1 day') d) x);

  else
    raise exception 'Relatório desconhecido: %', p_tipo;
  end if;
end $$;

-- ============ PERMISSÕES ============
revoke execute on function public._taxas(uuid, uuid, date, date) from public, anon, authenticated;
revoke execute on function public.relatorio(text, uuid, date, date) from public, anon;
grant execute on function public.relatorio(text, uuid, date, date) to authenticated;

-- ============ BI ============
create view bi.extrato as
select e.data, e.valor, e.descricao, e.ignorado, c.descricao as conta, c.categoria
from public.extrato e left join public.contas c on c.id = e.conta_id;
grant select on bi.extrato to bi_leitura;

commit;
