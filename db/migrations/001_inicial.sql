-- ERP Mercadinho — banco de dados (PostgreSQL / Supabase)
-- Dinheiro em numeric(12,2); quantidade em numeric(12,3) (produto vendido por kg).
-- Vendas, fiado e caixa só mudam pelas funções abaixo: o app lê essas tabelas, mas não grava direto nelas.
-- Fuso: America/Fortaleza (mesmo horário de Natal).

-- ============ TABELAS ============

create table public.produtos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  codigo_barras text,
  nome text not null check (length(trim(nome)) > 0),
  categoria text,
  unidade text not null default 'UN' check (unidade in ('UN', 'KG')),
  preco_custo numeric(12,2) not null default 0 check (preco_custo >= 0),
  preco_venda numeric(12,2) not null check (preco_venda >= 0),
  estoque numeric(12,3) not null default 0,          -- pode ficar negativo: não trava venda por estoque desatualizado
  estoque_minimo numeric(12,3) not null default 0 check (estoque_minimo >= 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (user_id, codigo_barras)
);

create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  telefone text,
  limite_fiado numeric(12,2) check (limite_fiado >= 0),   -- null = sem limite
  observacao text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table public.caixas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  aberto_em timestamptz not null default now(),
  valor_abertura numeric(12,2) not null check (valor_abertura >= 0),
  fechado_em timestamptz,
  valor_esperado numeric(12,2),
  valor_contado numeric(12,2),
  observacao text
);
create unique index caixas_um_aberto on public.caixas (user_id) where fechado_em is null;

create table public.caixa_movimentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  caixa_id uuid not null references public.caixas on delete cascade,
  tipo text not null check (tipo in ('sangria', 'suprimento')),
  valor numeric(12,2) not null check (valor > 0),
  motivo text,
  criado_em timestamptz not null default now()
);

create table public.vendas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  caixa_id uuid not null references public.caixas,
  cliente_id uuid references public.clientes,
  forma_pagamento text not null check (forma_pagamento in ('dinheiro', 'pix', 'debito', 'credito', 'fiado')),
  subtotal numeric(12,2) not null,
  desconto numeric(12,2) not null default 0,
  total numeric(12,2) not null,
  valor_recebido numeric(12,2),
  troco numeric(12,2) not null default 0,
  criado_em timestamptz not null default now(),
  cancelada_em timestamptz,
  check (forma_pagamento <> 'fiado' or cliente_id is not null)
);

create table public.venda_itens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  venda_id uuid not null references public.vendas on delete cascade,
  produto_id uuid not null references public.produtos,   -- produto vendido não pode ser apagado, só desativado
  descricao text not null,                               -- nome na hora da venda
  quantidade numeric(12,3) not null check (quantidade > 0),
  preco_unitario numeric(12,2) not null,
  custo_unitario numeric(12,2) not null,                 -- custo na hora da venda, pro lucro não mudar depois
  total numeric(12,2) not null
);

create table public.fiado_lancamentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  cliente_id uuid not null references public.clientes,
  tipo text not null check (tipo in ('compra', 'pagamento')),
  valor numeric(12,2) not null check (valor > 0),
  venda_id uuid references public.vendas on delete cascade,
  caixa_id uuid references public.caixas,
  forma_pagamento text check (forma_pagamento in ('dinheiro', 'pix', 'debito', 'credito')),
  observacao text,
  criado_em timestamptz not null default now()
);

create index on public.vendas (user_id, criado_em);
create index on public.vendas (caixa_id);
create index on public.venda_itens (venda_id);
create index on public.venda_itens (produto_id);
create index on public.fiado_lancamentos (cliente_id);
create index on public.caixa_movimentos (caixa_id);

-- ============ SEGURANÇA (RLS) ============

alter table public.produtos enable row level security;
alter table public.clientes enable row level security;
alter table public.caixas enable row level security;
alter table public.caixa_movimentos enable row level security;
alter table public.vendas enable row level security;
alter table public.venda_itens enable row level security;
alter table public.fiado_lancamentos enable row level security;

