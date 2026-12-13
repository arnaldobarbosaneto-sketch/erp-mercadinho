-- ERP Mercadinho — migração 016: notificações.
-- Fila de avisos (alertas da manhã, resumo da noite, o que a equipe faz na hora, tarefas, comunicados e
-- lembrete de ponto), aparelhos inscritos para receber push e as preferências de cada pessoa.
-- Quem entrega é a função "notificar" (Edge Function) chamada a cada minuto pela 017.
-- Rode UMA vez no SQL Editor do Supabase (depois da 015).

begin;

-- chaves VAPID do servidor de push: a função notificar cria na 1ª vez; ninguém do app lê a privada
create table public.push_config (
  id int primary key default 1 check (id = 1),
  publica text not null,
  privada text not null,
  criado_em timestamptz not null default now()
);
alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;

create table public.push_inscricoes (
  endpoint text primary key,
  usuario_id uuid not null default auth.uid() references auth.users on delete cascade,
  p256dh text not null,
  auth text not null,
  aparelho text,
  criado_em timestamptz not null default now()
);
alter table public.push_inscricoes enable row level security;
create policy minhas on public.push_inscricoes for all to authenticated
  using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
grant select, insert, update, delete on public.push_inscricoes to authenticated;

create table public.preferencias_notificacao (
  usuario_id uuid primary key default auth.uid() references auth.users on delete cascade,
  alertas boolean not null default true,
  resumo boolean not null default true,
  na_hora boolean not null default true,
  equipe boolean not null default true
);
alter table public.preferencias_notificacao enable row level security;
create policy minhas on public.preferencias_notificacao for all to authenticated
  using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
grant select, insert, update on public.preferencias_notificacao to authenticated;

create table public.notificacoes (
  id bigint generated always as identity primary key,
  dono_id uuid not null references auth.users on delete cascade,
  para_usuario uuid not null references auth.users on delete cascade,
  tipo text not null check (tipo in ('alertas', 'resumo', 'na_hora', 'equipe', 'teste')),
  titulo text not null,
  corpo text not null default '',
  rota text not null default '/inicio',
  criado_em timestamptz not null default now(),
  enviada_em timestamptz
);
create index on public.notificacoes (criado_em) where enviada_em is null;
create index on public.notificacoes (para_usuario, criado_em desc);
alter table public.notificacoes enable row level security;
create policy minhas on public.notificacoes for select to authenticated using (para_usuario = auth.uid());
grant select on public.notificacoes to authenticated;
-- o programa do Windows recebe na hora pelo Realtime (lá não existe push)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notificacoes;
  end if;
end $$;

-- ============ COLOCAR NA FILA ============
create function public._brl(v numeric) returns text
language sql immutable as $$ select 'R$ ' || translate(to_char(coalesce(v, 0), 'FM999G999G990D00'), ',.', '.,') $$;

create function public._notificar(p_dono uuid, p_para uuid, p_tipo text, p_titulo text, p_corpo text, p_rota text default '/inicio') returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare quer boolean;
begin
  execute format('select %I from preferencias_notificacao where usuario_id = $1', p_tipo) into quer using p_para;
  if coalesce(quer, true) then
    insert into notificacoes (dono_id, para_usuario, tipo, titulo, corpo, rota) values (p_dono, p_para, p_tipo, p_titulo, coalesce(p_corpo, ''), p_rota);
  end if;
end $$;

-- o que a equipe faz e o dono quer saber na hora (vem do histórico "Quem fez o quê")
create function public._notificar_auditoria() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  d jsonb := new.detalhe;
  t text;
  c text;
