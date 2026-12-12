-- ERP Mercadinho — migração 005: vender e cobrar.
-- Teclas rápidas, Pix com QR code, kits e cestas, troca, cliente em qualquer venda, autorizados na conta,
-- convênio com empresas, rancho do mês, avise quando chegar, ficha do cliente e importação de planilha.
-- Rode UMA vez no SQL Editor do Supabase (depois da 004). A versão atual do app continua vendendo depois dela.

begin;

-- ============ CADASTROS ============

alter table public.produtos add column atalho boolean not null default false;      -- tecla rápida no PDV
alter table public.lojas add column pix_chave text, add column pix_nome text, add column pix_cidade text;
alter table public.clientes add column convenio boolean not null default false;    -- empresa que paga pelos funcionários
alter table public.vendas add column comprador text;                                -- autorizado que comprou na conta do cliente

-- kit ou cesta: vender o kit baixa cada item dele
create table public.kit_itens (
  kit_id uuid not null references public.produtos on delete cascade,
  produto_id uuid not null references public.produtos,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  quantidade numeric(12,3) not null check (quantidade > 0),
  primary key (kit_id, produto_id),
  check (kit_id <> produto_id)
);

-- quem pode comprar na conta do cliente (família ou funcionários do convênio)
create table public.autorizados (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  cliente_id uuid not null references public.clientes on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  unique (cliente_id, nome)
);

create table public.rancho_itens (
  cliente_id uuid not null references public.clientes on delete cascade,
  produto_id uuid not null references public.produtos on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  quantidade numeric(12,3) not null check (quantidade > 0),
  primary key (cliente_id, produto_id)
);

-- cliente pediu um produto em falta: avisar quando chegar
create table public.avisos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  cliente_id uuid not null references public.clientes on delete cascade,
  produto_id uuid not null references public.produtos on delete cascade,
  criado_em timestamptz not null default now(),
  avisado_em timestamptz
);
create index on public.avisos (produto_id) where avisado_em is null;
create index on public.vendas (cliente_id);

alter table public.kit_itens enable row level security;
alter table public.autorizados enable row level security;
alter table public.rancho_itens enable row level security;
alter table public.avisos enable row level security;
create policy dono_tudo on public.kit_itens for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy dono_tudo on public.autorizados for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy dono_tudo on public.rancho_itens for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy dono_tudo on public.avisos for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.kit_itens, public.autorizados, public.rancho_itens, public.avisos to authenticated;

-- ============ TROCA ============

-- troca = devolução cujo valor paga (parte de) uma venda nova, tudo de uma vez
alter table public.vendas drop constraint vendas_forma_pagamento_check;
alter table public.vendas add constraint vendas_forma_pagamento_check
  check (forma_pagamento in ('dinheiro', 'pix', 'debito', 'credito', 'fiado', 'misto', 'troca'));
alter table public.venda_pagamentos drop constraint venda_pagamentos_forma_check;
alter table public.venda_pagamentos add constraint venda_pagamentos_forma_check
  check (forma in ('dinheiro', 'pix', 'debito', 'credito', 'fiado', 'troca'));
alter table public.devolucoes drop constraint devolucoes_forma_check;
alter table public.devolucoes add constraint devolucoes_forma_check
  check (forma in ('dinheiro', 'pix', 'debito', 'credito', 'fiado', 'troca'));
alter table public.devolucoes add column venda_troca_id uuid references public.vendas;

-- ============ FUNÇÕES INTERNAS ============

-- kit mexe nos itens dele; produto comum mexe nele mesmo
-- shortcut: cancelamento e devolução usam a composição atual do kit; guardar a composição na venda se ela mudar com frequência
create function public._mover_venda(p_uid uuid, p_produto uuid, p_loja uuid, p_qtd numeric, p_tipo text, p_venda uuid, p_motivo text default null)
returns void language plpgsql set search_path = public, pg_temp as $$
declare
  r record;
  v_kit boolean := false;
begin
  for r in select k.produto_id, k.quantidade from kit_itens k join produtos p on p.id = k.produto_id and p.user_id = p_uid
           where k.kit_id = p_produto and k.user_id = p_uid loop
    v_kit := true;
    perform _mover_estoque(p_uid, r.produto_id, p_loja, p_qtd * r.quantidade, p_tipo, null, p_venda, null, p_motivo);
  end loop;
  if not v_kit then
    perform _mover_estoque(p_uid, p_produto, p_loja, p_qtd, p_tipo, null, p_venda, null, p_motivo);
  end if;