-- produtos e clientes: o dono cadastra, edita e desativa direto pelo app
create policy dono_tudo on public.produtos for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy dono_tudo on public.clientes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- dinheiro: só leitura; gravação só pelas funções
create policy dono_le on public.caixas for select to authenticated using (user_id = auth.uid());
create policy dono_le on public.caixa_movimentos for select to authenticated using (user_id = auth.uid());
create policy dono_le on public.vendas for select to authenticated using (user_id = auth.uid());
create policy dono_le on public.venda_itens for select to authenticated using (user_id = auth.uid());
create policy dono_le on public.fiado_lancamentos for select to authenticated using (user_id = auth.uid());

-- permissões de tabela (projetos novos do Supabase não liberam tabelas novas para a API automaticamente)
grant select, insert, update on public.produtos, public.clientes to authenticated;
grant select on public.caixas, public.caixa_movimentos, public.vendas, public.venda_itens, public.fiado_lancamentos to authenticated;

create view public.vw_fiado_saldos with (security_invoker = true) as
select c.id as cliente_id, c.nome, c.telefone, c.limite_fiado, c.ativo,
       coalesce(sum(case l.tipo when 'compra' then l.valor else -l.valor end), 0)::numeric(12,2) as saldo,
       max(l.criado_em) filter (where l.tipo = 'compra') as ultima_compra,
       max(l.criado_em) filter (where l.tipo = 'pagamento') as ultimo_pagamento
from public.clientes c
left join public.fiado_lancamentos l on l.cliente_id = c.id
group by c.id;
grant select on public.vw_fiado_saldos to authenticated;

-- ============ FUNÇÕES INTERNAS ============

create function public._exigir_login() returns uuid
language plpgsql stable set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then
    raise exception 'Faça login para continuar' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

create function public._caixa_aberto(p_uid uuid) returns uuid
language sql stable set search_path = public, pg_temp as $$
  select id from caixas where user_id = p_uid and fechado_em is null
$$;

create function public._saldo_fiado(p_cliente uuid) returns numeric
language sql stable set search_path = public, pg_temp as $$
  select coalesce(sum(case tipo when 'compra' then valor else -valor end), 0)
  from fiado_lancamentos where cliente_id = p_cliente
$$;

-- itens do app: [{"produto_id": "...", "quantidade": 2}]; o mesmo produto bipado duas vezes vira uma linha
create function public._itens_agrupados(p_itens jsonb)
returns table (produto_id uuid, quantidade numeric)
language sql immutable as $$
  select (e->>'produto_id')::uuid, sum((e->>'quantidade')::numeric)
  from jsonb_array_elements(p_itens) e
  group by 1
$$;

create function public._dinheiro_esperado(p_caixa uuid) returns numeric
language sql stable set search_path = public, pg_temp as $$
  select c.valor_abertura
    + coalesce((select sum(total) from vendas
                where caixa_id = c.id and forma_pagamento = 'dinheiro' and cancelada_em is null), 0)
    + coalesce((select sum(case tipo when 'suprimento' then valor else -valor end)
                from caixa_movimentos where caixa_id = c.id), 0)
    + coalesce((select sum(valor) from fiado_lancamentos
                where caixa_id = c.id and tipo = 'pagamento' and forma_pagamento = 'dinheiro'), 0)
  from caixas c where c.id = p_caixa
$$;

-- ============ CAIXA ============

create function public.abrir_caixa(p_valor_abertura numeric) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_id uuid;
begin
  if _caixa_aberto(v_uid) is not null then
    raise exception 'Já existe um caixa aberto';
  end if;
  if p_valor_abertura is null or p_valor_abertura < 0 then
    raise exception 'Valor de abertura inválido';
  end if;
  insert into caixas (user_id, valor_abertura) values (v_uid, p_valor_abertura) returning id into v_id;
  return v_id;
