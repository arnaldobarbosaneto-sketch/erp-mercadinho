-- ERP Mercadinho — migração 006: comprar e estocar.
-- Caixa/fardo → unidade, perdas, devolução ao fornecedor (com crédito), histórico de custos, sugestão de compra,
-- localização, variações (grupo) e fotos dos produtos.
-- Rode UMA vez no SQL Editor do Supabase (depois da 005).

begin;

alter table public.produtos
  add column localizacao text,     -- corredor / prateleira
  add column grupo text,           -- variações: sabores e tamanhos do mesmo produto ficam juntos
  add column foto_url text;

-- caixa, fardo ou pacote com código próprio: bipar entra "fator" unidades do produto
create table public.embalagens (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  codigo_barras text not null check (length(trim(codigo_barras)) > 0),
  produto_id uuid not null references public.produtos on delete cascade,
  fator numeric(12,3) not null check (fator > 0),
  descricao text,
  primary key (user_id, codigo_barras)
);
alter table public.embalagens enable row level security;
create policy dono_tudo on public.embalagens for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.embalagens to authenticated;

alter table public.estoque_movimentos drop constraint estoque_movimentos_tipo_check;
alter table public.estoque_movimentos add constraint estoque_movimentos_tipo_check
  check (tipo in ('saldo_inicial', 'venda', 'cancelamento', 'entrada', 'ajuste', 'transferencia', 'devolucao', 'perda', 'devolucao_fornecedor'));

-- ============ PERDAS E DEVOLUÇÃO AO FORNECEDOR ============

create function public._validar_saida(p_uid uuid, p_produto uuid, p_qtd numeric) returns produtos
language plpgsql stable set search_path = public, pg_temp as $$
declare
  p produtos;
begin
  select * into p from produtos where id = p_produto and user_id = p_uid;
  if not found then raise exception 'Produto não encontrado'; end if;
  if p_qtd is null or p_qtd < 0.001 or (p.unidade = 'UN' and p_qtd <> trunc(p_qtd)) then raise exception 'Quantidade inválida'; end if;
  return p;
end $$;

-- produto vencido, quebrado ou consumido na loja: sai do estoque pelo custo, para o relatório de perdas
create function public.registrar_perda(p_loja_id uuid, p_produto_id uuid, p_quantidade numeric, p_motivo text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
  p produtos := _validar_saida(v_uid, p_produto_id, p_quantidade);
begin
  if nullif(trim(p_motivo), '') is null then raise exception 'Diga o motivo da perda'; end if;
  perform _mover_estoque(v_uid, p.id, v_loja, -p_quantidade, 'perda', p.preco_custo, null, null, trim(p_motivo));
end $$;

-- avaria que volta para o fornecedor; com p_credito, vira uma conta a receber dele (abater na próxima compra)
create function public.devolver_ao_fornecedor(
  p_loja_id uuid, p_produto_id uuid, p_quantidade numeric, p_fornecedor_id uuid, p_motivo text default null, p_credito boolean default true
) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
  p produtos := _validar_saida(v_uid, p_produto_id, p_quantidade);
  v_fornecedor text;
begin
  select nome into v_fornecedor from fornecedores where id = p_fornecedor_id and user_id = v_uid;
  if v_fornecedor is null then raise exception 'Fornecedor não encontrado'; end if;
  perform _mover_estoque(v_uid, p.id, v_loja, -p_quantidade, 'devolucao_fornecedor', p.preco_custo, null, null,
                         coalesce(nullif(trim(p_motivo), ''), 'Devolvido a ' || v_fornecedor));
  if p_credito and round(p_quantidade * p.preco_custo, 2) > 0 then
    perform _lancar_contas(v_uid, v_loja, 'receber', 'Crédito com ' || v_fornecedor || ': devolução de ' || p.nome,
                           round(p_quantidade * p.preco_custo, 2), (now() at time zone 'America/Fortaleza')::date + 30, 1, null,
                           'Devolução a fornecedor', p_fornecedor_id, null, null, false, null);
  end if;
end $$;

-- ============ HISTÓRICO DE CUSTOS E SUGESTÃO DE COMPRA ============

create view public.vw_custos with (security_invoker = true) as
select ei.produto_id, en.loja_id, en.data, f.nome as fornecedor, ei.quantidade, ei.custo_unitario
from public.entrada_itens ei
join public.entradas en on en.id = ei.entrada_id
left join public.fornecedores f on f.id = en.fornecedor_id;
grant select on public.vw_custos to authenticated;

-- quanto comprar para durar p_dias, pela média de saída dos últimos 30 dias, sem deixar abaixo do mínimo
create function public.sugestao_compra(p_loja_id uuid, p_dias int default 7) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
begin
  if p_dias is null or p_dias < 1 or p_dias > 120 then raise exception 'Dias de estoque entre 1 e 120'; end if;
  return (
    with saida as (
      select produto_id, -sum(quantidade) / 30.0 as por_dia
      from estoque_movimentos
      where user_id = v_uid and loja_id = v_loja and tipo in ('venda', 'cancelamento', 'devolucao')
        and criado_em >= now() - interval '30 days'
      group by produto_id
    ),
    ultima as (
      select distinct on (ei.produto_id) ei.produto_id, f.nome as fornecedor, f.telefone, ei.custo_unitario
      from entrada_itens ei join entradas en on en.id = ei.entrada_id left join fornecedores f on f.id = en.fornecedor_id
      where ei.user_id = v_uid
      order by ei.produto_id, en.data desc, en.criado_em desc
    ),
    conta as (
      select p.id, p.nome, p.unidade, coalesce(e.quantidade, 0) as estoque, coalesce(e.minimo, 0) as minimo,
             round(greatest(coalesce(s.por_dia, 0), 0), 3) as por_dia, u.fornecedor, u.telefone, coalesce(u.custo_unitario, p.preco_custo) as custo,
             greatest(greatest(coalesce(s.por_dia, 0), 0) * p_dias + coalesce(e.minimo, 0) - coalesce(e.quantidade, 0), 0) as falta
      from produtos p
      left join estoques e on e.produto_id = p.id and e.loja_id = v_loja
      left join saida s on s.produto_id = p.id
      left join ultima u on u.produto_id = p.id
      where p.user_id = v_uid and p.ativo and not exists (select 1 from kit_itens k where k.kit_id = p.id)
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'produto_id', id, 'nome', nome, 'unidade', unidade, 'estoque', estoque, 'minimo', minimo, 'por_dia', por_dia,
             'fornecedor', fornecedor, 'telefone', telefone, 'custo', custo,
             'comprar', case unidade when 'UN' then ceil(falta) else round(falta, 3) end)
           order by coalesce(fornecedor, 'zzz'), nome), '[]'::jsonb)
    from conta where falta > 0
  );
