-- ERP Mercadinho — migração 003: financeiro (contas a pagar e a receber, fluxo de caixa e resultado do mês).
-- Rode UMA vez no SQL Editor do Supabase, depois da 002.

begin;

-- ============ CONTAS A PAGAR E A RECEBER ============

create table public.contas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  loja_id uuid not null references public.lojas,
  tipo text not null check (tipo in ('pagar', 'receber')),
  descricao text not null check (length(trim(descricao)) > 0),
  categoria text not null default 'Outras',
  valor numeric(12,2) not null check (valor > 0),
  vencimento date not null,
  parcela int,
  parcelas int,
  pago_em date,
  valor_pago numeric(12,2) check (valor_pago > 0),
  forma_pagamento text check (forma_pagamento in ('dinheiro', 'pix', 'debito', 'credito', 'boleto', 'transferencia')),
  caixa_movimento_id uuid references public.caixa_movimentos on delete set null,  -- quando saiu/entrou pela gaveta
  fornecedor_id uuid references public.fornecedores,
  entrada_id uuid references public.entradas on delete set null,
  observacao text,
  criado_em timestamptz not null default now(),
  check ((pago_em is null) = (valor_pago is null))
);
create index on public.contas (user_id, vencimento) where pago_em is null;
create index on public.contas (loja_id, pago_em);
create index on public.contas (entrada_id);

alter table public.contas enable row level security;
create policy dono_le on public.contas for select to authenticated using (user_id = auth.uid());
-- conta em aberto pode ser corrigida ou apagada direto; paga, só pelo estorno
create policy dono_corrige on public.contas for update to authenticated
  using (user_id = auth.uid() and pago_em is null) with check (user_id = auth.uid() and pago_em is null);
create policy dono_apaga on public.contas for delete to authenticated using (user_id = auth.uid() and pago_em is null);
grant select, delete on public.contas to authenticated;
grant update (descricao, categoria, valor, vencimento, observacao) on public.contas to authenticated;

-- ============ FIADO COM LOJA (para o fluxo de caixa por loja) ============

alter table public.fiado_lancamentos add column loja_id uuid references public.lojas;
update public.fiado_lancamentos f set loja_id = c.loja_id from public.caixas c where c.id = f.caixa_id;
update public.fiado_lancamentos f set loja_id = (select id from public.lojas l where l.user_id = f.user_id order by criado_em limit 1)
where loja_id is null;

-- shortcut: a venda fiado ganha a loja pelo caixa; quando a fase de pagamento dividido reescrever finalizar_venda, passar a loja direto e apagar este gatilho
create function public._fiado_loja_do_caixa() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.loja_id is null and new.caixa_id is not null then
    select loja_id into new.loja_id from caixas where id = new.caixa_id;
  end if;
  return new;
end $$;
create trigger fiado_loja_do_caixa before insert on public.fiado_lancamentos
  for each row execute function public._fiado_loja_do_caixa();

