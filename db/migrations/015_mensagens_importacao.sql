-- ERP Mercadinho — migração 015: mensagens pelo WhatsApp e importação.
-- Modelos de mensagem, "Mensagens de hoje" (aniversário, cobrança, sumidos, produto que chegou, tarefas da equipe),
-- histórico do que foi enviado, público para lista de transmissão, oferta personalizada e novas importações
-- (fornecedores, contas, estoque, custos do fornecedor e vendas antigas).
-- Rode UMA vez no SQL Editor do Supabase (depois da 014).

begin;

alter table public.clientes
  add column nascimento date,
  add column aceita_mensagens boolean not null default true;

create table public.modelos_mensagem (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null default public._dono() references auth.users on delete cascade,
  tipo text not null check (tipo in ('aniversario', 'cobranca', 'sumido', 'chegou', 'promocao', 'agradecimento', 'recibo', 'equipe', 'livre')),
  nome text not null check (length(trim(nome)) > 0),
  texto text not null check (length(trim(texto)) > 0),
  criado_em timestamptz not null default now()
);
create table public.mensagens_enviadas (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null references auth.users on delete cascade,
  tipo text not null,
  cliente_id uuid references public.clientes on delete set null,
  usuario_id uuid references auth.users on delete set null,     -- mensagem para alguém da equipe
  referencia text,                                              -- ex.: id do aviso, do produto, da tarefa
  texto text not null,
  enviado_por text not null,
  enviado_em timestamptz not null default now()
);
create index on public.mensagens_enviadas (dono_id, enviado_em desc);

alter table public.modelos_mensagem enable row level security;
create policy ve on public.modelos_mensagem for select to authenticated using (dono_id = (select public._dono()));
create policy dono on public.modelos_mensagem for all to authenticated
  using (dono_id = (select public._dono()) and (select public._papel()) = 'dono')
  with check (dono_id = (select public._dono()) and (select public._papel()) = 'dono');
grant select, insert, update, delete on public.modelos_mensagem to authenticated;
alter table public.mensagens_enviadas enable row level security;
create policy ve on public.mensagens_enviadas for select to authenticated using (dono_id = (select public._dono()));
grant select on public.mensagens_enviadas to authenticated;

-- ============ MENSAGENS DE HOJE ============
-- sugestões do dia; "enviada" diz se já mandou (para não repetir)
create function public.mensagens_hoje() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  hoje date := (now() at time zone 'America/Fortaleza')::date;
  dono boolean := _papel() = 'dono';
  loja text := (select nome from lojas where user_id = u and ativo order by criado_em limit 1);
