-- Migração 020: planos, mensalidade (Pix manual) e o painel do dono do sistema.
-- Rode DEPOIS da 019. Pode rodar de novo sem problema.
-- Quem é o dono do sistema: a primeira conta criada no projeto (a sua). Para trocar:
--   insert into plataforma_admins select id from auth.users where email = 'seu@email';

create table if not exists public.plataforma_admins (user_id uuid primary key references auth.users(id) on delete cascade);
insert into public.plataforma_admins (user_id)
select id from auth.users where not exists (select 1 from public.plataforma_admins) order by created_at limit 1;

-- uma linha só: Pix que aparece para as lojas pagarem e as regras de prazo
create table if not exists public.plataforma_config (
  id int primary key default 1 check (id = 1),
  pix_chave text,
  pix_nome text,
  pix_cidade text not null default 'NATAL',
  dias_teste int not null default 14 check (dias_teste between 0 and 90),
  dias_aviso int not null default 5 check (dias_aviso between 0 and 30),
  dias_carencia int not null default 10 check (dias_carencia between 0 and 60)
);
insert into public.plataforma_config (id) values (1) on conflict do nothing;

create table if not exists public.planos (
  id serial primary key,
  nome text not null check (length(trim(nome)) between 1 and 40),
  preco numeric(10,2) not null check (preco >= 0),
  max_lojas int check (max_lojas is null or max_lojas >= 1), -- vazio: sem limite
  ativo boolean not null default true,
  ordem int not null default 0
);
-- preços de exemplo: o dono do sistema muda no painel
insert into public.planos (nome, preco, max_lojas, ordem)
select * from (values ('Essencial', 79.90::numeric, 1, 1), ('Rede', 149.90::numeric, 5, 2)) v(nome, preco, max_lojas, ordem)
where not exists (select 1 from public.planos);

create table if not exists public.assinaturas (
  dono_id uuid primary key references auth.users(id) on delete cascade,
  plano_id int references public.planos(id),
  status text not null default 'teste' check (status in ('teste', 'ativa', 'cortesia', 'cancelada')),
  vence_em date not null,
  criada_em timestamptz not null default now(),
  obs text
);

-- "Já paguei" da loja (informado) e a confirmação do dono do sistema (confirmado)
create table if not exists public.mensalidades (
  id bigserial primary key,
  dono_id uuid not null references auth.users(id) on delete cascade,
  valor numeric(10,2) not null check (valor > 0),
  meses int not null default 1 check (meses between 1 and 12),
  status text not null default 'informado' check (status in ('informado', 'confirmado', 'recusado')),
  informado_em timestamptz not null default now(),
  confirmado_em timestamptz,
  obs text
);
create index if not exists mensalidades_dono on public.mensalidades (dono_id, informado_em desc);

alter table public.plataforma_admins enable row level security;
alter table public.plataforma_config enable row level security;
alter table public.planos enable row level security;
alter table public.assinaturas enable row level security;
alter table public.mensalidades enable row level security;
-- leitura só pelas funções abaixo; os planos ativos qualquer conta pode ver
drop policy if exists planos_ver on public.planos;
create policy planos_ver on public.planos for select to authenticated using (ativo);
grant select on public.planos to authenticated;

create or replace function public._admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from plataforma_admins where user_id = auth.uid())
$$;
create or replace function public._exigir_admin() returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not _admin() then raise exception 'Só o dono do sistema'; end if;
end $$;

-- garante a assinatura da conta (teste grátis na primeira vez; o dono do sistema não paga)
create or replace function public._assinatura(p_dono uuid) returns assinaturas
language plpgsql security definer set search_path = public, pg_temp as $$
declare a assinaturas;
begin
  select * into a from assinaturas where dono_id = p_dono;
  if found then return a; end if;
  insert into assinaturas (dono_id, plano_id, status, vence_em)
  select p_dono, (select id from planos where ativo order by ordem, id limit 1),
         case when exists (select 1 from plataforma_admins where user_id = p_dono) then 'cortesia' else 'teste' end,
         current_date + (select dias_teste from plataforma_config)
  on conflict (dono_id) do nothing;
  select * into a from assinaturas where dono_id = p_dono;
  return a;
end $$;

-- ok | avisar (perto de vencer) | atrasada (venceu, dentro do prazo) | bloqueada (só consulta)
create or replace function public._situacao(a assinaturas) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when a.status = 'cortesia' then 'ok'
    when a.status = 'cancelada' then 'bloqueada'
    when a.vence_em - current_date > c.dias_aviso then 'ok'
    when a.vence_em >= current_date then 'avisar'
    when current_date - a.vence_em <= c.dias_carencia then 'atrasada'
    else 'bloqueada' end
  from plataforma_config c
$$;

