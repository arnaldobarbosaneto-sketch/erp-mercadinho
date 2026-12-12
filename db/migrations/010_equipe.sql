-- ERP Mercadinho — migração 010: equipe (Dono e Caixa), permissões, caixa por pessoa e registro de quem fez o quê.
-- Rode UMA vez no SQL Editor do Supabase (depois da 009).
--
-- Como funciona: cada funcionário tem o próprio login. public._dono() diz de qual dono ele trabalha,
-- e todas as regras de acesso e funções passam a usar o dono no lugar de "quem está logado".

begin;

-- ============ EQUIPE ============
create table public.equipe (
  usuario_id uuid primary key references auth.users on delete cascade,
  dono_id uuid not null references auth.users on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  papel text not null default 'caixa' check (papel in ('caixa')),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  check (usuario_id <> dono_id)
);
create table public.convites (
  codigo text primary key,
  dono_id uuid not null references auth.users on delete cascade,
  nome text not null,
  criado_em timestamptz not null default now(),
  usado_em timestamptz,
  usado_por uuid references auth.users on delete set null
);

-- de quem são os dados que a pessoa logada enxerga (ela mesma, se não for funcionária ativa)
create function public._dono() returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select dono_id from equipe where usuario_id = auth.uid() and ativo), auth.uid())
$$;
create function public._papel() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select case when exists (select 1 from equipe where usuario_id = auth.uid() and ativo) then 'caixa' else 'dono' end
$$;
create function public._exigir_dono() returns void
language plpgsql stable set search_path = public, pg_temp as $$
begin
  if _papel() <> 'dono' then raise exception 'Só o dono pode fazer isso' using errcode = '42501'; end if;
end $$;

-- todas as funções do sistema passam a trabalhar com os dados do dono
create or replace function public._exigir_login() returns uuid
language plpgsql stable set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then
    raise exception 'Faça login para continuar' using errcode = '42501';
  end if;
  return _dono();
end $$;

-- ============ REGRAS DE ACESSO: auth.uid() → dono ============
do $$
declare
  p record;
  usar text;
  conferir text;
begin
  for p in select * from pg_policies where schemaname = 'public' loop
    usar := replace(p.qual, 'auth.uid()', '( SELECT public._dono())');
    conferir := replace(p.with_check, 'auth.uid()', '( SELECT public._dono())');
    if usar is not null and conferir is not null then
      execute format('alter policy %I on public.%I using (%s) with check (%s)', p.policyname, p.tablename, usar, conferir);
    elsif usar is not null then
      execute format('alter policy %I on public.%I using (%s)', p.policyname, p.tablename, usar);
    elsif conferir is not null then
      execute format('alter policy %I on public.%I with check (%s)', p.policyname, p.tablename, conferir);
    end if;
  end loop;
  -- dono de cada linha nova = o dono da equipe
  for p in select table_name from information_schema.columns
           where table_schema = 'public' and column_name = 'user_id' and column_default = 'auth.uid()' loop
    execute format('alter table public.%I alter column user_id set default public._dono()', p.table_name);
  end loop;
  -- fotos e logo vão para a pasta do dono
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists fotos_dono_grava on storage.objects';
    execute 'drop policy if exists fotos_dono_apaga on storage.objects';
    execute $p$create policy fotos_dono_grava on storage.objects for insert to authenticated
               with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = public._dono()::text)$p$;
    execute $p$create policy fotos_dono_apaga on storage.objects for delete to authenticated
               using (bucket_id = 'fotos' and (storage.foldername(name))[1] = public._dono()::text)$p$;
  end if;
end $$;

