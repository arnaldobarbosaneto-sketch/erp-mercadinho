-- ERP Mercadinho — migração 002: várias lojas, estoque por loja, histórico de estoque e compras.
-- Rode UMA vez no SQL Editor do Supabase (depois da 001). Os dados que já existem vão para a "Loja principal".

begin;

-- ============ LOJAS ============

create table public.lojas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
alter table public.lojas enable row level security;
create policy dono_tudo on public.lojas for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.lojas to authenticated;

insert into public.lojas (user_id, nome)
select user_id, 'Loja principal'
from (select user_id from public.produtos union select user_id from public.clientes union select user_id from public.caixas) donos;

-- ============ ESTOQUE POR LOJA ============

create table public.estoques (
  produto_id uuid not null references public.produtos on delete cascade,
  loja_id uuid not null references public.lojas on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  quantidade numeric(12,3) not null default 0,          -- pode ficar negativo: não trava venda por estoque desatualizado
  minimo numeric(12,3) not null default 0 check (minimo >= 0),
  primary key (produto_id, loja_id)
);
create index on public.estoques (loja_id);

-- histórico: a soma dos movimentos de um produto numa loja é o estoque dele
create table public.estoque_movimentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  produto_id uuid not null references public.produtos on delete cascade,
  loja_id uuid not null references public.lojas on delete cascade,
  tipo text not null check (tipo in ('saldo_inicial', 'venda', 'cancelamento', 'entrada', 'ajuste', 'transferencia', 'devolucao')),
  quantidade numeric(12,3) not null check (quantidade <> 0),   -- positivo entra, negativo sai
  custo_unitario numeric(12,2),
  venda_id uuid references public.vendas on delete set null,
  entrada_id uuid,
  motivo text,
  criado_em timestamptz not null default now()
);
create index on public.estoque_movimentos (produto_id, loja_id, criado_em);
create index on public.estoque_movimentos (loja_id, criado_em);

insert into public.estoques (produto_id, loja_id, user_id, quantidade, minimo)
select p.id, l.id, p.user_id, p.estoque, p.estoque_minimo
from public.produtos p join public.lojas l on l.user_id = p.user_id;

insert into public.estoque_movimentos (user_id, produto_id, loja_id, tipo, quantidade, motivo)
select user_id, produto_id, loja_id, 'saldo_inicial', quantidade, 'Estoque antes das lojas'
from public.estoques where quantidade <> 0;

-- as visões de BI usam essas colunas; são recriadas no fim
drop view bi.produtos, bi.itens_vendidos, bi.vendas, bi.caixas, bi.fiado_lancamentos, bi.fiado_saldos;
alter table public.produtos drop column estoque, drop column estoque_minimo;

-- ============ CAIXA E VENDA POR LOJA ============

alter table public.caixas add column loja_id uuid references public.lojas;
update public.caixas c set loja_id = l.id from public.lojas l where l.user_id = c.user_id;
alter table public.caixas alter column loja_id set not null;
drop index public.caixas_um_aberto;
create unique index caixas_um_aberto on public.caixas (loja_id) where fechado_em is null;

alter table public.vendas add column loja_id uuid references public.lojas;
update public.vendas v set loja_id = c.loja_id from public.caixas c where c.id = v.caixa_id;
alter table public.vendas alter column loja_id set not null;
create index on public.vendas (loja_id, criado_em);

-- pagamentos da venda (uma linha por forma; prepara o pagamento dividido)
create table public.venda_pagamentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  venda_id uuid not null references public.vendas on delete cascade,
  forma text not null check (forma in ('dinheiro', 'pix', 'debito', 'credito', 'fiado')),
  valor numeric(12,2) not null check (valor > 0)
);
create index on public.venda_pagamentos (venda_id);
insert into public.venda_pagamentos (user_id, venda_id, forma, valor)
select user_id, id, forma_pagamento, total from public.vendas where total > 0;

-- ============ COMPRAS ============

create table public.fornecedores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  documento text,                                   -- CNPJ ou CPF
  telefone text,
  contato text,
  observacao text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create table public.entradas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  loja_id uuid not null references public.lojas,
  fornecedor_id uuid references public.fornecedores,
  numero_nota text,
  data date not null,
  total numeric(12,2) not null,
  observacao text,
  criado_em timestamptz not null default now()
);
create index on public.entradas (loja_id, data);