end $$;

-- custo do kit = soma do custo dos itens
create function public._custo_produto(p_uid uuid, p_produto uuid) returns numeric
language sql stable set search_path = public, pg_temp as $$
  select coalesce(
    (select round(sum(p.preco_custo * k.quantidade), 2) from kit_itens k join produtos p on p.id = k.produto_id and p.user_id = p_uid
     where k.kit_id = p_produto and k.user_id = p_uid),
    (select preco_custo from produtos where id = p_produto))
$$;

-- ============ VENDA ============

drop function public.finalizar_venda(uuid, jsonb, text, numeric, uuid, numeric);   -- ponte da 004 para o app antigo
drop function public.finalizar_venda(uuid, jsonb, jsonb, numeric, uuid);

-- p_troca: crédito de uma troca (só a função trocar passa); entra como a forma 'troca'
create function public._registrar_venda(
  p_uid uuid, p_loja_id uuid, p_itens jsonb, p_pagamentos jsonb, p_desconto numeric,
  p_cliente_id uuid, p_comprador text, p_troca numeric
) returns uuid
language plpgsql set search_path = public, pg_temp as $$
declare
  v_uid uuid := p_uid;
  v_loja uuid := _exigir_loja(p_uid, p_loja_id);
  v_caixa uuid := _caixa_aberto(p_uid, v_loja);
  v_venda uuid;
  v_entrada jsonb;
  v_subtotal numeric(12,2);
  v_desconto numeric(12,2) := coalesce(p_desconto, 0);
  v_total numeric(12,2);
  v_faltando int;
  v_inativos int;
  v_qtd_ruim int;
  v_informado numeric(12,2);
  v_pags jsonb;
  v_fiado numeric(12,2);
  v_dinheiro numeric(12,2);
  v_recebido numeric(12,2);
  v_limite numeric(12,2);
  v_saldo numeric(12,2);
  v_comprador text := nullif(trim(p_comprador), '');
  r record;