begin
  return (select coalesce(jsonb_agg(x order by x.ordem, x.nome), '[]'::jsonb) from (
    -- aniversário de cliente
    select 1 as ordem, 'aniversario' as tipo, c.id as cliente_id, null::uuid as usuario_id, c.nome, c.telefone, null as referencia,
           jsonb_build_object('loja', loja) as dados,
           exists (select 1 from mensagens_enviadas m where m.dono_id = u and m.tipo = 'aniversario' and m.cliente_id = c.id and m.enviado_em > now() - interval '300 days') as enviada
      from clientes c where c.user_id = u and c.ativo and c.aceita_mensagens and c.telefone is not null
       and extract(month from c.nascimento) = extract(month from hoje) and extract(day from c.nascimento) = extract(day from hoje)
    union all
    -- fiado parado há mais de 30 dias (no máximo uma cobrança por semana)
    select 2, 'cobranca', s.cliente_id, null, s.nome, s.telefone, null, jsonb_build_object('valor', s.saldo, 'loja', loja),
           exists (select 1 from mensagens_enviadas m where m.dono_id = u and m.tipo = 'cobranca' and m.cliente_id = s.cliente_id and m.enviado_em > now() - interval '7 days')
      from vw_fiado_saldos s join clientes c on c.id = s.cliente_id
     where dono and c.user_id = u and s.saldo > 0 and s.telefone is not null and c.aceita_mensagens
       and coalesce(s.ultimo_pagamento, s.ultima_compra) < now() - interval '30 days'
    union all
    -- cliente frequente que sumiu (uma vez por mês)
    select 3, 'sumido', c.id, null, c.nome, c.telefone, null, jsonb_build_object('dias', (x->>'sumido')::int, 'loja', loja),
           exists (select 1 from mensagens_enviadas m where m.dono_id = u and m.tipo = 'sumido' and m.cliente_id = c.id and m.enviado_em > now() - interval '30 days')
      from jsonb_array_elements(case when dono then analise('clientes_risco')->'linhas' else '[]' end) x
      join clientes c on c.user_id = u and c.nome = x->>'nome'
     where c.telefone is not null and c.aceita_mensagens
    union all
    -- produto que o cliente pediu chegou
    select 4, 'chegou', c.id, null, c.nome, c.telefone, a.id::text, jsonb_build_object('produto', p.nome, 'preco', p.preco_venda, 'loja', loja), false
      from avisos a join clientes c on c.id = a.cliente_id join produtos p on p.id = a.produto_id
     where a.user_id = u and a.avisado_em is null and c.telefone is not null
       and (select coalesce(sum(quantidade), 0) from estoques e where e.produto_id = p.id) > 0
    union all
    -- tarefas de hoje para a equipe (o dono manda)
    select 5, 'equipe', null, e.usuario_id, e.nome, e.telefone, null,
           jsonb_build_object('tarefas', (select string_agg(t.titulo, '; ' order by t.prazo nulls last) from tarefas t
                                          where t.dono_id = u and t.feita_em is null and coalesce(t.prazo, hoje) <= hoje
                                            and (t.responsavel_id is null or t.responsavel_id = e.usuario_id)), 'loja', loja),
           exists (select 1 from mensagens_enviadas m where m.dono_id = u and m.tipo = 'equipe' and m.usuario_id = e.usuario_id
                     and (m.enviado_em at time zone 'America/Fortaleza')::date = hoje)
      from equipe e where dono and e.dono_id = u and e.ativo and e.telefone is not null
       and exists (select 1 from tarefas t where t.dono_id = u and t.feita_em is null and coalesce(t.prazo, hoje) <= hoje and (t.responsavel_id is null or t.responsavel_id = e.usuario_id))
    union all
    -- aniversário de quem trabalha na loja
    select 6, 'aniversario', null, e.usuario_id, e.nome, e.telefone, 'equipe', jsonb_build_object('loja', loja),
           exists (select 1 from mensagens_enviadas m where m.dono_id = u and m.tipo = 'aniversario' and m.usuario_id = e.usuario_id and m.enviado_em > now() - interval '300 days')
      from equipe e where dono and e.dono_id = u and e.ativo and e.telefone is not null
       and extract(month from e.nascimento) = extract(month from hoje) and extract(day from e.nascimento) = extract(day from hoje)
  ) x);
end $$;

create function public.registrar_envio(p_tipo text, p_texto text, p_cliente_id uuid default null, p_usuario_id uuid default null, p_referencia text default null) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  v_id uuid;
begin
  if nullif(trim(p_texto), '') is null then raise exception 'Mensagem vazia'; end if;
  if p_cliente_id is not null and not exists (select 1 from clientes where id = p_cliente_id and user_id = u) then raise exception 'Cliente não encontrado'; end if;
  if p_usuario_id is not null and not exists (select 1 from equipe where usuario_id = p_usuario_id and dono_id = u) then raise exception 'Pessoa não encontrada'; end if;
  insert into mensagens_enviadas (dono_id, tipo, cliente_id, usuario_id, referencia, texto, enviado_por)
  values (u, p_tipo, p_cliente_id, p_usuario_id, p_referencia, p_texto, _nome_pessoa(u, auth.uid()))
  returning id into v_id;
  -- aviso de "chegou" atendido
  if p_tipo = 'chegou' and p_referencia is not null then
    update avisos set avisado_em = now() where id = p_referencia::uuid and user_id = u and avisado_em is null;
  end if;
  return v_id;
end $$;

