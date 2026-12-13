-- ERP Mercadinho — migração 018: nota fiscal de consumidor (NFC-e).
-- Dados fiscais da loja e dos produtos, as notas emitidas pelo programa do Windows e as numerações inutilizadas.
-- O certificado digital NÃO vem para cá: fica só no computador que emite.
-- Rode UMA vez no SQL Editor do Supabase (depois da 017).

begin;

alter table public.lojas
  add column cnpj text check (cnpj ~ '^\d{14}$'),
  add column ie text check (ie ~ '^\d{2,14}$'),
  add column razao_social text,
  add column logradouro text,
  add column numero_endereco text,
  add column bairro text,
  add column municipio text,
  add column cod_municipio text check (cod_municipio ~ '^\d{7}$'),
  add column uf text not null default 'RN' check (uf ~ '^[A-Z]{2}$'),
  add column cep text check (cep ~ '^\d{8}$'),
  add column fone text,
  add column crt smallint not null default 1 check (crt in (1, 2, 3, 4));   -- 1 Simples, 4 MEI

alter table public.produtos
  add column ncm text check (ncm ~ '^\d{8}$'),
  add column cest text check (cest ~ '^\d{7}$'),
  add column cfop text not null default '5102' check (cfop ~ '^5\d{3}$'),
  add column csosn text not null default '102' check (csosn in ('102', '103', '300', '400', '500')),
  add column origem smallint not null default 0 check (origem between 0 and 8);

create table public.notas_fiscais (
  chave text primary key check (chave ~ '^\d{44}$'),
  dono_id uuid not null references auth.users on delete cascade,
  loja_id uuid not null references public.lojas on delete restrict,
  venda_id uuid references public.vendas on delete set null,
  venda_chave uuid,                        -- venda feita sem internet: liga quando ela sobe
  ambiente smallint not null check (ambiente in (1, 2)),   -- 1 produção, 2 homologação (teste)
  serie int not null check (serie between 0 and 999),
  numero int not null check (numero between 1 and 999999999),
  tp_emis smallint not null default 1 check (tp_emis in (1, 9)),   -- 9 = contingência sem internet
  status text not null check (status in ('autorizada', 'contingencia', 'rejeitada', 'cancelada', 'denegada')),
  protocolo text,
  motivo text,
  total numeric(12,2) not null,
  cpf text check (cpf ~ '^\d{11}$'),
  emitida_em timestamptz not null,
  autorizada_em timestamptz,
  cancelada_em timestamptz,
  xml text,
  emitida_por uuid references auth.users on delete set null,
  quem text,
  -- a mesma numeração pode ter a tentativa normal e a de contingência (tp_emis 1 e 9)
  unique (loja_id, ambiente, serie, numero, tp_emis)
);
create index on public.notas_fiscais (dono_id, emitida_em desc);
create index on public.notas_fiscais (venda_id);

create table public.inutilizacoes (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null references auth.users on delete cascade,
  loja_id uuid not null references public.lojas on delete restrict,
  ambiente smallint not null check (ambiente in (1, 2)),
  serie int not null,
  inicio int not null,
  fim int not null check (fim >= inicio),
  protocolo text not null,
  justificativa text not null,
  quem text,
  criado_em timestamptz not null default now()
);

-- quem está na loja (dono e caixa) vê e registra; ninguém apaga nota
alter table public.notas_fiscais enable row level security;
create policy ve on public.notas_fiscais for select to authenticated using (dono_id = (select public._dono()));
grant select on public.notas_fiscais to authenticated;
alter table public.inutilizacoes enable row level security;
create policy ve on public.inutilizacoes for select to authenticated using (dono_id = (select public._dono()));
grant select on public.inutilizacoes to authenticated;

