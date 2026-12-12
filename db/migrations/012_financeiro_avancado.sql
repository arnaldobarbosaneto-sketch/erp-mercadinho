-- ERP Mercadinho — migração 012: financeiro avançado.
-- Bancos e cofre com saldo, transferências, agenda do cartão (recebíveis), antecipação, empréstimos,
-- orçamento x realizado, metas de venda, rateio entre lojas, fechamento do mês, impostos (Simples/MEI),
-- DRE mês a mês e por loja, calendário financeiro e indicadores de giro.
-- Rode UMA vez no SQL Editor do Supabase (depois da 011).

begin;

-- ============ AJUSTES DO FINANCEIRO (um por dono) ============
create table public.financeiro_config (
  dono_id uuid primary key default public._dono() references auth.users on delete cascade,
  fechado_ate date,                                   -- nada pago até esta data pode mudar
  regime text not null default 'simples' check (regime in ('simples', 'mei', 'nenhum')),
  das_mei numeric(10,2) not null default 0 check (das_mei >= 0),
  multa_atraso numeric(5,2) not null default 2 check (multa_atraso between 0 and 20),     -- % uma vez
  juros_mes numeric(5,2) not null default 1 check (juros_mes between 0 and 20),           -- % ao mês, pró-rata dia
  antecipacao_mes numeric(5,2) not null default 2.5 check (antecipacao_mes between 0 and 20) -- % ao mês cobrado para antecipar cartão
);
alter table public.financeiro_config enable row level security;
create policy dono on public.financeiro_config for all to authenticated
  using (dono_id = (select public._dono()) and (select public._papel()) = 'dono')
  with check (dono_id = (select public._dono()) and (select public._papel()) = 'dono');
grant select, insert, update on public.financeiro_config to authenticated;

alter table public.lojas
  add column prazo_debito int not null default 1 check (prazo_debito between 0 and 60),
  add column prazo_credito int not null default 30 check (prazo_credito between 0 and 120);