-- clientes para uma lista de transmissão, pelos filtros escolhidos
create function public.publico_alvo(p_filtro jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  hoje date := (now() at time zone 'America/Fortaleza')::date;
begin
  perform _exigir_dono();
  return (select coalesce(jsonb_agg(x order by x.gasto desc nulls last, x.nome), '[]'::jsonb) from (
    select c.id, c.nome, c.telefone, s.gasto, s.ultima, f.saldo
    from clientes c
    left join (select cliente_id, sum(total) as gasto, max((criado_em at time zone 'America/Fortaleza')::date) as ultima
               from vendas where user_id = u and cancelada_em is null and criado_em > now() - interval '90 days' and cliente_id is not null group by cliente_id) s on s.cliente_id = c.id
    left join vw_fiado_saldos f on f.cliente_id = c.id
    where c.user_id = u and c.ativo and c.aceita_mensagens and c.telefone is not null
      and (p_filtro->>'gastou_min' is null or coalesce(s.gasto, 0) >= (p_filtro->>'gastou_min')::numeric)
      and (p_filtro->>'sem_comprar_dias' is null or coalesce(hoje - s.ultima, 9999) >= (p_filtro->>'sem_comprar_dias')::int)
      and (coalesce((p_filtro->>'com_fiado')::boolean, false) = false or f.saldo > 0)
      and (coalesce((p_filtro->>'aniversario_mes')::boolean, false) = false or extract(month from c.nascimento) = extract(month from hoje))
      and (p_filtro->>'categoria' is null or exists (
            select 1 from vendas v join venda_itens i on i.venda_id = v.id join produtos p on p.id = i.produto_id
            where v.cliente_id = c.id and v.cancelada_em is null and v.criado_em > now() - interval '90 days' and p.categoria = p_filtro->>'categoria'))
    limit 1000) x);
end $$;

-- o que o cliente costuma levar e está em promoção agora (ou, se nada, o que ele mais leva)
create function public.oferta_personalizada(p_cliente_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  hoje date := (now() at time zone 'America/Fortaleza')::date;
begin
  if not exists (select 1 from clientes where id = p_cliente_id and user_id = u) then raise exception 'Cliente não encontrado'; end if;
  return (select coalesce(jsonb_agg(x order by x.promocao desc, x.vezes desc), '[]'::jsonb) from (
    select p.nome, p.preco_venda, pr.preco as preco_promocao, pr.id is not null as promocao, count(*) as vezes
    from vendas v join venda_itens i on i.venda_id = v.id join produtos p on p.id = i.produto_id
    left join promocoes pr on pr.produto_id = p.id and pr.ativo and pr.tipo = 'preco' and hoje between pr.inicio and coalesce(pr.fim, hoje)
    where v.user_id = u and v.cliente_id = p_cliente_id and v.cancelada_em is null and v.criado_em > now() - interval '180 days' and p.ativo
    group by p.id, p.nome, p.preco_venda, pr.preco, pr.id
    order by pr.id is not null desc, count(*) desc limit 5) x);
end $$;

-- ============ IMPORTAÇÃO ============
create function public._linhas(p_linhas jsonb) returns setof jsonb
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then raise exception 'A planilha está vazia'; end if;
  if jsonb_array_length(p_linhas) > 5000 then raise exception 'Mande no máximo 5.000 linhas por vez'; end if;
  return query select e || jsonb_build_object('linha', coalesce((e->>'linha')::int, n::int)) from jsonb_array_elements(p_linhas) with ordinality t(e, n);
end $$;

-- datas em 31/12/2026, 31/12/26 ou 2026-12-31
create function public._data_br(p_txt text, p_linha int) returns date
language plpgsql immutable set search_path = public, pg_temp as $$
declare t text := trim(p_txt);
begin
  if t is null or t = '' then return null; end if;
  if t ~ '^\d{4}-\d{2}-\d{2}' then return left(t, 10)::date; end if;
  if t ~ '^\d{1,2}/\d{1,2}/\d{4}$' then return to_date(t, 'DD/MM/YYYY'); end if;
  if t ~ '^\d{1,2}/\d{1,2}/\d{2}$' then return to_date(t, 'DD/MM/YY'); end if;
  raise exception 'Linha %: data "%" não reconhecida (use 31/12/2026)', p_linha, t;
exception when datetime_field_overflow or invalid_datetime_format then
  raise exception 'Linha %: data "%" inválida', p_linha, t;
end $$;

create function public.importar_fornecedores(p_linhas jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  e jsonb;
  v_id uuid;
  c int := 0;
  a int := 0;
begin
  perform _exigir_dono();
  for e in select * from _linhas(p_linhas) loop
    if nullif(trim(e->>'nome'), '') is null then raise exception 'Linha %: falta o nome do fornecedor', e->>'linha'; end if;
    select id into v_id from fornecedores where user_id = u and (lower(trim(nome)) = lower(trim(e->>'nome'))
      or (nullif(regexp_replace(e->>'documento', '\D', '', 'g'), '') is not null and regexp_replace(documento, '\D', '', 'g') = regexp_replace(e->>'documento', '\D', '', 'g'))) limit 1;
    if v_id is null then
      insert into fornecedores (user_id, nome, documento, telefone, contato) values (u, trim(e->>'nome'), nullif(trim(e->>'documento'), ''), nullif(trim(e->>'telefone'), ''), nullif(trim(e->>'contato'), ''));
      c := c + 1;
    else
      update fornecedores set documento = coalesce(nullif(trim(e->>'documento'), ''), documento), telefone = coalesce(nullif(trim(e->>'telefone'), ''), telefone),
                              contato = coalesce(nullif(trim(e->>'contato'), ''), contato) where id = v_id;
      a := a + 1;
    end if;
  end loop;
  return jsonb_build_object('criados', c, 'atualizados', a);
end $$;

create function public.importar_contas(p_loja_id uuid, p_linhas jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  v_loja uuid := _exigir_loja(u, p_loja_id);
  e jsonb;
  v_tipo text;
  v_venc date;
  v_pago date;
  c int := 0;
begin
  perform _exigir_dono();
  for e in select * from _linhas(p_linhas) loop
    v_tipo := case lower(left(trim(coalesce(e->>'tipo', 'pagar')), 1)) when 'r' then 'receber' when 'e' then 'receber' else 'pagar' end;
    if nullif(trim(e->>'descricao'), '') is null then raise exception 'Linha %: falta a descrição', e->>'linha'; end if;
    if coalesce((e->>'valor')::numeric, 0) <= 0 then raise exception 'Linha %: valor inválido', e->>'linha'; end if;
    v_venc := _data_br(e->>'vencimento', (e->>'linha')::int);
    if v_venc is null then raise exception 'Linha %: falta o vencimento', e->>'linha'; end if;
    v_pago := _data_br(e->>'pago_em', (e->>'linha')::int);
    insert into contas (user_id, loja_id, tipo, descricao, categoria, valor, vencimento, pago_em, valor_pago, forma_pagamento, fornecedor_id, observacao)
    values (u, v_loja, v_tipo, trim(e->>'descricao'), coalesce(nullif(trim(e->>'categoria'), ''), 'Outras'), round((e->>'valor')::numeric, 2), v_venc,
            v_pago, case when v_pago is not null then round((e->>'valor')::numeric, 2) end, case when v_pago is not null then 'transferencia' end,
            (select id from fornecedores where user_id = u and lower(trim(nome)) = lower(trim(e->>'fornecedor')) limit 1), 'Importada da planilha');
    c := c + 1;
  end loop;
  return jsonb_build_object('criados', c, 'atualizados', 0);
end $$;

-- produto pelo código de barras ou pelo nome
create function public._produto_da_linha(p_dono uuid, e jsonb) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if nullif(trim(e->>'codigo_barras'), '') is not null then
    select id into v_id from produtos where user_id = p_dono and codigo_barras = trim(e->>'codigo_barras') limit 1;
  end if;
  if v_id is null and nullif(trim(e->>'nome'), '') is not null then
    select id into v_id from produtos where user_id = p_dono and lower(trim(nome)) = lower(trim(e->>'nome')) limit 1;
  end if;
  if v_id is null then raise exception 'Linha %: produto não encontrado (%)', e->>'linha', coalesce(e->>'codigo_barras', e->>'nome', 'sem código e sem nome'); end if;
  return v_id;
end $$;

create function public.importar_estoque(p_loja_id uuid, p_linhas jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  v_loja uuid := _exigir_loja(u, p_loja_id);
  e jsonb;
  a int := 0;
begin
  perform _exigir_dono();
  for e in select * from _linhas(p_linhas) loop
    if e->>'estoque' is null then raise exception 'Linha %: falta a quantidade', e->>'linha'; end if;
    perform ajustar_estoque(v_loja, _produto_da_linha(u, e), (e->>'estoque')::numeric, 'Importado da planilha');
    a := a + 1;
  end loop;
  return jsonb_build_object('criados', 0, 'atualizados', a);
end $$;

-- tabela de preços do fornecedor: atualiza o custo (e o preço de venda, se vier)
create function public.importar_custos(p_linhas jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  e jsonb;
  a int := 0;
begin
  perform _exigir_dono();
  for e in select * from _linhas(p_linhas) loop
    if coalesce((e->>'preco_custo')::numeric, -1) < 0 then raise exception 'Linha %: falta o custo', e->>'linha'; end if;
    update produtos set preco_custo = round((e->>'preco_custo')::numeric, 2),
                        preco_venda = coalesce(round((e->>'preco_venda')::numeric, 2), preco_venda)
    where id = _produto_da_linha(u, e);
    a := a + 1;
  end loop;
  return jsonb_build_object('criados', 0, 'atualizados', a);
end $$;

-- vendas de antes do sistema (do Viggo ou de outro): total por dia
create function public.importar_vendas_antigas(p_loja_id uuid, p_linhas jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  v_loja uuid := _exigir_loja(u, p_loja_id);
  e jsonb;
  v_dia date;
  c int := 0;
begin
  perform _exigir_dono();
  for e in select * from _linhas(p_linhas) loop
    v_dia := _data_br(e->>'dia', (e->>'linha')::int);
    if v_dia is null then raise exception 'Linha %: falta a data', e->>'linha'; end if;
    if v_dia >= (now() at time zone 'America/Fortaleza')::date then raise exception 'Linha %: só dias que já passaram', e->>'linha'; end if;
    if coalesce((e->>'total')::numeric, -1) < 0 then raise exception 'Linha %: total inválido', e->>'linha'; end if;
    -- várias linhas do mesmo dia (uma por venda) somam
    insert into vendas_historico (dono_id, loja_id, dia, total, vendas)
    values (u, v_loja, v_dia, round((e->>'total')::numeric, 2), coalesce((e->>'vendas')::int, 1))
    on conflict (loja_id, dia) do update set total = vendas_historico.total + excluded.total, vendas = vendas_historico.vendas + excluded.vendas;
    c := c + 1;
  end loop;
  return jsonb_build_object('criados', c, 'atualizados', 0);
end $$;

-- ============ PERMISSÕES ============
revoke execute on function public._linhas(jsonb), public._data_br(text, int), public._produto_da_linha(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.mensagens_hoje(), public.registrar_envio(text, text, uuid, uuid, text), public.publico_alvo(jsonb), public.oferta_personalizada(uuid),
  public.importar_fornecedores(jsonb), public.importar_contas(uuid, jsonb), public.importar_estoque(uuid, jsonb), public.importar_custos(jsonb),
  public.importar_vendas_antigas(uuid, jsonb) from public, anon;
grant execute on function public.mensagens_hoje(), public.registrar_envio(text, text, uuid, uuid, text), public.publico_alvo(jsonb), public.oferta_personalizada(uuid),
  public.importar_fornecedores(jsonb), public.importar_contas(uuid, jsonb), public.importar_estoque(uuid, jsonb), public.importar_custos(jsonb),
  public.importar_vendas_antigas(uuid, jsonb) to authenticated;

create view bi.mensagens_enviadas as select tipo, cliente_id, usuario_id, enviado_por, enviado_em from public.mensagens_enviadas;
grant select on bi.mensagens_enviadas to bi_leitura;

commit;