create table public.entrada_itens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  entrada_id uuid not null references public.entradas on delete cascade,
  produto_id uuid not null references public.produtos,
  quantidade numeric(12,3) not null check (quantidade > 0),
  custo_unitario numeric(12,2) not null check (custo_unitario >= 0),
  total numeric(12,2) not null,
  validade date
);
create index on public.entrada_itens (entrada_id);
create index on public.entrada_itens (validade) where validade is not null;
alter table public.estoque_movimentos
  add constraint estoque_movimentos_entrada_id_fkey foreign key (entrada_id) references public.entradas on delete set null;

-- ============ SEGURANÇA ============

alter table public.estoques enable row level security;
alter table public.estoque_movimentos enable row level security;
alter table public.venda_pagamentos enable row level security;
alter table public.fornecedores enable row level security;
alter table public.entradas enable row level security;
alter table public.entrada_itens enable row level security;

create policy dono_tudo on public.fornecedores for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy dono_le on public.estoques for select to authenticated using (user_id = auth.uid());
create policy dono_le on public.estoque_movimentos for select to authenticated using (user_id = auth.uid());
create policy dono_le on public.venda_pagamentos for select to authenticated using (user_id = auth.uid());
create policy dono_le on public.entradas for select to authenticated using (user_id = auth.uid());
create policy dono_le on public.entrada_itens for select to authenticated using (user_id = auth.uid());

grant select, insert, update on public.fornecedores to authenticated;
grant select on public.estoques, public.estoque_movimentos, public.venda_pagamentos,
  public.entradas, public.entrada_itens to authenticated;

-- catálogo com o estoque de cada loja (produto sem linha em estoques = 0)
create view public.vw_estoque with (security_invoker = true) as
select p.id as produto_id, l.id as loja_id, l.nome as loja, p.nome, p.codigo_barras, p.categoria, p.unidade,
       p.preco_custo, p.preco_venda, p.ativo,
       coalesce(e.quantidade, 0)::numeric(12,3) as quantidade,
       coalesce(e.minimo, 0)::numeric(12,3) as minimo
from public.produtos p
join public.lojas l on l.user_id = p.user_id
left join public.estoques e on e.produto_id = p.id and e.loja_id = l.id;
grant select on public.vw_estoque to authenticated;

-- ============ FUNÇÕES INTERNAS ============

drop function public._caixa_aberto(uuid);

create function public._exigir_loja(p_uid uuid, p_loja uuid) returns uuid
language plpgsql stable set search_path = public, pg_temp as $$
begin
  if p_loja is null or not exists (select 1 from lojas where id = p_loja and user_id = p_uid) then
    raise exception 'Loja não encontrada';
  end if;
  return p_loja;
end $$;

create function public._caixa_aberto(p_uid uuid, p_loja uuid) returns uuid
language sql stable set search_path = public, pg_temp as $$
  select id from caixas where user_id = p_uid and loja_id = p_loja and fechado_em is null
$$;

create function public._mover_estoque(
  p_uid uuid, p_produto uuid, p_loja uuid, p_qtd numeric, p_tipo text,
  p_custo numeric default null, p_venda uuid default null, p_entrada uuid default null, p_motivo text default null
) returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  if p_qtd = 0 then return; end if;
  insert into estoques (produto_id, loja_id, user_id, quantidade) values (p_produto, p_loja, p_uid, p_qtd)
  on conflict (produto_id, loja_id) do update set quantidade = estoques.quantidade + excluded.quantidade;
  insert into estoque_movimentos (user_id, produto_id, loja_id, tipo, quantidade, custo_unitario, venda_id, entrada_id, motivo)
  values (p_uid, p_produto, p_loja, p_tipo, p_qtd, p_custo, p_venda, p_entrada, p_motivo);
end $$;