begin
  if v_caixa is null then raise exception 'Abra o caixa antes de vender'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'A venda não tem itens';
  end if;
  if p_pagamentos is null or jsonb_typeof(p_pagamentos) <> 'array' or (jsonb_array_length(p_pagamentos) = 0 and p_troca is null) then
    raise exception 'Informe a forma de pagamento';
  end if;
  if exists (select 1 from _pagamentos(p_pagamentos)
             where forma is null or forma not in ('dinheiro', 'pix', 'debito', 'credito', 'fiado')) then
    raise exception 'Forma de pagamento inválida';
  end if;
  if (select count(*) <> count(distinct forma) from _pagamentos(p_pagamentos)) then
    raise exception 'Forma de pagamento repetida';
  end if;
  if (select count(*) from _pagamentos(p_pagamentos) where valor is null) > 1 then
    raise exception 'Só uma forma pode ficar com o restante';
  end if;
  if exists (select 1 from _pagamentos(p_pagamentos) where valor <= 0) then
    raise exception 'Valor de pagamento inválido';
  end if;
  v_entrada := case when p_troca is null then p_pagamentos
                    else jsonb_build_array(jsonb_build_object('forma', 'troca', 'valor', p_troca)) || p_pagamentos end;

  perform 1 from produtos
  where user_id = v_uid and id in (select produto_id from _itens_agrupados(p_itens))
  order by id for update;

  select coalesce(sum(t.total), 0),
         count(*) filter (where p.id is null),
         count(*) filter (where p.id is not null and not p.ativo),
         count(*) filter (where q.quantidade is null or q.quantidade < 0.001
                          or (p.unidade = 'UN' and q.quantidade <> trunc(q.quantidade)))
    into v_subtotal, v_faltando, v_inativos, v_qtd_ruim
  from _itens_agrupados(p_itens) q
  left join produtos p on p.id = q.produto_id and p.user_id = v_uid
  left join lateral _total_item(v_uid, p.id, q.quantidade, p.preco_venda, p.unidade) t on true;

  if v_faltando > 0 then raise exception 'Produto não encontrado'; end if;
  if v_inativos > 0 then raise exception 'Há produto desativado na venda'; end if;
  if v_qtd_ruim > 0 then raise exception 'Quantidade inválida (produto por unidade não aceita fração)'; end if;
  if v_desconto < 0 or v_desconto > v_subtotal then raise exception 'Desconto inválido'; end if;
  v_total := v_subtotal - v_desconto;
  if p_troca is not null and v_total < p_troca then
    raise exception 'Na troca o cliente precisa levar pelo menos R$ % (o valor devolvido)', p_troca;
  end if;

  select coalesce(sum(valor), 0) into v_informado from _pagamentos(v_entrada);
  if v_informado > v_total then
    raise exception 'Os pagamentos somam R$ %, mais que o total da venda (R$ %)', v_informado, v_total;
  end if;
  if v_informado < v_total and not exists (select 1 from _pagamentos(v_entrada) where valor is null) then
    raise exception 'Faltam R$ % no pagamento', v_total - v_informado;
  end if;

  -- valor final de cada forma; a que veio sem valor fica com o restante
  select coalesce(jsonb_agg(jsonb_build_object('forma', forma, 'valor', coalesce(valor, v_total - v_informado)) order by forma), '[]'::jsonb)
    into v_pags
  from _pagamentos(v_entrada) where coalesce(valor, v_total - v_informado) > 0;

  select coalesce(sum((x->>'valor')::numeric) filter (where x->>'forma' = 'fiado'), 0),
         coalesce(sum((x->>'valor')::numeric) filter (where x->>'forma' = 'dinheiro'), 0)
    into v_fiado, v_dinheiro
  from jsonb_array_elements(v_pags) x;
  select recebido into v_recebido from _pagamentos(p_pagamentos) where forma = 'dinheiro';

  if p_cliente_id is not null and not exists (
       select 1 from clientes where id = p_cliente_id and user_id = v_uid and ativo) then
    raise exception 'Cliente não encontrado';
  end if;
  if v_comprador is not null and (p_cliente_id is null or not exists (
       select 1 from autorizados where cliente_id = p_cliente_id and user_id = v_uid and lower(nome) = lower(v_comprador))) then
    raise exception 'Essa pessoa não está autorizada na conta do cliente';
  end if;

  if v_fiado > 0 then
    if p_cliente_id is null then raise exception 'Escolha o cliente para vender fiado'; end if;
    select limite_fiado into v_limite from clientes where id = p_cliente_id for update;
    v_saldo := _saldo_fiado(p_cliente_id);
    if v_limite is not null and v_saldo + v_fiado > v_limite then
      raise exception 'Limite de fiado excedido: deve R$ %, limite R$ %', v_saldo, v_limite;
    end if;
  end if;

  if v_dinheiro > 0 and v_recebido is not null and v_recebido < v_dinheiro then
    raise exception 'Valor recebido menor que o valor em dinheiro (R$ %)', v_dinheiro;
  end if;

  insert into vendas (user_id, loja_id, caixa_id, cliente_id, comprador, forma_pagamento, subtotal, desconto, total, valor_recebido, troco)
  values (v_uid, v_loja, v_caixa, p_cliente_id, v_comprador,
          case jsonb_array_length(v_pags)
            when 0 then coalesce((select forma from _pagamentos(v_entrada) limit 1), 'dinheiro')
            when 1 then v_pags->0->>'forma'
            else 'misto' end,
          v_subtotal, v_desconto, v_total,
          case when v_dinheiro > 0 then coalesce(v_recebido, v_dinheiro) end,
          case when v_dinheiro > 0 then coalesce(v_recebido, v_dinheiro) - v_dinheiro else 0 end)
  returning id into v_venda;

  insert into venda_pagamentos (user_id, venda_id, forma, valor)
  select v_uid, v_venda, x->>'forma', (x->>'valor')::numeric from jsonb_array_elements(v_pags) x;

  insert into venda_itens (user_id, venda_id, produto_id, descricao, quantidade, preco_unitario, custo_unitario, total, promocao_id)
  select v_uid, v_venda, p.id, p.nome, q.quantidade, p.preco_venda, _custo_produto(v_uid, p.id), t.total, t.promocao_id
  from _itens_agrupados(p_itens) q
  join produtos p on p.id = q.produto_id and p.user_id = v_uid
  cross join lateral _total_item(v_uid, p.id, q.quantidade, p.preco_venda, p.unidade) t;

  for r in select produto_id, quantidade from _itens_agrupados(p_itens) loop
    perform _mover_venda(v_uid, r.produto_id, v_loja, -r.quantidade, 'venda', v_venda);
  end loop;

  if v_fiado > 0 then
    insert into fiado_lancamentos (user_id, cliente_id, tipo, valor, venda_id, caixa_id, loja_id, observacao)
    values (v_uid, p_cliente_id, 'compra', v_fiado, v_venda, v_caixa, v_loja, 'Comprado por ' || v_comprador);
  end if;

  return v_venda;
