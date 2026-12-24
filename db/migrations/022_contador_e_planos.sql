-- Migração 022: área do contador (CNPJ + senha baixa os XMLs do mês) e planos por loja (só PDV / PDV com nota fiscal).
-- Rode DEPOIS da 021. Pode rodar de novo sem problema.
begin;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ===== XMLs que faltavam no banco =====
-- cancelamento: o programa do Windows já mandava (evento_xml); agora fica guardado
alter table public.notas_fiscais add column if not exists evento_xml text;
-- inutilização: o programa do Windows manda a partir da versão 1.2.6
alter table public.inutilizacoes add column if not exists xml text;

create or replace function public.registrar_nfce(p jsonb) returns void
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
                             total, cpf, emitida_em, autorizada_em, cancelada_em, xml, evento_xml, emitida_por, quem)
  values (p->>'chave', u, v_loja, v_venda, (p->>'venda_chave')::uuid, (p->>'ambiente')::smallint, (p->>'serie')::int, (p->>'numero')::int,
          coalesce((p->>'tp_emis')::smallint, 1), p->>'status', p->>'protocolo', p->>'motivo', (p->>'total')::numeric, nullif(p->>'cpf', ''),
          (p->>'emitida_em')::timestamptz, (p->>'autorizada_em')::timestamptz, (p->>'cancelada_em')::timestamptz, p->>'xml', p->>'evento_xml',
          auth.uid(), _nome_pessoa(u, auth.uid()))
  on conflict (chave) do update set
    venda_id = coalesce(excluded.venda_id, notas_fiscais.venda_id),
    status = excluded.status,
    protocolo = coalesce(excluded.protocolo, notas_fiscais.protocolo),
    motivo = excluded.motivo,
    autorizada_em = coalesce(excluded.autorizada_em, notas_fiscais.autorizada_em),
    cancelada_em = coalesce(excluded.cancelada_em, notas_fiscais.cancelada_em),
    xml = coalesce(excluded.xml, notas_fiscais.xml),
    evento_xml = coalesce(excluded.evento_xml, notas_fiscais.evento_xml);
  if p->>'status' = 'cancelada' and (atual.status is distinct from 'cancelada') then
    perform _registrar(u, v_loja, 'Cancelou nota fiscal', jsonb_build_object('numero', (p->>'numero')::int, 'total', (p->>'total')::numeric, 'motivo', p->>'motivo'));
  end if;
end $$;

create or replace function public.registrar_inutilizacao(p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  v_loja uuid := _exigir_loja(u, (p->>'loja_id')::uuid);
begin
  insert into inutilizacoes (dono_id, loja_id, ambiente, serie, inicio, fim, protocolo, justificativa, xml, quem)
  values (u, v_loja, (p->>'ambiente')::smallint, (p->>'serie')::int, (p->>'inicio')::int, (p->>'fim')::int, p->>'protocolo', p->>'justificativa',
          p->>'xml', _nome_pessoa(u, auth.uid()));
  perform _registrar(u, v_loja, 'Inutilizou numeração de nota', jsonb_build_object('serie', (p->>'serie')::int, 'inicio', (p->>'inicio')::int, 'fim', (p->>'fim')::int));
end $$;

-- ===== área do contador =====
-- uma senha por loja; o banco guarda só o código cifrado (bcrypt), nunca a senha
create table if not exists public.acesso_contador (
  loja_id uuid primary key references public.lojas on delete cascade,
  dono_id uuid not null references auth.users on delete cascade,
  senha_hash text not null,
  criado_em timestamptz not null default now(),
  ultimo_uso timestamptz
);
alter table public.acesso_contador enable row level security; -- só pelas funções abaixo

-- tentativas na página do contador (limita quem tenta adivinhar a senha)
create table if not exists public.contador_tentativas (
  id bigserial primary key,
  cnpj text not null,
  ok boolean not null,
  quando timestamptz not null default now()
);
create index if not exists contador_tentativas_cnpj on public.contador_tentativas (cnpj, quando desc);
alter table public.contador_tentativas enable row level security;

-- o dono gera (ou troca) a senha; ela aparece uma vez só
create or replace function public.contador_senha_nova(p_loja_id uuid) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  v_senha text;
begin
  perform _exigir_dono();
  perform _exigir_loja(u, p_loja_id);
  if (select cnpj from lojas where id = p_loja_id) is null then
    raise exception 'Cadastre o CNPJ da loja no programa do Windows (Ajustes → Nota fiscal) antes de criar o acesso do contador';
  end if;
  -- 12 letras/números sem os que se confundem (0/O, 1/I): 32 símbolos, sorteio sem viés
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + get_byte(b, i) % 32, 1), '' order by i)
    into v_senha from extensions.gen_random_bytes(12) b, generate_series(0, 11) i;
  insert into acesso_contador (loja_id, dono_id, senha_hash) values (p_loja_id, u, extensions.crypt(v_senha, extensions.gen_salt('bf', 8)))
  on conflict (loja_id) do update set senha_hash = excluded.senha_hash, criado_em = now(), ultimo_uso = null;
  perform _registrar(u, p_loja_id, 'Criou a senha do contador', '{}');
  return substr(v_senha, 1, 4) || '-' || substr(v_senha, 5, 4) || '-' || substr(v_senha, 9, 4);
