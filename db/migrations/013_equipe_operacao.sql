-- ERP Mercadinho — migração 013: equipe e operação.
-- Ponto (entrada, intervalo, saída), espelho e banco de horas, escala, folgas/faltas/férias, salário e comissão,
-- vales, folha do mês, ranking e indicadores por pessoa, mural de comunicados com leitura, tarefas e livro de ocorrências.
-- Rode UMA vez no SQL Editor do Supabase (depois da 012).

begin;

alter table public.equipe
  add column salario numeric(10,2) not null default 0 check (salario >= 0),
  add column jornada_min int not null default 480 check (jornada_min between 0 and 720),   -- minutos por dia de trabalho
  add column comissao_pct numeric(5,2) not null default 0 check (comissao_pct between 0 and 50),
  add column nascimento date,
  add column telefone text;
grant update (salario, jornada_min, comissao_pct, nascimento, telefone) on public.equipe to authenticated;

-- ============ TABELAS ============
create table public.ponto (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null references auth.users on delete cascade,
  usuario_id uuid not null references auth.users on delete cascade,
  loja_id uuid references public.lojas on delete set null,
  tipo text not null check (tipo in ('entrada', 'saida_intervalo', 'volta_intervalo', 'saida')),
  quando timestamptz not null default clock_timestamp(),
  corrigido boolean not null default false,
  motivo text,
  criado_em timestamptz not null default now()
);
create index on public.ponto (usuario_id, quando);

create table public.escala (
  dono_id uuid not null default public._dono() references auth.users on delete cascade,
  usuario_id uuid not null references auth.users on delete cascade,
  dia_semana int not null check (dia_semana between 0 and 6),     -- 0 = domingo
  entrada time not null,
  saida time not null check (saida > entrada),
  primary key (usuario_id, dia_semana)
);

create table public.ausencias (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null default public._dono() references auth.users on delete cascade,
  usuario_id uuid not null references auth.users on delete cascade,
  tipo text not null check (tipo in ('falta', 'folga', 'atestado', 'ferias')),
  inicio date not null,
  fim date not null check (fim >= inicio),
  observacao text
);

create table public.vales (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null default public._dono() references auth.users on delete cascade,
  usuario_id uuid not null references auth.users on delete cascade,
  data date not null default (now() at time zone 'America/Fortaleza')::date,
  valor numeric(10,2) not null check (valor > 0),
  descricao text not null default 'Vale'
);

create table public.comunicados (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null default public._dono() references auth.users on delete cascade,
  titulo text not null check (length(trim(titulo)) > 0),
  texto text not null default '',
  fixado boolean not null default false,
  criado_em timestamptz not null default now()
);
create table public.comunicado_leituras (
  comunicado_id uuid not null references public.comunicados on delete cascade,
  usuario_id uuid not null references auth.users on delete cascade,
  lido_em timestamptz not null default now(),
  primary key (comunicado_id, usuario_id)
);

create table public.tarefas (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null default public._dono() references auth.users on delete cascade,
  loja_id uuid references public.lojas on delete cascade,
  titulo text not null check (length(trim(titulo)) > 0),
  detalhe text,
  responsavel_id uuid references auth.users on delete set null,   -- nula = qualquer um
  prazo date,
  feita_em timestamptz,
  feita_por text,
  criado_em timestamptz not null default now()
);

create table public.ocorrencias (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null references auth.users on delete cascade,
  loja_id uuid references public.lojas on delete set null,
  usuario_id uuid references auth.users on delete set null,
  quem text not null,
  tipo text not null check (tipo in ('ocorrencia', 'turno', 'quebra', 'manutencao', 'cliente')),
  texto text not null check (length(trim(texto)) > 0),
  criado_em timestamptz not null default now()
);
create index on public.ocorrencias (dono_id, criado_em desc);

-- ============ REGRAS DE ACESSO ============
-- o dono vê e mexe em tudo; a pessoa do caixa vê só o que é dela (ou de todos)
alter table public.ponto enable row level security;
create policy ve on public.ponto for select to authenticated
  using (dono_id = (select public._dono()) and ((select public._papel()) = 'dono' or usuario_id = auth.uid()));