-- grava (ou atualiza) a nota que o programa do Windows emitiu
create function public.registrar_nfce(p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  v_loja uuid := _exigir_loja(u, (p->>'loja_id')::uuid);
  v_venda uuid := (p->>'venda_id')::uuid;
  atual record;
begin
  if v_venda is null and p->>'venda_chave' is not null then
    select id into v_venda from vendas where user_id = u and chave = (p->>'venda_chave')::uuid;
  end if;
  if v_venda is not null and not exists (select 1 from vendas where id = v_venda and user_id = u) then
    raise exception 'Venda não encontrada';
  end if;
  select * into atual from notas_fiscais where chave = p->>'chave';
  if found and atual.dono_id <> u then raise exception 'Nota de outra loja'; end if;
  -- nota cancelada não volta atrás
  if found and atual.status = 'cancelada' and p->>'status' <> 'cancelada' then return; end if;
  -- rejeitada não vale como nota: some quando outra usa o número, e não entra se o número já tem nota válida
  if p->>'status' = 'rejeitada' and exists (
       select 1 from notas_fiscais where loja_id = v_loja and ambiente = (p->>'ambiente')::smallint and serie = (p->>'serie')::int
         and numero = (p->>'numero')::int and chave <> p->>'chave' and status <> 'rejeitada') then
    delete from notas_fiscais where chave = p->>'chave' and status = 'rejeitada';
    return;
  end if;
  delete from notas_fiscais where loja_id = v_loja and ambiente = (p->>'ambiente')::smallint and serie = (p->>'serie')::int
    and numero = (p->>'numero')::int and chave <> p->>'chave' and status = 'rejeitada';
  insert into notas_fiscais (chave, dono_id, loja_id, venda_id, venda_chave, ambiente, serie, numero, tp_emis, status, protocolo, motivo,
                             total, cpf, emitida_em, autorizada_em, cancelada_em, xml, emitida_por, quem)
  values (p->>'chave', u, v_loja, v_venda, (p->>'venda_chave')::uuid, (p->>'ambiente')::smallint, (p->>'serie')::int, (p->>'numero')::int,
          coalesce((p->>'tp_emis')::smallint, 1), p->>'status', p->>'protocolo', p->>'motivo', (p->>'total')::numeric, nullif(p->>'cpf', ''),
          (p->>'emitida_em')::timestamptz, (p->>'autorizada_em')::timestamptz, (p->>'cancelada_em')::timestamptz, p->>'xml',
          auth.uid(), _nome_pessoa(u, auth.uid()))
  on conflict (chave) do update set
    venda_id = coalesce(excluded.venda_id, notas_fiscais.venda_id),
    status = excluded.status,
    protocolo = coalesce(excluded.protocolo, notas_fiscais.protocolo),
    motivo = excluded.motivo,
    autorizada_em = coalesce(excluded.autorizada_em, notas_fiscais.autorizada_em),
    cancelada_em = coalesce(excluded.cancelada_em, notas_fiscais.cancelada_em),
    xml = coalesce(excluded.xml, notas_fiscais.xml);
  if p->>'status' = 'cancelada' and (atual.status is distinct from 'cancelada') then
    perform _registrar(u, v_loja, 'Cancelou nota fiscal', jsonb_build_object('numero', (p->>'numero')::int, 'total', (p->>'total')::numeric, 'motivo', p->>'motivo'));
  end if;
end $$;

create function public.registrar_inutilizacao(p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  v_loja uuid := _exigir_loja(u, (p->>'loja_id')::uuid);
begin
  insert into inutilizacoes (dono_id, loja_id, ambiente, serie, inicio, fim, protocolo, justificativa, quem)
  values (u, v_loja, (p->>'ambiente')::smallint, (p->>'serie')::int, (p->>'inicio')::int, (p->>'fim')::int, p->>'protocolo', p->>'justificativa',
          _nome_pessoa(u, auth.uid()));
  perform _registrar(u, v_loja, 'Inutilizou numeração de nota', jsonb_build_object('serie', (p->>'serie')::int, 'inicio', (p->>'inicio')::int, 'fim', (p->>'fim')::int));
end $$;

-- o maior número já usado (nota ou inutilização): o computador continua dali
create function public.ultimo_numero_nfce(p_loja_id uuid, p_serie int, p_ambiente int) returns int
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := _exigir_login();
begin
  perform _exigir_loja(u, p_loja_id);
  return greatest(
    coalesce((select max(numero) from notas_fiscais where loja_id = p_loja_id and serie = p_serie and ambiente = p_ambiente), 0),
    coalesce((select max(fim) from inutilizacoes where loja_id = p_loja_id and serie = p_serie and ambiente = p_ambiente), 0));
end $$;

revoke execute on function public.registrar_nfce(jsonb), public.registrar_inutilizacao(jsonb), public.ultimo_numero_nfce(uuid, int, int) from public, anon;
grant execute on function public.registrar_nfce(jsonb), public.registrar_inutilizacao(jsonb), public.ultimo_numero_nfce(uuid, int, int) to authenticated;

create view bi.notas_fiscais as
  select chave, loja_id, venda_id, ambiente, serie, numero, tp_emis, status, total, emitida_em, autorizada_em, cancelada_em, quem from public.notas_fiscais;
grant select on bi.notas_fiscais to bi_leitura;

commit;