create or replace function public.receber_fiado(
  p_loja_id uuid, p_cliente_id uuid, p_valor numeric, p_forma_pagamento text, p_observacao text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
  v_caixa uuid := _caixa_aberto(v_uid, v_loja);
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
  insert into fiado_lancamentos (user_id, cliente_id, tipo, valor, caixa_id, loja_id, forma_pagamento, observacao)
  values (v_uid, p_cliente_id, 'pagamento', p_valor, v_caixa, v_loja, p_forma_pagamento, p_observacao)
  returning id into v_id;
  return v_id;
end $$;

-- ============ LANÇAR, PAGAR E ESTORNAR CONTAS ============

-- divide o total em parcelas (a última absorve o arredondamento); intervalo nulo = mensal
create function public._lancar_contas(
  p_uid uuid, p_loja uuid, p_tipo text, p_descricao text, p_total numeric, p_vencimento date,
  p_parcelas int, p_intervalo_dias int, p_categoria text, p_fornecedor uuid, p_entrada uuid,
  p_observacao text, p_pago boolean, p_forma text
) returns uuid[]
language plpgsql set search_path = public, pg_temp as $$
declare
  v_ids uuid[] := '{}';
  v_id uuid;
  v_base numeric(12,2);
  v_valor numeric(12,2);
  v_venc date;
  n int := coalesce(p_parcelas, 1);
begin
  if p_tipo is null or p_tipo not in ('pagar', 'receber') then raise exception 'Tipo inválido: use pagar ou receber'; end if;
  if p_descricao is null or length(trim(p_descricao)) = 0 then raise exception 'Informe a descrição'; end if;
  if p_total is null or p_total <= 0 then raise exception 'O valor precisa ser maior que zero'; end if;
  if p_vencimento is null then raise exception 'Informe o vencimento'; end if;
  if n < 1 or n > 60 then raise exception 'Número de parcelas inválido (1 a 60)'; end if;
  if p_intervalo_dias is not null and p_intervalo_dias <= 0 then raise exception 'Intervalo entre parcelas inválido'; end if;
  if round(p_total / n, 2) < 0.01 then raise exception 'Valor pequeno demais para tantas parcelas'; end if;
  if coalesce(p_pago, false) and n > 1 then raise exception 'Conta já paga não pode ser parcelada'; end if;
  if coalesce(p_pago, false) and (p_forma is null or p_forma not in ('dinheiro', 'pix', 'debito', 'credito', 'boleto', 'transferencia')) then
    raise exception 'Informe a forma de pagamento';
  end if;
  if p_fornecedor is not null and not exists (select 1 from fornecedores where id = p_fornecedor and user_id = p_uid) then
    raise exception 'Fornecedor não encontrado';
  end if;

  v_base := trunc(p_total / n, 2);
  for i in 0 .. n - 1 loop
    v_valor := case when i = n - 1 then p_total - v_base * (n - 1) else v_base end;
    v_venc := case when p_intervalo_dias is null then (p_vencimento + make_interval(months => i))::date
                   else p_vencimento + i * p_intervalo_dias end;
    insert into contas (user_id, loja_id, tipo, descricao, categoria, valor, vencimento, parcela, parcelas,
                        pago_em, valor_pago, forma_pagamento, fornecedor_id, entrada_id, observacao)
    values (p_uid, p_loja, p_tipo,
            trim(p_descricao) || case when n > 1 then format(' (%s/%s)', i + 1, n) else '' end,
            coalesce(nullif(trim(p_categoria), ''), 'Outras'), v_valor, v_venc,
            case when n > 1 then i + 1 end, case when n > 1 then n end,
            case when p_pago then p_vencimento end, case when p_pago then v_valor end, case when p_pago then p_forma end,
            p_fornecedor, p_entrada, p_observacao)
    returning id into v_id;
    v_ids := v_ids || v_id;
  end loop;
  return v_ids;
end $$;

create function public.lancar_contas(
  p_loja_id uuid, p_tipo text, p_descricao text, p_valor_total numeric, p_vencimento date,
  p_parcelas int default 1, p_intervalo_dias int default null, p_categoria text default 'Outras',
  p_fornecedor_id uuid default null, p_observacao text default null,
  p_pago boolean default false, p_forma text default null
) returns uuid[]
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
begin
  return _lancar_contas(v_uid, _exigir_loja(v_uid, p_loja_id), p_tipo, p_descricao, p_valor_total, p_vencimento,
                        p_parcelas, p_intervalo_dias, p_categoria, p_fornecedor_id, null, p_observacao, p_pago, p_forma);
end $$;

-- p_do_caixa: o dinheiro saiu (ou entrou) da gaveta do caixa aberto da loja da conta
create function public.pagar_conta(
  p_conta_id uuid, p_forma text, p_valor numeric default null, p_data date default null, p_do_caixa boolean default false
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  c record;
  v_caixa uuid;
  v_mov uuid;
  v_valor numeric(12,2);
begin
  select * into c from contas where id = p_conta_id and user_id = v_uid for update;
  if not found then raise exception 'Conta não encontrada'; end if;
  if c.pago_em is not null then raise exception 'Conta já paga'; end if;
  if p_forma is null or p_forma not in ('dinheiro', 'pix', 'debito', 'credito', 'boleto', 'transferencia') then
    raise exception 'Informe a forma de pagamento';
  end if;
  v_valor := coalesce(p_valor, c.valor);
  if v_valor <= 0 then raise exception 'O valor precisa ser maior que zero'; end if;

  if coalesce(p_do_caixa, false) then
    if p_forma <> 'dinheiro' then raise exception 'Só dinheiro sai da gaveta do caixa'; end if;
    v_caixa := _caixa_aberto(v_uid, c.loja_id);
    if v_caixa is null then raise exception 'Abra o caixa da loja para usar o dinheiro da gaveta'; end if;
    insert into caixa_movimentos (user_id, caixa_id, tipo, valor, motivo)
    values (v_uid, v_caixa, case c.tipo when 'pagar' then 'sangria' else 'suprimento' end, v_valor, 'Conta: ' || c.descricao)
    returning id into v_mov;
  end if;

  update contas set pago_em = coalesce(p_data, (now() at time zone 'America/Fortaleza')::date), valor_pago = v_valor,
                    forma_pagamento = p_forma, caixa_movimento_id = v_mov
  where id = p_conta_id;
end $$;

create function public.estornar_conta(p_conta_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  c record;
begin
  select ct.*, cx.fechado_em as caixa_fechado_em into c
  from contas ct
  left join caixa_movimentos m on m.id = ct.caixa_movimento_id
  left join caixas cx on cx.id = m.caixa_id
  where ct.id = p_conta_id and ct.user_id = v_uid
  for update of ct;
  if not found then raise exception 'Conta não encontrada'; end if;
  if c.pago_em is null then raise exception 'Esta conta não está paga'; end if;
  if c.caixa_fechado_em is not null then
    raise exception 'O caixa em que ela foi paga já foi fechado; faça um suprimento ou sangria no caixa atual';
  end if;
  update contas set pago_em = null, valor_pago = null, forma_pagamento = null, caixa_movimento_id = null where id = p_conta_id;
  if c.caixa_movimento_id is not null then delete from caixa_movimentos where id = c.caixa_movimento_id; end if;
end $$;

-- ============ COMPRA = ENTRADA DE MERCADORIA + CONTAS A PAGAR (tudo ou nada) ============

-- p_pagamento: null (sem conta) | {"pago": true, "forma": "pix"} | {"parcelas": 3, "primeiro_vencimento": "2027-01-10", "intervalo_dias": 30}
create function public.registrar_compra(
  p_loja_id uuid, p_itens jsonb, p_fornecedor_id uuid default null, p_numero_nota text default null,
  p_data date default null, p_observacao text default null, p_pagamento jsonb default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_entrada uuid := registrar_entrada(p_loja_id, p_itens, p_fornecedor_id, p_numero_nota, p_data, p_observacao);
  e record;
  v_fornecedor text;
  v_pago boolean := coalesce((p_pagamento->>'pago')::boolean, false);
begin
  if p_pagamento is null then return v_entrada; end if;
  select * into e from entradas where id = v_entrada;
  select nome into v_fornecedor from fornecedores where id = e.fornecedor_id;
  perform _lancar_contas(
    v_uid, e.loja_id, 'pagar',
    'Compra' || coalesce(' ' || v_fornecedor, '') || coalesce(' nota ' || e.numero_nota, ''),
    e.total,
    case when v_pago then e.data else coalesce((p_pagamento->>'primeiro_vencimento')::date, e.data + 30) end,
    case when v_pago then 1 else coalesce((p_pagamento->>'parcelas')::int, 1) end,
    (p_pagamento->>'intervalo_dias')::int,
    'Mercadoria', e.fornecedor_id, v_entrada, null, v_pago, p_pagamento->>'forma');
  return v_entrada;
end $$;

-- ============ FLUXO DE CAIXA (o dinheiro que entrou e saiu da empresa) ============

create function public.fluxo_caixa(p_inicio date, p_fim date, p_loja_id uuid default null) returns jsonb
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
      where v.user_id = v_uid and v.cancelada_em is null and vp.forma <> 'fiado' and (p_loja_id is null or v.loja_id = p_loja_id)
      union all
      select (f.criado_em at time zone 'America/Fortaleza')::date, 'fiado', f.valor, 0
      from fiado_lancamentos f
      where f.user_id = v_uid and f.tipo = 'pagamento' and (p_loja_id is null or f.loja_id = p_loja_id)
      union all
      select c.pago_em, case c.tipo when 'pagar' then 'contas_pagas' else 'contas_recebidas' end,
             case c.tipo when 'receber' then c.valor_pago else 0 end, case c.tipo when 'pagar' then c.valor_pago else 0 end
      from contas c
      where c.user_id = v_uid and c.pago_em is not null and (p_loja_id is null or c.loja_id = p_loja_id)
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

-- ============ RESULTADO DO MÊS (DRE simples) ============

-- shortcut: despesa entra pelo vencimento (competência aproximada); "Mercadoria" fica fora porque já está no custo das vendas
create function public.dre(p_inicio date, p_fim date, p_loja_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_bruta numeric;
  v_desc numeric;
  v_cmv numeric;
  v_desp numeric;
  v_outras numeric;
begin
  if p_loja_id is not null then perform _exigir_loja(v_uid, p_loja_id); end if;
  select coalesce(sum(subtotal), 0), coalesce(sum(desconto), 0) into v_bruta, v_desc
  from vendas where user_id = v_uid and cancelada_em is null and (p_loja_id is null or loja_id = p_loja_id)
    and (criado_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim;
  select coalesce(sum(round(i.custo_unitario * i.quantidade, 2)), 0) into v_cmv
  from venda_itens i join vendas v on v.id = i.venda_id
  where v.user_id = v_uid and v.cancelada_em is null and (p_loja_id is null or v.loja_id = p_loja_id)
    and (v.criado_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim;
  select coalesce(sum(valor) filter (where tipo = 'pagar' and categoria <> 'Mercadoria'), 0),
         coalesce(sum(valor) filter (where tipo = 'receber'), 0)
    into v_desp, v_outras
  from contas where user_id = v_uid and (p_loja_id is null or loja_id = p_loja_id) and vencimento between p_inicio and p_fim;

  return jsonb_build_object(
    'receita_bruta', v_bruta,
    'descontos', v_desc,
    'receita_liquida', v_bruta - v_desc,
    'cmv', v_cmv,
    'lucro_bruto', v_bruta - v_desc - v_cmv,
    'despesas', v_desp,
    'despesas_por_categoria', (select coalesce(jsonb_agg(x order by x.total desc), '[]'::jsonb) from (
                                 select categoria, sum(valor) as total from contas
                                 where user_id = v_uid and tipo = 'pagar' and categoria <> 'Mercadoria'
                                   and (p_loja_id is null or loja_id = p_loja_id) and vencimento between p_inicio and p_fim
                                 group by categoria) x),
    'outras_receitas', v_outras,
    'resultado', v_bruta - v_desc - v_cmv - v_desp + v_outras);
end $$;

-- ============ PERMISSÕES ============

revoke execute on function public._lancar_contas(uuid, uuid, text, text, numeric, date, int, int, text, uuid, uuid, text, boolean, text),
  public._fiado_loja_do_caixa() from public, anon, authenticated;

revoke execute on function public.lancar_contas(uuid, text, text, numeric, date, int, int, text, uuid, text, boolean, text),
  public.pagar_conta(uuid, text, numeric, date, boolean), public.estornar_conta(uuid),
  public.registrar_compra(uuid, jsonb, uuid, text, date, text, jsonb),
  public.fluxo_caixa(date, date, uuid), public.dre(date, date, uuid) from public, anon;

grant execute on function public.lancar_contas(uuid, text, text, numeric, date, int, int, text, uuid, text, boolean, text),
  public.pagar_conta(uuid, text, numeric, date, boolean), public.estornar_conta(uuid),
  public.registrar_compra(uuid, jsonb, uuid, text, date, text, jsonb),
  public.fluxo_caixa(date, date, uuid), public.dre(date, date, uuid) to authenticated;

-- ============ BI ============

create view bi.contas as
select c.id as conta_id, l.nome as loja, c.tipo, c.descricao, c.categoria, c.valor, c.vencimento,
       c.pago_em, c.valor_pago, c.forma_pagamento, f.nome as fornecedor, c.entrada_id,
       case when c.pago_em is not null then 'paga'
            when c.vencimento < (now() at time zone 'America/Fortaleza')::date then 'vencida'
            else 'em aberto' end as situacao
from public.contas c
join public.lojas l on l.id = c.loja_id
left join public.fornecedores f on f.id = c.fornecedor_id;
grant select on bi.contas to bi_leitura;

commit;