-- ============ BANCOS, COFRE E MAQUININHA ============
create table public.bancos (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null default public._dono() references auth.users on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  tipo text not null default 'banco' check (tipo in ('banco', 'cofre', 'maquininha', 'outro')),
  saldo_inicial numeric(12,2) not null default 0,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create table public.banco_movimentos (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null default public._dono() references auth.users on delete cascade,
  banco_id uuid not null references public.bancos on delete cascade,
  data date not null default (now() at time zone 'America/Fortaleza')::date,
  valor numeric(12,2) not null check (valor <> 0),    -- positivo entra, negativo sai
  descricao text not null check (length(trim(descricao)) > 0),
  categoria text not null default 'Outras',
  transferencia_id uuid,                              -- as duas pontas de uma transferência
  criado_em timestamptz not null default now()
);
create index on public.banco_movimentos (banco_id, data);
alter table public.contas add column banco_id uuid references public.bancos on delete set null;

-- ============ AGENDA DO CARTÃO (RECEBÍVEIS) ============
create table public.recebiveis (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null references auth.users on delete cascade,
  loja_id uuid not null references public.lojas on delete cascade,
  venda_id uuid not null references public.vendas on delete cascade,
  forma text not null check (forma in ('debito', 'credito')),
  venda_em date not null,
  previsto date not null,
  bruto numeric(12,2) not null,
  taxa numeric(12,2) not null default 0,
  liquido numeric(12,2) not null,
  recebido_em date,
  banco_id uuid references public.bancos on delete set null,
  custo_antecipacao numeric(12,2) not null default 0
);
create index on public.recebiveis (dono_id, previsto) where recebido_em is null;
create index on public.recebiveis (venda_id);

create function public._recebivel() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v record;
  v_taxa numeric;
begin
  if new.forma not in ('debito', 'credito') then return new; end if;
  select ve.user_id, ve.loja_id, (ve.criado_em at time zone 'America/Fortaleza')::date as dia,
         case new.forma when 'debito' then l.taxa_debito else l.taxa_credito end as pct,
         case new.forma when 'debito' then l.prazo_debito else l.prazo_credito end as prazo
    into v from vendas ve join lojas l on l.id = ve.loja_id where ve.id = new.venda_id;
  v_taxa := round(new.valor * v.pct / 100, 2);
  insert into recebiveis (dono_id, loja_id, venda_id, forma, venda_em, previsto, bruto, taxa, liquido)
  values (v.user_id, v.loja_id, new.venda_id, new.forma, v.dia, v.dia + v.prazo, new.valor, v_taxa, new.valor - v_taxa);
  return new;
end $$;
create trigger recebivel after insert on public.venda_pagamentos for each row execute function public._recebivel();

-- venda cancelada: o que ainda não caiu sai da agenda
create function public._recebivel_cancelado() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.cancelada_em is not null and old.cancelada_em is null then
    delete from recebiveis where venda_id = new.id and recebido_em is null;
  end if;
  return new;
end $$;
create trigger recebivel_cancelado after update of cancelada_em on public.vendas for each row execute function public._recebivel_cancelado();

-- vendas no cartão que ainda vão cair (as antigas já caíram)
insert into public.recebiveis (dono_id, loja_id, venda_id, forma, venda_em, previsto, bruto, taxa, liquido)
select ve.user_id, ve.loja_id, ve.id, p.forma, d.dia, d.dia + case p.forma when 'debito' then l.prazo_debito else l.prazo_credito end,
       p.valor, round(p.valor * case p.forma when 'debito' then l.taxa_debito else l.taxa_credito end / 100, 2),
       p.valor - round(p.valor * case p.forma when 'debito' then l.taxa_debito else l.taxa_credito end / 100, 2)
from public.venda_pagamentos p
join public.vendas ve on ve.id = p.venda_id and ve.cancelada_em is null
join public.lojas l on l.id = ve.loja_id
cross join lateral (select (ve.criado_em at time zone 'America/Fortaleza')::date as dia) d
where p.forma in ('debito', 'credito')
  and d.dia + case p.forma when 'debito' then l.prazo_debito else l.prazo_credito end >= (now() at time zone 'America/Fortaleza')::date;

-- ============ ORÇAMENTO E METAS ============
create table public.orcamentos (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null default public._dono() references auth.users on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  categoria text not null check (length(trim(categoria)) > 0),
  valor numeric(12,2) not null check (valor >= 0),
  unique (dono_id, mes, categoria)
);
create table public.metas (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null default public._dono() references auth.users on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  loja_id uuid references public.lojas on delete cascade,     -- nula = todas as lojas
  usuario_id uuid references auth.users on delete cascade,    -- preenchida = meta de uma pessoa do caixa
  valor numeric(12,2) not null check (valor > 0)
);
create unique index metas_uma on public.metas (dono_id, mes, coalesce(loja_id, '00000000-0000-0000-0000-000000000000'), coalesce(usuario_id, '00000000-0000-0000-0000-000000000000'));

-- ============ REGRAS DE ACESSO ============
do $$
declare t text;
begin
  foreach t in array array['bancos', 'banco_movimentos', 'orcamentos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy dono on public.%I for all to authenticated using (dono_id = (select public._dono()) and (select public._papel()) = ''dono'') with check (dono_id = (select public._dono()) and (select public._papel()) = ''dono'')', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
alter table public.recebiveis enable row level security;
create policy dono on public.recebiveis for select to authenticated using (dono_id = (select public._dono()) and (select public._papel()) = 'dono');
grant select on public.recebiveis to authenticated;
-- metas: o dono mexe; o caixa só vê as da loja e as dele
alter table public.metas enable row level security;
create policy dono on public.metas for all to authenticated
  using (dono_id = (select public._dono()) and (select public._papel()) = 'dono')
  with check (dono_id = (select public._dono()) and (select public._papel()) = 'dono');
create policy caixa_ve on public.metas for select to authenticated
  using (dono_id = (select public._dono()) and (usuario_id is null or usuario_id = auth.uid()));
grant select, insert, update, delete on public.metas to authenticated;

-- ============ FECHAMENTO DO MÊS ============
create function public._fechado_ate(p_dono uuid) returns date
language sql stable security definer set search_path = public, pg_temp as $$
  select fechado_ate from financeiro_config where dono_id = p_dono
$$;
create function public._trava_contas() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ate date := _fechado_ate(coalesce(new.user_id, old.user_id));
begin
  if v_ate is not null and (
       (tg_op in ('UPDATE', 'DELETE') and old.pago_em <= v_ate)
    or (tg_op in ('INSERT', 'UPDATE') and new.pago_em <= v_ate)) then
    raise exception 'O financeiro está fechado até %. Reabra o mês para mudar.', to_char(v_ate, 'DD/MM/YYYY');
  end if;
  return coalesce(new, old);
end $$;
create trigger trava before insert or update or delete on public.contas for each row execute function public._trava_contas();
create function public._trava_banco() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ate date := _fechado_ate(coalesce(new.dono_id, old.dono_id));
begin
  if v_ate is not null and ((tg_op <> 'INSERT' and old.data <= v_ate) or (tg_op <> 'DELETE' and new.data <= v_ate)) then
    raise exception 'O financeiro está fechado até %. Reabra o mês para mudar.', to_char(v_ate, 'DD/MM/YYYY');
  end if;
  return coalesce(new, old);
end $$;
create trigger trava before insert or update or delete on public.banco_movimentos for each row execute function public._trava_banco();

create function public.fechar_financeiro(p_ate date) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := _exigir_login();
begin
  perform _exigir_dono();
  if p_ate > (now() at time zone 'America/Fortaleza')::date then raise exception 'Não dá para fechar um dia que ainda não passou'; end if;
  insert into financeiro_config (dono_id, fechado_ate) values (v_uid, p_ate)
  on conflict (dono_id) do update set fechado_ate = excluded.fechado_ate;
  perform _registrar(v_uid, null, case when p_ate is null then 'Reabriu o financeiro' else 'Fechou o financeiro' end,
                     jsonb_build_object('ate', p_ate));
end $$;

-- ============ BANCOS: SALDO, EXTRATO, TRANSFERÊNCIA ============
create function public._saldo_banco(p_banco uuid, p_ate date default null) returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
  select b.saldo_inicial
    + coalesce((select sum(valor) from banco_movimentos where banco_id = b.id and (p_ate is null or data <= p_ate)), 0)
    + coalesce((select sum(case tipo when 'receber' then valor_pago else -valor_pago end) from contas
                where banco_id = b.id and pago_em is not null and (p_ate is null or pago_em <= p_ate)), 0)
    + coalesce((select sum(liquido - custo_antecipacao) from recebiveis
                where banco_id = b.id and recebido_em is not null and (p_ate is null or recebido_em <= p_ate)), 0)
  from bancos b where b.id = p_banco
$$;

create function public.saldos_bancos() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_uid uuid := _exigir_login();
begin
  perform _exigir_dono();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'tipo', tipo, 'ativo', ativo, 'saldo_inicial', saldo_inicial,
                                                       'saldo', _saldo_banco(id)) order by ativo desc, nome), '[]'::jsonb)
          from bancos where dono_id = v_uid);