begin
  if new.usuario_id is null or new.usuario_id = new.dono_id then return null; end if;
  if new.acao = 'Fechou caixa' and abs(coalesce((d->>'diferenca')::numeric, 0)) >= 1 then
    t := format('Caixa fechado com %s de %s', case when (d->>'diferenca')::numeric < 0 then 'falta' else 'sobra' end, _brl(abs((d->>'diferenca')::numeric)));
    c := format('%s · esperado %s, contado %s', new.quem, _brl((d->>'esperado')::numeric), _brl((d->>'contado')::numeric));
  elsif new.acao = 'Cancelou venda' then
    t := 'Venda cancelada: ' || _brl((d->>'total')::numeric);
    c := new.quem;
  -- desconto grande: R$ 10 ou mais, ou 8% da venda (a partir de R$ 2)
  elsif new.acao = 'Deu desconto' and ((d->>'desconto')::numeric >= 10 or ((d->>'desconto')::numeric >= 2 and (d->>'desconto')::numeric >= (d->>'subtotal')::numeric * 0.08)) then
    t := format('Desconto de %s (%s%%)', _brl((d->>'desconto')::numeric),
                replace(trim_scale(round((d->>'desconto')::numeric * 100 / nullif((d->>'subtotal')::numeric, 0), 1))::text, '.', ','));
    c := new.quem || ' · venda de ' || _brl((d->>'subtotal')::numeric);
  elsif new.acao = 'Fez sangria' then
    t := 'Sangria de ' || _brl((d->>'valor')::numeric);
    c := new.quem || coalesce(' · ' || nullif(d->>'motivo', ''), '');
  elsif new.acao in ('Devolveu mercadoria', 'Trocou mercadoria') then
    t := new.acao || ': ' || _brl((d->>'valor')::numeric);
    c := new.quem || coalesce(' · ' || nullif(d->>'motivo', ''), '');
  elsif new.acao like 'Fiado acima do limite%' then
    t := 'Fiado acima do limite (venda sem internet)';
    c := new.quem || coalesce(' · ' || (d->>'cliente'), '');
  else
    return null;
  end if;
  perform _notificar(new.dono_id, new.dono_id, 'na_hora', t, c, '/auditoria');
  return null;
end $$;
create trigger notificar after insert on public.auditoria for each row execute function public._notificar_auditoria();

create function public._notificar_ponto() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not new.corrigido then
    perform _notificar(new.dono_id, new.dono_id, 'na_hora',
      format('%s bateu %s às %s', _nome_pessoa(new.dono_id, new.usuario_id),
             case new.tipo when 'entrada' then 'a entrada' when 'saida_intervalo' then 'a saída para o intervalo'
                           when 'volta_intervalo' then 'a volta do intervalo' else 'a saída' end,
             to_char(new.quando at time zone 'America/Fortaleza', 'HH24:MI')), '', '/pessoal');
  end if;
  return null;
end $$;
create trigger notificar after insert on public.ponto for each row execute function public._notificar_ponto();

-- tarefa nova: para o responsável ou para toda a equipe
create function public._notificar_tarefa() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare p uuid;
begin
  for p in select usuario_id from equipe where dono_id = new.dono_id and ativo and (new.responsavel_id is null or usuario_id = new.responsavel_id) loop
    perform _notificar(new.dono_id, p, 'equipe', 'Nova tarefa: ' || new.titulo,
                       coalesce('Prazo ' || to_char(new.prazo, 'DD/MM'), 'Sem prazo'), '/mural');
  end loop;
  return null;
end $$;
create trigger notificar after insert on public.tarefas for each row execute function public._notificar_tarefa();

create function public._notificar_comunicado() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare p uuid;
begin
  for p in select usuario_id from equipe where dono_id = new.dono_id and ativo loop
    perform _notificar(new.dono_id, p, 'equipe', 'Comunicado: ' || new.titulo, left(new.texto, 180), '/mural');
  end loop;
  return null;
end $$;
create trigger notificar after insert on public.comunicados for each row execute function public._notificar_comunicado();

-- ============ AVISOS AGENDADOS (chamados pelo relógio da 017) ============
-- 10 minutos depois da hora da escala, quem ainda não bateu o ponto recebe um lembrete (uma vez por dia)
create function public._lembrar_ponto() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hoje date := (now() at time zone 'America/Fortaleza')::date;
  agora time := (now() at time zone 'America/Fortaleza')::time;
  r record;
  n int := 0;
begin
  for r in
    select e.dono_id, e.usuario_id, e.nome, s.entrada from equipe e join escala s on s.usuario_id = e.usuario_id and s.dia_semana = extract(dow from hoje)
    where e.ativo and agora between s.entrada + interval '10 minutes' and s.saida
      and not exists (select 1 from ponto p where p.usuario_id = e.usuario_id and (p.quando at time zone 'America/Fortaleza')::date = hoje)
      and not exists (select 1 from ausencias a where a.usuario_id = e.usuario_id and hoje between a.inicio and a.fim)
      and not exists (select 1 from notificacoes x where x.para_usuario = e.usuario_id and x.tipo = 'equipe' and x.titulo = 'Bater o ponto'
                        and (x.criado_em at time zone 'America/Fortaleza')::date = hoje)
  loop
    perform _notificar(r.dono_id, r.usuario_id, 'equipe', 'Bater o ponto', format('Sua escala começou às %s. Não esqueça de bater a entrada.', to_char(r.entrada, 'HH24:MI')), '/ponto');
    n := n + 1;
  end loop;
  return n;