end $$;

create function public.finalizar_venda(
  p_loja_id uuid,
  p_itens jsonb,
  p_pagamentos jsonb,        -- [{"forma":"pix","valor":10},{"forma":"dinheiro","recebido":50}]; a forma sem "valor" fica com o restante
  p_desconto numeric default 0,
  p_cliente_id uuid default null,
  p_comprador text default null
) returns uuid
language sql security definer set search_path = public, pg_temp as $$
  select _registrar_venda(_exigir_login(), p_loja_id, p_itens, p_pagamentos, p_desconto, p_cliente_id, p_comprador, null)
$$;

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
  if exists (select 1 from devolucoes where venda_id = p_venda_id) then
    raise exception 'Esta venda já teve devolução: devolva o resto dos itens em vez de cancelar';
  end if;
  if exists (select 1 from venda_pagamentos where venda_id = p_venda_id and forma = 'troca') then
    raise exception 'Venda de troca não pode ser cancelada: use a devolução';
  end if;

  update vendas set cancelada_em = now() where id = p_venda_id;
  for i in select produto_id, quantidade from venda_itens where venda_id = p_venda_id loop
    perform _mover_venda(v_uid, i.produto_id, v.loja_id, i.quantidade, 'cancelamento', p_venda_id);
  end loop;
  delete from fiado_lancamentos where venda_id = p_venda_id;
end $$;

-- ============ DEVOLUÇÃO E TROCA ============

create function public._devolver(
  p_uid uuid, p_loja_id uuid, p_venda_id uuid, p_itens jsonb, p_forma text, p_motivo text
) returns uuid
language plpgsql set search_path = public, pg_temp as $$
declare
  v_uid uuid := p_uid;
  v_loja uuid := _exigir_loja(p_uid, p_loja_id);
  v_caixa uuid := _caixa_aberto(p_uid, v_loja);
  v vendas;
  v_id uuid;
  v_ja numeric(12,2);
  v_valor numeric(12,2);
  v_custo numeric(12,2);
  v_ruim text;
  r record;