create or replace function public._dinheiro_esperado(p_caixa uuid) returns numeric
language sql stable set search_path = public, pg_temp as $$
  select c.valor_abertura
    + coalesce((select sum(vp.valor) from venda_pagamentos vp join vendas v on v.id = vp.venda_id
                where v.caixa_id = c.id and vp.forma = 'dinheiro' and v.cancelada_em is null), 0)
    + coalesce((select sum(case tipo when 'suprimento' then valor else -valor end)
                from caixa_movimentos where caixa_id = c.id), 0)
    + coalesce((select sum(valor) from fiado_lancamentos
                where caixa_id = c.id and tipo = 'pagamento' and forma_pagamento = 'dinheiro'), 0)
  from caixas c where c.id = p_caixa
$$;

-- ============ CAIXA (agora por loja) ============

drop function public.abrir_caixa(numeric);
drop function public.movimentar_caixa(text, numeric, text);
drop function public.resumo_caixa();
drop function public.fechar_caixa(numeric, text);

create function public.abrir_caixa(p_loja_id uuid, p_valor_abertura numeric) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
  v_id uuid;
begin
  if _caixa_aberto(v_uid, v_loja) is not null then raise exception 'Já existe um caixa aberto nesta loja'; end if;
  if p_valor_abertura is null or p_valor_abertura < 0 then raise exception 'Valor de abertura inválido'; end if;
  insert into caixas (user_id, loja_id, valor_abertura) values (v_uid, v_loja, p_valor_abertura) returning id into v_id;
  return v_id;
end $$;

