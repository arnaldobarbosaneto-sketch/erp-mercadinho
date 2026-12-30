-- 026: atendimento. O cliente pede ajuda por dentro do sistema; o dono do sistema responde, vê a situação da loja e resolve.
-- Pode rodar mais de uma vez.
begin;

create table if not exists public.chamados (
  id bigint generated always as identity primary key,
  dono_id uuid not null references auth.users on delete cascade,
  usuario_id uuid not null references auth.users on delete cascade,
  tela text not null default '-',
  aparelho text,
  status text not null default 'aberto' check (status in ('aberto', 'respondido', 'resolvido')),
  lido boolean not null default true, -- o cliente já viu a última resposta
  mensagens jsonb not null,           -- [{"suporte": false, "texto": "...", "em": "..."}]
  criado_em timestamptz not null default now(),
  mudou_em timestamptz not null default now()
);
create index if not exists chamados_usuario on public.chamados (usuario_id, mudou_em desc);
create index if not exists chamados_dono on public.chamados (dono_id);
create index if not exists chamados_quando on public.chamados (mudou_em desc);
alter table public.chamados enable row level security; -- só pelas funções abaixo
revoke all on public.chamados from anon, authenticated;

create or replace function public._avisar_admins(p_titulo text, p_corpo text, p_aba text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare a uuid;
begin
  for a in select user_id from plataforma_admins loop
    perform _notificar(a, a, 'na_hora', p_titulo, left(p_corpo, 140), '/plataforma?aba=' || p_aba);
  end loop;
end $$;

create or replace function public._texto_chamado(p text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if length(trim(coalesce(p, ''))) < 3 then raise exception 'Escreva a mensagem'; end if;
  return left(trim(p), 2000);
end $$;

-- ===== lado do cliente =====
create or replace function public.abrir_chamado(p_texto text, p_tela text default null, p_aparelho text default null) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := auth.uid();
  d uuid := _dono();
  v_texto text := _texto_chamado(p_texto);
  v bigint;
begin
  if u is null then raise exception 'Entre na sua conta'; end if;
  if (select count(*) from chamados where usuario_id = u and criado_em > now() - interval '1 day') >= 10 then
    raise exception 'Você já abriu vários pedidos hoje. Continue em um deles.';
  end if;
  insert into chamados (dono_id, usuario_id, tela, aparelho, mensagens)
  values (d, u, left(coalesce(nullif(trim(p_tela), ''), '-'), 80), left(p_aparelho, 300), jsonb_build_array(jsonb_build_object('suporte', false, 'texto', v_texto, 'em', now())))
  returning id into v;
  perform _avisar_admins('Pedido de ajuda: ' || coalesce((select nome from lojas where user_id = d order by criado_em limit 1), 'uma loja'), v_texto, 'pedidos');
  return v;
end $$;

create or replace function public.meus_chamados() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'tela', c.tela, 'status', c.status, 'lido', c.lido, 'mensagens', c.mensagens, 'criado_em', c.criado_em) order by c.mudou_em desc), '[]')
  from (select * from chamados where usuario_id = auth.uid() order by mudou_em desc limit 10) c
$$;

create or replace function public.chamados_lidos() returns void
language sql security definer set search_path = public, pg_temp as $$
  update chamados set lido = true where usuario_id = auth.uid() and not lido
$$;

-- os dois lados escrevem na mesma conversa; quem é o suporte o banco decide
create or replace function public.chamado_responder(p_id bigint, p_texto text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c chamados;
  v_texto text := _texto_chamado(p_texto);
  v_suporte boolean;
begin
  select * into c from chamados where id = p_id and (usuario_id = auth.uid() or _admin()) for update;
  if not found then raise exception 'Pedido não encontrado'; end if;
  if jsonb_array_length(c.mensagens) >= 100 then raise exception 'Esta conversa ficou longa demais. Abra um pedido novo.'; end if;
  v_suporte := c.usuario_id is distinct from auth.uid();
  update chamados set mensagens = mensagens || jsonb_build_object('suporte', v_suporte, 'texto', v_texto, 'em', now()),
                      status = case when v_suporte then 'respondido' else 'aberto' end, lido = not v_suporte, mudou_em = now()
  where id = p_id;
  if v_suporte then
    perform _notificar(c.dono_id, c.usuario_id, 'na_hora', 'O suporte respondeu', left(v_texto, 140), '/inicio');
  else
    perform _avisar_admins('Resposta de ' || coalesce((select nome from lojas where user_id = c.dono_id order by criado_em limit 1), 'uma loja'), v_texto, 'pedidos');
  end if;
end $$;

-- ===== lado do dono do sistema =====
create or replace function public.plataforma_chamados() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _exigir_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'dono_id', c.dono_id, 'tela', c.tela, 'aparelho', c.aparelho, 'status', c.status, 'lido', c.lido,
      'mensagens', c.mensagens, 'criado_em', c.criado_em, 'mudou_em', c.mudou_em, 'email', u.email,
      'loja', (select nome from lojas l where l.user_id = c.dono_id order by criado_em limit 1),
      'quem', coalesce((select nome from equipe e where e.usuario_id = c.usuario_id), u.raw_user_meta_data->>'nome', u.email))
      order by (c.status = 'aberto') desc, c.mudou_em desc)
    from (select * from chamados order by (status = 'aberto') desc, mudou_em desc limit 100) c join auth.users u on u.id = c.usuario_id), '[]');