begin
  select * into v from vendas where id = p_venda_id and user_id = v_uid for update;
  if not found then raise exception 'Venda não encontrada'; end if;
  if v.cancelada_em is not null then raise exception 'Esta venda foi cancelada'; end if;
  if p_forma is null or p_forma not in ('dinheiro', 'pix', 'debito', 'credito', 'fiado', 'troca') then
    raise exception 'Forma de devolução inválida';
  end if;
  if p_forma = 'dinheiro' and v_caixa is null then raise exception 'Abra o caixa para devolver em dinheiro'; end if;
  if p_forma = 'fiado' and v.cliente_id is null then raise exception 'A venda não tem cliente para lançar o crédito no fiado'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Escolha os itens devolvidos';
  end if;

  if exists (select 1 from _itens_devolucao(p_venda_id, p_itens) where produto_id is null) then
    raise exception 'Item não é desta venda';
  end if;
  if exists (select 1 from _itens_devolucao(p_venda_id, p_itens)
             where pedido is null or pedido < 0.001 or (unidade = 'UN' and pedido <> trunc(pedido))) then
    raise exception 'Quantidade inválida';
  end if;
  select descricao into v_ruim from _itens_devolucao(p_venda_id, p_itens) where pedido > restante limit 1;
  if v_ruim is not null then raise exception 'Devolução maior que o que foi vendido de %', v_ruim; end if;

  select coalesce(sum(valor), 0) into v_ja from devolucoes where venda_id = p_venda_id;

  insert into devolucoes (user_id, venda_id, loja_id, caixa_id, forma, valor, custo, motivo)
  values (v_uid, p_venda_id, v_loja, case when p_forma = 'dinheiro' then v_caixa end, p_forma, 0, 0, nullif(trim(p_motivo), ''))
  returning id into v_id;

  -- valor proporcional ao que o cliente pagou no item, já com o desconto da venda rateado
  insert into devolucao_itens (user_id, devolucao_id, venda_item_id, quantidade, valor, custo)
  select v_uid, v_id, item_id, pedido,
         round(total * pedido / vendido * case when v.subtotal > 0 then v.total / v.subtotal else 0 end, 2),
         round(custo_unitario * pedido, 2)
  from _itens_devolucao(p_venda_id, p_itens);

  select sum(valor), sum(custo) into v_valor, v_custo from devolucao_itens where devolucao_id = v_id;
  if exists (select 1 from venda_itens i where i.venda_id = p_venda_id
             and i.quantidade > (select coalesce(sum(di.quantidade), 0) from devolucao_itens di where di.venda_item_id = i.id)) then
    v_valor := least(v_valor, v.total - v_ja);
  else
    v_valor := v.total - v_ja;   -- devolveu tudo: acerta os centavos do rateio
  end if;
  update devolucoes set valor = v_valor, custo = v_custo where id = v_id;

  for r in select produto_id, pedido from _itens_devolucao(p_venda_id, p_itens) loop
    perform _mover_venda(v_uid, r.produto_id, v_loja, r.pedido, 'devolucao', p_venda_id, nullif(trim(p_motivo), ''));
  end loop;

  if p_forma = 'fiado' and v_valor > 0 then
    insert into fiado_lancamentos (user_id, cliente_id, tipo, valor, venda_id, caixa_id, loja_id, observacao)
    values (v_uid, v.cliente_id, 'devolucao', v_valor, p_venda_id, v_caixa, v_loja, 'Devolução de mercadoria');
  end if;

  return v_id;
end $$;