grant select on public.ponto to authenticated;

do $$
declare t text;
begin
  foreach t in array array['escala', 'ausencias', 'vales'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy ve on public.%I for select to authenticated using (dono_id = (select public._dono()) and ((select public._papel()) = ''dono'' or usuario_id = auth.uid()))', t);
    execute format('create policy dono on public.%I for all to authenticated using (dono_id = (select public._dono()) and (select public._papel()) = ''dono'') with check (dono_id = (select public._dono()) and (select public._papel()) = ''dono'' and exists (select 1 from public.equipe e where e.usuario_id = %I.usuario_id and e.dono_id = (select public._dono())))', t, t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

alter table public.comunicados enable row level security;
create policy ve on public.comunicados for select to authenticated using (dono_id = (select public._dono()));
create policy dono on public.comunicados for all to authenticated
  using (dono_id = (select public._dono()) and (select public._papel()) = 'dono')
  with check (dono_id = (select public._dono()) and (select public._papel()) = 'dono');
grant select, insert, update, delete on public.comunicados to authenticated;

alter table public.comunicado_leituras enable row level security;
create policy ve on public.comunicado_leituras for select to authenticated
  using (usuario_id = auth.uid() or exists (select 1 from public.comunicados c where c.id = comunicado_id and c.dono_id = auth.uid()));
grant select on public.comunicado_leituras to authenticated;

alter table public.tarefas enable row level security;
create policy ve on public.tarefas for select to authenticated
  using (dono_id = (select public._dono()) and ((select public._papel()) = 'dono' or responsavel_id is null or responsavel_id = auth.uid()));
create policy dono on public.tarefas for all to authenticated
  using (dono_id = (select public._dono()) and (select public._papel()) = 'dono')
  with check (dono_id = (select public._dono()) and (select public._papel()) = 'dono');
grant select, insert, update, delete on public.tarefas to authenticated;

alter table public.ocorrencias enable row level security;
create policy ve on public.ocorrencias for select to authenticated using (dono_id = (select public._dono()));
create policy dono_apaga on public.ocorrencias for delete to authenticated using (dono_id = (select public._dono()) and (select public._papel()) = 'dono');
grant select, delete on public.ocorrencias to authenticated;

-- ============ AJUDANTES ============
create function public._nome_pessoa(p_dono uuid, p_uid uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select nome from equipe where usuario_id = p_uid and dono_id = p_dono), case when p_uid = p_dono then 'Dono' else 'Sem nome' end)
$$;

create function public._exigir_da_equipe(p_dono uuid, p_usuario uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from equipe where usuario_id = p_usuario and dono_id = p_dono) then raise exception 'Pessoa não encontrada na equipe'; end if;
  if _papel() <> 'dono' and p_usuario <> auth.uid() then raise exception 'Só o dono vê o ponto dos outros' using errcode = '42501'; end if;
end $$;

-- ============ PONTO ============
create function public.bater_ponto(p_loja_id uuid, p_tipo text default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_ultimo text;
  v_proximo text;
begin
  if _papel() <> 'caixa' then raise exception 'O ponto é para quem trabalha na equipe'; end if;
  perform _exigir_loja(v_uid, p_loja_id);
  select tipo into v_ultimo from ponto
  where usuario_id = auth.uid() and (quando at time zone 'America/Fortaleza')::date = (now() at time zone 'America/Fortaleza')::date
  order by quando desc limit 1;
  v_proximo := case v_ultimo when 'entrada' then 'saida_intervalo' when 'saida_intervalo' then 'volta_intervalo'
                             when 'volta_intervalo' then 'saida' when 'saida' then null else 'entrada' end;
  -- sem intervalo: da entrada pode ir direto para a saída
  if p_tipo = 'saida' and v_ultimo = 'entrada' then v_proximo := 'saida'; end if;
  if v_proximo is null then raise exception 'Você já bateu a saída hoje'; end if;
  if p_tipo is not null and p_tipo <> v_proximo then
    raise exception 'Agora é hora de bater: %', replace(v_proximo, '_', ' ');
  end if;
  insert into ponto (dono_id, usuario_id, loja_id, tipo) values (v_uid, auth.uid(), p_loja_id, v_proximo);
  return v_proximo;
end $$;

-- o dono acerta um ponto esquecido ou errado; fica marcado e no histórico
create function public.corrigir_ponto(p_usuario uuid, p_quando timestamptz, p_tipo text, p_motivo text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_id uuid;
begin
  perform _exigir_dono();
  perform _exigir_da_equipe(v_uid, p_usuario);
  if nullif(trim(p_motivo), '') is null then raise exception 'Diga o motivo da correção'; end if;
  if p_quando > now() then raise exception 'Não dá para lançar ponto no futuro'; end if;
  insert into ponto (dono_id, usuario_id, tipo, quando, corrigido, motivo) values (v_uid, p_usuario, p_tipo, p_quando, true, trim(p_motivo))
  returning id into v_id;
  perform _registrar(v_uid, null, 'Corrigiu ponto', jsonb_build_object('pessoa', _nome_pessoa(v_uid, p_usuario), 'quando', p_quando, 'tipo', p_tipo, 'motivo', trim(p_motivo)));
  return v_id;
end $$;

create function public.apagar_ponto(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  p record;
begin
  perform _exigir_dono();
  if nullif(trim(p_motivo), '') is null then raise exception 'Diga o motivo'; end if;
  delete from ponto where id = p_id and dono_id = v_uid returning * into p;
  if not found then raise exception 'Batida não encontrada'; end if;
  perform _registrar(v_uid, null, 'Apagou ponto', jsonb_build_object('pessoa', _nome_pessoa(v_uid, p.usuario_id), 'quando', p.quando, 'tipo', p.tipo, 'motivo', trim(p_motivo)));
end $$;

-- minutos previstos no dia: pela escala; sem escala nenhuma, a jornada de segunda a sábado; folga/férias/atestado zeram
create function public._previsto(p_usuario uuid, p_dia date) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when exists (select 1 from ausencias where usuario_id = p_usuario and p_dia between inicio and fim and tipo in ('folga', 'ferias', 'atestado')) then 0
    when exists (select 1 from escala where usuario_id = p_usuario) then
      coalesce((select (extract(epoch from saida - entrada) / 60)::int - case when saida - entrada > interval '6 hours' then 60 else 0 end
                from escala where usuario_id = p_usuario and dia_semana = extract(dow from p_dia)), 0)
    when extract(dow from p_dia) = 0 then 0
    else (select jornada_min from equipe where usuario_id = p_usuario) end
$$;

-- espelho do mês: batidas, horas, saldo (banco de horas), atrasos e faltas
create function public.espelho_ponto(p_usuario uuid, p_mes date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_ini date := date_trunc('month', p_mes)::date;
  v_fim date := least((date_trunc('month', p_mes) + interval '1 month - 1 day')::date, (now() at time zone 'America/Fortaleza')::date);
  v_dias jsonb;
begin
  perform _exigir_da_equipe(v_uid, p_usuario);
  with b as (
    select (quando at time zone 'America/Fortaleza')::date as dia, tipo, quando, corrigido,
           row_number() over (partition by (quando at time zone 'America/Fortaleza')::date order by quando) as k
    from ponto where usuario_id = p_usuario and (quando at time zone 'America/Fortaleza')::date between v_ini and v_fim
  ), d as (
    select g::date as dia, _previsto(p_usuario, g::date) as previsto,
           (select tipo from ausencias where usuario_id = p_usuario and g::date between inicio and fim limit 1) as ausencia,
           (select entrada from escala where usuario_id = p_usuario and dia_semana = extract(dow from g)) as hora_escala
    from generate_series(v_ini, v_fim, interval '1 day') g
  ), t as (
    select d.*,
      (select jsonb_agg(jsonb_build_object('tipo', tipo, 'hora', to_char(quando at time zone 'America/Fortaleza', 'HH24:MI'), 'corrigido', corrigido) order by quando)
         from b where b.dia = d.dia) as batidas,
      -- soma cada trecho que começa numa entrada/volta e termina na batida seguinte
      coalesce((select sum(extract(epoch from b2.quando - b1.quando) / 60)::int from b b1 join b b2 on b2.dia = b1.dia and b2.k = b1.k + 1
                where b1.dia = d.dia and b1.tipo in ('entrada', 'volta_intervalo')), 0) as trabalhado,
      (select (quando at time zone 'America/Fortaleza')::time from b where b.dia = d.dia and tipo = 'entrada' order by quando limit 1) as chegou
    from d
  )
  select jsonb_agg(jsonb_build_object(
    'dia', dia, 'batidas', coalesce(batidas, '[]'), 'trabalhado', trabalhado, 'previsto', previsto, 'saldo', trabalhado - previsto,
    'ausencia', ausencia,
    'atraso', case when chegou > hora_escala + interval '5 minutes' then (extract(epoch from chegou - hora_escala) / 60)::int else 0 end,
    'falta', previsto > 0 and batidas is null and dia < (now() at time zone 'America/Fortaleza')::date) order by dia)
  into v_dias from t;
  return jsonb_build_object(
    'pessoa', _nome_pessoa(v_uid, p_usuario), 'dias', coalesce(v_dias, '[]'),
    'trabalhado', (select coalesce(sum((x->>'trabalhado')::int), 0) from jsonb_array_elements(v_dias) x),
    'previsto', (select coalesce(sum((x->>'previsto')::int), 0) from jsonb_array_elements(v_dias) x),
    'banco_horas', (select coalesce(sum((x->>'saldo')::int) filter (where not (x->>'falta')::boolean), 0) from jsonb_array_elements(v_dias) x),
    'atrasos', (select count(*) from jsonb_array_elements(v_dias) x where (x->>'atraso')::int > 0),
    'faltas', (select count(*) from jsonb_array_elements(v_dias) x where (x->>'falta')::boolean));
end $$;

-- quem deveria estar hoje e como está (chegou, no intervalo, saiu, de folga)
create function public.equipe_hoje() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_hoje date := (now() at time zone 'America/Fortaleza')::date;
begin
  return (select coalesce(jsonb_agg(x order by x.entrada nulls last, x.nome), '[]'::jsonb) from (
    select e.usuario_id, e.nome, s.entrada, s.saida,
           (select tipo from ausencias a where a.usuario_id = e.usuario_id and v_hoje between a.inicio and a.fim limit 1) as ausencia,
           (select tipo from ponto p where p.usuario_id = e.usuario_id and (p.quando at time zone 'America/Fortaleza')::date = v_hoje order by quando desc limit 1) as ultimo,
           (select to_char(quando at time zone 'America/Fortaleza', 'HH24:MI') from ponto p where p.usuario_id = e.usuario_id and p.tipo = 'entrada'
              and (p.quando at time zone 'America/Fortaleza')::date = v_hoje order by quando limit 1) as chegou
    from equipe e left join escala s on s.usuario_id = e.usuario_id and s.dia_semana = extract(dow from v_hoje)
    where e.dono_id = v_uid and e.ativo) x);
end $$;

-- ============ FOLHA ============
create function public.folha(p_mes date) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_ini date := date_trunc('month', p_mes)::date;
  v_fim date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
begin
  perform _exigir_dono();
  return (select coalesce(jsonb_agg(x order by x.nome), '[]'::jsonb) from (
    select usuario_id, nome, salario, comissao_pct, vendido, comissao, vales, faltas, desconto_faltas,
           salario + comissao - vales - desconto_faltas as total
    from (
      select e.usuario_id, e.nome, e.salario, e.comissao_pct,
             _vendido(v_uid, v_ini, v_fim, null, e.usuario_id) as vendido,
             round(_vendido(v_uid, v_ini, v_fim, null, e.usuario_id) * e.comissao_pct / 100, 2) as comissao,
             coalesce((select sum(valor) from vales v where v.usuario_id = e.usuario_id and v.data between v_ini and v_fim), 0) as vales,
             f.faltas, round(e.salario / 30 * f.faltas, 2) as desconto_faltas
      from equipe e
      cross join lateral (select count(*)::int as faltas from ausencias a, generate_series(greatest(a.inicio, v_ini), least(a.fim, v_fim), interval '1 day') g
                          where a.usuario_id = e.usuario_id and a.tipo = 'falta') f
      where e.dono_id = v_uid and (e.ativo or exists (select 1 from vales v where v.usuario_id = e.usuario_id and v.data between v_ini and v_fim))
    ) s) x);
end $$;

-- lança o pagamento de cada pessoa em Contas a pagar (dia 5 do mês seguinte)
create function public.gerar_folha(p_mes date, p_loja_id uuid) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
  f jsonb;
  v_desc text;
  n int := 0;
begin
  perform _exigir_dono();
  for f in select * from jsonb_array_elements(folha(p_mes)) loop
    v_desc := 'Salário ' || (f->>'nome') || ' ' || to_char(p_mes, 'MM/YYYY');
    continue when (f->>'total')::numeric <= 0 or exists (select 1 from contas where user_id = v_uid and descricao = v_desc);
    insert into contas (user_id, loja_id, tipo, descricao, categoria, valor, vencimento, observacao)
    values (v_uid, v_loja, 'pagar', v_desc, 'Salários', (f->>'total')::numeric, (date_trunc('month', p_mes) + interval '1 month 4 days')::date,
            format('Salário %s + comissão %s − vales %s − faltas %s', f->>'salario', f->>'comissao', f->>'vales', f->>'desconto_faltas'));
    n := n + 1;
  end loop;
  if n > 0 then perform _registrar(v_uid, v_loja, 'Gerou a folha', jsonb_build_object('mes', to_char(p_mes, 'MM/YYYY'), 'pessoas', n)); end if;
  return n;
end $$;

-- ============ DESEMPENHO DA EQUIPE ============
create function public.desempenho_equipe(p_inicio date, p_fim date, p_loja_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_uid uuid := _exigir_login();
begin
  perform _exigir_dono();
  return (select coalesce(jsonb_agg(x order by x.total desc), '[]'::jsonb) from (
    select pessoa_id, _nome_pessoa(v_uid, pessoa_id) as nome, vendas, total, round(total / nullif(vendas, 0), 2) as ticket,
           round(itens / nullif(vendas, 0), 1) as itens_por_venda, descontos, cancelamentos,
           (select coalesce(sum(c.valor_contado - c.valor_esperado), 0) from caixas c
             where c.user_id = v_uid and c.operador_id = pessoa_id and c.fechado_em is not null
               and (c.fechado_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim
               and (p_loja_id is null or c.loja_id = p_loja_id)) as quebra_caixa,
           (select round(avg(extract(epoch from intervalo) / 60), 1) from (
              select criado_em - lag(criado_em) over (partition by caixa_id order by criado_em) as intervalo from vendas v2
              where v2.user_id = v_uid and v2.vendedor_id = pessoa_id and v2.cancelada_em is null
                and (v2.criado_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim) g
            where intervalo < interval '2 hours') as minutos_entre_vendas,
           (select round(sum(extract(epoch from coalesce(c.fechado_em, now()) - c.aberto_em)) / 3600, 1) from caixas c
             where c.user_id = v_uid and c.operador_id = pessoa_id
               and (c.aberto_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim
               and (p_loja_id is null or c.loja_id = p_loja_id)) as horas_caixa
    from (
      select v.vendedor_id as pessoa_id, count(*) filter (where v.cancelada_em is null) as vendas,
             coalesce(sum(v.total) filter (where v.cancelada_em is null), 0) as total,
             coalesce(sum(v.desconto) filter (where v.cancelada_em is null), 0) as descontos,
             count(*) filter (where v.cancelada_em is not null) as cancelamentos,
             coalesce(sum((select sum(quantidade) from venda_itens i where i.venda_id = v.id)) filter (where v.cancelada_em is null), 0) as itens
      from vendas v
      where v.user_id = v_uid and v.vendedor_id is not null and (p_loja_id is null or v.loja_id = p_loja_id)
        and (v.criado_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim
      group by v.vendedor_id) s) x);
end $$;

-- ============ MURAL, TAREFAS E OCORRÊNCIAS ============
create function public.marcar_lido(p_comunicado uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := _exigir_login();
begin
  if not exists (select 1 from comunicados where id = p_comunicado and dono_id = v_uid) then raise exception 'Comunicado não encontrado'; end if;
  insert into comunicado_leituras (comunicado_id, usuario_id) values (p_comunicado, auth.uid()) on conflict do nothing;
end $$;

create function public.mural() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_uid uuid := _exigir_login();
begin
  return (select coalesce(jsonb_agg(x order by x.fixado desc, x.criado_em desc), '[]'::jsonb) from (
    select c.id, c.titulo, c.texto, c.fixado, c.criado_em,
           exists (select 1 from comunicado_leituras l where l.comunicado_id = c.id and l.usuario_id = auth.uid()) as lido,
           case when _papel() = 'dono' then (select coalesce(jsonb_agg(e.nome order by e.nome), '[]') from comunicado_leituras l join equipe e on e.usuario_id = l.usuario_id where l.comunicado_id = c.id) end as leram,
           case when _papel() = 'dono' then (select count(*) from equipe e where e.dono_id = v_uid and e.ativo) end as equipe
    from comunicados c where c.dono_id = v_uid order by c.criado_em desc limit 50) x);
end $$;

create function public.concluir_tarefa(p_id uuid, p_feita boolean default true) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  t record;
begin
  select * into t from tarefas where id = p_id and dono_id = v_uid for update;
  if not found or (_papel() <> 'dono' and t.responsavel_id is not null and t.responsavel_id <> auth.uid()) then
    raise exception 'Tarefa não encontrada';
  end if;
  update tarefas set feita_em = case when p_feita then now() end, feita_por = case when p_feita then _nome_pessoa(v_uid, auth.uid()) end where id = p_id;
end $$;

create function public.registrar_ocorrencia(p_loja_id uuid, p_tipo text, p_texto text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_id uuid;
begin
  if p_loja_id is not null then perform _exigir_loja(v_uid, p_loja_id); end if;
  if nullif(trim(p_texto), '') is null then raise exception 'Escreva o que aconteceu'; end if;
  insert into ocorrencias (dono_id, loja_id, usuario_id, quem, tipo, texto)
  values (v_uid, p_loja_id, auth.uid(), _nome_pessoa(v_uid, auth.uid()), coalesce(p_tipo, 'ocorrencia'), trim(p_texto))
  returning id into v_id;
  return v_id;
end $$;

-- ============ PERMISSÕES ============
revoke execute on function public._nome_pessoa(uuid, uuid), public._exigir_da_equipe(uuid, uuid), public._previsto(uuid, date) from public, anon, authenticated;
revoke execute on function public.bater_ponto(uuid, text), public.corrigir_ponto(uuid, timestamptz, text, text), public.apagar_ponto(uuid, text),
  public.espelho_ponto(uuid, date), public.equipe_hoje(), public.folha(date), public.gerar_folha(date, uuid),
  public.desempenho_equipe(date, date, uuid), public.marcar_lido(uuid), public.mural(), public.concluir_tarefa(uuid, boolean),
  public.registrar_ocorrencia(uuid, text, text) from public, anon;
grant execute on function public.bater_ponto(uuid, text), public.corrigir_ponto(uuid, timestamptz, text, text), public.apagar_ponto(uuid, text),
  public.espelho_ponto(uuid, date), public.equipe_hoje(), public.folha(date), public.gerar_folha(date, uuid),
  public.desempenho_equipe(date, date, uuid), public.marcar_lido(uuid), public.mural(), public.concluir_tarefa(uuid, boolean),
  public.registrar_ocorrencia(uuid, text, text) to authenticated;

-- ============ BI ============
create view bi.ponto as select id, usuario_id, loja_id, tipo, quando, corrigido from public.ponto;
create view bi.equipe as select usuario_id, nome, ativo, salario, comissao_pct from public.equipe;
create view bi.vales as select usuario_id, data, valor, descricao from public.vales;
create view bi.ocorrencias as select loja_id, quem, tipo, texto, criado_em from public.ocorrencias;
grant select on bi.ponto, bi.equipe, bi.vales, bi.ocorrencias to bi_leitura;

commit;
