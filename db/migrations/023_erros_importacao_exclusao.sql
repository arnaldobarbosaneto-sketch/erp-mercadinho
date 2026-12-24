-- Migração 023: importação que não duplica produto, aviso de erros para o dono do sistema e exclusão de conta (LGPD).
-- Rode DEPOIS da 022. Pode rodar de novo sem problema.
begin;

-- ===== importar produtos: casa pelo código e, sem ele, pelo nome =====
create index if not exists produtos_nome_igual on public.produtos (user_id, lower(trim(nome)));

create or replace function public.importar_produtos__dono(p_loja_id uuid, p_linhas jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
  r record;
  v_id uuid;
  v_novo boolean;
  v_atual numeric;
  v_criados int := 0;
  v_atualizados int := 0;
begin
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then
    raise exception 'A planilha está vazia';
  end if;
  for r in
    select coalesce((e->>'linha')::int, n::int) as linha, nullif(trim(e->>'nome'), '') as nome,
           nullif(trim(e->>'codigo_barras'), '') as codigo, nullif(trim(e->>'categoria'), '') as categoria,
           upper(coalesce(nullif(trim(e->>'unidade'), ''), 'UN')) as unidade,
           round((e->>'preco_venda')::numeric, 2) as venda, round((e->>'preco_custo')::numeric, 2) as custo,
           (e->>'estoque')::numeric as estoque,
           _codigo_fiscal(e->>'ncm', 8, 'NCM', coalesce(e->>'linha', n::text)) as ncm,
           _codigo_fiscal(e->>'cest', 7, 'CEST', coalesce(e->>'linha', n::text)) as cest,
           _csosn(e->>'csosn', coalesce(e->>'linha', n::text)) as csosn
    from jsonb_array_elements(p_linhas) with ordinality as t(e, n)
  loop
    if r.nome is null then raise exception 'Linha %: falta o nome do produto', r.linha; end if;
    if r.venda is null or r.venda < 0 then raise exception 'Linha %: preço de venda inválido', r.linha; end if;
    if r.custo < 0 then raise exception 'Linha %: custo inválido', r.linha; end if;
    if r.unidade not in ('UN', 'KG') then raise exception 'Linha %: unidade deve ser UN ou KG', r.linha; end if;
    if r.estoque is not null and r.unidade = 'UN' and r.estoque <> trunc(r.estoque) then
      raise exception 'Linha %: estoque de produto por unidade não aceita fração', r.linha;
    end if;

    v_id := null;
    if r.codigo is not null then select id into v_id from produtos where user_id = v_uid and codigo_barras = r.codigo; end if;
    -- mesmo nome é o mesmo produto: importar duas vezes, ou a planilha e depois os XMLs, não duplica.
    -- Se os dois têm código e são diferentes, são produtos diferentes.
    if v_id is null then
      select id into v_id from produtos
       where user_id = v_uid and lower(trim(nome)) = lower(r.nome) and (r.codigo is null or codigo_barras is null)
       order by ativo desc, criado_em limit 1;
    end if;
    v_novo := v_id is null;
    if v_novo then
      insert into produtos (user_id, codigo_barras, nome, categoria, unidade, preco_venda, preco_custo, ncm, cest, csosn, cfop)
      values (v_uid, r.codigo, r.nome, r.categoria, r.unidade, r.venda, coalesce(r.custo, 0), r.ncm, r.cest,
              coalesce(r.csosn, '102'), case when r.csosn = '500' then '5405' else '5102' end)
      returning id into v_id;
      v_criados := v_criados + 1;
    else
      -- coluna fiscal em branco não apaga o que já estava cadastrado
      update produtos set nome = r.nome, codigo_barras = coalesce(r.codigo, codigo_barras), categoria = coalesce(r.categoria, categoria), unidade = r.unidade,
                          preco_venda = r.venda, preco_custo = coalesce(r.custo, preco_custo),
                          ncm = coalesce(r.ncm, ncm), cest = coalesce(r.cest, cest), csosn = coalesce(r.csosn, csosn),
                          cfop = case when r.csosn is null then cfop when r.csosn = '500' then '5405' else '5102' end
      where id = v_id;
      v_atualizados := v_atualizados + 1;
    end if;

    if r.estoque is not null then
      v_atual := coalesce((select quantidade from estoques where produto_id = v_id and loja_id = v_loja), 0);
      perform _mover_estoque(v_uid, v_id, v_loja, r.estoque - v_atual, case when v_novo then 'saldo_inicial' else 'ajuste' end,
                             null, null, null, 'Importado da planilha');
    end if;
  end loop;
  return jsonb_build_object('criados', v_criados, 'atualizados', v_atualizados);
end $$;

-- ===== erros que aconteceram nos aparelhos das lojas =====
create table if not exists public.erros_app (
  id bigint generated always as identity primary key,
  usuario_id uuid not null references auth.users on delete cascade,
  dono_id uuid not null references auth.users on delete cascade,
  dia date not null default (now() at time zone 'America/Fortaleza')::date,
  tela text not null,
  mensagem text not null,
  detalhe text,
  aparelho text,
  vezes int not null default 1,
  ultimo_em timestamptz not null default now(),
  resolvido boolean not null default false,
  unique (usuario_id, dia, tela, mensagem)
);
create index if not exists erros_app_ultimo on public.erros_app (ultimo_em desc);
alter table public.erros_app enable row level security; -- só pelas funções abaixo

create or replace function public.registrar_erro(p jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := auth.uid();
  d uuid := _dono();
  v_tela text := left(coalesce(nullif(p->>'tela', ''), '-'), 80);
  v_msg text := left(coalesce(nullif(p->>'mensagem', ''), 'erro sem mensagem'), 300);
  v_novo boolean;
  v_loja text;
  a uuid;
begin
  if u is null then raise exception 'Entre na sua conta'; end if;
  -- no máximo 30 erros diferentes por pessoa por dia
  if (select count(*) from erros_app where usuario_id = u and dia = (now() at time zone 'America/Fortaleza')::date) >= 30 then return; end if;
  insert into erros_app (usuario_id, dono_id, tela, mensagem, detalhe, aparelho)
  values (u, d, v_tela, v_msg, left(p->>'detalhe', 2000), left(p->>'aparelho', 300))
  on conflict (usuario_id, dia, tela, mensagem) do update set vezes = erros_app.vezes + 1, ultimo_em = now(), resolvido = false
  returning vezes = 1 into v_novo;
  if not v_novo then return; end if; -- avisa uma vez por erro por dia
  select nome into v_loja from lojas where user_id = d order by criado_em limit 1;
  for a in select user_id from plataforma_admins loop
    perform _notificar(a, a, 'na_hora', 'Erro em ' || coalesce(v_loja, 'uma loja'), v_tela || ': ' || left(v_msg, 140), '/plataforma');
  end loop;
end $$;

create or replace function public.plataforma_erros() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform _exigir_admin();
  delete from erros_app where ultimo_em < now() - interval '60 days';
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'loja', (select nome from lojas l where l.user_id = e.dono_id order by criado_em limit 1),
      'quem', u.email, 'tela', e.tela, 'mensagem', e.mensagem, 'detalhe', e.detalhe, 'aparelho', e.aparelho, 'vezes', e.vezes, 'ultimo_em', e.ultimo_em) order by e.ultimo_em desc)
    from (select * from erros_app where not resolvido order by ultimo_em desc limit 100) e join auth.users u on u.id = e.usuario_id), '[]');