-- itens: [{"venda_item_id": "...", "quantidade": 1}]
-- forma: como o valor volta para o cliente; 'fiado' = crédito na conta dele; 'dinheiro' sai da gaveta do caixa aberto
create or replace function public.devolver_itens(
  p_loja_id uuid, p_venda_id uuid, p_itens jsonb, p_forma text, p_motivo text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_forma = 'troca' then raise exception 'Forma de devolução inválida'; end if;   -- troca só pela função trocar
  return _devolver(_exigir_login(), p_loja_id, p_venda_id, p_itens, p_forma, p_motivo);
end $$;

-- devolve itens de uma venda e usa o valor para pagar a venda nova, tudo ou nada
create function public.trocar(
  p_loja_id uuid, p_venda_id uuid, p_devolver jsonb, p_itens jsonb, p_pagamentos jsonb,
  p_desconto numeric default 0, p_cliente_id uuid default null, p_comprador text default null, p_motivo text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_dev uuid;
  v_credito numeric(12,2);
  v_venda uuid;
begin
  v_dev := _devolver(v_uid, p_loja_id, p_venda_id, p_devolver, 'troca', coalesce(nullif(trim(p_motivo), ''), 'Troca'));
  select valor into v_credito from devolucoes where id = v_dev;
  v_venda := _registrar_venda(v_uid, p_loja_id, p_itens, p_pagamentos, p_desconto, p_cliente_id, p_comprador, v_credito);
  update devolucoes set venda_troca_id = v_venda where id = v_dev;
  return v_venda;
end $$;

-- fluxo de caixa: troca não é dinheiro entrando nem saindo
create or replace function public.fluxo_caixa(p_inicio date, p_fim date, p_loja_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_hoje date := (now() at time zone 'America/Fortaleza')::date;
begin
  if p_loja_id is not null then perform _exigir_loja(v_uid, p_loja_id); end if;
  return (
    with mov as (
      -- vendas recebidas na hora (fiado só entra quando o cliente paga)
      select (v.criado_em at time zone 'America/Fortaleza')::date as dia, 'vendas' as origem, vp.valor as entrada, 0::numeric as saida
      from venda_pagamentos vp join vendas v on v.id = vp.venda_id
      where v.user_id = v_uid and v.cancelada_em is null and vp.forma not in ('fiado', 'troca') and (p_loja_id is null or v.loja_id = p_loja_id)
      union all
      select (f.criado_em at time zone 'America/Fortaleza')::date, 'fiado', f.valor, 0
      from fiado_lancamentos f
      where f.user_id = v_uid and f.tipo = 'pagamento' and (p_loja_id is null or f.loja_id = p_loja_id)
      union all
      select c.pago_em, case c.tipo when 'pagar' then 'contas_pagas' else 'contas_recebidas' end,
             case c.tipo when 'receber' then c.valor_pago else 0 end, case c.tipo when 'pagar' then c.valor_pago else 0 end
      from contas c
      where c.user_id = v_uid and c.pago_em is not null and (p_loja_id is null or c.loja_id = p_loja_id)
      union all
      -- devolução que devolveu dinheiro de verdade (crédito no fiado e troca não mexem no caixa)
      select (d.criado_em at time zone 'America/Fortaleza')::date, 'devolucoes', 0, d.valor
      from devolucoes d
      where d.user_id = v_uid and d.forma not in ('fiado', 'troca') and d.valor > 0 and (p_loja_id is null or d.loja_id = p_loja_id)
    ),
    real as (select * from mov where dia between p_inicio and p_fim),
    aberto as (
      select * from contas
      where user_id = v_uid and pago_em is null and (p_loja_id is null or loja_id = p_loja_id)
    )
    select jsonb_build_object(
      'entradas', (select coalesce(sum(entrada), 0) from real),
      'saidas', (select coalesce(sum(saida), 0) from real),
      'por_origem', (select coalesce(jsonb_object_agg(origem, t), '{}'::jsonb) from (
                       select origem, sum(entrada + saida) t from real group by 1) x),
      'por_dia', (select coalesce(jsonb_agg(x order by x.dia), '[]'::jsonb) from (
                    select dia, sum(entrada) as entradas, sum(saida) as saidas from real group by dia) x),
      'a_pagar', (select coalesce(sum(valor), 0) from aberto where tipo = 'pagar' and vencimento between p_inicio and p_fim),
      'a_receber', (select coalesce(sum(valor), 0) from aberto where tipo = 'receber' and vencimento between p_inicio and p_fim),
      'vencidas_pagar', (select jsonb_build_object('qtd', count(*), 'total', coalesce(sum(valor), 0))
                         from aberto where tipo = 'pagar' and vencimento < v_hoje),
      'vencidas_receber', (select jsonb_build_object('qtd', count(*), 'total', coalesce(sum(valor), 0))
                           from aberto where tipo = 'receber' and vencimento < v_hoje),
      'fiado_a_receber', (select coalesce(sum(case tipo when 'compra' then valor else -valor end), 0)
                          from fiado_lancamentos where user_id = v_uid)
    ));
end $$;

-- ============ CLIENTES ============

-- mesma visão de antes, com convênio e a última compra (de qualquer forma de pagamento) no fim
create or replace view public.vw_fiado_saldos with (security_invoker = true) as
select c.id as cliente_id, c.nome, c.telefone, c.limite_fiado, c.ativo,
       coalesce(sum(case l.tipo when 'compra' then l.valor else -l.valor end), 0)::numeric(12,2) as saldo,
       max(l.criado_em) filter (where l.tipo = 'compra') as ultima_compra,
       max(l.criado_em) filter (where l.tipo = 'pagamento') as ultimo_pagamento,
       c.convenio,
       (select max(v.criado_em) from public.vendas v where v.cliente_id = c.id and v.cancelada_em is null) as ultima_venda
from public.clientes c
left join public.fiado_lancamentos l on l.cliente_id = c.id
group by c.id;

-- catálogo da loja com a tecla rápida no fim (mesmas colunas de antes)
create or replace view public.vw_estoque with (security_invoker = true) as
select p.id as produto_id, l.id as loja_id, l.nome as loja, p.nome, p.codigo_barras, p.categoria, p.unidade,
       p.preco_custo, p.preco_venda, p.ativo,
       coalesce(e.quantidade, 0)::numeric(12,3) as quantidade,
       coalesce(e.minimo, 0)::numeric(12,3) as minimo,
       p.atalho
from public.produtos p
join public.lojas l on l.user_id = p.user_id
left join public.estoques e on e.produto_id = p.id and e.loja_id = l.id;

-- pedidos de "avise quando chegar" cujo produto já tem estoque
create view public.vw_avisos_prontos with (security_invoker = true) as
select a.id, a.cliente_id, c.nome as cliente, c.telefone, a.produto_id, p.nome as produto, a.criado_em
from public.avisos a
join public.clientes c on c.id = a.cliente_id
join public.produtos p on p.id = a.produto_id
where a.avisado_em is null
  and (select coalesce(sum(e.quantidade), 0) from public.estoques e where e.produto_id = a.produto_id) > 0;
grant select on public.vw_avisos_prontos to authenticated;

-- limite sugerido: maior mês de compras no fiado (este mês e os 3 anteriores), arredondado para cima de 10 em 10,
-- só para quem já pagou alguma vez
create function public.ficha_cliente(p_cliente_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_inicio timestamp := date_trunc('month', now() at time zone 'America/Fortaleza') - interval '3 months';
begin
  if not exists (select 1 from clientes where id = p_cliente_id and user_id = v_uid) then
    raise exception 'Cliente não encontrado';
  end if;
  return (
    with v as (select * from vendas where cliente_id = p_cliente_id and user_id = v_uid and cancelada_em is null),
    f as (select * from fiado_lancamentos where cliente_id = p_cliente_id and user_id = v_uid),
    mes as (select date_trunc('month', criado_em at time zone 'America/Fortaleza') as m, sum(valor) as t
            from f where tipo = 'compra' and criado_em at time zone 'America/Fortaleza' >= v_inicio group by 1)
    select jsonb_build_object(
      'qtd_compras', (select count(*) from v),
      'total_gasto', (select coalesce(sum(total), 0) from v),
      'ticket_medio', (select coalesce(round(avg(total), 2), 0) from v),
      'ultima_compra', (select max(criado_em) from v),
      'top_produtos', (select coalesce(jsonb_agg(x order by x.vezes desc, x.nome), '[]'::jsonb) from (
                         select i.descricao as nome, count(*) as vezes from venda_itens i join v on v.id = i.venda_id
                         group by i.produto_id, i.descricao order by count(*) desc, i.descricao limit 5) x),
      'maior_mes_fiado', (select coalesce(max(t), 0) from mes),
      'limite_sugerido', case when exists (select 1 from f where tipo = 'pagamento')
                              then nullif((select ceil(coalesce(max(t), 0) / 10) * 10 from mes), 0) end
    ));
end $$;

-- ============ IMPORTAÇÃO DE PLANILHA ============

-- linhas: [{"linha": 2, "nome": "...", "codigo_barras": "...", "categoria": "...", "unidade": "UN", "preco_venda": 5.5, "preco_custo": 3, "estoque": 10}]
-- código de barras que já existe atualiza o produto; estoque informado vira o estoque da loja
create function public.importar_produtos(p_loja_id uuid, p_linhas jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
  r record;
  v_id uuid;
  v_novo boolean;
  v_atual numeric;
  v_criados int := 0;
  v_atualizados int := 0;
begin
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then
    raise exception 'A planilha está vazia';
  end if;
  for r in
    select coalesce((e->>'linha')::int, n::int) as linha, nullif(trim(e->>'nome'), '') as nome,
           nullif(trim(e->>'codigo_barras'), '') as codigo, nullif(trim(e->>'categoria'), '') as categoria,
           upper(coalesce(nullif(trim(e->>'unidade'), ''), 'UN')) as unidade,
           round((e->>'preco_venda')::numeric, 2) as venda, round((e->>'preco_custo')::numeric, 2) as custo,
           (e->>'estoque')::numeric as estoque
    from jsonb_array_elements(p_linhas) with ordinality as t(e, n)
  loop
    if r.nome is null then raise exception 'Linha %: falta o nome do produto', r.linha; end if;
    if r.venda is null or r.venda < 0 then raise exception 'Linha %: preço de venda inválido', r.linha; end if;
    if r.custo < 0 then raise exception 'Linha %: custo inválido', r.linha; end if;
    if r.unidade not in ('UN', 'KG') then raise exception 'Linha %: unidade deve ser UN ou KG', r.linha; end if;
    if r.estoque is not null and r.unidade = 'UN' and r.estoque <> trunc(r.estoque) then
      raise exception 'Linha %: estoque de produto por unidade não aceita fração', r.linha;
    end if;

    v_id := null;
    if r.codigo is not null then select id into v_id from produtos where user_id = v_uid and codigo_barras = r.codigo; end if;
    v_novo := v_id is null;
    if v_novo then
      insert into produtos (user_id, codigo_barras, nome, categoria, unidade, preco_venda, preco_custo)
      values (v_uid, r.codigo, r.nome, r.categoria, r.unidade, r.venda, coalesce(r.custo, 0))
      returning id into v_id;
      v_criados := v_criados + 1;
    else
      update produtos set nome = r.nome, categoria = coalesce(r.categoria, categoria), unidade = r.unidade,
                          preco_venda = r.venda, preco_custo = coalesce(r.custo, preco_custo)
      where id = v_id;
      v_atualizados := v_atualizados + 1;
    end if;

    if r.estoque is not null then
      v_atual := coalesce((select quantidade from estoques where produto_id = v_id and loja_id = v_loja), 0);
      perform _mover_estoque(v_uid, v_id, v_loja, r.estoque - v_atual, case when v_novo then 'saldo_inicial' else 'ajuste' end,
                             null, null, null, 'Importado da planilha');
    end if;
  end loop;
  return jsonb_build_object('criados', v_criados, 'atualizados', v_atualizados);
end $$;

-- linhas: [{"linha": 2, "nome": "...", "telefone": "...", "limite": 100, "saldo": 35.5}]
-- cliente com o mesmo nome é atualizado; o saldo (quanto já deve) só entra para cliente novo, para não lançar duas vezes
create function public.importar_clientes(p_loja_id uuid, p_linhas jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
  r record;
  v_id uuid;
  v_criados int := 0;
  v_atualizados int := 0;
begin
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then
    raise exception 'A planilha está vazia';
  end if;
  for r in
    select coalesce((e->>'linha')::int, n::int) as linha, nullif(trim(e->>'nome'), '') as nome,
           nullif(trim(e->>'telefone'), '') as telefone,
           round((e->>'limite')::numeric, 2) as limite, round((e->>'saldo')::numeric, 2) as saldo
    from jsonb_array_elements(p_linhas) with ordinality as t(e, n)
  loop
    if r.nome is null then raise exception 'Linha %: falta o nome do cliente', r.linha; end if;
    if r.limite < 0 then raise exception 'Linha %: limite inválido', r.linha; end if;
    if r.saldo < 0 then raise exception 'Linha %: saldo inválido', r.linha; end if;

    select id into v_id from clientes where user_id = v_uid and lower(trim(nome)) = lower(r.nome) limit 1;
    if v_id is null then
      insert into clientes (user_id, nome, telefone, limite_fiado) values (v_uid, r.nome, r.telefone, r.limite)
      returning id into v_id;
      if r.saldo > 0 then
        insert into fiado_lancamentos (user_id, cliente_id, tipo, valor, loja_id, observacao)
        values (v_uid, v_id, 'compra', r.saldo, v_loja, 'Saldo trazido da planilha');
      end if;
      v_criados := v_criados + 1;
    else
      update clientes set telefone = coalesce(r.telefone, telefone), limite_fiado = coalesce(r.limite, limite_fiado) where id = v_id;
      v_atualizados := v_atualizados + 1;
    end if;
  end loop;
  return jsonb_build_object('criados', v_criados, 'atualizados', v_atualizados);
end $$;

-- ============ PERMISSÕES ============

revoke execute on function public._mover_venda(uuid, uuid, uuid, numeric, text, uuid, text), public._custo_produto(uuid, uuid),
  public._registrar_venda(uuid, uuid, jsonb, jsonb, numeric, uuid, text, numeric),
  public._devolver(uuid, uuid, uuid, jsonb, text, text) from public, anon, authenticated;

revoke execute on function public.finalizar_venda(uuid, jsonb, jsonb, numeric, uuid, text),
  public.trocar(uuid, uuid, jsonb, jsonb, jsonb, numeric, uuid, text, text), public.ficha_cliente(uuid),
  public.importar_produtos(uuid, jsonb), public.importar_clientes(uuid, jsonb) from public, anon;
grant execute on function public.finalizar_venda(uuid, jsonb, jsonb, numeric, uuid, text),
  public.trocar(uuid, uuid, jsonb, jsonb, jsonb, numeric, uuid, text, text), public.ficha_cliente(uuid),
  public.importar_produtos(uuid, jsonb), public.importar_clientes(uuid, jsonb) to authenticated;

commit;