-- o que a loja (dono ou caixa) vê da própria assinatura
create or replace function public.minha_assinatura() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  d uuid := _dono();
  a assinaturas := _assinatura(d);
  p planos;
  c plataforma_config;
begin
  select * into p from planos where id = a.plano_id;
  select * into c from plataforma_config;
  return jsonb_build_object(
    'status', a.status, 'situacao', _situacao(a), 'vence_em', a.vence_em,
    'dias', a.vence_em - current_date, 'aviso_em', a.vence_em - c.dias_aviso, 'bloqueio_em', a.vence_em + c.dias_carencia,
    'plano', p.nome, 'preco', p.preco, 'max_lojas', p.max_lojas, 'plano_id', p.id,
    'pix_chave', c.pix_chave, 'pix_nome', c.pix_nome, 'pix_cidade', c.pix_cidade,
    'admin', _admin(),
    'informado', exists (select 1 from mensalidades where dono_id = d and status = 'informado'),
    'pagamentos', coalesce((select jsonb_agg(jsonb_build_object('valor', valor, 'meses', meses, 'status', status, 'informado_em', informado_em, 'confirmado_em', confirmado_em) order by informado_em desc)
                            from (select * from mensalidades where dono_id = d order by informado_em desc limit 12) m), '[]'));
end $$;

-- a loja avisa que pagou (só o dono da conta; um aviso aberto por vez)
create or replace function public.informar_pagamento(p_meses int default 1, p_plano_id int default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  a assinaturas;
  v_preco numeric;
begin
  perform _exigir_dono();
  a := _assinatura(u);
  if exists (select 1 from mensalidades where dono_id = u and status = 'informado') then
    raise exception 'Você já avisou um pagamento. Aguarde a confirmação.';
  end if;
  if p_meses not between 1 and 12 then raise exception 'Escolha de 1 a 12 meses'; end if;
  if p_plano_id is not null then
    if not exists (select 1 from planos where id = p_plano_id and ativo) then raise exception 'Plano não encontrado'; end if;
    update assinaturas set plano_id = p_plano_id where dono_id = u;
  end if;
  select preco into v_preco from planos where id = coalesce(p_plano_id, a.plano_id);
  if coalesce(v_preco, 0) <= 0 then raise exception 'Este plano não tem cobrança'; end if;
  insert into mensalidades (dono_id, valor, meses) values (u, v_preco * p_meses, p_meses);
end $$;

-- ===== painel do dono do sistema =====
create or replace function public.plataforma_contas() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform _exigir_admin();
  -- toda conta que é dona de loja (funcionário de equipe não conta)
  perform _assinatura(x.user_id) from (select distinct user_id from lojas) x;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'dono_id', a.dono_id, 'email', u.email, 'nome', u.raw_user_meta_data->>'nome', 'whatsapp', u.raw_user_meta_data->>'whatsapp',
      'segmento', u.raw_user_meta_data->'aparencia'->>'segmento', 'criada_em', u.created_at,
      'lojas', (select jsonb_agg(l.nome order by l.criado_em) from lojas l where l.user_id = a.dono_id),
      'vendas_30d', (select count(*) from vendas v where v.user_id = a.dono_id and v.criado_em > now() - interval '30 days'),
      'ultima_venda', (select max(v.criado_em) from vendas v where v.user_id = a.dono_id),
      'status', a.status, 'situacao', _situacao(a), 'vence_em', a.vence_em, 'obs', a.obs,
      'plano_id', a.plano_id, 'plano', p.nome, 'preco', p.preco,
      'informado', (select jsonb_build_object('id', m.id, 'valor', m.valor, 'meses', m.meses, 'em', m.informado_em)
                    from mensalidades m where m.dono_id = a.dono_id and m.status = 'informado' order by m.id desc limit 1)
    ) order by (exists (select 1 from mensalidades m where m.dono_id = a.dono_id and m.status = 'informado')) desc, a.vence_em)
    from assinaturas a join auth.users u on u.id = a.dono_id left join planos p on p.id = a.plano_id), '[]');
end $$;