end $$;

-- catálogo da loja com localização, grupo e foto no fim (mesmas colunas de antes)
create or replace view public.vw_estoque with (security_invoker = true) as
select p.id as produto_id, l.id as loja_id, l.nome as loja, p.nome, p.codigo_barras, p.categoria, p.unidade,
       p.preco_custo, p.preco_venda, p.ativo,
       coalesce(e.quantidade, 0)::numeric(12,3) as quantidade,
       coalesce(e.minimo, 0)::numeric(12,3) as minimo,
       p.atalho, p.localizacao, p.grupo, p.foto_url
from public.produtos p
join public.lojas l on l.user_id = p.user_id
left join public.estoques e on e.produto_id = p.id and e.loja_id = l.id;

-- lotes que vencem nos próximos 15 dias (ou venceram há até 7), para rebaixar o preço
-- shortcut: a validade vem da nota de entrada, não do que resta de cada lote; controlar lote a lote se precisar de precisão
create view public.vw_vencendo with (security_invoker = true) as
select ei.produto_id, en.loja_id, p.nome, p.preco_venda, p.unidade, ei.validade, ei.quantidade
from public.entrada_itens ei
join public.entradas en on en.id = ei.entrada_id
join public.produtos p on p.id = ei.produto_id
where p.ativo and ei.validade between (now() at time zone 'America/Fortaleza')::date - 7 and (now() at time zone 'America/Fortaleza')::date + 15;
grant select on public.vw_vencendo to authenticated;

-- ============ FOTOS (Supabase Storage) ============

-- pasta pública "fotos"; cada conta só grava e apaga dentro da pasta com o próprio id
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public) values ('fotos', 'fotos', true) on conflict (id) do nothing;
    execute $p$create policy fotos_dono_grava on storage.objects for insert to authenticated
               with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
    execute $p$create policy fotos_dono_apaga on storage.objects for delete to authenticated
               using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  end if;
end $$;

-- ============ PERMISSÕES E BI ============

revoke execute on function public._validar_saida(uuid, uuid, numeric) from public, anon, authenticated;
revoke execute on function public.registrar_perda(uuid, uuid, numeric, text),
  public.devolver_ao_fornecedor(uuid, uuid, numeric, uuid, text, boolean), public.sugestao_compra(uuid, int) from public, anon;
grant execute on function public.registrar_perda(uuid, uuid, numeric, text),
  public.devolver_ao_fornecedor(uuid, uuid, numeric, uuid, text, boolean), public.sugestao_compra(uuid, int) to authenticated;

create view bi.perdas as
select (m.criado_em at time zone 'America/Fortaleza')::date as data, l.nome as loja, p.nome as produto, p.categoria,
       m.tipo, -m.quantidade as quantidade, round(-m.quantidade * coalesce(m.custo_unitario, p.preco_custo), 2) as valor_custo, m.motivo
from public.estoque_movimentos m
join public.produtos p on p.id = m.produto_id
join public.lojas l on l.id = m.loja_id
where m.tipo in ('perda', 'devolucao_fornecedor');
grant select on bi.perdas to bi_leitura;

commit;