end $$;

create or replace function public.plataforma_chamado_resolvido(p_id bigint, p_resolvido boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform _exigir_admin();
  update chamados set status = case when p_resolvido then 'resolvido' else 'aberto' end, mudou_em = now() where id = p_id;
end $$;

-- situação da loja para atender: contagens e datas, sem valores vendidos nem dados dos clientes da loja
create or replace function public.plataforma_loja(p_dono uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _exigir_admin();
  return (select jsonb_build_object(
    'email_confirmado', u.email_confirmed_at is not null, 'ultimo_acesso', u.last_sign_in_at,
    'produtos', (select count(*) from produtos where user_id = p_dono and ativo),
    'vendas_7d', (select count(*) from vendas where user_id = p_dono and criado_em > now() - interval '7 days'),
    'caixas', (select coalesce(jsonb_agg(jsonb_build_object('loja', l.nome, 'desde', c.aberto_em) order by c.aberto_em), '[]')
               from caixas c join lojas l on l.id = c.loja_id where c.user_id = p_dono and c.fechado_em is null),
    'equipe', (select coalesce(jsonb_agg(jsonb_build_object('nome', e.nome, 'email', x.email, 'ativo', e.ativo, 'ultimo_acesso', x.last_sign_in_at) order by e.nome), '[]')
               from equipe e join auth.users x on x.id = e.usuario_id where e.dono_id = p_dono),
    'notas', (select jsonb_build_object('autorizadas', count(*) filter (where status = 'autorizada'), 'rejeitadas', count(*) filter (where status in ('rejeitada', 'denegada')),
                'esperando', count(*) filter (where status = 'contingencia'),
                'ultimo_motivo', (array_agg(motivo order by emitida_em desc) filter (where status in ('rejeitada', 'denegada')))[1])
              from notas_fiscais where dono_id = p_dono and ambiente = 1 and emitida_em > now() - interval '30 days'))
    from auth.users u where u.id = p_dono);
end $$;

-- vendas por dia (só a quantidade) dos últimos 14 dias; p_dono nulo = todas as lojas
create or replace function public.plataforma_uso(p_dono uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_hoje date := (now() at time zone 'America/Fortaleza')::date;
begin
  perform _exigir_admin();
  return (select jsonb_agg(jsonb_build_object('dia', d::date, 'vendas', coalesce(n, 0), 'lojas', coalesce(q, 0)) order by d)
    from generate_series(v_hoje - 13, v_hoje, interval '1 day') d
    left join (select (criado_em at time zone 'America/Fortaleza')::date dia, count(*) n, count(distinct loja_id) q from vendas
               where criado_em >= ((v_hoje - 13)::timestamp at time zone 'America/Fortaleza') and (p_dono is null or user_id = p_dono) group by 1) v on v.dia = d::date);
end $$;

-- ===== avisos na hora: contato pelo site e pagamento informado =====
create or replace function public._avisar_interessado() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform _avisar_admins('Contato novo pelo site', concat_ws(' · ', new.nome, new.loja, new.cidade), 'contatos');
  return new;
end $$;
drop trigger if exists avisar on public.interessados;
create trigger avisar after insert on public.interessados for each row execute function public._avisar_interessado();

create or replace function public._avisar_pagamento() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not _admin() then -- pagamento que o próprio dono do sistema registra não avisa
    perform _avisar_admins('Avisaram que pagaram', concat_ws(' · ', (select nome from lojas where user_id = new.dono_id order by criado_em limit 1), _brl(new.valor)), 'inicio');
  end if;
  return new;
end $$;
drop trigger if exists avisar on public.mensalidades;
create trigger avisar after insert on public.mensalidades for each row execute function public._avisar_pagamento();

-- a conta que administra o sistema não é loja: fica fora dos alertas da manhã e do resumo da noite
create or replace function public._donos() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select distinct user_id from lojas where ativo and not exists (select 1 from equipe where usuario_id = lojas.user_id)
    and not exists (select 1 from plataforma_admins where user_id = lojas.user_id)
$$;

revoke execute on function public._avisar_admins(text, text, text), public._texto_chamado(text), public._avisar_interessado(), public._avisar_pagamento(), public._donos() from public, anon, authenticated;
revoke execute on function public.abrir_chamado(text, text, text), public.meus_chamados(), public.chamados_lidos(), public.chamado_responder(bigint, text),
  public.plataforma_chamados(), public.plataforma_chamado_resolvido(bigint, boolean), public.plataforma_loja(uuid), public.plataforma_uso(uuid) from public, anon;
grant execute on function public.abrir_chamado(text, text, text), public.meus_chamados(), public.chamados_lidos(), public.chamado_responder(bigint, text),
  public.plataforma_chamados(), public.plataforma_chamado_resolvido(bigint, boolean), public.plataforma_loja(uuid), public.plataforma_uso(uuid) to authenticated;
commit;
notify pgrst, 'reload schema';