-- confirma o Pix: soma os meses a partir do vencimento (ou de hoje, se já venceu)
create or replace function public.plataforma_confirmar(p_mensalidade bigint, p_ok boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m mensalidades;
begin
  perform _exigir_admin();
  select * into m from mensalidades where id = p_mensalidade and status = 'informado' for update;
  if not found then raise exception 'Aviso de pagamento não encontrado'; end if;
  update mensalidades set status = case when p_ok then 'confirmado' else 'recusado' end, confirmado_em = now() where id = m.id;
  if p_ok then
    update assinaturas set status = case when status = 'cortesia' then status else 'ativa' end,
                           vence_em = greatest(vence_em, current_date) + make_interval(months => m.meses)
    where dono_id = m.dono_id;
  end if;
end $$;

-- pagamento recebido por fora (dinheiro, transferência): registra e já confirma
create or replace function public.plataforma_registrar(p_dono uuid, p_valor numeric, p_meses int default 1) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v bigint;
begin
  perform _exigir_admin();
  perform _assinatura(p_dono);
  insert into mensalidades (dono_id, valor, meses, obs) values (p_dono, p_valor, p_meses, 'Registrado pelo dono do sistema') returning id into v;
  perform plataforma_confirmar(v, true);
end $$;

-- mudar plano, status (cortesia, cancelada...), vencimento e anotação
create or replace function public.plataforma_ajustar(p_dono uuid, p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform _exigir_admin();
  perform _assinatura(p_dono);
  if p ? 'plano_id' and not exists (select 1 from planos where id = (p->>'plano_id')::int) then raise exception 'Plano não encontrado'; end if;
  update assinaturas set
    plano_id = coalesce((p->>'plano_id')::int, plano_id),
    status = coalesce(p->>'status', status),
    vence_em = coalesce((p->>'vence_em')::date, vence_em),
    obs = case when p ? 'obs' then nullif(trim(p->>'obs'), '') else obs end
  where dono_id = p_dono;
end $$;

create or replace function public.plataforma_config_ver() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform _exigir_admin();
  return (select to_jsonb(c) - 'id' from plataforma_config c)
    || jsonb_build_object('planos', (select jsonb_agg(to_jsonb(p) order by p.ordem, p.id) from planos p));
end $$;

create or replace function public.plataforma_config_salvar(p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare pl jsonb;
begin
  perform _exigir_admin();
  update plataforma_config set
    pix_chave = nullif(trim(p->>'pix_chave'), ''), pix_nome = nullif(trim(p->>'pix_nome'), ''),
    pix_cidade = coalesce(nullif(upper(trim(p->>'pix_cidade')), ''), 'NATAL'),
    dias_teste = coalesce((p->>'dias_teste')::int, dias_teste), dias_aviso = coalesce((p->>'dias_aviso')::int, dias_aviso),
    dias_carencia = coalesce((p->>'dias_carencia')::int, dias_carencia)
  where id = 1;
  -- planos: com id atualiza, sem id cria (plano com assinatura não se apaga; desative)
  for pl in select * from jsonb_array_elements(coalesce(p->'planos', '[]')) loop
    if pl ? 'id' and pl->>'id' is not null then
      update planos set nome = pl->>'nome', preco = (pl->>'preco')::numeric, max_lojas = nullif(pl->>'max_lojas', '')::int,
                        ativo = coalesce((pl->>'ativo')::boolean, true), ordem = coalesce((pl->>'ordem')::int, ordem)
      where id = (pl->>'id')::int;
    else
      insert into planos (nome, preco, max_lojas, ordem) values (pl->>'nome', (pl->>'preco')::numeric, nullif(pl->>'max_lojas', '')::int, coalesce((pl->>'ordem')::int, 9));
    end if;
  end loop;
end $$;

-- o plano limita quantas lojas a conta abre (a primeira loja sempre pode)
create or replace function public._limite_de_lojas() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_max int; v_tem int;
begin
  select count(*) into v_tem from lojas where user_id = new.user_id;
  if v_tem = 0 then return new; end if;
  select p.max_lojas into v_max from assinaturas a join planos p on p.id = a.plano_id where a.dono_id = new.user_id and a.status <> 'cortesia';
  if v_max is not null and v_tem >= v_max then
    raise exception 'Seu plano permite % loja(s). Mude de plano em Ajustes → Assinatura.', v_max;
  end if;
  return new;
end $$;
drop trigger if exists limite_de_lojas on public.lojas;
create trigger limite_de_lojas before insert on public.lojas for each row execute function public._limite_de_lojas();

revoke execute on function public._admin(), public._exigir_admin(), public._assinatura(uuid), public._situacao(assinaturas), public._limite_de_lojas() from public, anon, authenticated;
revoke execute on function public.minha_assinatura(), public.informar_pagamento(int, int), public.plataforma_contas(), public.plataforma_confirmar(bigint, boolean),
  public.plataforma_registrar(uuid, numeric, int), public.plataforma_ajustar(uuid, jsonb), public.plataforma_config_ver(), public.plataforma_config_salvar(jsonb) from public, anon;
grant execute on function public.minha_assinatura(), public.informar_pagamento(int, int), public.plataforma_contas(), public.plataforma_confirmar(bigint, boolean),
  public.plataforma_registrar(uuid, numeric, int), public.plataforma_ajustar(uuid, jsonb), public.plataforma_config_ver(), public.plataforma_config_salvar(jsonb) to authenticated;