create function public.movimentar_caixa(p_loja_id uuid, p_tipo text, p_valor numeric, p_motivo text default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_caixa uuid := _caixa_aberto(v_uid, _exigir_loja(v_uid, p_loja_id));
  v_id uuid;
begin
  if v_caixa is null then raise exception 'Nenhum caixa aberto nesta loja'; end if;
  if p_tipo is null or p_tipo not in ('sangria', 'suprimento') then raise exception 'Tipo inválido: use sangria ou suprimento'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'O valor precisa ser maior que zero'; end if;
  insert into caixa_movimentos (user_id, caixa_id, tipo, valor, motivo)
  values (v_uid, v_caixa, p_tipo, p_valor, p_motivo) returning id into v_id;
  return v_id;
end $$;

create function public.resumo_caixa(p_loja_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_caixa uuid := _caixa_aberto(v_uid, _exigir_loja(v_uid, p_loja_id));
begin
  if v_caixa is null then return null; end if;
  return (
    select jsonb_build_object(
      'caixa_id', c.id,
      'aberto_em', c.aberto_em,
      'valor_abertura', c.valor_abertura,
      'qtd_vendas', (select count(*) from vendas where caixa_id = c.id and cancelada_em is null),
      'total_vendas', (select coalesce(sum(total), 0) from vendas where caixa_id = c.id and cancelada_em is null),
      'por_forma', (select coalesce(jsonb_object_agg(forma, t), '{}'::jsonb) from (
                      select vp.forma, sum(vp.valor) t from venda_pagamentos vp join vendas v on v.id = vp.venda_id
                      where v.caixa_id = c.id and v.cancelada_em is null group by 1) x),
      'suprimentos', (select coalesce(sum(valor), 0) from caixa_movimentos where caixa_id = c.id and tipo = 'suprimento'),
      'sangrias', (select coalesce(sum(valor), 0) from caixa_movimentos where caixa_id = c.id and tipo = 'sangria'),
      'fiado_recebido', (select coalesce(sum(valor), 0) from fiado_lancamentos where caixa_id = c.id and tipo = 'pagamento'),
      'dinheiro_esperado', _dinheiro_esperado(c.id))
    from caixas c where c.id = v_caixa);
end $$;

create function public.fechar_caixa(p_loja_id uuid, p_valor_contado numeric, p_observacao text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_caixa uuid := _caixa_aberto(v_uid, _exigir_loja(v_uid, p_loja_id));
  v_esperado numeric(12,2);
begin
  if v_caixa is null then raise exception 'Nenhum caixa aberto nesta loja'; end if;
  if p_valor_contado is null or p_valor_contado < 0 then raise exception 'Informe o valor contado na gaveta'; end if;
  v_esperado := _dinheiro_esperado(v_caixa);
  update caixas set fechado_em = now(), valor_esperado = v_esperado, valor_contado = p_valor_contado, observacao = p_observacao
  where id = v_caixa;
  return jsonb_build_object('esperado', v_esperado, 'contado', p_valor_contado, 'diferenca', p_valor_contado - v_esperado);
end $$;

-- ============ VENDA (agora por loja) ============

drop function public.finalizar_venda(jsonb, text, numeric, uuid, numeric);

create function public.finalizar_venda(
  p_loja_id uuid,
  p_itens jsonb,
  p_forma_pagamento text,
  p_desconto numeric default 0,
  p_cliente_id uuid default null,
  p_valor_recebido numeric default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
  v_caixa uuid := _caixa_aberto(v_uid, v_loja);
  v_venda uuid;
  v_subtotal numeric(12,2);
  v_desconto numeric(12,2) := coalesce(p_desconto, 0);
  v_total numeric(12,2);
  v_faltando int;
  v_inativos int;
  v_qtd_ruim int;
  v_limite numeric(12,2);
  v_saldo numeric(12,2);
  r record;
begin
  if v_caixa is null then raise exception 'Abra o caixa antes de vender'; end if;
  if p_forma_pagamento is null or p_forma_pagamento not in ('dinheiro', 'pix', 'debito', 'credito', 'fiado') then
    raise exception 'Forma de pagamento inválida';
  end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'A venda não tem itens';
  end if;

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

  insert into vendas (user_id, loja_id, caixa_id, cliente_id, forma_pagamento, subtotal, desconto, total, valor_recebido, troco)
  values (v_uid, v_loja, v_caixa, p_cliente_id, p_forma_pagamento, v_subtotal, v_desconto, v_total,
          case when p_forma_pagamento = 'dinheiro' then coalesce(p_valor_recebido, v_total) end,
          case when p_forma_pagamento = 'dinheiro' then coalesce(p_valor_recebido, v_total) - v_total else 0 end)
  returning id into v_venda;

  if v_total > 0 then
    insert into venda_pagamentos (user_id, venda_id, forma, valor) values (v_uid, v_venda, p_forma_pagamento, v_total);
  end if;

  insert into venda_itens (user_id, venda_id, produto_id, descricao, quantidade, preco_unitario, custo_unitario, total)
  select v_uid, v_venda, p.id, p.nome, q.quantidade, p.preco_venda, p.preco_custo, round(p.preco_venda * q.quantidade, 2)
  from _itens_agrupados(p_itens) q join produtos p on p.id = q.produto_id;

  for r in select produto_id, quantidade from _itens_agrupados(p_itens) loop
    perform _mover_estoque(v_uid, r.produto_id, v_loja, -r.quantidade, 'venda', null, v_venda);
  end loop;

  if p_forma_pagamento = 'fiado' then
    insert into fiado_lancamentos (user_id, cliente_id, tipo, valor, venda_id, caixa_id)
    values (v_uid, p_cliente_id, 'compra', v_total, v_venda, v_caixa);
  end if;

  return v_venda;
end $$;

create or replace function public.cancelar_venda(p_venda_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v record;
  i record;
begin
  select ve.*, c.fechado_em as caixa_fechado_em into v
  from vendas ve join caixas c on c.id = ve.caixa_id
  where ve.id = p_venda_id and ve.user_id = v_uid
  for update of ve;

  if not found then raise exception 'Venda não encontrada'; end if;
  if v.cancelada_em is not null then raise exception 'Venda já cancelada'; end if;
  if v.caixa_fechado_em is not null then raise exception 'Só dá para cancelar vendas do caixa aberto'; end if;

  update vendas set cancelada_em = now() where id = p_venda_id;
  for i in select produto_id, quantidade from venda_itens where venda_id = p_venda_id loop
    perform _mover_estoque(v_uid, i.produto_id, v.loja_id, i.quantidade, 'cancelamento', null, p_venda_id);
  end loop;
  delete from fiado_lancamentos where venda_id = p_venda_id;
end $$;

-- ============ FIADO ============

drop function public.receber_fiado(uuid, numeric, text, text);

create function public.receber_fiado(
  p_loja_id uuid, p_cliente_id uuid, p_valor numeric, p_forma_pagamento text, p_observacao text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_caixa uuid := _caixa_aberto(v_uid, _exigir_loja(v_uid, p_loja_id));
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
  if p_forma_pagamento = 'dinheiro' and v_caixa is null then raise exception 'Abra o caixa para receber em dinheiro'; end if;
  insert into fiado_lancamentos (user_id, cliente_id, tipo, valor, caixa_id, forma_pagamento, observacao)
  values (v_uid, p_cliente_id, 'pagamento', p_valor, v_caixa, p_forma_pagamento, p_observacao)
  returning id into v_id;
  return v_id;
end $$;

-- ============ ESTOQUE E COMPRAS ============

-- itens da entrada: [{"produto_id": "...", "quantidade": 12, "custo_unitario": 4.5, "validade": "2027-01-31"}]
create function public._itens_entrada(p_itens jsonb)
returns table (produto_id uuid, quantidade numeric, custo numeric, validade date)
language sql immutable as $$
  select (e->>'produto_id')::uuid, (e->>'quantidade')::numeric,
         round((e->>'custo_unitario')::numeric, 2), nullif(e->>'validade', '')::date
  from jsonb_array_elements(p_itens) e
$$;

create function public.registrar_entrada(
  p_loja_id uuid, p_itens jsonb, p_fornecedor_id uuid default null, p_numero_nota text default null,
  p_data date default null, p_observacao text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
  v_id uuid;
  v_total numeric(12,2);
  r record;
  v_estoque numeric;
  v_custo numeric;
begin
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'A entrada não tem itens';
  end if;
  if p_fornecedor_id is not null and not exists (select 1 from fornecedores where id = p_fornecedor_id and user_id = v_uid) then
    raise exception 'Fornecedor não encontrado';
  end if;

  if exists (select 1 from _itens_entrada(p_itens) where quantidade is null or quantidade <= 0) then raise exception 'Quantidade inválida'; end if;
  if exists (select 1 from _itens_entrada(p_itens) where custo is null or custo < 0) then raise exception 'Custo inválido'; end if;
  if exists (select 1 from _itens_entrada(p_itens) t left join produtos p on p.id = t.produto_id and p.user_id = v_uid where p.id is null) then
    raise exception 'Produto não encontrado';
  end if;
  if exists (select 1 from _itens_entrada(p_itens) t join produtos p on p.id = t.produto_id
             where p.unidade = 'UN' and t.quantidade <> trunc(t.quantidade)) then
    raise exception 'Quantidade inválida (produto por unidade não aceita fração)';
  end if;

  select coalesce(sum(round(quantidade * custo, 2)), 0) into v_total from _itens_entrada(p_itens);
  insert into entradas (user_id, loja_id, fornecedor_id, numero_nota, data, total, observacao)
  values (v_uid, v_loja, p_fornecedor_id, nullif(trim(p_numero_nota), ''),
          coalesce(p_data, (now() at time zone 'America/Fortaleza')::date), v_total, p_observacao)
  returning id into v_id;

  insert into entrada_itens (user_id, entrada_id, produto_id, quantidade, custo_unitario, total, validade)
  select v_uid, v_id, produto_id, quantidade, custo, round(quantidade * custo, 2), validade from _itens_entrada(p_itens);

  for r in select produto_id, sum(quantidade) as qtd, sum(quantidade * custo) as valor from _itens_entrada(p_itens) group by produto_id loop
    -- custo médio ponderado com o estoque (positivo) de todas as lojas
    select coalesce(sum(greatest(quantidade, 0)), 0) into v_estoque from estoques where produto_id = r.produto_id;
    select preco_custo into v_custo from produtos where id = r.produto_id for update;
    update produtos set preco_custo = round((v_estoque * v_custo + r.valor) / (v_estoque + r.qtd), 2) where id = r.produto_id;
    perform _mover_estoque(v_uid, r.produto_id, v_loja, r.qtd, 'entrada', round(r.valor / r.qtd, 2), null, v_id);
  end loop;

  return v_id;
end $$;

-- inventário: informa quanto tem de fato; o sistema lança a diferença
create function public.ajustar_estoque(p_loja_id uuid, p_produto_id uuid, p_quantidade_contada numeric, p_motivo text default null)
returns numeric
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
  v_unidade text;
  v_atual numeric;
  v_dif numeric;
begin
  select unidade into v_unidade from produtos where id = p_produto_id and user_id = v_uid for update;
  if not found then raise exception 'Produto não encontrado'; end if;
  if p_quantidade_contada is null or p_quantidade_contada < 0 then raise exception 'Quantidade inválida'; end if;
  if v_unidade = 'UN' and p_quantidade_contada <> trunc(p_quantidade_contada) then
    raise exception 'Quantidade inválida (produto por unidade não aceita fração)';
  end if;
  select coalesce((select quantidade from estoques where produto_id = p_produto_id and loja_id = v_loja), 0) into v_atual;
  v_dif := p_quantidade_contada - v_atual;
  perform _mover_estoque(v_uid, p_produto_id, v_loja, v_dif, 'ajuste', null, null, null, coalesce(nullif(trim(p_motivo), ''), 'Inventário'));
  return v_dif;
end $$;

create function public.transferir_estoque(
  p_origem uuid, p_destino uuid, p_produto_id uuid, p_quantidade numeric, p_motivo text default null
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_unidade text;
  v_nome_origem text;
  v_nome_destino text;
begin
  perform _exigir_loja(v_uid, p_origem);
  perform _exigir_loja(v_uid, p_destino);
  if p_origem = p_destino then raise exception 'Escolha lojas diferentes'; end if;
  select unidade into v_unidade from produtos where id = p_produto_id and user_id = v_uid for update;
  if not found then raise exception 'Produto não encontrado'; end if;
  if p_quantidade is null or p_quantidade <= 0 then raise exception 'Quantidade inválida'; end if;
  if v_unidade = 'UN' and p_quantidade <> trunc(p_quantidade) then
    raise exception 'Quantidade inválida (produto por unidade não aceita fração)';
  end if;
  select nome into v_nome_origem from lojas where id = p_origem;
  select nome into v_nome_destino from lojas where id = p_destino;
  perform _mover_estoque(v_uid, p_produto_id, p_origem, -p_quantidade, 'transferencia', null, null, null,
                         coalesce(nullif(trim(p_motivo), ''), 'Para ' || v_nome_destino));
  perform _mover_estoque(v_uid, p_produto_id, p_destino, p_quantidade, 'transferencia', null, null, null,
                         coalesce(nullif(trim(p_motivo), ''), 'De ' || v_nome_origem));
end $$;

create function public.definir_estoque_minimo(p_loja_id uuid, p_produto_id uuid, p_minimo numeric) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
begin
  if not exists (select 1 from produtos where id = p_produto_id and user_id = v_uid) then raise exception 'Produto não encontrado'; end if;
  if p_minimo is null or p_minimo < 0 then raise exception 'Estoque mínimo inválido'; end if;
  insert into estoques (produto_id, loja_id, user_id, minimo) values (p_produto_id, v_loja, v_uid, p_minimo)
  on conflict (produto_id, loja_id) do update set minimo = excluded.minimo;
end $$;

-- ============ PAINEL (uma loja ou todas) ============

drop function public.painel(date, date);

create function public.painel(p_inicio date, p_fim date, p_loja_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_hoje date := (now() at time zone 'America/Fortaleza')::date;
begin
  if p_loja_id is not null then perform _exigir_loja(v_uid, p_loja_id); end if;
  return (
    with v as (
      select * from vendas
      where user_id = v_uid and cancelada_em is null
        and (p_loja_id is null or loja_id = p_loja_id)
        and (criado_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim
    ),
    i as (select i.* from venda_itens i join v on v.id = i.venda_id)
    select jsonb_build_object(
      'faturamento', (select coalesce(sum(total), 0) from v),
      'qtd_vendas', (select count(*) from v),
      'ticket_medio', (select coalesce(round(avg(total), 2), 0) from v),
      'descontos', (select coalesce(sum(desconto), 0) from v),
      'lucro_bruto', (select coalesce(sum(i.total - round(i.custo_unitario * i.quantidade, 2)), 0) from i)
                     - (select coalesce(sum(desconto), 0) from v),
      'por_forma', (select coalesce(jsonb_agg(x order by x.total desc), '[]'::jsonb) from (
                      select vp.forma, sum(vp.valor) as total, count(distinct vp.venda_id) as qtd
                      from venda_pagamentos vp join v on v.id = vp.venda_id group by 1) x),
      'por_dia', (select coalesce(jsonb_agg(x order by x.dia), '[]'::jsonb) from (
                    select (criado_em at time zone 'America/Fortaleza')::date as dia, sum(total) as total, count(*) as qtd
                    from v group by 1) x),
      'por_loja', (select coalesce(jsonb_agg(x order by x.total desc), '[]'::jsonb) from (
                     select l.nome as loja, sum(v.total) as total, count(*) as qtd
                     from v join lojas l on l.id = v.loja_id group by l.nome) x),
      'top_produtos', (select coalesce(jsonb_agg(x order by x.receita desc), '[]'::jsonb) from (
                         select descricao as nome, sum(quantidade) as quantidade, sum(total) as receita
                         from i group by produto_id, descricao order by sum(total) desc limit 10) x),
      'fiado_a_receber', (select coalesce(sum(case tipo when 'compra' then valor else -valor end), 0)
                          from fiado_lancamentos where user_id = v_uid),
      'clientes_devendo', (select count(*) from (
                             select cliente_id from fiado_lancamentos where user_id = v_uid group by 1
                             having sum(case tipo when 'compra' then valor else -valor end) > 0) x),
      'abaixo_minimo', (select coalesce(jsonb_agg(x order by x.nome), '[]'::jsonb) from (
                          select p.id, p.nome, l.nome as loja, e.quantidade as estoque, e.minimo as estoque_minimo
                          from estoques e join produtos p on p.id = e.produto_id join lojas l on l.id = e.loja_id
                          where e.user_id = v_uid and p.ativo and e.minimo > 0 and e.quantidade <= e.minimo
                            and (p_loja_id is null or e.loja_id = p_loja_id)
                          order by p.nome limit 30) x),
      -- shortcut: validade vem da nota de entrada, não do que ainda resta de cada lote; controlar lote a lote se precisar de precisão
      'vencendo', (select coalesce(jsonb_agg(x order by x.validade), '[]'::jsonb) from (
                     select p.nome, l.nome as loja, ei.validade, ei.quantidade
                     from entrada_itens ei join entradas en on en.id = ei.entrada_id
                     join produtos p on p.id = ei.produto_id join lojas l on l.id = en.loja_id
                     where ei.user_id = v_uid and ei.validade between v_hoje - 7 and v_hoje + 30
                       and (p_loja_id is null or en.loja_id = p_loja_id)
                     order by ei.validade limit 30) x)
    ));
end $$;

-- ============ PERMISSÕES DAS FUNÇÕES ============

revoke execute on function public._exigir_loja(uuid, uuid), public._caixa_aberto(uuid, uuid), public._itens_entrada(jsonb),
  public._mover_estoque(uuid, uuid, uuid, numeric, text, numeric, uuid, uuid, text),
  public._dinheiro_esperado(uuid) from public, anon, authenticated;

revoke execute on function public.abrir_caixa(uuid, numeric), public.movimentar_caixa(uuid, text, numeric, text),
  public.resumo_caixa(uuid), public.fechar_caixa(uuid, numeric, text),
  public.finalizar_venda(uuid, jsonb, text, numeric, uuid, numeric), public.cancelar_venda(uuid),
  public.receber_fiado(uuid, uuid, numeric, text, text), public.painel(date, date, uuid),
  public.registrar_entrada(uuid, jsonb, uuid, text, date, text), public.ajustar_estoque(uuid, uuid, numeric, text),
  public.transferir_estoque(uuid, uuid, uuid, numeric, text), public.definir_estoque_minimo(uuid, uuid, numeric)
  from public, anon;

grant execute on function public.abrir_caixa(uuid, numeric), public.movimentar_caixa(uuid, text, numeric, text),
  public.resumo_caixa(uuid), public.fechar_caixa(uuid, numeric, text),
  public.finalizar_venda(uuid, jsonb, text, numeric, uuid, numeric), public.cancelar_venda(uuid),
  public.receber_fiado(uuid, uuid, numeric, text, text), public.painel(date, date, uuid),
  public.registrar_entrada(uuid, jsonb, uuid, text, date, text), public.ajustar_estoque(uuid, uuid, numeric, text),
  public.transferir_estoque(uuid, uuid, uuid, numeric, text), public.definir_estoque_minimo(uuid, uuid, numeric)
  to authenticated;

-- ============ BI ============

create view bi.lojas as select id as loja_id, nome as loja, ativo from public.lojas;

create view bi.vendas as
select v.id as venda_id, l.nome as loja,
       (v.criado_em at time zone 'America/Fortaleza') as data_hora,
       (v.criado_em at time zone 'America/Fortaleza')::date as data,
       v.forma_pagamento, c.nome as cliente, v.subtotal, v.desconto, v.total,
       v.cancelada_em is not null as cancelada
from public.vendas v
join public.lojas l on l.id = v.loja_id
left join public.clientes c on c.id = v.cliente_id;

create view bi.pagamentos as
select vp.venda_id, l.nome as loja, (v.criado_em at time zone 'America/Fortaleza')::date as data, vp.forma, vp.valor
from public.venda_pagamentos vp
join public.vendas v on v.id = vp.venda_id
join public.lojas l on l.id = v.loja_id
where v.cancelada_em is null;

create view bi.itens_vendidos as
select i.venda_id, l.nome as loja,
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
join public.lojas l on l.id = v.loja_id
where v.cancelada_em is null;

create view bi.produtos as
select id as produto_id, codigo_barras, nome, categoria, unidade, preco_custo, preco_venda, ativo
from public.produtos;

create view bi.estoque as
select e.produto_id, p.nome as produto, p.categoria, l.nome as loja, e.quantidade, e.minimo,
       round(greatest(e.quantidade, 0) * p.preco_custo, 2) as valor_estoque_custo,
       (e.minimo > 0 and e.quantidade <= e.minimo) as abaixo_minimo
from public.estoques e
join public.produtos p on p.id = e.produto_id
join public.lojas l on l.id = e.loja_id;

create view bi.movimentos_estoque as
select m.id, (m.criado_em at time zone 'America/Fortaleza') as data_hora, l.nome as loja, p.nome as produto,
       m.tipo, m.quantidade, m.custo_unitario, m.motivo, m.venda_id, m.entrada_id
from public.estoque_movimentos m
join public.produtos p on p.id = m.produto_id
join public.lojas l on l.id = m.loja_id;

create view bi.compras as
select en.id as entrada_id, en.data, l.nome as loja, f.nome as fornecedor, en.numero_nota,
       p.nome as produto, p.categoria, ei.quantidade, ei.custo_unitario, ei.total, ei.validade
from public.entrada_itens ei
join public.entradas en on en.id = ei.entrada_id
join public.produtos p on p.id = ei.produto_id
join public.lojas l on l.id = en.loja_id
left join public.fornecedores f on f.id = en.fornecedor_id;

create view bi.fiado_lancamentos as
select fl.id, (fl.criado_em at time zone 'America/Fortaleza')::date as data,
       c.nome as cliente, fl.tipo, fl.valor, fl.forma_pagamento, fl.venda_id
from public.fiado_lancamentos fl join public.clientes c on c.id = fl.cliente_id;

create view bi.fiado_saldos as
select c.id as cliente_id, c.nome as cliente, c.telefone, c.limite_fiado,
       coalesce(sum(case fl.tipo when 'compra' then fl.valor else -fl.valor end), 0)::numeric(12,2) as saldo
from public.clientes c left join public.fiado_lancamentos fl on fl.cliente_id = c.id
group by c.id;

create view bi.caixas as
select c.id as caixa_id, l.nome as loja,
       (c.aberto_em at time zone 'America/Fortaleza') as aberto_em,
       (c.fechado_em at time zone 'America/Fortaleza') as fechado_em,
       c.valor_abertura, c.valor_esperado, c.valor_contado,
       c.valor_contado - c.valor_esperado as diferenca
from public.caixas c join public.lojas l on l.id = c.loja_id;

grant select on all tables in schema bi to bi_leitura;

commit;