end $$;

create or replace function public.contador_desligar(p_loja_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := _exigir_login();
begin
  perform _exigir_dono();
  perform _exigir_loja(u, p_loja_id);
  delete from acesso_contador where loja_id = p_loja_id;
  perform _registrar(u, p_loja_id, 'Desligou o acesso do contador', '{}');
end $$;

create or replace function public.contador_situacao(p_loja_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare u uuid := _exigir_login();
begin
  perform _exigir_dono();
  perform _exigir_loja(u, p_loja_id);
  return (select jsonb_build_object('cnpj', l.cnpj, 'ligado', a.loja_id is not null, 'criado_em', a.criado_em, 'ultimo_uso', a.ultimo_uso)
          from lojas l left join acesso_contador a on a.loja_id = l.id where l.id = p_loja_id);
end $$;

-- a página do contador (sem login): CNPJ + senha + mês. Devolve em páginas de 200 notas (p_depois = última chave recebida).
-- Erro de senha não levanta exceção: assim a tentativa errada fica registrada.
create or replace function public.contador_xmls(p_cnpj text, p_senha text, p_mes text, p_depois text default '') returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_cnpj text := regexp_replace(coalesce(p_cnpj, ''), '\D', '', 'g');
  v_senha text := upper(regexp_replace(coalesce(p_senha, ''), '[^A-Za-z0-9]', '', 'g'));
  v_loja lojas;
  v_ini timestamptz;
  v_fim timestamptz;
  v_notas jsonb;
begin
  if v_cnpj !~ '^\d{14}$' then return jsonb_build_object('erro', 'Digite os 14 números do CNPJ'); end if;
  if coalesce(p_mes, '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then return jsonb_build_object('erro', 'Escolha o mês'); end if;
  if (select count(*) from contador_tentativas where cnpj = v_cnpj and not ok and quando > now() - interval '15 minutes') >= 5
     or (select count(*) from contador_tentativas where not ok and quando > now() - interval '1 hour') >= 300 then
    return jsonb_build_object('erro', 'Muitas tentativas erradas. Espere 15 minutos e tente de novo.');
  end if;
  select l.* into v_loja from lojas l join acesso_contador a on a.loja_id = l.id
   where l.cnpj = v_cnpj and a.senha_hash = extensions.crypt(v_senha, a.senha_hash) limit 1;
  if not found then
    insert into contador_tentativas (cnpj, ok) values (v_cnpj, false);
    return jsonb_build_object('erro', 'CNPJ ou senha não conferem. Peça a senha à loja.');
  end if;
  if coalesce(p_depois, '') = '' then
    insert into contador_tentativas (cnpj, ok) values (v_cnpj, true);
    update acesso_contador set ultimo_uso = now() where loja_id = v_loja.id;
  end if;
  v_ini := (p_mes || '-01T00:00:00-03:00')::timestamptz;
  v_fim := v_ini + interval '1 month';
  -- só produção e só o que a SEFAZ respondeu (nota de teste e rejeitada não vão para a contabilidade)
  select coalesce(jsonb_agg(to_jsonb(n) order by n.chave), '[]') into v_notas from (
    select chave, serie, numero, status, total, emitida_em, cancelada_em, protocolo, xml, evento_xml
      from notas_fiscais
     where loja_id = v_loja.id and ambiente = 1 and status in ('autorizada', 'cancelada', 'denegada')
       and emitida_em >= v_ini and emitida_em < v_fim and chave > coalesce(p_depois, '')
     order by chave limit 201) n;
  return jsonb_build_object(
    'loja', v_loja.nome, 'cnpj', v_cnpj, 'mes', p_mes,
    'notas', (select coalesce(jsonb_agg(x order by x->>'chave'), '[]') from (select jsonb_array_elements(v_notas) x limit 200) t),
    'mais', jsonb_array_length(v_notas) > 200,
    'esperando', case when coalesce(p_depois, '') = '' then (select count(*) from notas_fiscais where loja_id = v_loja.id and ambiente = 1
                      and status = 'contingencia' and emitida_em >= v_ini and emitida_em < v_fim) end,
    'inutilizacoes', case when coalesce(p_depois, '') = '' then (select coalesce(jsonb_agg(jsonb_build_object(
                      'serie', serie, 'inicio', inicio, 'fim', fim, 'protocolo', protocolo, 'justificativa', justificativa, 'criado_em', criado_em, 'xml', xml) order by criado_em), '[]')
                      from inutilizacoes where loja_id = v_loja.id and ambiente = 1 and criado_em >= v_ini and criado_em < v_fim) end);
end $$;

revoke execute on function public.contador_senha_nova(uuid), public.contador_desligar(uuid), public.contador_situacao(uuid) from public, anon;
grant execute on function public.contador_senha_nova(uuid), public.contador_desligar(uuid), public.contador_situacao(uuid) to authenticated;
revoke execute on function public.contador_xmls(text, text, text, text) from public;
grant execute on function public.contador_xmls(text, text, text, text) to anon, authenticated;

-- ===== planos por loja: só PDV e PDV com nota fiscal =====
alter table public.planos add column if not exists nfce boolean not null default false;
insert into public.planos (nome, preco, max_lojas, ordem, nfce)
select v.* from (values ('PDV', 35.00::numeric, null::int, 1, false), ('PDV + Nota fiscal', 80.00::numeric, null::int, 2, true)) v(nome, preco, max_lojas, ordem, nfce)
where not exists (select 1 from public.planos p where p.nome = v.nome);
-- os planos antigos (Essencial, Rede...) saem da vitrine; quem estava neles passa para o com nota (era o que tinham)
update public.planos set ativo = false where nome not in ('PDV', 'PDV + Nota fiscal') and ativo;
update public.planos set max_lojas = null where max_lojas is not null; -- o preço é por loja: não há limite de lojas
update public.assinaturas set plano_id = (select id from public.planos where nome = 'PDV + Nota fiscal')
 where plano_id is null or plano_id not in (select id from public.planos where ativo);

-- quantas lojas pagam (pelo menos 1)
create or replace function public._lojas_cobradas(p_dono uuid) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select greatest(1, (select count(*)::int from lojas where user_id = p_dono and ativo))
$$;

-- nota fiscal: plano com nota, ou teste grátis/cortesia (no teste vale tudo)
create or replace function public._tem_nfce(a assinaturas) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select a.status in ('teste', 'cortesia') or coalesce((select nfce from planos where id = a.plano_id), false)
$$;

create or replace function public.minha_assinatura() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  d uuid := _dono();
  a assinaturas := _assinatura(d);
  p planos;
  c plataforma_config;
  n int := _lojas_cobradas(d);
begin
  select * into p from planos where id = a.plano_id;
  select * into c from plataforma_config;
  return jsonb_build_object(
    'status', a.status, 'situacao', _situacao(a), 'vence_em', a.vence_em,
    'dias', a.vence_em - current_date, 'aviso_em', a.vence_em - c.dias_aviso, 'bloqueio_em', a.vence_em + c.dias_carencia,
    'plano', p.nome, 'preco', p.preco, 'max_lojas', p.max_lojas, 'plano_id', p.id,
    'lojas', n, 'mensal', p.preco * n, 'nfce', _tem_nfce(a),
    'pix_chave', c.pix_chave, 'pix_nome', c.pix_nome, 'pix_cidade', c.pix_cidade,
    'admin', _admin(),
    'informado', exists (select 1 from mensalidades where dono_id = d and status = 'informado'),
    'pagamentos', coalesce((select jsonb_agg(jsonb_build_object('valor', valor, 'meses', meses, 'status', status, 'informado_em', informado_em, 'confirmado_em', confirmado_em) order by informado_em desc)
                            from (select * from mensalidades where dono_id = d order by informado_em desc limit 12) m), '[]'));
end $$;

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
  insert into mensalidades (dono_id, valor, meses) values (u, v_preco * _lojas_cobradas(u) * p_meses, p_meses);
end $$;

create or replace function public.plataforma_contas() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform _exigir_admin();
  perform _assinatura(x.user_id) from (select distinct user_id from lojas) x;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'dono_id', a.dono_id, 'email', u.email, 'nome', u.raw_user_meta_data->>'nome', 'whatsapp', u.raw_user_meta_data->>'whatsapp',
      'segmento', u.raw_user_meta_data->'aparencia'->>'segmento', 'criada_em', u.created_at,
      'lojas', (select jsonb_agg(l.nome order by l.criado_em) from lojas l where l.user_id = a.dono_id),
      'vendas_30d', (select count(*) from vendas v where v.user_id = a.dono_id and v.criado_em > now() - interval '30 days'),
      'ultima_venda', (select max(v.criado_em) from vendas v where v.user_id = a.dono_id),
      'status', a.status, 'situacao', _situacao(a), 'vence_em', a.vence_em, 'obs', a.obs,
      'plano_id', a.plano_id, 'plano', p.nome, 'preco', p.preco, 'mensal', p.preco * _lojas_cobradas(a.dono_id),
      'informado', (select jsonb_build_object('id', m.id, 'valor', m.valor, 'meses', m.meses, 'em', m.informado_em)
                    from mensalidades m where m.dono_id = a.dono_id and m.status = 'informado' order by m.id desc limit 1)
    ) order by (exists (select 1 from mensalidades m where m.dono_id = a.dono_id and m.status = 'informado')) desc, a.vence_em)
    from assinaturas a join auth.users u on u.id = a.dono_id left join planos p on p.id = a.plano_id), '[]');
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
      update planos set nome = pl->>'nome', preco = (pl->>'preco')::numeric, nfce = coalesce((pl->>'nfce')::boolean, nfce),
                        ativo = coalesce((pl->>'ativo')::boolean, true), ordem = coalesce((pl->>'ordem')::int, ordem)
      where id = (pl->>'id')::int;
    else
      insert into planos (nome, preco, nfce, ordem) values (pl->>'nome', (pl->>'preco')::numeric, coalesce((pl->>'nfce')::boolean, false), coalesce((pl->>'ordem')::int, 9));
    end if;
  end loop;
end $$;

-- o site mostra se o plano tem nota fiscal
create or replace function public.site_publico() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'whatsapp', c.whatsapp, 'dias_teste', c.dias_teste,
    'planos', coalesce((select jsonb_agg(jsonb_build_object('nome', p.nome, 'preco', p.preco, 'max_lojas', p.max_lojas, 'nfce', p.nfce) order by p.ordem, p.id)
                        from planos p where p.ativo and p.preco > 0), '[]'))
  from plataforma_config c
$$;

revoke execute on function public._lojas_cobradas(uuid), public._tem_nfce(assinaturas) from public, anon, authenticated;

commit;