end $$;

create function public.movimentar_caixa(p_tipo text, p_valor numeric, p_motivo text default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_caixa uuid := _caixa_aberto(v_uid);
  v_id uuid;
begin
  if v_caixa is null then raise exception 'Nenhum caixa aberto'; end if;
  if p_tipo is null or p_tipo not in ('sangria', 'suprimento') then raise exception 'Tipo inválido: use sangria ou suprimento'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'O valor precisa ser maior que zero'; end if;
  insert into caixa_movimentos (user_id, caixa_id, tipo, valor, motivo)
  values (v_uid, v_caixa, p_tipo, p_valor, p_motivo) returning id into v_id;
  return v_id;
end $$;

create function public.resumo_caixa() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_caixa uuid := _caixa_aberto(v_uid);
begin
  if v_caixa is null then return null; end if;
  return (
    select jsonb_build_object(
      'caixa_id', c.id,
      'aberto_em', c.aberto_em,
      'valor_abertura', c.valor_abertura,
      'qtd_vendas', (select count(*) from vendas where caixa_id = c.id and cancelada_em is null),
      'total_vendas', (select coalesce(sum(total), 0) from vendas where caixa_id = c.id and cancelada_em is null),
      'por_forma', (select coalesce(jsonb_object_agg(forma_pagamento, t), '{}'::jsonb) from (
                      select forma_pagamento, sum(total) t from vendas
                      where caixa_id = c.id and cancelada_em is null group by 1) x),
      'suprimentos', (select coalesce(sum(valor), 0) from caixa_movimentos where caixa_id = c.id and tipo = 'suprimento'),
      'sangrias', (select coalesce(sum(valor), 0) from caixa_movimentos where caixa_id = c.id and tipo = 'sangria'),
      'fiado_recebido', (select coalesce(sum(valor), 0) from fiado_lancamentos where caixa_id = c.id and tipo = 'pagamento'),
      'dinheiro_esperado', _dinheiro_esperado(c.id))
    from caixas c where c.id = v_caixa);
end $$;

create function public.fechar_caixa(p_valor_contado numeric, p_observacao text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_caixa uuid := _caixa_aberto(v_uid);
  v_esperado numeric(12,2);
begin
  if v_caixa is null then raise exception 'Nenhum caixa aberto'; end if;
  if p_valor_contado is null or p_valor_contado < 0 then raise exception 'Informe o valor contado na gaveta'; end if;
  v_esperado := _dinheiro_esperado(v_caixa);
  update caixas set fechado_em = now(), valor_esperado = v_esperado,
                    valor_contado = p_valor_contado, observacao = p_observacao
  where id = v_caixa;
  return jsonb_build_object('esperado', v_esperado, 'contado', p_valor_contado,
                            'diferenca', p_valor_contado - v_esperado);
end $$;

-- ============ VENDA (PDV) ============

create function public.finalizar_venda(
  p_itens jsonb,
  p_forma_pagamento text,
  p_desconto numeric default 0,
  p_cliente_id uuid default null,
  p_valor_recebido numeric default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_caixa uuid := _caixa_aberto(v_uid);
  v_venda uuid;
  v_subtotal numeric(12,2);
  v_desconto numeric(12,2) := coalesce(p_desconto, 0);
  v_total numeric(12,2);
  v_faltando int;
  v_inativos int;
  v_qtd_ruim int;
  v_limite numeric(12,2);
  v_saldo numeric(12,2);
begin
  if v_caixa is null then raise exception 'Abra o caixa antes de vender'; end if;
  if p_forma_pagamento is null or p_forma_pagamento not in ('dinheiro', 'pix', 'debito', 'credito', 'fiado') then
    raise exception 'Forma de pagamento inválida';
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'A venda não tem itens';
  end if;

  -- trava os produtos da venda; o preço vem do cadastro, nunca do app
  perform 1 from produtos
  where user_id = v_uid and id in (select produto_id from _itens_agrupados(p_itens))
  order by id for update;

  select coalesce(sum(round(p.preco_venda * q.quantidade, 2)), 0),
         count(*) filter (where p.id is null),
         count(*) filter (where p.id is not null and not p.ativo),
         count(*) filter (where q.quantidade is null or q.quantidade <= 0
                          or (p.unidade = 'UN' and q.quantidade <> trunc(q.quantidade)))
    into v_subtotal, v_faltando, v_inativos, v_qtd_ruim
  from _itens_agrupados(p_itens) q
  left join produtos p on p.id = q.produto_id and p.user_id = v_uid;

  if v_faltando > 0 then raise exception 'Produto não encontrado'; end if;
  if v_inativos > 0 then raise exception 'Há produto desativado na venda'; end if;
  if v_qtd_ruim > 0 then raise exception 'Quantidade inválida (produto por unidade não aceita fração)'; end if;
  if v_desconto < 0 or v_desconto > v_subtotal then raise exception 'Desconto inválido'; end if;
  v_total := v_subtotal - v_desconto;

  if p_cliente_id is not null and not exists (
       select 1 from clientes where id = p_cliente_id and user_id = v_uid and ativo) then
    raise exception 'Cliente não encontrado';
  end if;

  if p_forma_pagamento = 'fiado' then
    if p_cliente_id is null then raise exception 'Escolha o cliente para vender fiado'; end if;
    select limite_fiado into v_limite from clientes where id = p_cliente_id for update;
    v_saldo := _saldo_fiado(p_cliente_id);
    if v_limite is not null and v_saldo + v_total > v_limite then
      raise exception 'Limite de fiado excedido: deve R$ %, limite R$ %', v_saldo, v_limite;
    end if;
  end if;

  if p_forma_pagamento = 'dinheiro' and p_valor_recebido is not null and p_valor_recebido < v_total then
    raise exception 'Valor recebido menor que o total (R$ %)', v_total;
  end if;

  insert into vendas (user_id, caixa_id, cliente_id, forma_pagamento, subtotal, desconto, total, valor_recebido, troco)
  values (v_uid, v_caixa, p_cliente_id, p_forma_pagamento, v_subtotal, v_desconto, v_total,
          case when p_forma_pagamento = 'dinheiro' then coalesce(p_valor_recebido, v_total) end,
          case when p_forma_pagamento = 'dinheiro' then coalesce(p_valor_recebido, v_total) - v_total else 0 end)
  returning id into v_venda;

  insert into venda_itens (user_id, venda_id, produto_id, descricao, quantidade, preco_unitario, custo_unitario, total)
  select v_uid, v_venda, p.id, p.nome, q.quantidade, p.preco_venda, p.preco_custo, round(p.preco_venda * q.quantidade, 2)
  from _itens_agrupados(p_itens) q join produtos p on p.id = q.produto_id;

  update produtos p set estoque = p.estoque - q.quantidade
  from _itens_agrupados(p_itens) q where p.id = q.produto_id;

  if p_forma_pagamento = 'fiado' then
    insert into fiado_lancamentos (user_id, cliente_id, tipo, valor, venda_id, caixa_id)
    values (v_uid, p_cliente_id, 'compra', v_total, v_venda, v_caixa);
  end if;

  return v_venda;
end $$;

create function public.cancelar_venda(p_venda_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v record;
begin
  select ve.*, c.fechado_em as caixa_fechado_em into v
  from vendas ve join caixas c on c.id = ve.caixa_id
  where ve.id = p_venda_id and ve.user_id = v_uid
  for update of ve;

  if not found then raise exception 'Venda não encontrada'; end if;
  if v.cancelada_em is not null then raise exception 'Venda já cancelada'; end if;
  if v.caixa_fechado_em is not null then raise exception 'Só dá para cancelar vendas do caixa aberto'; end if;

  update vendas set cancelada_em = now() where id = p_venda_id;
  update produtos p set estoque = p.estoque + i.quantidade
  from venda_itens i where i.venda_id = p_venda_id and p.id = i.produto_id;
  delete from fiado_lancamentos where venda_id = p_venda_id;
end $$;

-- ============ FIADO ============

create function public.receber_fiado(
  p_cliente_id uuid, p_valor numeric, p_forma_pagamento text, p_observacao text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_caixa uuid := _caixa_aberto(v_uid);
  v_saldo numeric(12,2);
  v_id uuid;
begin
  perform 1 from clientes where id = p_cliente_id and user_id = v_uid for update;
  if not found then raise exception 'Cliente não encontrado'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'O valor precisa ser maior que zero'; end if;
  if p_forma_pagamento is null or p_forma_pagamento not in ('dinheiro', 'pix', 'debito', 'credito') then
    raise exception 'Forma de pagamento inválida';
  end if;
  v_saldo := _saldo_fiado(p_cliente_id);
  if p_valor > v_saldo then raise exception 'Valor maior que a dívida (R$ %)', v_saldo; end if;
  if p_forma_pagamento = 'dinheiro' and v_caixa is null then
    raise exception 'Abra o caixa para receber em dinheiro';
  end if;
  insert into fiado_lancamentos (user_id, cliente_id, tipo, valor, caixa_id, forma_pagamento, observacao)
  values (v_uid, p_cliente_id, 'pagamento', p_valor, v_caixa, p_forma_pagamento, p_observacao)
  returning id into v_id;
  return v_id;
end $$;

-- ============ PAINEL (métricas do celular) ============

create function public.painel(p_inicio date, p_fim date) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
begin
  return (
    with v as (
      select * from vendas
      where user_id = v_uid and cancelada_em is null
        and (criado_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim
    ),
    i as (select i.* from venda_itens i join v on v.id = i.venda_id)
    select jsonb_build_object(
      'faturamento', (select coalesce(sum(total), 0) from v),
      'qtd_vendas', (select count(*) from v),
      'ticket_medio', (select coalesce(round(avg(total), 2), 0) from v),
      'descontos', (select coalesce(sum(desconto), 0) from v),
      -- lucro bruto = vendido - custo - descontos
      'lucro_bruto', (select coalesce(sum(i.total - round(i.custo_unitario * i.quantidade, 2)), 0) from i)
                     - (select coalesce(sum(desconto), 0) from v),
      'por_forma', (select coalesce(jsonb_agg(x order by x.total desc), '[]'::jsonb) from (
                      select forma_pagamento as forma, sum(total) as total, count(*) as qtd from v group by 1) x),
      'por_dia', (select coalesce(jsonb_agg(x order by x.dia), '[]'::jsonb) from (
                    select (criado_em at time zone 'America/Fortaleza')::date as dia, sum(total) as total, count(*) as qtd
                    from v group by 1) x),
      'top_produtos', (select coalesce(jsonb_agg(x order by x.receita desc), '[]'::jsonb) from (
                         select descricao as nome, sum(quantidade) as quantidade, sum(total) as receita
                         from i group by produto_id, descricao order by sum(total) desc limit 10) x),
      'fiado_a_receber', (select coalesce(sum(case tipo when 'compra' then valor else -valor end), 0)
                          from fiado_lancamentos where user_id = v_uid),
      'clientes_devendo', (select count(*) from (
                             select cliente_id from fiado_lancamentos where user_id = v_uid group by 1
                             having sum(case tipo when 'compra' then valor else -valor end) > 0) x),
      'abaixo_minimo', (select coalesce(jsonb_agg(x order by x.nome), '[]'::jsonb) from (
                          select id, nome, estoque, estoque_minimo from produtos
                          where user_id = v_uid and ativo and estoque_minimo > 0 and estoque <= estoque_minimo) x)
    ));
end $$;

-- ============ PERMISSÕES DAS FUNÇÕES ============

revoke execute on function public._exigir_login(), public._caixa_aberto(uuid), public._saldo_fiado(uuid),
  public._itens_agrupados(jsonb), public._dinheiro_esperado(uuid) from public, anon, authenticated;

revoke execute on function public.abrir_caixa(numeric), public.movimentar_caixa(text, numeric, text),
  public.resumo_caixa(), public.fechar_caixa(numeric, text),
  public.finalizar_venda(jsonb, text, numeric, uuid, numeric), public.cancelar_venda(uuid),
  public.receber_fiado(uuid, numeric, text, text), public.painel(date, date) from public, anon;

grant execute on function public.abrir_caixa(numeric), public.movimentar_caixa(text, numeric, text),
  public.resumo_caixa(), public.fechar_caixa(numeric, text),
  public.finalizar_venda(jsonb, text, numeric, uuid, numeric), public.cancelar_venda(uuid),
  public.receber_fiado(uuid, numeric, text, text), public.painel(date, date) to authenticated;

-- ============ BI (Power BI / Looker Studio / Metabase) ============
-- Schema "bi" fica fora da API do app; só o usuário bi_leitura lê, e só essas visões.
-- A senha do bi_leitura NÃO fica aqui: é definida depois, no SQL Editor do Supabase.

create schema bi;
revoke all on schema bi from public;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'bi_leitura') then
    create role bi_leitura nologin;
  end if;
end $$;
grant usage on schema bi to bi_leitura;

create view bi.vendas as
select v.id as venda_id,
       (v.criado_em at time zone 'America/Fortaleza') as data_hora,
       (v.criado_em at time zone 'America/Fortaleza')::date as data,
       v.forma_pagamento, c.nome as cliente,
       v.subtotal, v.desconto, v.total,
       v.cancelada_em is not null as cancelada
from public.vendas v left join public.clientes c on c.id = v.cliente_id;

create view bi.itens_vendidos as
select i.venda_id,
       (v.criado_em at time zone 'America/Fortaleza') as data_hora,
       (v.criado_em at time zone 'America/Fortaleza')::date as data,
       i.produto_id, i.descricao as produto, p.categoria, p.unidade,
       i.quantidade, i.preco_unitario, i.custo_unitario,
       i.total as receita,
       round(i.custo_unitario * i.quantidade, 2) as custo,
       i.total - round(i.custo_unitario * i.quantidade, 2) as lucro_bruto,
       v.forma_pagamento
from public.venda_itens i
join public.vendas v on v.id = i.venda_id
join public.produtos p on p.id = i.produto_id
where v.cancelada_em is null;

create view bi.produtos as
select id as produto_id, codigo_barras, nome, categoria, unidade, preco_custo, preco_venda,
       estoque, estoque_minimo, ativo,
       round(greatest(estoque, 0) * preco_custo, 2) as valor_estoque_custo,
       (estoque_minimo > 0 and estoque <= estoque_minimo) as abaixo_minimo
from public.produtos;

create view bi.fiado_lancamentos as
select l.id, (l.criado_em at time zone 'America/Fortaleza')::date as data,
       c.nome as cliente, l.tipo, l.valor, l.forma_pagamento, l.venda_id
from public.fiado_lancamentos l join public.clientes c on c.id = l.cliente_id;

create view bi.fiado_saldos as
select c.id as cliente_id, c.nome as cliente, c.telefone, c.limite_fiado,
       coalesce(sum(case l.tipo when 'compra' then l.valor else -l.valor end), 0)::numeric(12,2) as saldo
from public.clientes c left join public.fiado_lancamentos l on l.cliente_id = c.id
group by c.id;

create view bi.caixas as
select id as caixa_id, (aberto_em at time zone 'America/Fortaleza') as aberto_em,
       (fechado_em at time zone 'America/Fortaleza') as fechado_em,
       valor_abertura, valor_esperado, valor_contado,
       valor_contado - valor_esperado as diferenca
from public.caixas;

grant select on all tables in schema bi to bi_leitura;
