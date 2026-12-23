-- Migração 021: o que o site público mostra (planos, WhatsApp) e o formulário de interesse.
-- Rode DEPOIS da 020. Pode rodar de novo sem problema.

alter table public.plataforma_config add column if not exists whatsapp text;

create table if not exists public.interessados (
  id bigserial primary key,
  nome text not null check (length(nome) between 2 and 80),
  loja text check (length(loja) <= 80),
  cidade text check (length(cidade) <= 60),
  telefone text not null check (telefone ~ '^[0-9]{10,13}$'),
  ramo text check (length(ramo) <= 30),
  mensagem text check (length(mensagem) <= 500),
  criado_em timestamptz not null default now(),
  atendido boolean not null default false
);
create index if not exists interessados_quando on public.interessados (criado_em desc);
alter table public.interessados enable row level security; -- só pelas funções abaixo

-- o site (sem login) lê só isto: planos à venda, dias de teste e o WhatsApp
create or replace function public.site_publico() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'whatsapp', c.whatsapp, 'dias_teste', c.dias_teste,
    'planos', coalesce((select jsonb_agg(jsonb_build_object('nome', p.nome, 'preco', p.preco, 'max_lojas', p.max_lojas) order by p.ordem, p.id)
                        from planos p where p.ativo and p.preco > 0), '[]'))
  from plataforma_config c
$$;

-- formulário do site: aberto ao público, então confere tudo e limita repetição
create or replace function public.registrar_interesse(p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_tel text := regexp_replace(coalesce(p->>'telefone', ''), '\D', '', 'g');
  v_nome text := trim(coalesce(p->>'nome', ''));
begin
  if length(v_nome) < 2 then raise exception 'Informe seu nome'; end if;
  if v_tel !~ '^[0-9]{10,13}$' then raise exception 'Informe o WhatsApp com DDD'; end if;
  if (select count(*) from interessados where telefone = v_tel and criado_em > now() - interval '1 day') >= 3
     or (select count(*) from interessados where criado_em > now() - interval '1 hour') >= 60 then
    raise exception 'Recebemos seu contato. Em breve falamos com você.';
  end if;
  insert into interessados (nome, loja, cidade, telefone, ramo, mensagem)
  values (left(v_nome, 80), nullif(left(trim(p->>'loja'), 80), ''), nullif(left(trim(p->>'cidade'), 60), ''), v_tel,
          nullif(left(trim(p->>'ramo'), 30), ''), nullif(left(trim(p->>'mensagem'), 500), ''));
end $$;

create or replace function public.plataforma_interessados() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform _exigir_admin();
  return coalesce((select jsonb_agg(to_jsonb(i) order by i.atendido, i.criado_em desc)
                   from (select * from interessados order by criado_em desc limit 200) i), '[]');
end $$;

create or replace function public.plataforma_atender(p_id bigint, p_atendido boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform _exigir_admin();
  update interessados set atendido = p_atendido where id = p_id;
end $$;

-- o painel salva o WhatsApp junto com o resto da configuração
create or replace function public.plataforma_config_salvar_whatsapp(p_whatsapp text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
begin
  perform _exigir_admin();
  if v <> '' and v !~ '^[0-9]{10,13}$' then raise exception 'WhatsApp com DDD, só números'; end if;
  update plataforma_config set whatsapp = nullif(v, '') where id = 1;
end $$;

revoke execute on function public.site_publico(), public.registrar_interesse(jsonb), public.plataforma_interessados(),
  public.plataforma_atender(bigint, boolean), public.plataforma_config_salvar_whatsapp(text) from public, anon;
grant execute on function public.site_publico(), public.registrar_interesse(jsonb) to anon, authenticated;
grant execute on function public.plataforma_interessados(), public.plataforma_atender(bigint, boolean), public.plataforma_config_salvar_whatsapp(text) to authenticated;
