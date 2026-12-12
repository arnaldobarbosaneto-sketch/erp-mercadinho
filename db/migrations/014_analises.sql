-- ERP Mercadinho — migração 014: análises, previsões e alertas.
-- Uma função analise(tipo) com dezenas de relatórios e análises inteligentes (cada uma devolve colunas + linhas),
-- a central de alertas, sugestões de preço e de estoque mínimo, resumo do dia e histórico de vendas importado.
-- Rode UMA vez no SQL Editor do Supabase (depois da 013).

begin;

-- margem que o dono quer em cada categoria (o resto usa a margem padrão)
alter table public.financeiro_config add column margem_alvo numeric(5,2) not null default 30 check (margem_alvo between 1 and 90);
create table public.margens_alvo (
  dono_id uuid not null default public._dono() references auth.users on delete cascade,
  categoria text not null check (length(trim(categoria)) > 0),
  margem numeric(5,2) not null check (margem between 1 and 90),
  primary key (dono_id, categoria)
);
-- vendas de antes do sistema (totais por dia, trazidos de planilha): entram nos gráficos e nas previsões
create table public.vendas_historico (
  dono_id uuid not null default public._dono() references auth.users on delete cascade,
  loja_id uuid not null references public.lojas on delete cascade,
  dia date not null,
  total numeric(12,2) not null check (total >= 0),
  vendas int not null default 0 check (vendas >= 0),
  primary key (loja_id, dia)
);
do $$
declare t text;
begin
  foreach t in array array['margens_alvo', 'vendas_historico'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy dono on public.%I for all to authenticated using (dono_id = (select public._dono()) and (select public._papel()) = ''dono'') with check (dono_id = (select public._dono()) and (select public._papel()) = ''dono'')', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- ============ BASES ============
create function public._vp(p_dono uuid, p_loja uuid, p_ini date, p_fim date)
returns table (id uuid, loja_id uuid, cliente_id uuid, vendedor_id uuid, caixa_id uuid, total numeric, desconto numeric, criado_em timestamptz, dia date, hora int, dow int)
language sql stable security definer set search_path = public, pg_temp as $$
  select v.id, v.loja_id, v.cliente_id, v.vendedor_id, v.caixa_id, v.total, v.desconto, v.criado_em,
         (v.criado_em at time zone 'America/Fortaleza')::date, extract(hour from v.criado_em at time zone 'America/Fortaleza')::int,
         extract(dow from v.criado_em at time zone 'America/Fortaleza')::int
  from vendas v
  where v.user_id = p_dono and v.cancelada_em is null and (p_loja is null or v.loja_id = p_loja)
    and v.criado_em >= (p_ini::timestamp at time zone 'America/Fortaleza') and v.criado_em < ((p_fim + 1)::timestamp at time zone 'America/Fortaleza')
$$;

create function public._ip(p_dono uuid, p_loja uuid, p_ini date, p_fim date)
returns table (venda_id uuid, produto_id uuid, nome text, categoria text, quantidade numeric, receita numeric, custo numeric, preco numeric, custo_unit numeric, vendedor_id uuid, dia date)
language sql stable security definer set search_path = public, pg_temp as $$
  select i.venda_id, i.produto_id, coalesce(p.nome, i.descricao), coalesce(nullif(p.categoria, ''), 'Sem categoria'), i.quantidade, i.total,
         round(i.custo_unitario * i.quantidade, 2), i.preco_unitario, i.custo_unitario, v.vendedor_id, v.dia
  from _vp(p_dono, p_loja, p_ini, p_fim) v join venda_itens i on i.venda_id = v.id left join produtos p on p.id = i.produto_id
$$;

-- faturamento por dia, somando o histórico importado nos dias sem venda no sistema
create function public._fat_dia(p_dono uuid, p_loja uuid, p_ini date, p_fim date)
returns table (dia date, total numeric, vendas bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  select dia, sum(total), sum(vendas) from (
    select dia, sum(total) as total, count(*) as vendas from _vp(p_dono, p_loja, p_ini, p_fim) group by dia
    union all
    select h.dia, sum(h.total), sum(h.vendas) from vendas_historico h
    where h.dono_id = p_dono and (p_loja is null or h.loja_id = p_loja) and h.dia between p_ini and p_fim
      and not exists (select 1 from _vp(p_dono, h.loja_id, h.dia, h.dia))
    group by h.dia) t group by dia
$$;

create function public._margem_alvo(p_dono uuid, p_categoria text) returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select margem from margens_alvo where dono_id = p_dono and categoria = p_categoria),
                  (select margem_alvo from financeiro_config where dono_id = p_dono), 30)
$$;

create function public._metricas(p_dono uuid, p_loja uuid, p_ini date, p_fim date) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'faturamento', coalesce((select sum(total) from _fat_dia(p_dono, p_loja, p_ini, p_fim)), 0),
    'vendas', coalesce((select sum(vendas) from _fat_dia(p_dono, p_loja, p_ini, p_fim)), 0),
    'ticket', (select round(avg(total), 2) from _vp(p_dono, p_loja, p_ini, p_fim)),
    'itens', coalesce((select sum(quantidade) from _ip(p_dono, p_loja, p_ini, p_fim)), 0),
    'lucro', coalesce((select sum(receita - custo) from _ip(p_dono, p_loja, p_ini, p_fim)), 0),
    'descontos', coalesce((select sum(desconto) from _vp(p_dono, p_loja, p_ini, p_fim)), 0),
    'clientes', (select count(distinct cliente_id) from _vp(p_dono, p_loja, p_ini, p_fim)))
$$;