end $$;

create or replace function public.plataforma_erro_resolvido(p_id bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform _exigir_admin();
  update erros_app set resolvido = true where id = p_id;
end $$;

-- ===== excluir conta (pedido do cliente, LGPD): apaga a conta, as lojas e tudo dentro. Não tem volta. =====
create or replace function public.plataforma_excluir_conta(p_dono uuid, p_email text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_equipe uuid[];
begin
  perform _exigir_admin();
  if exists (select 1 from plataforma_admins where user_id = p_dono) then raise exception 'A conta do dono do sistema não pode ser excluída por aqui'; end if;
  if not exists (select 1 from assinaturas where dono_id = p_dono) then raise exception 'Conta não encontrada'; end if;
  if lower(trim(coalesce(p_email, ''))) is distinct from (select lower(email) from auth.users where id = p_dono) then
    raise exception 'O e-mail digitado não é o desta conta';
  end if;
  select array_agg(usuario_id) into v_equipe from equipe where dono_id = p_dono;
  -- notas e inutilizações impedem apagar a loja por engano; mês fechado impede apagar contas pagas
  delete from notas_fiscais where dono_id = p_dono;
  delete from inutilizacoes where dono_id = p_dono;
  delete from financeiro_config where dono_id = p_dono;
  delete from auth.users where id = p_dono;
  -- logins dos funcionários que só existiam por causa desta loja
  delete from auth.users x where x.id = any(v_equipe)
    and not exists (select 1 from lojas where user_id = x.id) and not exists (select 1 from equipe where usuario_id = x.id)
    and not exists (select 1 from plataforma_admins where user_id = x.id);
end $$;

revoke execute on function public.registrar_erro(jsonb), public.plataforma_erros(), public.plataforma_erro_resolvido(bigint), public.plataforma_excluir_conta(uuid, text) from public, anon;
grant execute on function public.registrar_erro(jsonb), public.plataforma_erros(), public.plataforma_erro_resolvido(bigint), public.plataforma_excluir_conta(uuid, text) to authenticated;
revoke execute on function public.importar_produtos__dono(uuid, jsonb) from public, anon, authenticated;

commit;