end $$;

create function public.extrato_banco(p_banco uuid, p_inicio date, p_fim date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_ini numeric;
begin
  perform _exigir_dono();
  if not exists (select 1 from bancos where id = p_banco and dono_id = v_uid) then raise exception 'Conta não encontrada'; end if;
  v_ini := _saldo_banco(p_banco, p_inicio - 1);
  return jsonb_build_object('saldo_inicial', v_ini, 'linhas', (
    select coalesce(jsonb_agg(x order by x.data, x.ordem), '[]'::jsonb) from (
      select data, descricao, valor, ordem, v_ini + sum(valor) over (order by data, ordem rows unbounded preceding) as saldo from (
        select data, descricao, valor, criado_em::text as ordem from banco_movimentos
          where banco_id = p_banco and data between p_inicio and p_fim
        union all
        select pago_em, 'Conta: ' || descricao, case tipo when 'receber' then valor_pago else -valor_pago end, criado_em::text from contas
          where banco_id = p_banco and pago_em between p_inicio and p_fim
        union all
        select recebido_em, 'Cartão ' || forma || ' de ' || to_char(venda_em, 'DD/MM'), sum(liquido - custo_antecipacao), min(id::text) from recebiveis
          where banco_id = p_banco and recebido_em between p_inicio and p_fim group by recebido_em, forma, venda_em
      ) m) x));
end $$;

create function public.transferir_entre_bancos(p_de uuid, p_para uuid, p_valor numeric, p_data date default null, p_descricao text default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_id uuid := gen_random_uuid();
  v_de text;
  v_para text;
begin
  perform _exigir_dono();
  select nome into v_de from bancos where id = p_de and dono_id = v_uid;
  select nome into v_para from bancos where id = p_para and dono_id = v_uid;
  if v_de is null or v_para is null then raise exception 'Conta não encontrada'; end if;
  if p_de = p_para then raise exception 'Escolha duas contas diferentes'; end if;
  if coalesce(p_valor, 0) <= 0 then raise exception 'O valor precisa ser maior que zero'; end if;
  insert into banco_movimentos (dono_id, banco_id, data, valor, descricao, categoria, transferencia_id) values
    (v_uid, p_de, coalesce(p_data, (now() at time zone 'America/Fortaleza')::date), -round(p_valor, 2),
     coalesce(nullif(trim(p_descricao), ''), 'Transferência para ' || v_para), 'Transferência', v_id),
    (v_uid, p_para, coalesce(p_data, (now() at time zone 'America/Fortaleza')::date), round(p_valor, 2),
     coalesce(nullif(trim(p_descricao), ''), 'Transferência de ' || v_de), 'Transferência', v_id);
  return v_id;
end $$;

-- paga (ou recebe) uma conta e diz de qual banco saiu
create function public.pagar_pelo_banco(p_conta_id uuid, p_banco uuid, p_forma text, p_valor numeric default null, p_data date default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := _exigir_login();
begin
  perform _exigir_dono();
  if not exists (select 1 from bancos where id = p_banco and dono_id = v_uid) then raise exception 'Conta do banco não encontrada'; end if;
  perform pagar_conta(p_conta_id, p_forma, p_valor, p_data, false);
  update contas set banco_id = p_banco where id = p_conta_id;
end $$;

-- ============ RECEBÍVEIS: CONFERIR E ANTECIPAR ============
create function public.receber_recebiveis(p_ids uuid[], p_banco uuid, p_data date default null) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  n int;
begin
  perform _exigir_dono();
  if not exists (select 1 from bancos where id = p_banco and dono_id = v_uid) then raise exception 'Conta do banco não encontrada'; end if;
  update recebiveis set recebido_em = coalesce(p_data, (now() at time zone 'America/Fortaleza')::date), banco_id = p_banco
  where dono_id = v_uid and id = any (p_ids) and recebido_em is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- quanto custa receber hoje o que vai cair depois
create function public.simular_antecipacao(p_ids uuid[] default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_taxa numeric := coalesce((select antecipacao_mes from financeiro_config where dono_id = v_uid), 2.5);
  v_hoje date := (now() at time zone 'America/Fortaleza')::date;
begin
  perform _exigir_dono();
  return (select jsonb_build_object('taxa_mes', v_taxa, 'quantidade', count(*), 'liquido', coalesce(sum(liquido), 0),
                                    'custo', coalesce(sum(c), 0), 'recebe', coalesce(sum(liquido - c), 0))
          from (select liquido, round(liquido * v_taxa / 100 * greatest(previsto - v_hoje, 0) / 30.0, 2) as c
                from recebiveis where dono_id = v_uid and recebido_em is null and previsto > v_hoje
                  and (p_ids is null or id = any (p_ids))) r);
end $$;

create function public.antecipar_recebiveis(p_ids uuid[], p_banco uuid) returns numeric
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_taxa numeric := coalesce((select antecipacao_mes from financeiro_config where dono_id = v_uid), 2.5);
  v_hoje date := (now() at time zone 'America/Fortaleza')::date;
  v_total numeric;
begin
  perform _exigir_dono();
  if not exists (select 1 from bancos where id = p_banco and dono_id = v_uid) then raise exception 'Conta do banco não encontrada'; end if;
  update recebiveis set recebido_em = v_hoje, banco_id = p_banco,
         custo_antecipacao = round(liquido * v_taxa / 100 * greatest(previsto - v_hoje, 0) / 30.0, 2)
  where dono_id = v_uid and id = any (p_ids) and recebido_em is null;
  select coalesce(sum(liquido - custo_antecipacao), 0) into v_total from recebiveis where id = any (p_ids) and recebido_em = v_hoje;
  return v_total;
end $$;

-- ============ EMPRÉSTIMOS ============
-- parcelas pela tabela Price (parcela igual) ou SAC (amortização igual)
create function public.tabela_emprestimo(p_valor numeric, p_taxa_mes numeric, p_parcelas int, p_sistema text default 'price') returns jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  i numeric := p_taxa_mes / 100;
  v_saldo numeric := p_valor;
  v_pmt numeric;
  v_juros numeric;
  v_amort numeric;
  v_linhas jsonb := '[]';
begin
  if coalesce(p_valor, 0) <= 0 then raise exception 'Informe o valor'; end if;
  if coalesce(p_parcelas, 0) not between 1 and 360 then raise exception 'Parcelas de 1 a 360'; end if;
  if coalesce(p_taxa_mes, -1) not between 0 and 30 then raise exception 'Juros ao mês de 0 a 30%%'; end if;
  if p_sistema not in ('price', 'sac') then raise exception 'Sistema: price ou sac'; end if;
  v_pmt := case when i = 0 then p_valor / p_parcelas else p_valor * i / (1 - (1 + i) ^ (-p_parcelas)) end;
  for n in 1..p_parcelas loop
    v_juros := round(v_saldo * i, 2);
    v_amort := case when n = p_parcelas then v_saldo
                    when p_sistema = 'sac' then round(p_valor / p_parcelas, 2)
                    else round(v_pmt, 2) - v_juros end;
    v_saldo := v_saldo - v_amort;
    v_linhas := v_linhas || jsonb_build_object('n', n, 'parcela', v_amort + v_juros, 'juros', v_juros, 'amortizacao', v_amort, 'saldo', v_saldo);
  end loop;
  return v_linhas;
end $$;

create function public.criar_emprestimo(p_loja_id uuid, p_descricao text, p_valor numeric, p_taxa_mes numeric, p_parcelas int,
                                        p_primeiro date, p_sistema text default 'price', p_banco uuid default null) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
  p jsonb;
begin
  perform _exigir_dono();
  if nullif(trim(p_descricao), '') is null then raise exception 'Dê um nome ao empréstimo'; end if;
  if p_primeiro is null then raise exception 'Informe o vencimento da 1ª parcela'; end if;
  for p in select * from jsonb_array_elements(tabela_emprestimo(p_valor, p_taxa_mes, p_parcelas, p_sistema)) loop
    insert into contas (user_id, loja_id, tipo, descricao, categoria, valor, vencimento, parcela, parcelas, observacao)
    values (v_uid, v_loja, 'pagar', trim(p_descricao), 'Empréstimos', (p->>'parcela')::numeric,
            (p_primeiro + make_interval(months => (p->>'n')::int - 1))::date, (p->>'n')::int, p_parcelas,
            'Juros ' || replace(to_char((p->>'juros')::numeric, 'FM999G999G990D00'), '.', ',') || ' · amortização ' || replace(to_char((p->>'amortizacao')::numeric, 'FM999G999G990D00'), '.', ','));
  end loop;
  if p_banco is not null then
    if not exists (select 1 from bancos where id = p_banco and dono_id = v_uid) then raise exception 'Conta do banco não encontrada'; end if;
    insert into banco_movimentos (dono_id, banco_id, valor, descricao, categoria) values (v_uid, p_banco, round(p_valor, 2), 'Empréstimo: ' || trim(p_descricao), 'Empréstimos');
  end if;
  return p_parcelas;
end $$;

-- ============ RATEIO ENTRE LOJAS ============
-- divide uma conta em aberto entre lojas pela porcentagem (ex.: aluguel do depósito)
create function public.ratear_conta(p_conta_id uuid, p_partes jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  c record;
  v_soma numeric;
  v_feito numeric := 0;
  v_valor numeric;
  r record;
  n int := 0;
  v_total int;
begin
  perform _exigir_dono();
  select * into c from contas where id = p_conta_id and user_id = v_uid for update;
  if not found then raise exception 'Conta não encontrada'; end if;
  if c.pago_em is not null then raise exception 'Só dá para ratear conta em aberto'; end if;
  select sum((e->>'pct')::numeric), count(*) into v_soma, v_total from jsonb_array_elements(p_partes) e;
  if v_total < 2 then raise exception 'Escolha pelo menos duas lojas'; end if;
  if v_soma <> 100 then raise exception 'As porcentagens precisam somar 100%% (deram %)', v_soma; end if;
  for r in select (e->>'loja_id')::uuid as loja_id, (e->>'pct')::numeric as pct, row_number() over () as k from jsonb_array_elements(p_partes) e loop
    perform _exigir_loja(v_uid, r.loja_id);
    if r.pct <= 0 then raise exception 'Porcentagem inválida'; end if;
    v_valor := case when r.k = v_total then c.valor - v_feito else round(c.valor * r.pct / 100, 2) end;
    v_feito := v_feito + v_valor;
    insert into contas (user_id, loja_id, tipo, descricao, categoria, valor, vencimento, fornecedor_id, observacao)
    values (v_uid, r.loja_id, c.tipo, c.descricao || ' (' || trim_scale(r.pct) || '%)', c.categoria, v_valor, c.vencimento, c.fornecedor_id,
            coalesce(c.observacao || ' · ', '') || 'Rateio');
    n := n + 1;
  end loop;
  delete from contas where id = p_conta_id;
  return n;
end $$;

-- ============ ORÇAMENTO X REALIZADO, METAS ============
create function public.orcamento_realizado(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_ini date := date_trunc('month', p_mes)::date;
  v_fim date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
begin
  perform _exigir_dono();
  return (select coalesce(jsonb_agg(x order by x.realizado desc, x.categoria), '[]'::jsonb) from (
    select coalesce(o.categoria, r.categoria) as categoria, coalesce(o.valor, 0) as orcado, coalesce(r.total, 0) as realizado,
           case when coalesce(o.valor, 0) > 0 then round(coalesce(r.total, 0) * 100 / o.valor, 1) end as pct
    from (select categoria, valor from orcamentos where dono_id = v_uid and mes = v_ini) o
    full join (select categoria, sum(valor) as total from contas
               where user_id = v_uid and tipo = 'pagar' and vencimento between v_ini and v_fim group by categoria) r
      on r.categoria = o.categoria) x);
end $$;

create function public._vendido(p_dono uuid, p_ini date, p_fim date, p_loja uuid, p_usuario uuid) returns numeric
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(sum(total), 0) from vendas
  where user_id = p_dono and cancelada_em is null
    and (criado_em at time zone 'America/Fortaleza')::date between p_ini and p_fim
    and (p_loja is null or loja_id = p_loja) and (p_usuario is null or vendedor_id = p_usuario)
$$;

-- como vão as metas do mês: vendido, quanto falta por dia e a projeção pelo ritmo atual
create function public.acompanhar_metas(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_ini date := date_trunc('month', p_mes)::date;
  v_fim date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  v_hoje date := (now() at time zone 'America/Fortaleza')::date;
  v_passados int := greatest(least(v_hoje, v_fim) - v_ini + 1, 0);
  v_dias int := v_fim - v_ini + 1;
  v_restam int := greatest(v_fim - greatest(v_hoje, v_ini - 1), 0);
begin
  return (select coalesce(jsonb_agg(x order by x.usuario_id nulls first, x.loja), '[]'::jsonb) from (
    select m.id, m.loja_id, coalesce(l.nome, 'Todas as lojas') as loja, m.usuario_id,
           coalesce(case when m.usuario_id = v_uid then 'Dono' end, e.nome) as pessoa, m.valor as meta, s.vendido,
           greatest(m.valor - s.vendido, 0) as falta,
           case when v_restam > 0 then round(greatest(m.valor - s.vendido, 0) / v_restam, 2) end as por_dia,
           case when v_passados > 0 then round(s.vendido / v_passados * v_dias, 2) end as projecao,
           round(s.vendido * 100 / m.valor, 1) as pct
    from metas m
    left join lojas l on l.id = m.loja_id
    left join equipe e on e.usuario_id = m.usuario_id
    cross join lateral (select _vendido(v_uid, v_ini, least(v_fim, v_hoje), m.loja_id, m.usuario_id) as vendido) s
    where m.dono_id = v_uid and m.mes = v_ini
      and ((select _papel()) = 'dono' or m.usuario_id is null or m.usuario_id = auth.uid())) x);
end $$;

-- ============ DRE MÊS A MÊS E POR LOJA ============
create function public.dre_meses(p_ultimo date, p_meses int default 12, p_loja_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_uid uuid := _exigir_login();
begin
  perform _exigir_dono();
  if p_meses not between 1 and 24 then raise exception 'De 1 a 24 meses'; end if;
  return (select jsonb_agg(jsonb_build_object('mes', m) || dre(m, (m + interval '1 month - 1 day')::date, p_loja_id) order by m)
          from generate_series(date_trunc('month', p_ultimo) - make_interval(months => p_meses - 1), date_trunc('month', p_ultimo), interval '1 month') g(m0)
          cross join lateral (select m0::date as m) d);
end $$;

create function public.dre_lojas(p_inicio date, p_fim date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_uid uuid := _exigir_login();
begin
  perform _exigir_dono();
  return (select coalesce(jsonb_agg(jsonb_build_object('loja_id', id, 'loja', nome) || dre(p_inicio, p_fim, id) order by nome), '[]'::jsonb)
          from lojas where user_id = v_uid and ativo);
end $$;

-- ============ IMPOSTOS (estimativa) ============
-- Simples Nacional, Anexo I (comércio): alíquota efetiva = (RBT12 × alíquota − dedução) / RBT12
create function public._simples_anexo1(p_rbt12 numeric) returns numeric
language sql immutable set search_path = public, pg_temp as $$
  select case when p_rbt12 <= 0 then 0.04
         else (p_rbt12 * a - d) / p_rbt12 end
  from (select case when p_rbt12 <= 180000 then 0.04 when p_rbt12 <= 360000 then 0.073 when p_rbt12 <= 720000 then 0.095
                    when p_rbt12 <= 1800000 then 0.107 when p_rbt12 <= 3600000 then 0.143 else 0.19 end as a,
               case when p_rbt12 <= 180000 then 0 when p_rbt12 <= 360000 then 5940 when p_rbt12 <= 720000 then 13860
                    when p_rbt12 <= 1800000 then 22500 when p_rbt12 <= 3600000 then 87300 else 378000 end as d) f
$$;

create function public.impostos(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  c record;
  v_ini date := date_trunc('month', p_mes)::date;
  v_fim date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  v_mes numeric;
  v_12 numeric;
  v_meses int;
  v_rbt12 numeric;
  v_ano numeric;
  v_limite_mei numeric;
begin
  perform _exigir_dono();
  select * into c from financeiro_config where dono_id = v_uid;
  v_mes := _vendido(v_uid, v_ini, v_fim, null, null);
  select coalesce(sum(total), 0), count(distinct date_trunc('month', criado_em at time zone 'America/Fortaleza'))
    into v_12, v_meses from vendas
  where user_id = v_uid and cancelada_em is null
    and (criado_em at time zone 'America/Fortaleza')::date between (v_ini - interval '12 months')::date and v_ini - 1;
  -- começou há menos de 12 meses: a lei usa a média dos meses × 12
  v_rbt12 := case when v_meses = 0 then v_mes * 12 when v_meses < 12 then v_12 / v_meses * 12 else v_12 end;
  v_ano := _vendido(v_uid, date_trunc('year', v_ini)::date, v_fim, null, null);
  v_limite_mei := case when extract(year from v_ini) <= 2026 then 81000 when extract(year from v_ini) = 2027 then 110000 else 140000 end;
  return jsonb_build_object(
    'regime', coalesce(c.regime, 'simples'), 'faturamento_mes', v_mes, 'rbt12', round(v_rbt12, 2), 'faturamento_ano', v_ano,
    'aliquota', case coalesce(c.regime, 'simples') when 'simples' then round(_simples_anexo1(v_rbt12) * 100, 2) end,
    'valor', case coalesce(c.regime, 'simples') when 'simples' then round(v_mes * _simples_anexo1(v_rbt12), 2)
                                                 when 'mei' then coalesce(c.das_mei, 0) else 0 end,
    'vencimento', (v_ini + interval '1 month 19 days')::date,
    'limite_mei', v_limite_mei,
    'aviso', case when coalesce(c.regime, 'simples') = 'mei' and v_ano > v_limite_mei then 'Passou do limite do MEI no ano: fale com seu contador'
                  when coalesce(c.regime, 'simples') = 'mei' and v_ano > v_limite_mei * 0.8 then 'Já usou mais de 80% do limite do MEI no ano'
                  when coalesce(c.regime, 'simples') = 'simples' and v_rbt12 > 3600000 then 'Faturamento perto do limite do Simples: fale com seu contador' end);
end $$;

create function public.lancar_imposto(p_mes date, p_loja_id uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
  i jsonb := impostos(p_mes);
  v_desc text := 'DAS ' || to_char(p_mes, 'MM/YYYY');
  v_id uuid;
begin
  perform _exigir_dono();
  if (i->>'valor')::numeric <= 0 then raise exception 'Não há imposto a lançar neste mês'; end if;
  if exists (select 1 from contas where user_id = v_uid and descricao = v_desc and categoria = 'Impostos') then
    raise exception 'O % já foi lançado', v_desc;
  end if;
  insert into contas (user_id, loja_id, tipo, descricao, categoria, valor, vencimento, observacao)
  values (v_uid, v_loja, 'pagar', v_desc, 'Impostos', (i->>'valor')::numeric, (i->>'vencimento')::date, 'Estimativa do sistema: confira com o contador')
  returning id into v_id;
  return v_id;
end $$;

-- ============ CALENDÁRIO E INDICADORES ============
create function public.calendario_financeiro(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_ini date := date_trunc('month', p_mes)::date;
  v_fim date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
begin
  perform _exigir_dono();
  return (select coalesce(jsonb_agg(x order by x.dia), '[]'::jsonb) from (
    select dia, sum(pagar) as pagar, sum(receber) as receber, sum(cartao) as cartao, sum(qtd) as contas from (
      select vencimento as dia, case tipo when 'pagar' then valor else 0 end as pagar, case tipo when 'receber' then valor else 0 end as receber,
             0 as cartao, 1 as qtd
        from contas where user_id = v_uid and pago_em is null and vencimento between v_ini and v_fim
      union all
      select previsto, 0, 0, liquido, 0 from recebiveis where dono_id = v_uid and recebido_em is null and previsto between v_ini and v_fim
    ) t group by dia) x);
end $$;

-- prazos médios (em dias) e capital de giro: quanto tempo o dinheiro fica preso no estoque e com os clientes
create function public.indicadores_giro(p_dias int default 90) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_hoje date := (now() at time zone 'America/Fortaleza')::date;
  v_estoque numeric;
  v_cmv numeric;
  v_vendas numeric;
  v_compras numeric;
  v_receber numeric;
  v_pagar numeric;
  v_bancos numeric;
  v_pme numeric;
  v_pmr numeric;
  v_pmp numeric;
begin
  perform _exigir_dono();
  select coalesce(sum(greatest(e.quantidade, 0) * p.preco_custo), 0) into v_estoque
    from estoques e join produtos p on p.id = e.produto_id where e.user_id = v_uid;
  select coalesce(sum(round(i.custo_unitario * i.quantidade, 2)), 0), coalesce(sum(i.total), 0) into v_cmv, v_vendas
    from venda_itens i join vendas v on v.id = i.venda_id
    where v.user_id = v_uid and v.cancelada_em is null and v.criado_em >= now() - make_interval(days => p_dias);
  select coalesce(sum(total), 0) into v_compras from entradas where user_id = v_uid and data > v_hoje - p_dias;
  v_receber := coalesce((select sum(_saldo_fiado(id)) from clientes where user_id = v_uid), 0)
             + coalesce((select sum(liquido) from recebiveis where dono_id = v_uid and recebido_em is null), 0)
             + coalesce((select sum(valor) from contas where user_id = v_uid and tipo = 'receber' and pago_em is null), 0);
  v_pagar := coalesce((select sum(valor) from contas where user_id = v_uid and tipo = 'pagar' and pago_em is null), 0);
  v_bancos := coalesce((select sum(_saldo_banco(id)) from bancos where dono_id = v_uid and ativo), 0);
  v_pme := case when v_cmv > 0 then round(v_estoque / (v_cmv / p_dias), 0) end;
  v_pmr := case when v_vendas > 0 then round(v_receber / (v_vendas / p_dias), 0) end;
  v_pmp := case when v_compras > 0 then round(v_pagar / (v_compras / p_dias), 0) end;
  return jsonb_build_object('estoque', v_estoque, 'a_receber', v_receber, 'a_pagar', v_pagar, 'bancos', v_bancos,
    'capital_giro', v_estoque + v_receber + v_bancos - v_pagar,
    'pme', v_pme, 'pmr', v_pmr, 'pmp', v_pmp, 'ciclo', v_pme + v_pmr - coalesce(v_pmp, 0));
end $$;

-- ============ PERMISSÕES DAS FUNÇÕES ============
revoke execute on function public._recebivel(), public._recebivel_cancelado(), public._fechado_ate(uuid), public._trava_contas(), public._trava_banco(),
  public._saldo_banco(uuid, date), public._vendido(uuid, date, date, uuid, uuid), public._simples_anexo1(numeric)
  from public, anon, authenticated;
revoke execute on function public.fechar_financeiro(date), public.saldos_bancos(), public.extrato_banco(uuid, date, date),
  public.transferir_entre_bancos(uuid, uuid, numeric, date, text), public.pagar_pelo_banco(uuid, uuid, text, numeric, date),
  public.receber_recebiveis(uuid[], uuid, date), public.simular_antecipacao(uuid[]), public.antecipar_recebiveis(uuid[], uuid),
  public.tabela_emprestimo(numeric, numeric, int, text), public.criar_emprestimo(uuid, text, numeric, numeric, int, date, text, uuid),
  public.ratear_conta(uuid, jsonb), public.orcamento_realizado(date), public.acompanhar_metas(date), public.dre_meses(date, int, uuid),
  public.dre_lojas(date, date), public.impostos(date), public.lancar_imposto(date, uuid), public.calendario_financeiro(date),
  public.indicadores_giro(int)
  from public, anon;
grant execute on function public.fechar_financeiro(date), public.saldos_bancos(), public.extrato_banco(uuid, date, date),
  public.transferir_entre_bancos(uuid, uuid, numeric, date, text), public.pagar_pelo_banco(uuid, uuid, text, numeric, date),
  public.receber_recebiveis(uuid[], uuid, date), public.simular_antecipacao(uuid[]), public.antecipar_recebiveis(uuid[], uuid),
  public.tabela_emprestimo(numeric, numeric, int, text), public.criar_emprestimo(uuid, text, numeric, numeric, int, date, text, uuid),
  public.ratear_conta(uuid, jsonb), public.orcamento_realizado(date), public.acompanhar_metas(date), public.dre_meses(date, int, uuid),
  public.dre_lojas(date, date), public.impostos(date), public.lancar_imposto(date, uuid), public.calendario_financeiro(date),
  public.indicadores_giro(int)
  to authenticated;

-- ============ BI ============
create view bi.bancos with (security_barrier) as
  select b.id, b.nome, b.tipo, b.ativo, public._saldo_banco(b.id) as saldo from public.bancos b;
create view bi.banco_movimentos as select id, banco_id, data, valor, descricao, categoria from public.banco_movimentos;
create view bi.recebiveis as select id, loja_id, venda_id, forma, venda_em, previsto, bruto, taxa, liquido, recebido_em, custo_antecipacao from public.recebiveis;
create view bi.orcamentos as select mes, categoria, valor from public.orcamentos;
create view bi.metas as select mes, loja_id, usuario_id, valor from public.metas;
grant execute on function public._saldo_banco(uuid, date) to bi_leitura;
grant select on bi.bancos, bi.banco_movimentos, bi.recebiveis, bi.orcamentos, bi.metas to bi_leitura;

commit;