-- ============ O QUE SÓ O DONO FAZ ============
-- cadastros, preços, estoque e financeiro: o caixa lê o que precisa para vender, mas não muda
do $$
declare t text;
begin
  foreach t in array array['produtos', 'promocoes', 'lojas', 'fornecedores', 'embalagens', 'kit_itens', 'tabelas_preco',
                           'tabela_preco_itens', 'contas', 'contas_fixas', 'extrato', 'checklist_itens'] loop
    execute format('create policy so_dono_cria on public.%I as restrictive for insert to authenticated with check ((select public._papel()) = ''dono'')', t);
    execute format('create policy so_dono_muda on public.%I as restrictive for update to authenticated using ((select public._papel()) = ''dono'')', t);
    execute format('create policy so_dono_apaga on public.%I as restrictive for delete to authenticated using ((select public._papel()) = ''dono'')', t);
  end loop;
  -- dinheiro, custos de compra e movimentação de estoque: o caixa nem vê
  foreach t in array array['contas', 'contas_fixas', 'extrato', 'entradas', 'entrada_itens', 'estoque_movimentos'] loop
    execute format('create policy so_dono_le on public.%I as restrictive for select to authenticated using ((select public._papel()) = ''dono'')', t);
  end loop;
end $$;

-- funções só do dono: a original ganha um porteiro com o mesmo nome e os mesmos parâmetros
do $$
declare
  f record;
  base text;
  args text;
begin
  for f in select p.oid, p.proname, pg_get_function_arguments(p.oid) as decl, pg_get_function_identity_arguments(p.oid) as ident,
                  pg_get_function_result(p.oid) as res, p.pronargs
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = any (array[
             'ajustar_estoque', 'definir_estoque_minimo', 'devolver_ao_fornecedor', 'dre', 'estornar_conta', 'fluxo_caixa',
             'importar_clientes', 'importar_produtos', 'lancar_contas', 'pagar_conta', 'painel', 'reajustar_precos',
             'registrar_compra', 'registrar_entrada', 'registrar_perda', 'relatorio', 'salvar_conta_fixa', 'gerar_contas_fixas',
             'sugestao_compra', 'transferir_estoque']) loop
    base := f.proname || '__dono';
    execute format('alter function public.%I(%s) rename to %I', f.proname, f.ident, base);
    execute format('revoke execute on function public.%I(%s) from public, anon, authenticated', base, f.ident);
    select coalesce(string_agg('$' || i, ', ' order by i), '') into args from generate_series(1, f.pronargs) i;
    execute format(
      'create function public.%I(%s) returns %s language plpgsql security definer set search_path = public, pg_temp as $f$ begin perform public._exigir_dono(); %s end $f$',
      f.proname, f.decl, f.res,
      case when f.res = 'void' then format('perform public.%I(%s);', base, args)
           when f.res like 'SETOF %' or f.res like 'TABLE(%' then format('return query select * from public.%I(%s);', base, args)
           else format('return public.%I(%s);', base, args) end);
    execute format('revoke execute on function public.%I(%s) from public, anon', f.proname, f.ident);
    execute format('grant execute on function public.%I(%s) to authenticated', f.proname, f.ident);
  end loop;
end $$;

-- desconto do caixa tem limite (por loja, em % da venda)
alter table public.lojas add column desconto_caixa numeric(5,2) not null default 10 check (desconto_caixa between 0 and 100);
create function public._limite_desconto() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_max numeric;
begin
  if new.desconto > 0 and _papel() = 'caixa' then
    select desconto_caixa into v_max from lojas where id = new.loja_id;
    if new.desconto > round(new.subtotal * v_max / 100, 2) then
      raise exception 'O caixa pode dar até % de desconto nesta venda (R$ %)', replace(trim_scale(v_max)::text, '.', ',') || '%',
        replace(round(new.subtotal * v_max / 100, 2)::text, '.', ',');
    end if;
  end if;
  return new;
end $$;
create trigger limite_desconto before insert on public.vendas for each row execute function public._limite_desconto();

-- ============ CAIXA POR PESSOA E QUEM VENDEU ============
alter table public.caixas add column operador_id uuid references auth.users default auth.uid();
update public.caixas set operador_id = user_id where operador_id is null;
alter table public.caixas alter column operador_id set not null;
drop index public.caixas_um_aberto;
create unique index caixas_um_aberto on public.caixas (loja_id, operador_id) where fechado_em is null;
-- cada pessoa vende e fecha no próprio caixa
create or replace function public._caixa_aberto(p_uid uuid, p_loja uuid) returns uuid
language sql stable set search_path = public, pg_temp as $$
  select id from caixas where user_id = p_uid and loja_id = p_loja and fechado_em is null and operador_id = auth.uid()