-- vendido por dia em média para cada dia da semana (últimas 8 semanas, ou desde a 1ª venda)
create function public._media_dow(p_dono uuid, p_loja uuid) returns table (dow int, media numeric, minimo numeric, maximo numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  with h as (select (now() at time zone 'America/Fortaleza')::date as hoje),
  d as (
    select g::date as dia, extract(dow from g)::int as dow, coalesce(f.total, 0) as total
    from h, generate_series(greatest(h.hoje - 56, (select min(dia) from _fat_dia(p_dono, p_loja, h.hoje - 56, h.hoje - 1))), h.hoje - 1, interval '1 day') g
    left join _fat_dia(p_dono, p_loja, h.hoje - 56, h.hoje - 1) f on f.dia = g::date)
  select dow, round(avg(total), 2), min(total), max(total) from d group by dow
$$;

create function public._t(p_cols jsonb, p_linhas jsonb, p_resumo text default null) returns jsonb
language sql immutable as $$ select jsonb_build_object('colunas', p_cols, 'linhas', coalesce(p_linhas, '[]'::jsonb), 'resumo', p_resumo) $$;

-- ============ ANÁLISES ============
-- formatos das colunas: texto, dinheiro, qtd, int, pct, data, auto (usa o campo _f da linha)
create function public.analise(p_tipo text, p_loja_id uuid default null, p_inicio date default null, p_fim date default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  l uuid := p_loja_id;
  hoje date := (now() at time zone 'America/Fortaleza')::date;
  i date := coalesce(p_inicio, (now() at time zone 'America/Fortaleza')::date - 29);
  f date := coalesce(p_fim, (now() at time zone 'America/Fortaleza')::date);
  dias int;
  cfg record;
  a jsonb;
  b jsonb;
  nomes_dia text[] := array['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
begin
  perform _exigir_dono();
  if l is not null then perform _exigir_loja(u, l); end if;
  if i > f then raise exception 'O início vem depois do fim'; end if;
  dias := f - i + 1;
  select * into cfg from financeiro_config where dono_id = u;

  -- ===== RELATÓRIOS =====
  if p_tipo = 'por_hora' then
    return _t('[["hora","Hora","texto"],["vendas","Vendas","int"],["total","Vendeu","dinheiro"],["ticket","Ticket","dinheiro"],["pct","Do total","pct"]]',
      (select jsonb_agg(x order by x.h) from (select hora as h, lpad(hora::text, 2, '0') || 'h' as hora, count(*) as vendas, sum(total) as total,
        round(avg(total), 2) as ticket, round(sum(total) * 100 / sum(sum(total)) over (), 1) as pct from _vp(u, l, i, f) group by hora) x));

  elsif p_tipo = 'por_dia_semana' then
    return _t('[["dia","Dia","texto"],["dias","Dias com venda","int"],["vendas","Vendas","int"],["total","Vendeu","dinheiro"],["media","Média por dia","dinheiro"]]',
      (select jsonb_agg(x order by x.d) from (select dow as d, nomes_dia[dow + 1] as dia, count(distinct dia) as dias, count(*) as vendas, sum(total) as total,
        round(sum(total) / count(distinct dia), 2) as media from _vp(u, l, i, f) group by dow) x));

  elsif p_tipo in ('comparar_periodo', 'comparar_ano') then
    a := _metricas(u, l, i, f);
    b := case p_tipo when 'comparar_periodo' then _metricas(u, l, i - dias, i - 1)
              else _metricas(u, l, (i - interval '1 year')::date, (f - interval '1 year')::date) end;
    return _t('[["metrica","","texto"],["atual","Agora","auto"],["anterior","Antes","auto"],["variacao","Variação","pct"]]',
      (select jsonb_agg(jsonb_build_object('metrica', m.rotulo, '_f', m.fmt, 'atual', a->m.k, 'anterior', b->m.k,
                         'variacao', case when (b->>m.k)::numeric > 0 then round(((a->>m.k)::numeric / (b->>m.k)::numeric - 1) * 100, 1) end) order by m.ord)
       from (values (1, 'faturamento', 'Faturamento', 'dinheiro'), (2, 'vendas', 'Vendas', 'int'), (3, 'ticket', 'Ticket médio', 'dinheiro'),
                    (4, 'itens', 'Itens vendidos', 'qtd'), (5, 'lucro', 'Lucro bruto', 'dinheiro'), (6, 'descontos', 'Descontos', 'dinheiro'),
                    (7, 'clientes', 'Clientes identificados', 'int')) m(ord, k, rotulo, fmt)),
      case p_tipo when 'comparar_periodo' then format('Comparado com os %s dias anteriores', dias) else 'Comparado com o mesmo período do ano passado' end);

  elsif p_tipo = 'comparar_lojas' then
    return _t('[["loja","Loja","texto"],["total","Vendeu","dinheiro"],["vendas","Vendas","int"],["ticket","Ticket","dinheiro"],["lucro","Lucro bruto","dinheiro"],["margem","Margem","pct"]]',
      (select jsonb_agg(x order by x.total desc) from (select lj.nome as loja, coalesce(s.total, 0) as total, coalesce(s.vendas, 0) as vendas, s.ticket,
        coalesce(p.lucro, 0) as lucro, round(p.lucro * 100 / nullif(p.receita, 0), 1) as margem
        from lojas lj
        left join (select loja_id, sum(total) as total, count(*) as vendas, round(avg(total), 2) as ticket from _vp(u, null, i, f) group by loja_id) s on s.loja_id = lj.id
        left join (select v.loja_id, sum(it.receita - it.custo) as lucro, sum(it.receita) as receita from _ip(u, null, i, f) it join vendas v on v.id = it.venda_id group by v.loja_id) p on p.loja_id = lj.id
        where lj.user_id = u and lj.ativo) x));

  elsif p_tipo = 'formas_dia' then
    return _t('[["dia","Dia","data"],["dinheiro","Dinheiro","dinheiro"],["pix","Pix","dinheiro"],["debito","Débito","dinheiro"],["credito","Crédito","dinheiro"],["fiado","Fiado","dinheiro"]]',
      (select jsonb_agg(x order by x.dia desc) from (select v.dia,
        sum(p.valor) filter (where p.forma = 'dinheiro') as dinheiro, sum(p.valor) filter (where p.forma = 'pix') as pix,
        sum(p.valor) filter (where p.forma = 'debito') as debito, sum(p.valor) filter (where p.forma = 'credito') as credito,
        sum(p.valor) filter (where p.forma = 'fiado') as fiado
        from _vp(u, l, i, f) v join venda_pagamentos p on p.venda_id = v.id group by v.dia) x));

  elsif p_tipo = 'ticket_dia' then
    return _t('[["dia","Dia","data"],["vendas","Vendas","int"],["total","Vendeu","dinheiro"],["ticket","Ticket","dinheiro"],["itens","Itens por venda","qtd"]]',
      (select jsonb_agg(x order by x.dia desc) from (select v.dia, count(*) as vendas, sum(v.total) as total, round(avg(v.total), 2) as ticket,
        round(sum((select sum(quantidade) from venda_itens it where it.venda_id = v.id)) / count(*), 1) as itens
        from _vp(u, l, i, f) v group by v.dia) x));

  elsif p_tipo = 'top_clientes' then
    return _t('[["nome","Cliente","texto"],["compras","Compras","int"],["total","Gastou","dinheiro"],["ticket","Ticket","dinheiro"],["ultima","Última","data"]]',
      (select jsonb_agg(x order by x.total desc) from (select c.nome, count(*) as compras, sum(v.total) as total, round(avg(v.total), 2) as ticket, max(v.dia) as ultima
        from _vp(u, l, i, f) v join clientes c on c.id = v.cliente_id group by c.id, c.nome order by sum(v.total) desc limit 50) x));

  elsif p_tipo = 'curva_clientes' then
    return _t('[["classe","Classe","texto"],["nome","Cliente","texto"],["total","Gastou","dinheiro"],["pct","Acumulado","pct"]]',
      (select jsonb_agg(x order by x.total desc) from (select case when acum - total < geral * 0.8 then 'A' when acum - total < geral * 0.95 then 'B' else 'C' end as classe,
        nome, total, round(acum * 100 / geral, 1) as pct from (
          select c.nome, sum(v.total) as total, sum(sum(v.total)) over (order by sum(v.total) desc, c.id) as acum, sum(sum(v.total)) over () as geral
          from _vp(u, l, i, f) v join clientes c on c.id = v.cliente_id group by c.id, c.nome) s) x));

  elsif p_tipo = 'clientes_novos' then
    return _t('[["mes","Mês","texto"],["novos","Clientes novos","int"],["voltaram","Já eram clientes","int"]]',
      (select jsonb_agg(x order by x.m) from (select date_trunc('month', v.dia) as m, to_char(date_trunc('month', v.dia), 'MM/YYYY') as mes,
        count(distinct v.cliente_id) filter (where date_trunc('month', p.primeira) = date_trunc('month', v.dia)) as novos,
        count(distinct v.cliente_id) filter (where date_trunc('month', p.primeira) < date_trunc('month', v.dia)) as voltaram
        from _vp(u, l, i, f) v
        join (select cliente_id, min((criado_em at time zone 'America/Fortaleza')::date) as primeira from vendas where user_id = u and cliente_id is not null and cancelada_em is null group by cliente_id) p
          on p.cliente_id = v.cliente_id
        group by 1, 2) x));

  elsif p_tipo = 'margem_produto' then
    return _t('[["nome","Produto","texto"],["quantidade","Qtd","qtd"],["receita","Vendeu","dinheiro"],["custo","Custo","dinheiro"],["lucro","Lucro","dinheiro"],["margem","Margem","pct"]]',
      (select jsonb_agg(x order by x.lucro desc) from (select max(nome) as nome, sum(quantidade) as quantidade, sum(receita) as receita, sum(custo) as custo,
        sum(receita - custo) as lucro, round(sum(receita - custo) * 100 / nullif(sum(receita), 0), 1) as margem
        from _ip(u, l, i, f) group by produto_id order by sum(receita - custo) desc limit 300) x));

  elsif p_tipo = 'categorias' then
    return _t('[["categoria","Categoria","texto"],["receita","Vendeu","dinheiro"],["lucro","Lucro","dinheiro"],["pct","Do faturamento","pct"]]',
      (select jsonb_agg(x order by x.receita desc) from (select categoria, sum(receita) as receita, sum(receita - custo) as lucro,
        round(sum(receita) * 100 / sum(sum(receita)) over (), 1) as pct from _ip(u, l, i, f) group by categoria) x));

  elsif p_tipo in ('giro', 'cobertura') then
    return _t('[["nome","Produto","texto"],["estoque","Estoque","qtd"],["vendido","Vendido","qtd"],["por_dia","Por dia","qtd"],["cobertura","Dá para (dias)","int"],["giro","Giro","qtd"]]',
      (select jsonb_agg(x order by case when p_tipo = 'cobertura' then x.cobertura end, x.vendido desc) from (
        select p.nome, e.estoque, coalesce(s.vendido, 0) as vendido, round(coalesce(s.vendido, 0) / dias, 2) as por_dia,
               case when s.vendido > 0 then floor(greatest(e.estoque, 0) / (s.vendido / dias))::int end as cobertura,
               round(coalesce(s.vendido, 0) / nullif(greatest(e.estoque, 0), 0), 2) as giro
        from produtos p
        join (select produto_id, sum(quantidade) as estoque from estoques where user_id = u and (l is null or loja_id = l) group by produto_id) e on e.produto_id = p.id
        left join (select produto_id, sum(quantidade) as vendido from _ip(u, l, i, f) group by produto_id) s on s.produto_id = p.id
        where p.user_id = u and p.ativo and (p_tipo = 'giro' or s.vendido > 0)
        order by case when p_tipo = 'cobertura' then case when s.vendido > 0 then greatest(e.estoque, 0) / (s.vendido / dias) end end nulls last, s.vendido desc nulls last
        limit 300) x));

  elsif p_tipo = 'vendas_fornecedor' then
    return _t('[["fornecedor","Fornecedor (última compra)","texto"],["produtos","Produtos","int"],["receita","Vendeu","dinheiro"],["lucro","Lucro","dinheiro"]]',
      (select jsonb_agg(x order by x.receita desc) from (select coalesce(fo.nome, 'Sem fornecedor') as fornecedor, count(distinct it.produto_id) as produtos,
        sum(it.receita) as receita, sum(it.receita - it.custo) as lucro
        from _ip(u, l, i, f) it
        left join lateral (select e.fornecedor_id from entrada_itens ei join entradas e on e.id = ei.entrada_id
                           where ei.produto_id = it.produto_id order by e.data desc limit 1) uf on true
        left join fornecedores fo on fo.id = uf.fornecedor_id
        group by 1) x));

  elsif p_tipo = 'compras_fornecedor' then
    return _t('[["fornecedor","Fornecedor","texto"],["notas","Compras","int"],["total","Comprou","dinheiro"],["ultima","Última","data"]]',
      (select jsonb_agg(x order by x.total desc) from (select coalesce(fo.nome, 'Sem fornecedor') as fornecedor, count(*) as notas, sum(e.total) as total, max(e.data) as ultima
        from entradas e left join fornecedores fo on fo.id = e.fornecedor_id
        where e.user_id = u and (l is null or e.loja_id = l) and e.data between i and f group by 1) x));

  elsif p_tipo = 'devolucoes' then
    return _t('[["forma","Como devolveu","texto"],["motivo","Motivo","texto"],["quantidade","Vezes","int"],["valor","Valor","dinheiro"]]',
      (select jsonb_agg(x order by x.valor desc) from (select forma, coalesce(nullif(trim(motivo), ''), 'Sem motivo') as motivo, count(*) as quantidade, sum(valor) as valor
        from devolucoes where user_id = u and (l is null or loja_id = l) and (criado_em at time zone 'America/Fortaleza')::date between i and f group by 1, 2) x));

  elsif p_tipo = 'perdas' then
    return _t('[["nome","Produto","texto"],["motivo","Motivo","texto"],["quantidade","Qtd","qtd"],["custo","Prejuízo","dinheiro"]]',
      (select jsonb_agg(x order by x.custo desc) from (select p.nome, coalesce(nullif(trim(m.motivo), ''), 'Sem motivo') as motivo, sum(abs(m.quantidade)) as quantidade,
        sum(round(abs(m.quantidade) * coalesce(m.custo_unitario, p.preco_custo), 2)) as custo
        from estoque_movimentos m join produtos p on p.id = m.produto_id
        where m.user_id = u and m.tipo = 'perda' and (l is null or m.loja_id = l) and (m.criado_em at time zone 'America/Fortaleza')::date between i and f
        group by p.id, p.nome, 2) x));

  elsif p_tipo = 'descontos' then
    return _t('[["dia","Dia","data"],["pessoa","Quem","texto"],["vendas","Vendas com desconto","int"],["desconto","Desconto","dinheiro"]]',
      (select jsonb_agg(x order by x.dia desc, x.desconto desc) from (select dia, _nome_pessoa(u, vendedor_id) as pessoa, count(*) as vendas, sum(desconto) as desconto
        from _vp(u, l, i, f) where desconto > 0 group by dia, vendedor_id) x));

  elsif p_tipo = 'cancelamentos' then
    return _t('[["quando","Quando","texto"],["pessoa","Quem vendeu","texto"],["total","Valor","dinheiro"],["minutos","Cancelou depois de (min)","int"]]',
      (select jsonb_agg(x order by x.q desc) from (select v.cancelada_em as q, to_char(v.cancelada_em at time zone 'America/Fortaleza', 'DD/MM HH24:MI') as quando,
        _nome_pessoa(u, v.vendedor_id) as pessoa, v.total, (extract(epoch from v.cancelada_em - v.criado_em) / 60)::int as minutos
        from vendas v where v.user_id = u and v.cancelada_em is not null and (l is null or v.loja_id = l)
          and (v.cancelada_em at time zone 'America/Fortaleza')::date between i and f) x));

  elsif p_tipo = 'fiado_mes' then
    return _t('[["mes","Mês","texto"],["vendido","Vendeu no fiado","dinheiro"],["recebido","Recebeu","dinheiro"],["saldo","Diferença","dinheiro"]]',
      (select jsonb_agg(x order by x.m) from (select date_trunc('month', criado_em at time zone 'America/Fortaleza') as m,
        to_char(date_trunc('month', criado_em at time zone 'America/Fortaleza'), 'MM/YYYY') as mes,
        coalesce(sum(valor) filter (where tipo = 'compra'), 0) as vendido, coalesce(sum(valor) filter (where tipo = 'pagamento'), 0) as recebido,
        coalesce(sum(valor) filter (where tipo = 'compra'), 0) - coalesce(sum(valor) filter (where tipo = 'pagamento'), 0) as saldo
        from fiado_lancamentos where user_id = u and (l is null or loja_id = l) and (criado_em at time zone 'America/Fortaleza')::date between i and f group by 1, 2) x));

  elsif p_tipo = 'despesas_mes' then
    return _t('[["mes","Mês","texto"],["categoria","Categoria","texto"],["total","Gastou","dinheiro"],["orcado","Orçado","dinheiro"]]',
      (select jsonb_agg(x order by x.m desc, x.total desc) from (select g.m, to_char(g.m, 'MM/YYYY') as mes, g.categoria, g.total, o.valor as orcado
        from (select date_trunc('month', c.vencimento)::date as m, c.categoria, sum(c.valor) as total
              from contas c where c.user_id = u and c.tipo = 'pagar' and (l is null or c.loja_id = l) and c.vencimento between i and f and c.categoria <> 'Mercadoria'
              group by 1, 2) g
        left join orcamentos o on o.dono_id = u and o.mes = g.m and o.categoria = g.categoria) x));

  elsif p_tipo = 'faturamento_12m' then
    return _t('[["mes","Mês","texto"],["total","Faturou","dinheiro"],["vendas","Vendas","int"],["ticket","Ticket","dinheiro"],["variacao","Contra o mês anterior","pct"]]',
      (select jsonb_agg(x order by x.m) from (select m, to_char(m, 'MM/YYYY') as mes, total, vendas, round(total / nullif(vendas, 0), 2) as ticket,
        round((total / nullif(lag(total) over (order by m), 0) - 1) * 100, 1) as variacao from (
          select date_trunc('month', dia) as m, sum(total) as total, sum(vendas) as vendas
          from _fat_dia(u, l, (date_trunc('month', f) - interval '11 months')::date, f) group by 1) s) x));

  elsif p_tipo = 'avaliacoes_mes' then
    return _t('[["mes","Mês","texto"],["respostas","Respostas","int"],["nota","Nota média","qtd"],["ruins","Notas 1 e 2","int"]]',
      (select jsonb_agg(x order by x.m) from (select date_trunc('month', respondida_em) as m, to_char(date_trunc('month', respondida_em), 'MM/YYYY') as mes,
        count(*) as respostas, round(avg(nota), 2) as nota, count(*) filter (where nota <= 2) as ruins
        from avaliacoes where user_id = u and nota is not null and (l is null or loja_id = l)
          and (respondida_em at time zone 'America/Fortaleza')::date between i and f group by 1, 2) x));

  elsif p_tipo = 'contas_atrasadas' then
    return _t('[["descricao","Conta","texto"],["vencimento","Venceu","data"],["dias","Dias","int"],["valor","Valor","dinheiro"],["multa","Multa","dinheiro"],["juros","Juros","dinheiro"],["total","Total hoje","dinheiro"]]',
      (select jsonb_agg(x order by x.vencimento) from (select descricao, vencimento, hoje - vencimento as dias, valor,
        round(valor * coalesce(cfg.multa_atraso, 2) / 100, 2) as multa, round(valor * coalesce(cfg.juros_mes, 1) / 100 / 30 * (hoje - vencimento), 2) as juros,
        valor + round(valor * coalesce(cfg.multa_atraso, 2) / 100, 2) + round(valor * coalesce(cfg.juros_mes, 1) / 100 / 30 * (hoje - vencimento), 2) as total
        from contas where user_id = u and tipo = 'pagar' and pago_em is null and vencimento < hoje and (l is null or loja_id = l)) x),
      'Multa e juros pelos percentuais dos Ajustes do financeiro: confira o boleto');

  elsif p_tipo = 'devo_fornecedor' then
    return _t('[["fornecedor","Fornecedor","texto"],["contas","Contas","int"],["total","Devo","dinheiro"],["vencidas","Já venceu","dinheiro"],["proxima","Próxima","data"]]',
      (select jsonb_agg(x order by x.total desc) from (select coalesce(fo.nome, 'Sem fornecedor') as fornecedor, count(*) as contas, sum(c.valor) as total,
        coalesce(sum(c.valor) filter (where c.vencimento < hoje), 0) as vencidas, min(c.vencimento) filter (where c.vencimento >= hoje) as proxima
        from contas c left join fornecedores fo on fo.id = c.fornecedor_id
        where c.user_id = u and c.tipo = 'pagar' and c.pago_em is null and (l is null or c.loja_id = l) group by 1) x));

  elsif p_tipo = 'estoque_valor' then
    return _t('[["loja","Loja","texto"],["produtos","Produtos com estoque","int"],["custo","Vale a custo","dinheiro"],["venda","Vale a preço de venda","dinheiro"],["negativos","Estoque negativo","int"]]',
      (select jsonb_agg(x order by x.custo desc) from (select lj.nome as loja, count(*) filter (where e.quantidade > 0) as produtos,
        sum(round(greatest(e.quantidade, 0) * p.preco_custo, 2)) as custo, sum(round(greatest(e.quantidade, 0) * p.preco_venda, 2)) as venda,
        count(*) filter (where e.quantidade < 0) as negativos
        from estoques e join produtos p on p.id = e.produto_id join lojas lj on lj.id = e.loja_id
        where e.user_id = u and (l is null or e.loja_id = l) group by lj.id, lj.nome) x));

  -- ===== INTELIGÊNCIA =====
  elsif p_tipo = 'previsao_semana' then
    return _t('[["dia","Dia","data"],["semana","","texto"],["previsto","Deve vender","dinheiro"],["minimo","Dia fraco","dinheiro"],["maximo","Dia forte","dinheiro"]]',
      (select jsonb_agg(x order by x.dia) from (select g::date as dia, nomes_dia[extract(dow from g)::int + 1] as semana, m.media as previsto, m.minimo, m.maximo
        from generate_series(hoje, hoje + 6, interval '1 day') g left join _media_dow(u, l) m on m.dow = extract(dow from g)) x),
      'Pela média do mesmo dia da semana nas últimas 8 semanas');

  elsif p_tipo = 'projecao_mes' then
    a := (select jsonb_build_object('vendido', coalesce(sum(total), 0)) from _fat_dia(u, l, date_trunc('month', hoje)::date, hoje));
    b := (select jsonb_build_object('resto', coalesce(sum(m.media), 0)) from generate_series(hoje + 1, (date_trunc('month', hoje) + interval '1 month - 1 day')::date, interval '1 day') g
          join _media_dow(u, l) m on m.dow = extract(dow from g));
    return _t('[["metrica","","texto"],["valor","","auto"]]',
      (select jsonb_agg(jsonb_build_object('metrica', metrica, '_f', fmt, 'valor', valor) order by o) from (values
        (1, 'Vendido no mês até hoje', 'dinheiro', a->'vendido'),
        (2, 'Deve vender até o fim do mês', 'dinheiro', b->'resto'),
        (3, 'Projeção do mês', 'dinheiro', to_jsonb((a->>'vendido')::numeric + (b->>'resto')::numeric)),
        (4, 'Meta', 'dinheiro', (select to_jsonb(sum(valor)) from metas where dono_id = u and mes = date_trunc('month', hoje)::date and usuario_id is null and (loja_id is not distinct from l))),
        (5, 'Projeção sobre a meta', 'pct', (select to_jsonb(round(((a->>'vendido')::numeric + (b->>'resto')::numeric) * 100 / nullif(sum(valor), 0), 1)) from metas
                                             where dono_id = u and mes = date_trunc('month', hoje)::date and usuario_id is null and (loja_id is not distinct from l)))
       ) v(o, metrica, fmt, valor)));

  elsif p_tipo in ('preco_sugerido', 'margem_baixa') then
    return _t('[["nome","Produto","texto"],["custo","Custo","dinheiro"],["preco","Preço","dinheiro"],["margem","Margem","pct"],["alvo","Margem desejada","pct"],["sugerido","Preço sugerido","dinheiro"]]',
      (select jsonb_agg(x order by x.margem nulls first) from (select p.nome, p.preco_custo as custo, p.preco_venda as preco,
        round((p.preco_venda - p.preco_custo) * 100 / nullif(p.preco_venda, 0), 1) as margem, _margem_alvo(u, p.categoria) as alvo,
        ceil((p.preco_custo / (1 - _margem_alvo(u, p.categoria) / 100) + 0.01) * 10) / 10 - 0.01 as sugerido
        from produtos p where p.user_id = u and p.ativo and p.preco_custo > 0
          and (p_tipo = 'preco_sugerido' or (p.preco_venda - p.preco_custo) * 100 / nullif(p.preco_venda, 0) < _margem_alvo(u, p.categoria))
        limit 500) x),
      'Preço sugerido = custo ÷ (1 − margem desejada), terminando em ,x9');

  elsif p_tipo = 'ruptura' then
    return _t('[["nome","Produto","texto"],["estoque","Estoque","qtd"],["por_dia","Vendia por dia","qtd"],["ultima","Última venda","data"],["perdido","Deixou de vender (estimado)","dinheiro"]]',
      (select jsonb_agg(x order by x.perdido desc) from (select p.nome, e.estoque, round(s.qtd / 30, 2) as por_dia, s.ultima,
        round(s.qtd / 30 * greatest(hoje - s.ultima, 0) * p.preco_venda, 2) as perdido
        from produtos p
        join (select produto_id, sum(quantidade) as estoque from estoques where user_id = u and (l is null or loja_id = l) group by produto_id) e on e.produto_id = p.id
        join (select produto_id, sum(quantidade) as qtd, max(dia) as ultima from _ip(u, l, hoje - 30, hoje) group by produto_id) s on s.produto_id = p.id
        where p.user_id = u and p.ativo and e.estoque <= 0) x),
      'Produtos que vendiam e estão sem estoque');

  elsif p_tipo in ('estoque_ideal', 'quando_pedir') then
    return _t(case p_tipo when 'estoque_ideal'
        then '[["nome","Produto","texto"],["por_dia","Vende por dia","qtd"],["estoque","Estoque","qtd"],["minimo_atual","Mínimo hoje","qtd"],["minimo","Mínimo sugerido","qtd"],["maximo","Máximo sugerido","qtd"]]'
        else '[["nome","Produto","texto"],["estoque","Estoque","qtd"],["por_dia","Vende por dia","qtd"],["dias","Acaba em (dias)","int"],["pedir_ate","Pedir até","data"],["comprar","Comprar (30 dias)","qtd"]]' end::jsonb,
      (select jsonb_agg(x order by x.dias nulls last, x.por_dia desc) from (select p.nome, round(s.qtd / 30, 2) as por_dia, e.estoque, e.minimo as minimo_atual,
        ceil(s.qtd / 30 * 10) as minimo, ceil(s.qtd / 30 * 30) as maximo,
        floor(greatest(e.estoque, 0) / (s.qtd / 30))::int as dias,
        hoje + greatest(floor(greatest(e.estoque, 0) / (s.qtd / 30))::int - 7, 0) as pedir_ate,
        greatest(ceil(s.qtd - greatest(e.estoque, 0)), 0) as comprar
        from produtos p
        join (select produto_id, sum(quantidade) as estoque, sum(minimo) as minimo from estoques where user_id = u and (l is null or loja_id = l) group by produto_id) e on e.produto_id = p.id
        join (select produto_id, sum(quantidade) as qtd from _ip(u, l, hoje - 30, hoje - 1) group by produto_id) s on s.produto_id = p.id and s.qtd > 0
        where p.user_id = u and p.ativo and (p_tipo = 'estoque_ideal' or greatest(e.estoque, 0) / (s.qtd / 30) < 21)) x),
      case p_tipo when 'estoque_ideal' then 'Mínimo = 10 dias de venda; máximo = 30 dias (pelos últimos 30 dias)'
                  else 'Pedir 7 dias antes de acabar (prazo do fornecedor)' end);

  elsif p_tipo in ('em_alta', 'em_queda') then
    return _t('[["nome","Produto","texto"],["semana","Últimos 7 dias","qtd"],["media","Média semanal antes","qtd"],["variacao","Variação","pct"]]',
      (select jsonb_agg(x order by case when p_tipo = 'em_alta' then -x.variacao else x.variacao end) from (
        select max(nome) as nome, coalesce(sum(quantidade) filter (where dia > hoje - 7), 0) as semana,
               round(coalesce(sum(quantidade) filter (where dia <= hoje - 7), 0) / 4, 2) as media,
               round((coalesce(sum(quantidade) filter (where dia > hoje - 7), 0) / nullif(sum(quantidade) filter (where dia <= hoje - 7) / 4, 0) - 1) * 100, 0) as variacao
        from _ip(u, l, hoje - 34, hoje) group by produto_id
        having coalesce(sum(quantidade) filter (where dia <= hoje - 7), 0) / 4 >= 2
           and ((p_tipo = 'em_alta' and coalesce(sum(quantidade) filter (where dia > hoje - 7), 0) > sum(quantidade) filter (where dia <= hoje - 7) / 4 * 1.3)
             or (p_tipo = 'em_queda' and coalesce(sum(quantidade) filter (where dia > hoje - 7), 0) < sum(quantidade) filter (where dia <= hoje - 7) / 4 * 0.7))
        limit 100) x),
      'Últimos 7 dias contra a média das 4 semanas anteriores');

  elsif p_tipo = 'clientes_risco' then
    return _t('[["nome","Cliente","texto"],["compras","Compras","int"],["frequencia","Comprava a cada (dias)","int"],["sumido","Sem comprar há (dias)","int"],["gastava","Gastava por mês","dinheiro"]]',
      (select jsonb_agg(x order by x.gastava desc) from (select c.nome, s.n as compras, s.freq as frequencia, hoje - s.ultima as sumido,
        round(s.total / greatest((s.ultima - s.primeira) / 30.0, 1), 2) as gastava
        from (select cliente_id, count(*) as n, min(dia) as primeira, max(dia) as ultima, sum(total) as total,
                     round((max(dia) - min(dia))::numeric / nullif(count(*) - 1, 0))::int as freq
              from _vp(u, l, hoje - 365, hoje) where cliente_id is not null group by cliente_id having count(*) >= 3) s
        join clientes c on c.id = s.cliente_id
        where hoje - s.ultima >= greatest(2 * s.freq, 14)) x),
      'Compravam com frequência e sumiram (mais de 2× o intervalo de costume)');

  elsif p_tipo = 'cesta' then
    return _t('[["a","Quem leva","texto"],["b","Também leva","texto"],["vezes","Vezes juntos","int"],["pct","Das vendas do 1º","pct"]]',
      (select jsonb_agg(x order by x.vezes desc) from (select pa.nome as a, pb.nome as b, count(*) as vezes,
        round(count(*) * 100.0 / max(t.n), 1) as pct
        from (select distinct venda_id, produto_id from _ip(u, l, i, f)) x1
        join (select distinct venda_id, produto_id from _ip(u, l, i, f)) x2 on x2.venda_id = x1.venda_id and x2.produto_id <> x1.produto_id
        join (select produto_id, count(distinct venda_id) as n from _ip(u, l, i, f) group by produto_id) t on t.produto_id = x1.produto_id
        join produtos pa on pa.id = x1.produto_id join produtos pb on pb.id = x2.produto_id
        group by pa.id, pa.nome, pb.id, pb.nome having count(*) >= 3 order by count(*) desc limit 60) x),
      'Bom para montar kits, ofertas casadas e para deixar um perto do outro na prateleira');

  elsif p_tipo = 'horas_fracas' then
    return _t('[["hora","Hora","texto"],["media","Vende por dia nessa hora","dinheiro"],["pct","Da média das horas","pct"],["dica","","texto"]]',
      (select jsonb_agg(x order by x.h) from (select hora as h, lpad(hora::text, 2, '0') || 'h' as hora, round(sum(total) / dias, 2) as media,
        round(sum(total) * 100 / avg(sum(total)) over (), 0) as pct,
        case when sum(total) < avg(sum(total)) over () * 0.5 then 'Hora fraca: bom para promoção relâmpago'
             when sum(total) > avg(sum(total)) over () * 1.5 then 'Hora de pico: caixa extra e reposição antes' end as dica
        from _vp(u, l, i, f) group by hora) x));

  elsif p_tipo = 'sazonalidade' then
    return _t('[["mes","Mês","texto"],["media","Média vendida","dinheiro"],["indice","Comparado com a média","pct"],["anos","Anos com dado","int"]]',
      (select jsonb_agg(x order by x.m) from (select m, to_char(make_date(2000, m, 1), 'TMMonth') as mes, round(avg(total), 2) as media,
        round(avg(total) * 100 / avg(avg(total)) over (), 0) as indice, count(*) as anos from (
          select extract(month from dia)::int as m, extract(year from dia) as a, sum(total) as total
          from _fat_dia(u, l, (hoje - interval '3 years')::date, hoje) group by 1, 2) s group by m) x));

  elsif p_tipo = 'vencer_sem_vender' then
    return _t('[["nome","Produto","texto"],["validade","Vence","data"],["estoque","Estoque","qtd"],["vende_ate","Vende até vencer","qtd"],["sobra","Deve sobrar","qtd"],["perda","Perda prevista","dinheiro"]]',
      (select jsonb_agg(x order by x.perda desc) from (select p.nome, v.validade, e.estoque, round(coalesce(s.qtd, 0) / 30 * (v.validade - hoje), 1) as vende_ate,
        round(e.estoque - coalesce(s.qtd, 0) / 30 * (v.validade - hoje), 1) as sobra,
        round((e.estoque - coalesce(s.qtd, 0) / 30 * (v.validade - hoje)) * p.preco_custo, 2) as perda
        from produtos p
        join (select ei.produto_id, min(ei.validade) as validade from entrada_itens ei join entradas en on en.id = ei.entrada_id
              where ei.user_id = u and ei.validade between hoje and hoje + 60 and (l is null or en.loja_id = l) group by ei.produto_id) v on v.produto_id = p.id
        join (select produto_id, sum(quantidade) as estoque from estoques where user_id = u and (l is null or loja_id = l) group by produto_id) e on e.produto_id = p.id
        left join (select produto_id, sum(quantidade) as qtd from _ip(u, l, hoje - 30, hoje - 1) group by produto_id) s on s.produto_id = p.id
        where e.estoque - coalesce(s.qtd, 0) / 30 * (v.validade - hoje) > 0) x),
      'Pela venda dos últimos 30 dias: baixe o preço ou faça promoção antes de vencer');

  elsif p_tipo = 'risco_fiado' then
    return _t('[["nome","Cliente","texto"],["saldo","Deve","dinheiro"],["limite","Limite","dinheiro"],["dias","Sem pagar há (dias)","int"],["risco","Risco","texto"]]',
      (select jsonb_agg(x order by x.ordem, x.saldo desc) from (select s.nome, s.saldo, s.limite_fiado as limite,
        hoje - coalesce(s.ultimo_pagamento, s.ultima_compra)::date as dias,
        case when hoje - coalesce(s.ultimo_pagamento, s.ultima_compra)::date > 60 or s.saldo > coalesce(s.limite_fiado, s.saldo) then 'Alto'
             when hoje - coalesce(s.ultimo_pagamento, s.ultima_compra)::date > 30 then 'Médio' else 'Baixo' end as risco,
        case when hoje - coalesce(s.ultimo_pagamento, s.ultima_compra)::date > 60 or s.saldo > coalesce(s.limite_fiado, s.saldo) then 1
             when hoje - coalesce(s.ultimo_pagamento, s.ultima_compra)::date > 30 then 2 else 3 end as ordem
        from vw_fiado_saldos s join clientes c on c.id = s.cliente_id where c.user_id = u and s.saldo > 0) x));

  elsif p_tipo = 'elasticidade' then
    return _t('[["nome","Produto","texto"],["quando","Mudou em","data"],["de","Preço antes","dinheiro"],["para","Preço depois","dinheiro"],["antes","Vendia por dia","qtd"],["depois","Vende por dia","qtd"],["efeito","Efeito nas vendas","pct"]]',
      (select jsonb_agg(x order by x.quando desc) from (select a.detalhe->>'produto' as nome, (a.criado_em at time zone 'America/Fortaleza')::date as quando,
        (a.detalhe->>'de')::numeric as de, (a.detalhe->>'para')::numeric as para,
        round(coalesce(sa.q, 0) / 30, 2) as antes, round(coalesce(sd.q, 0) / greatest(least(30, hoje - (a.criado_em at time zone 'America/Fortaleza')::date), 1), 2) as depois,
        round((coalesce(sd.q, 0) / greatest(least(30, hoje - (a.criado_em at time zone 'America/Fortaleza')::date), 1) / nullif(coalesce(sa.q, 0) / 30, 0) - 1) * 100, 0) as efeito
        from auditoria a
        join produtos p on p.user_id = u and p.nome = a.detalhe->>'produto'
        cross join lateral (select sum(quantidade) as q from _ip(u, l, (a.criado_em at time zone 'America/Fortaleza')::date - 30, (a.criado_em at time zone 'America/Fortaleza')::date - 1) where produto_id = p.id) sa
        cross join lateral (select sum(quantidade) as q from _ip(u, l, (a.criado_em at time zone 'America/Fortaleza')::date, least((a.criado_em at time zone 'America/Fortaleza')::date + 29, hoje)) where produto_id = p.id) sd
        where a.dono_id = u and a.acao = 'Mudou preço' and a.criado_em > now() - interval '180 days' and (a.criado_em at time zone 'America/Fortaleza')::date < hoje) x),
      'Como as vendas reagiram a cada mudança de preço (30 dias antes × depois)');

  elsif p_tipo = 'fluxo_90' then
    return _t('[["semana","Semana de","data"],["entra","Deve entrar","dinheiro"],["sai","Deve sair","dinheiro"],["saldo","Saldo previsto","dinheiro"]]',
      (select jsonb_agg(x order by x.semana) from (select semana, entra, sai,
        (select coalesce(sum(_saldo_banco(id)), 0) from bancos where dono_id = u and ativo) + sum(entra - sai) over (order by semana) as saldo
        from (select (hoje + k * 7) as semana,
          -- vendas à vista (média dos últimos 60 dias) + cartão que vai cair + contas a receber
          round(coalesce((select sum(p.valor) from _vp(u, l, hoje - 60, hoje - 1) v join venda_pagamentos p on p.venda_id = v.id where p.forma in ('dinheiro', 'pix')), 0) / 60 * 7, 2)
          + coalesce((select sum(liquido) from recebiveis r where r.dono_id = u and r.recebido_em is null and (l is null or r.loja_id = l)
                       and r.previsto between case when k = 0 then '-infinity'::date else hoje + k * 7 end and hoje + k * 7 + 6), 0)
          + coalesce((select sum(valor) from contas c where c.user_id = u and c.tipo = 'receber' and c.pago_em is null and (l is null or c.loja_id = l)
                       and c.vencimento between case when k = 0 then '-infinity'::date else hoje + k * 7 end and hoje + k * 7 + 6), 0) as entra,
          coalesce((select sum(valor) from contas c where c.user_id = u and c.tipo = 'pagar' and c.pago_em is null and (l is null or c.loja_id = l)
                     and c.vencimento between case when k = 0 then '-infinity'::date else hoje + k * 7 end and hoje + k * 7 + 6), 0) as sai
          from generate_series(0, 12) k) s) x),
      'Começa no saldo dos bancos; a 1ª semana inclui o que já está vencido');

  -- ===== SINAIS DE ALERTA NA EQUIPE =====
  elsif p_tipo = 'suspeitas' then
    return _t('[["pessoa","Quem","texto"],["sinal","Sinal","texto"],["detalhe","Detalhe","texto"]]',
      (select jsonb_agg(x order by x.pessoa, x.sinal) from (
        -- desconto bem acima do resto da equipe
        select _nome_pessoa(u, vendedor_id) as pessoa, 'Desconto acima do normal' as sinal,
               format('%s%% do que vendeu (a loja dá %s%%)', round(sum(desconto) * 100 / nullif(sum(total + desconto), 0), 1),
                      round((select sum(desconto) * 100 / nullif(sum(total + desconto), 0) from _vp(u, l, i, f)), 1)) as detalhe
          from _vp(u, l, i, f) group by vendedor_id
          having sum(desconto) > 20 and sum(desconto) / nullif(sum(total + desconto), 0) > 2 * (select sum(desconto) / nullif(sum(total + desconto), 0) from _vp(u, l, i, f))
        union all
        select _nome_pessoa(u, vendedor_id), 'Muitos cancelamentos', format('%s vendas canceladas', count(*))
          from vendas where user_id = u and cancelada_em is not null and (l is null or loja_id = l) and (cancelada_em at time zone 'America/Fortaleza')::date between i and f
          group by vendedor_id having count(*) >= 3
        union all
        select _nome_pessoa(u, c.operador_id), 'Falta no caixa repetida', format('%s fechamentos com falta, somando %s', count(*), to_char(-sum(c.valor_contado - c.valor_esperado), 'FM999G990D00'))
          from caixas c where c.user_id = u and c.fechado_em is not null and c.valor_contado < c.valor_esperado - 1 and (l is null or c.loja_id = l)
            and (c.fechado_em at time zone 'America/Fortaleza')::date between i and f
          group by c.operador_id having count(*) >= 3
        union all
        select _nome_pessoa(u, it.vendedor_id), 'Vendeu abaixo do custo', format('%s itens abaixo do custo', count(*))
          from _ip(u, l, i, f) it where it.preco < it.custo_unit group by it.vendedor_id having count(*) >= 3
        union all
        select a.quem, 'Sangrias frequentes', format('%s sangrias somando %s', count(*), to_char(sum((a.detalhe->>'valor')::numeric), 'FM999G990D00'))
          from auditoria a where a.dono_id = u and a.acao = 'Fez sangria' and a.usuario_id <> u and (l is null or a.loja_id = l)
            and (a.criado_em at time zone 'America/Fortaleza')::date between i and f group by a.quem having count(*) >= 5
        union all
        select a.quem, 'Muitos ajustes e perdas de estoque', format('%s ajustes/perdas', count(*))
          from auditoria a where a.dono_id = u and a.acao in ('Ajustou estoque', 'Registrou perda') and a.usuario_id <> u and (l is null or a.loja_id = l)
            and (a.criado_em at time zone 'America/Fortaleza')::date between i and f group by a.quem having count(*) >= 5
        union all
        select a.quem, 'Devoluções em dinheiro', format('%s devoluções pagas pela gaveta', count(*))
          from auditoria a where a.dono_id = u and a.acao = 'Devolveu mercadoria' and a.detalhe->>'forma' = 'dinheiro' and a.usuario_id <> u and (l is null or a.loja_id = l)
            and (a.criado_em at time zone 'America/Fortaleza')::date between i and f group by a.quem having count(*) >= 3
      ) x),
      'São sinais para conferir, não acusação: veja os detalhes em "Quem fez o quê"');
  end if;

  raise exception 'Análise desconhecida: %', p_tipo;
end $$;

-- ============ CENTRAL DE ALERTAS ============
create function public.alertas(p_loja_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  l uuid := p_loja_id;
  hoje date := (now() at time zone 'America/Fortaleza')::date;
  r jsonb := '[]';
  n numeric;
  v numeric;
  t text;
  imp jsonb;
  proj jsonb;
begin
  -- para a pessoa do caixa: só as tarefas dela
  if _papel() <> 'dono' then
    select count(*) into n from tarefas where dono_id = u and feita_em is null and prazo <= hoje and (responsavel_id is null or responsavel_id = auth.uid());
    if n > 0 then r := r || jsonb_build_object('nivel', 'medio', 'area', 'Tarefas', 'titulo', n || ' tarefa(s) para hoje ou atrasada(s)', 'rota', '/mural'); end if;
    return r;
  end if;
  if l is not null then perform _exigir_loja(u, l); end if;

  select count(*), sum(valor) into n, v from contas where user_id = u and tipo = 'pagar' and pago_em is null and vencimento < hoje and (l is null or loja_id = l);
  if n > 0 then r := r || jsonb_build_object('nivel', 'alto', 'area', 'Financeiro', 'titulo', n || ' conta(s) vencida(s)', 'detalhe', 'Total ' || to_char(v, 'FM999G999G990D00'), 'rota', '/financeiro'); end if;
  select count(*), sum(valor) into n, v from contas where user_id = u and tipo = 'pagar' and pago_em is null and vencimento between hoje and hoje + 3 and (l is null or loja_id = l);
  if n > 0 then r := r || jsonb_build_object('nivel', 'medio', 'area', 'Financeiro', 'titulo', n || ' conta(s) vencem em até 3 dias', 'detalhe', 'Total ' || to_char(v, 'FM999G999G990D00'), 'rota', '/financeiro'); end if;
  select count(*), sum(liquido) into n, v from recebiveis where dono_id = u and recebido_em is null and previsto < hoje - 2 and (l is null or loja_id = l);
  if n > 0 then r := r || jsonb_build_object('nivel', 'medio', 'area', 'Cartão', 'titulo', n || ' venda(s) no cartão que já deviam ter caído', 'detalhe', 'Confira no extrato: ' || to_char(v, 'FM999G999G990D00'), 'rota', '/bancos'); end if;

  select count(*) into n from (select 1 from jsonb_array_elements(analise('fluxo_90', l)->'linhas') x where (x->>'saldo')::numeric < 0 and (x->>'semana')::date <= hoje + 30) s;
  if n > 0 then r := r || jsonb_build_object('nivel', 'alto', 'area', 'Financeiro', 'titulo', 'O saldo pode ficar negativo nas próximas semanas', 'detalhe', 'Veja o fluxo previsto', 'rota', '/analises?tipo=fluxo_90'); end if;

  select count(*) into n from (select 1 from jsonb_array_elements(orcamento_realizado(hoje)) x where (x->>'pct')::numeric > 100) s;
  if n > 0 then r := r || jsonb_build_object('nivel', 'medio', 'area', 'Orçamento', 'titulo', n || ' categoria(s) passaram do orçamento do mês', 'rota', '/orcamento'); end if;

  proj := analise('projecao_mes', l)->'linhas';
  v := (select (x->>'valor')::numeric from jsonb_array_elements(proj) x where x->>'metrica' = 'Projeção sobre a meta');
  if v is not null and v < 95 then r := r || jsonb_build_object('nivel', 'medio', 'area', 'Metas', 'titulo', 'No ritmo atual, o mês fecha em ' || round(v) || '% da meta', 'rota', '/orcamento'); end if;

  select count(*) into n from estoques e join produtos p on p.id = e.produto_id where e.user_id = u and p.ativo and e.minimo > 0 and e.quantidade < e.minimo and (l is null or e.loja_id = l);
  if n > 0 then r := r || jsonb_build_object('nivel', 'medio', 'area', 'Estoque', 'titulo', n || ' produto(s) abaixo do mínimo', 'rota', '/sugestao'); end if;
  n := jsonb_array_length(analise('ruptura', l)->'linhas');
  if n > 0 then r := r || jsonb_build_object('nivel', 'alto', 'area', 'Estoque', 'titulo', n || ' produto(s) que vendem bem estão sem estoque', 'rota', '/analises?tipo=ruptura'); end if;
  select count(*), sum((x->>'perda')::numeric) into n, v from jsonb_array_elements(analise('vencer_sem_vender', l)->'linhas') x;
  if n > 0 then r := r || jsonb_build_object('nivel', 'medio', 'area', 'Validade', 'titulo', n || ' produto(s) devem vencer antes de vender', 'detalhe', 'Perda prevista ' || to_char(v, 'FM999G999G990D00'), 'rota', '/analises?tipo=vencer_sem_vender'); end if;
  n := jsonb_array_length(analise('margem_baixa', l)->'linhas');
  if n > 0 then r := r || jsonb_build_object('nivel', 'info', 'area', 'Preços', 'titulo', n || ' produto(s) com margem abaixo da desejada', 'rota', '/analises?tipo=margem_baixa'); end if;

  select count(*), sum(saldo) into n, v from vw_fiado_saldos s join clientes c on c.id = s.cliente_id where c.user_id = u and s.limite_fiado is not null and s.saldo > s.limite_fiado;
  if n > 0 then r := r || jsonb_build_object('nivel', 'medio', 'area', 'Fiado', 'titulo', n || ' cliente(s) acima do limite do fiado', 'rota', '/fiado'); end if;
  n := (select count(*) from jsonb_array_elements(analise('risco_fiado', l)->'linhas') x where x->>'risco' = 'Alto');
  if n > 0 then r := r || jsonb_build_object('nivel', 'medio', 'area', 'Fiado', 'titulo', n || ' cliente(s) com risco alto de não pagar', 'rota', '/analises?tipo=risco_fiado'); end if;
  n := jsonb_array_length(analise('clientes_risco', l)->'linhas');
  if n > 0 then r := r || jsonb_build_object('nivel', 'info', 'area', 'Clientes', 'titulo', n || ' cliente(s) frequente(s) sumiram', 'rota', '/mensagens'); end if;

  select count(*), sum(c.valor_esperado - c.valor_contado) into n, v from caixas c
  where c.user_id = u and c.fechado_em > now() - interval '7 days' and c.valor_contado < c.valor_esperado - 20 and (l is null or c.loja_id = l);
  if n > 0 then r := r || jsonb_build_object('nivel', 'alto', 'area', 'Caixa', 'titulo', n || ' fechamento(s) com falta acima de R$ 20 na semana', 'detalhe', 'Faltou ' || to_char(v, 'FM999G990D00'), 'rota', '/auditoria'); end if;
  n := jsonb_array_length(analise('suspeitas', l, hoje - 29, hoje)->'linhas');
  if n > 0 then r := r || jsonb_build_object('nivel', 'medio', 'area', 'Equipe', 'titulo', n || ' sinal(is) para conferir na equipe', 'rota', '/analises?tipo=suspeitas'); end if;
  select count(*) into n from tarefas where dono_id = u and feita_em is null and prazo < hoje;
  if n > 0 then r := r || jsonb_build_object('nivel', 'info', 'area', 'Tarefas', 'titulo', n || ' tarefa(s) atrasada(s)', 'rota', '/mural'); end if;
  select string_agg(e.nome, ', ') into t from equipe e join escala s on s.usuario_id = e.usuario_id and s.dia_semana = extract(dow from hoje)
  where e.dono_id = u and e.ativo and (now() at time zone 'America/Fortaleza')::time > s.entrada + interval '30 minutes'
    and not exists (select 1 from ponto p where p.usuario_id = e.usuario_id and (p.quando at time zone 'America/Fortaleza')::date = hoje)
    and not exists (select 1 from ausencias a where a.usuario_id = e.usuario_id and hoje between a.inicio and a.fim);
  if t is not null then r := r || jsonb_build_object('nivel', 'medio', 'area', 'Ponto', 'titulo', 'Ainda não bateu o ponto hoje: ' || t, 'rota', '/pessoal'); end if;

  imp := impostos(hoje);
  if imp->>'aviso' is not null then r := r || jsonb_build_object('nivel', 'alto', 'area', 'Impostos', 'titulo', imp->>'aviso', 'rota', '/bancos'); end if;
  return r;
end $$;

-- ============ AÇÕES INTELIGENTES ============
-- põe o estoque mínimo sugerido (10 dias de venda) em todos os produtos da loja que vendem
create function public.aplicar_minimos(p_loja_id uuid) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  v_loja uuid := _exigir_loja(u, p_loja_id);
  hoje date := (now() at time zone 'America/Fortaleza')::date;
  n int;
begin
  perform _exigir_dono();
  update estoques e set minimo = s.minimo
  from (select produto_id, ceil(sum(quantidade) / 30 * 10) as minimo from _ip(u, v_loja, hoje - 30, hoje - 1) group by produto_id) s
  where e.loja_id = v_loja and e.produto_id = s.produto_id and s.minimo > 0 and e.minimo is distinct from s.minimo;
  get diagnostics n = row_count;
  return n;
end $$;

-- texto pronto do dia para mandar no WhatsApp
create function public.resumo_inteligente(p_dia date default null, p_loja_id uuid default null) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  d date := coalesce(p_dia, (now() at time zone 'America/Fortaleza')::date);
  m jsonb;
  media numeric;
  top text;
  al jsonb;
  t text;
begin
  perform _exigir_dono();
  m := _metricas(u, p_loja_id, d, d);
  select avg(total) into media from _fat_dia(u, p_loja_id, d - 56, d - 1) where extract(dow from dia) = extract(dow from d);
  select nome into top from _ip(u, p_loja_id, d, d) group by produto_id, nome order by sum(receita) desc limit 1;
  al := alertas(p_loja_id);
  t := format(E'*Resumo de %s*\nVendeu %s em %s vendas (ticket %s).', to_char(d, 'DD/MM'),
              to_char((m->>'faturamento')::numeric, 'FM999G999G990D00'), m->>'vendas', coalesce(to_char((m->>'ticket')::numeric, 'FM999G990D00'), '—'));
  if media > 0 then
    t := t || format(E'\n%s da média de %s (%s).', case when (m->>'faturamento')::numeric >= media then 'Acima' else 'Abaixo' end,
                     to_char(d, 'TMDay'), to_char(media, 'FM999G999G990D00'));
  end if;
  if top is not null then t := t || E'\nMais vendido: ' || top || '.'; end if;
  t := t || format(E'\nLucro bruto: %s. Descontos: %s.', to_char((m->>'lucro')::numeric, 'FM999G999G990D00'), to_char((m->>'descontos')::numeric, 'FM999G990D00'));
  if exists (select 1 from jsonb_array_elements(al) x where x->>'nivel' = 'alto') then
    t := t || E'\n\n*Atenção*' || (select string_agg(E'\n• ' || (x->>'titulo'), '') from (select x from jsonb_array_elements(al) x where x->>'nivel' = 'alto' limit 5) s);
  end if;
  return t;
end $$;

-- ============ PERMISSÕES ============
revoke execute on function public._vp(uuid, uuid, date, date), public._ip(uuid, uuid, date, date), public._fat_dia(uuid, uuid, date, date),
  public._margem_alvo(uuid, text), public._metricas(uuid, uuid, date, date), public._media_dow(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.analise(text, uuid, date, date), public.alertas(uuid), public.aplicar_minimos(uuid), public.resumo_inteligente(date, uuid) from public, anon;
grant execute on function public.analise(text, uuid, date, date), public.alertas(uuid), public.aplicar_minimos(uuid), public.resumo_inteligente(date, uuid) to authenticated;

-- ============ BI ============
create view bi.vendas_historico as select loja_id, dia, total, vendas from public.vendas_historico;
create view bi.margens_alvo as select categoria, margem from public.margens_alvo;
grant select on bi.vendas_historico, bi.margens_alvo to bi_leitura;

commit;