end $$;

-- roda uma função "como se fosse" o dono (as análises usam o usuário logado)
create function public._como_dono(p_dono uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  -- nulo volta a "ninguém logado"
  select set_config('request.jwt.claim.sub', coalesce(p_dono::text, ''), true),
         set_config('request.jwt.claims', case when p_dono is null then '' else jsonb_build_object('sub', p_dono, 'role', 'authenticated')::text end, true)
$$;

create function public._donos() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select distinct user_id from lojas where ativo and not exists (select 1 from equipe where usuario_id = lojas.user_id)
$$;

-- de manhã: um aviso com os alertas que importam
create function public._notificar_alertas() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  d uuid;
  a jsonb;
  n int := 0;
begin
  for d in select * from _donos() loop
    begin
      perform _como_dono(d);
      select coalesce(jsonb_agg(x order by case x->>'nivel' when 'alto' then 1 when 'medio' then 2 else 3 end), '[]') into a
      from jsonb_array_elements(alertas(null)) x where x->>'nivel' in ('alto', 'medio');
      if jsonb_array_length(a) > 0 then
        perform _notificar(d, d, 'alertas', case jsonb_array_length(a) when 1 then a->0->>'titulo' else jsonb_array_length(a) || ' alertas para hoje' end,
                           (select string_agg(x->>'titulo', ' · ') from (select x from jsonb_array_elements(a) x limit 3) s), '/alertas');
        n := n + 1;
      end if;
    exception when others then
      raise warning 'alertas de %: %', d, sqlerrm;
    end;
  end loop;
  perform _como_dono(null);
  return n;
end $$;

-- à noite: o resumo do dia
create function public._notificar_resumos() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  d uuid;
  t text;
  n int := 0;
begin
  for d in select * from _donos() loop
    begin
      perform _como_dono(d);
      t := replace(resumo_inteligente(), '*', '');
      perform _notificar(d, d, 'resumo', split_part(t, E'\n', 1), substr(t, length(split_part(t, E'\n', 1)) + 2), '/painel');
      n := n + 1;
    exception when others then
      raise warning 'resumo de %: %', d, sqlerrm;
    end;
  end loop;
  perform _como_dono(null);
  return n;
end $$;

-- ============ PARA O APP ============
create function public.chave_push() returns text
language sql stable security definer set search_path = public, pg_temp as $$ select publica from push_config where id = 1 $$;

create function public.testar_notificacao() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := _exigir_login();
begin
  insert into notificacoes (dono_id, para_usuario, tipo, titulo, corpo, rota)
  values (u, auth.uid(), 'teste', 'Notificações ligadas ✅', 'É assim que os avisos do ERP Mercadinho vão chegar.', '/ajustes');
end $$;

-- para a função notificar (chave de serviço): pega o que falta mandar, já marcando, e os aparelhos de cada pessoa
create function public.push_pegar() returns jsonb
language sql security definer set search_path = public, pg_temp as $$
  with n as (
    update notificacoes set enviada_em = now()
    where id in (select id from notificacoes where enviada_em is null and criado_em > now() - interval '1 day' order by id limit 300 for update skip locked)
    returning *)
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'titulo', n.titulo, 'corpo', n.corpo, 'rota', n.rota, 'tipo', n.tipo,
           'aparelhos', (select coalesce(jsonb_agg(jsonb_build_object('endpoint', i.endpoint, 'p256dh', i.p256dh, 'auth', i.auth)), '[]')
                          from push_inscricoes i where i.usuario_id = n.para_usuario)) order by n.id), '[]')
  from n
$$;

revoke execute on function public._brl(numeric), public._notificar(uuid, uuid, text, text, text, text), public._notificar_auditoria(),
  public._notificar_ponto(), public._notificar_tarefa(), public._notificar_comunicado(), public._lembrar_ponto(), public._como_dono(uuid),
  public._donos(), public._notificar_alertas(), public._notificar_resumos(), public.push_pegar()
  from public, anon, authenticated;
revoke execute on function public.chave_push(), public.testar_notificacao() from public, anon;
grant execute on function public.chave_push(), public.testar_notificacao() to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.push_pegar() to service_role;
    grant select, insert, update on public.push_config to service_role;
    grant update, delete on public.notificacoes, public.push_inscricoes to service_role;
  end if;
end $$;

commit;