$$;
alter table public.vendas add column vendedor_id uuid references auth.users default auth.uid();
update public.vendas set vendedor_id = user_id where vendedor_id is null;

-- ============ QUEM FEZ O QUÊ ============
create table public.auditoria (
  id bigint generated always as identity primary key,
  dono_id uuid not null references auth.users on delete cascade,
  usuario_id uuid,
  quem text not null,
  loja_id uuid references public.lojas on delete set null,
  acao text not null,
  detalhe jsonb not null default '{}',
  criado_em timestamptz not null default now()
);
create index auditoria_dono_data on public.auditoria (dono_id, criado_em desc);

create function public._registrar(p_dono uuid, p_loja uuid, p_acao text, p_detalhe jsonb) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into auditoria (dono_id, usuario_id, quem, loja_id, acao, detalhe)
  values (p_dono, auth.uid(),
          coalesce((select nome from equipe where usuario_id = auth.uid() and dono_id = p_dono), 'Dono'),
          p_loja, p_acao, p_detalhe)
$$;

create function public._aud_vendas() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' and new.desconto > 0 then
    perform _registrar(new.user_id, new.loja_id, 'Deu desconto', jsonb_build_object('venda_id', new.id, 'desconto', new.desconto, 'subtotal', new.subtotal));
  elsif tg_op = 'UPDATE' and old.cancelada_em is null and new.cancelada_em is not null then
    perform _registrar(new.user_id, new.loja_id, 'Cancelou venda', jsonb_build_object('venda_id', new.id, 'total', new.total));
  end if;
  return null;
end $$;
create trigger auditoria after insert or update of cancelada_em on public.vendas for each row execute function public._aud_vendas();

create function public._aud_devolucoes() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform _registrar(new.user_id, new.loja_id, case when new.forma = 'troca' then 'Trocou mercadoria' else 'Devolveu mercadoria' end,
                     jsonb_build_object('venda_id', new.venda_id, 'valor', new.valor, 'forma', new.forma, 'motivo', new.motivo));
  return null;
end $$;
create trigger auditoria after insert on public.devolucoes for each row execute function public._aud_devolucoes();

create function public._aud_estoque() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.tipo in ('ajuste', 'perda', 'devolucao_fornecedor') then
    perform _registrar(new.user_id, new.loja_id,
                       case new.tipo when 'ajuste' then 'Ajustou estoque' when 'perda' then 'Registrou perda' else 'Devolveu ao fornecedor' end,
                       jsonb_build_object('produto', (select nome from produtos where id = new.produto_id), 'quantidade', new.quantidade, 'motivo', new.motivo));
  end if;
  return null;
end $$;
create trigger auditoria after insert on public.estoque_movimentos for each row execute function public._aud_estoque();

create function public._aud_caixa_mov() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform _registrar(new.user_id, (select loja_id from caixas where id = new.caixa_id),
                     case new.tipo when 'sangria' then 'Fez sangria' else 'Fez suprimento' end,
                     jsonb_build_object('valor', new.valor, 'motivo', new.motivo));
  return null;
end $$;
create trigger auditoria after insert on public.caixa_movimentos for each row execute function public._aud_caixa_mov();

create function public._aud_caixas() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.fechado_em is null and new.fechado_em is not null then
    perform _registrar(new.user_id, new.loja_id, 'Fechou caixa',
                       jsonb_build_object('esperado', new.valor_esperado, 'contado', new.valor_contado, 'diferenca', new.valor_contado - new.valor_esperado));
  end if;
  return null;
end $$;
create trigger auditoria after update of fechado_em on public.caixas for each row execute function public._aud_caixas();

create function public._aud_precos() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.preco_venda is distinct from old.preco_venda then
    perform _registrar(new.user_id, null, 'Mudou preço', jsonb_build_object('produto', new.nome, 'de', old.preco_venda, 'para', new.preco_venda));
  end if;
  return null;
end $$;
create trigger auditoria after update of preco_venda on public.produtos for each row execute function public._aud_precos();

-- ============ CONVITE E ENTRADA NA EQUIPE ============
alter table public.equipe enable row level security;
alter table public.convites enable row level security;
alter table public.auditoria enable row level security;
create policy dono_le on public.equipe for select to authenticated using (dono_id = auth.uid() or usuario_id = auth.uid());
create policy dono_muda on public.equipe for update to authenticated using (dono_id = auth.uid()) with check (dono_id = auth.uid());
create policy dono_apaga on public.equipe for delete to authenticated using (dono_id = auth.uid());
create policy dono_le on public.convites for select to authenticated using (dono_id = auth.uid());
create policy dono_apaga on public.convites for delete to authenticated using (dono_id = auth.uid());
create policy dono_le on public.auditoria for select to authenticated using (dono_id = auth.uid() and (select public._papel()) = 'dono');
grant select, delete on public.equipe, public.convites to authenticated;
grant update (nome, ativo) on public.equipe to authenticated;
grant select on public.auditoria to authenticated;

create function public.criar_convite(p_nome text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_codigo text;
begin
  perform _exigir_login();
  perform _exigir_dono();
  if p_nome is null or length(trim(p_nome)) = 0 then raise exception 'Informe o nome do funcionário'; end if;
  v_codigo := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into convites (codigo, dono_id, nome) values (v_codigo, auth.uid(), trim(p_nome));
  return v_codigo;
end $$;

create function public.entrar_equipe(p_codigo text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare c convites;
begin
  if auth.uid() is null then raise exception 'Faça login para continuar' using errcode = '42501'; end if;
  select * into c from convites where codigo = upper(trim(p_codigo)) for update;
  if c.codigo is null or c.usado_em is not null or c.criado_em < now() - interval '7 days' then
    raise exception 'Código inválido, já usado ou vencido (vale 7 dias)';
  end if;
  if c.dono_id = auth.uid() then raise exception 'Este código é seu: entre com a conta do funcionário'; end if;
  if exists (select 1 from equipe where usuario_id = auth.uid() and ativo) then raise exception 'Esta conta já está em uma equipe'; end if;
  -- quem já vende com a própria conta não pode virar funcionário (os dados dele sumiriam da tela)
  if exists (select 1 from vendas where user_id = auth.uid()) then
    raise exception 'Esta conta já tem vendas próprias. Crie outra conta para o funcionário.';
  end if;
  insert into equipe (usuario_id, dono_id, nome) values (auth.uid(), c.dono_id, c.nome)
  on conflict (usuario_id) do update set dono_id = excluded.dono_id, nome = excluded.nome, ativo = true;
  update convites set usado_em = now(), usado_por = auth.uid() where codigo = c.codigo;
  return jsonb_build_object('nome', c.nome);
end $$;

-- papel de quem está logado e a aparência escolhida pelo dono (cores e logo valem para a equipe)
create function public.meu_acesso() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Faça login para continuar' using errcode = '42501'; end if;
  return jsonb_build_object(
    'papel', _papel(),
    'nome', coalesce((select nome from equipe where usuario_id = auth.uid() and ativo), 'Dono'),
    'aparencia', (select raw_user_meta_data -> 'aparencia' from auth.users where id = _dono()));
end $$;

-- ============ PERMISSÕES ============
revoke execute on function public._dono(), public._papel(), public._exigir_dono(), public._registrar(uuid, uuid, text, jsonb)
  from public, anon, authenticated;
-- as regras de acesso chamam _dono()/_papel() em nome de quem está logado
grant execute on function public._dono(), public._papel() to authenticated;
revoke execute on function public.criar_convite(text), public.entrar_equipe(text), public.meu_acesso() from public, anon;
grant execute on function public.criar_convite(text), public.entrar_equipe(text), public.meu_acesso() to authenticated;

-- ============ BI ============
create view bi.auditoria as
select a.criado_em, l.nome as loja, a.quem, a.acao, a.detalhe from public.auditoria a left join public.lojas l on l.id = a.loja_id;
grant select on bi.auditoria to bi_leitura;

commit;
