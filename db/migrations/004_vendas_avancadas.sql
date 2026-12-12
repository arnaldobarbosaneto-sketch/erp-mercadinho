-- ERP Mercadinho — migração 004: vendas avançadas.
-- Pagamento dividido, promoções, etiqueta de balança e devolução de itens.
-- Rode UMA vez no SQL Editor do Supabase (depois da 003). A versão atual do app continua vendendo depois dela.

begin;

-- ============ VENDA ============

-- etiqueta de balança com preço: a quantidade vem de preço ÷ preço por kg e precisa de mais casas para o total bater com a etiqueta
drop view bi.itens_vendidos;
alter table public.venda_itens alter column quantidade type numeric(14,6);

-- pagamento dividido: a venda com mais de uma forma fica como "misto" e o detalhe vai em venda_pagamentos
alter table public.vendas drop constraint vendas_forma_pagamento_check;
alter table public.vendas add constraint vendas_forma_pagamento_check
  check (forma_pagamento in ('dinheiro', 'pix', 'debito', 'credito', 'fiado', 'misto'));

-- a venda passa a gravar a loja no fiado direto: o gatilho provisório da 003 sai
drop trigger fiado_loja_do_caixa on public.fiado_lancamentos;
drop function public._fiado_loja_do_caixa();
update public.fiado_lancamentos f set loja_id = c.loja_id from public.caixas c where f.loja_id is null and c.id = f.caixa_id;
update public.fiado_lancamentos f set loja_id = (select id from public.lojas l where l.user_id = f.user_id order by criado_em limit 1)
where loja_id is null;
alter table public.fiado_lancamentos alter column loja_id set not null;

-- devolucao = crédito na conta do cliente pela mercadoria devolvida
alter table public.fiado_lancamentos drop constraint fiado_lancamentos_tipo_check;
alter table public.fiado_lancamentos add constraint fiado_lancamentos_tipo_check
  check (tipo in ('compra', 'pagamento', 'devolucao'));

-- ============ BALANÇA (como ler a etiqueta, por loja) ============

-- etiqueta EAN-13: 2 + código do produto (4, 5 ou 6 dígitos) + preço total em centavos ou peso em gramas + dígito verificador
alter table public.lojas
  add column balanca_digitos int not null default 4 check (balanca_digitos in (4, 5, 6)),
  add column balanca_valor text not null default 'preco' check (balanca_valor in ('preco', 'peso'));

-- ============ PROMOÇÕES ============

-- preco: preço por unidade/kg a partir de uma quantidade (1 = promoção simples; mais que 1 = preço de atacado)
-- leve_pague: leve X pague Y (só produto por unidade)
create table public.promocoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  produto_id uuid not null references public.produtos on delete cascade,
  tipo text not null check (tipo in ('preco', 'leve_pague')),
  preco numeric(12,2) check (preco >= 0),
  a_partir_de numeric(12,3) not null default 1 check (a_partir_de > 0),
  leve int check (leve >= 2),
  pague int check (pague >= 1),
  inicio date not null default ((now() at time zone 'America/Fortaleza')::date),
  fim date,                                          -- null = sem data para acabar
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  check (case tipo when 'preco' then preco is not null and leve is null and pague is null
                   else preco is null and leve is not null and pague is not null and pague < leve and a_partir_de = 1 end),
  check (fim is null or fim >= inicio)
);
create index on public.promocoes (produto_id);
alter table public.promocoes enable row level security;
create policy dono_tudo on public.promocoes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.promocoes to authenticated;

alter table public.venda_itens add column promocao_id uuid references public.promocoes on delete set null;

-- ============ DEVOLUÇÕES ============

create table public.devolucoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  venda_id uuid not null references public.vendas,
  loja_id uuid not null references public.lojas,      -- onde a mercadoria voltou
  caixa_id uuid references public.caixas,             -- só quando o dinheiro saiu da gaveta
  forma text not null check (forma in ('dinheiro', 'pix', 'debito', 'credito', 'fiado')),
  valor numeric(12,2) not null check (valor >= 0),    -- quanto voltou para o cliente
  custo numeric(12,2) not null,                       -- custo da mercadoria que voltou ao estoque
  motivo text,
  criado_em timestamptz not null default now()
);
create table public.devolucao_itens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  devolucao_id uuid not null references public.devolucoes on delete cascade,
  venda_item_id uuid not null references public.venda_itens,
  quantidade numeric(14,6) not null check (quantidade > 0),
  valor numeric(12,2) not null,
  custo numeric(12,2) not null
);
create index on public.devolucoes (venda_id);
create index on public.devolucoes (caixa_id);
create index on public.devolucao_itens (venda_item_id);

alter table public.devolucoes enable row level security;
alter table public.devolucao_itens enable row level security;
create policy dono_le on public.devolucoes for select to authenticated using (user_id = auth.uid());
create policy dono_le on public.devolucao_itens for select to authenticated using (user_id = auth.uid());
grant select on public.devolucoes, public.devolucao_itens to authenticated;

-- ============ FUNÇÕES INTERNAS ============

-- mesma regra de antes, com a quantidade limitada a 6 casas
create or replace function public._itens_agrupados(p_itens jsonb)
returns table (produto_id uuid, quantidade numeric)
language sql immutable as $$
  select (e->>'produto_id')::uuid, round(sum((e->>'quantidade')::numeric), 6)
  from jsonb_array_elements(p_itens) e
  group by 1
$$;

-- total do item com a melhor promoção válida hoje (a mesma conta está em src/features/erp/promocao.ts)
create function public._total_item(p_uid uuid, p_produto uuid, p_qtd numeric, p_preco numeric, p_unidade text)
returns table (total numeric, promocao_id uuid)
language sql stable set search_path = public, pg_temp as $$
  select t, pid from (
    select round(p_preco * p_qtd, 2) as t, null::uuid as pid, 1 as ordem
    union all
    select case pr.tipo when 'preco' then round(pr.preco * p_qtd, 2)
                        else round(p_preco * p_qtd, 2) - floor(p_qtd / pr.leve) * (pr.leve - pr.pague) * p_preco end,
           pr.id, 2
    from promocoes pr
    where pr.user_id = p_uid and pr.produto_id = p_produto and pr.ativo
      and pr.inicio <= (now() at time zone 'America/Fortaleza')::date
      and (pr.fim is null or pr.fim >= (now() at time zone 'America/Fortaleza')::date)
      and ((pr.tipo = 'preco' and p_qtd >= pr.a_partir_de) or (pr.tipo = 'leve_pague' and p_unidade = 'UN'))
  ) x
  order by t, ordem, pid
  limit 1
$$;

create function public._pagamentos(p jsonb)
returns table (forma text, valor numeric, recebido numeric)
language sql immutable as $$
  select e->>'forma', round((e->>'valor')::numeric, 2), round((e->>'recebido')::numeric, 2)
  from jsonb_array_elements(p) e
$$;

create or replace function public._dinheiro_esperado(p_caixa uuid) returns numeric
language sql stable set search_path = public, pg_temp as $$
  select c.valor_abertura
    + coalesce((select sum(vp.valor) from venda_pagamentos vp join vendas v on v.id = vp.venda_id
                where v.caixa_id = c.id and vp.forma = 'dinheiro' and v.cancelada_em is null), 0)
    + coalesce((select sum(case tipo when 'suprimento' then valor else -valor end)
                from caixa_movimentos where caixa_id = c.id), 0)
    + coalesce((select sum(valor) from fiado_lancamentos
                where caixa_id = c.id and tipo = 'pagamento' and forma_pagamento = 'dinheiro'), 0)
    - coalesce((select sum(valor) from devolucoes where caixa_id = c.id and forma = 'dinheiro'), 0)
  from caixas c where c.id = p_caixa
$$;

-- itens pedidos na devolução, com o que ainda dá para devolver de cada um
create function public._itens_devolucao(p_venda uuid, p_itens jsonb)
returns table (item_id uuid, produto_id uuid, descricao text, unidade text, pedido numeric, restante numeric,
               vendido numeric, total numeric, custo_unitario numeric)
language sql stable set search_path = public, pg_temp as $$
  select q.item_id, i.produto_id, i.descricao, p.unidade, q.qtd,
         i.quantidade - coalesce((select sum(di.quantidade) from devolucao_itens di where di.venda_item_id = i.id), 0),
         i.quantidade, i.total, i.custo_unitario
  from (select (e->>'venda_item_id')::uuid as item_id, round(sum((e->>'quantidade')::numeric), 6) as qtd
        from jsonb_array_elements(p_itens) e group by 1) q
  left join venda_itens i on i.id = q.item_id and i.venda_id = p_venda
  left join produtos p on p.id = i.produto_id
$$;

-- ============ VENDA COM PAGAMENTO DIVIDIDO ============

create function public.finalizar_venda(
  p_loja_id uuid,
  p_itens jsonb,
  p_pagamentos jsonb,        -- [{"forma":"pix","valor":10},{"forma":"dinheiro","recebido":50}]; a forma sem "valor" fica com o restante
  p_desconto numeric default 0,
  p_cliente_id uuid default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
  v_caixa uuid := _caixa_aberto(v_uid, v_loja);
  v_venda uuid;
  v_subtotal numeric(12,2);
  v_desconto numeric(12,2) := coalesce(p_desconto, 0);
  v_total numeric(12,2);
  v_faltando int;
  v_inativos int;
  v_qtd_ruim int;
  v_informado numeric(12,2);
  v_pags jsonb;
  v_fiado numeric(12,2);
  v_dinheiro numeric(12,2);
  v_recebido numeric(12,2);
  v_limite numeric(12,2);
  v_saldo numeric(12,2);
  r record;
begin
  if v_caixa is null then raise exception 'Abra o caixa antes de vender'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'A venda não tem itens';
  end if;
  if p_pagamentos is null or jsonb_typeof(p_pagamentos) <> 'array' or jsonb_array_length(p_pagamentos) = 0 then
    raise exception 'Informe a forma de pagamento';
  end if;
  if exists (select 1 from _pagamentos(p_pagamentos)
             where forma is null or forma not in ('dinheiro', 'pix', 'debito', 'credito', 'fiado')) then
    raise exception 'Forma de pagamento inválida';
  end if;
  if (select count(*) <> count(distinct forma) from _pagamentos(p_pagamentos)) then
    raise exception 'Forma de pagamento repetida';
  end if;
  if (select count(*) from _pagamentos(p_pagamentos) where valor is null) > 1 then
    raise exception 'Só uma forma pode ficar com o restante';
  end if;
  if exists (select 1 from _pagamentos(p_pagamentos) where valor <= 0) then
    raise exception 'Valor de pagamento inválido';
  end if;

  perform 1 from produtos
  where user_id = v_uid and id in (select produto_id from _itens_agrupados(p_itens))
  order by id for update;

  select coalesce(sum(t.total), 0),
         count(*) filter (where p.id is null),
         count(*) filter (where p.id is not null and not p.ativo),
         count(*) filter (where q.quantidade is null or q.quantidade < 0.001
                          or (p.unidade = 'UN' and q.quantidade <> trunc(q.quantidade)))
    into v_subtotal, v_faltando, v_inativos, v_qtd_ruim
  from _itens_agrupados(p_itens) q
  left join produtos p on p.id = q.produto_id and p.user_id = v_uid
  left join lateral _total_item(v_uid, p.id, q.quantidade, p.preco_venda, p.unidade) t on true;

  if v_faltando > 0 then raise exception 'Produto não encontrado'; end if;
  if v_inativos > 0 then raise exception 'Há produto desativado na venda'; end if;
  if v_qtd_ruim > 0 then raise exception 'Quantidade inválida (produto por unidade não aceita fração)'; end if;
  if v_desconto < 0 or v_desconto > v_subtotal then raise exception 'Desconto inválido'; end if;
  v_total := v_subtotal - v_desconto;

  select coalesce(sum(valor), 0) into v_informado from _pagamentos(p_pagamentos);
  if v_informado > v_total then
    raise exception 'Os pagamentos somam R$ %, mais que o total da venda (R$ %)', v_informado, v_total;
  end if;
  if v_informado < v_total and not exists (select 1 from _pagamentos(p_pagamentos) where valor is null) then
    raise exception 'Faltam R$ % no pagamento', v_total - v_informado;
  end if;

  -- valor final de cada forma; a que veio sem valor fica com o restante
  select coalesce(jsonb_agg(jsonb_build_object('forma', forma, 'valor', coalesce(valor, v_total - v_informado)) order by forma), '[]'::jsonb)
    into v_pags
  from _pagamentos(p_pagamentos) where coalesce(valor, v_total - v_informado) > 0;

  select coalesce(sum((x->>'valor')::numeric) filter (where x->>'forma' = 'fiado'), 0),
         coalesce(sum((x->>'valor')::numeric) filter (where x->>'forma' = 'dinheiro'), 0)
    into v_fiado, v_dinheiro
  from jsonb_array_elements(v_pags) x;
  select recebido into v_recebido from _pagamentos(p_pagamentos) where forma = 'dinheiro';

  if p_cliente_id is not null and not exists (
       select 1 from clientes where id = p_cliente_id and user_id = v_uid and ativo) then
    raise exception 'Cliente não encontrado';
  end if;

  if v_fiado > 0 then
    if p_cliente_id is null then raise exception 'Escolha o cliente para vender fiado'; end if;
    select limite_fiado into v_limite from clientes where id = p_cliente_id for update;
    v_saldo := _saldo_fiado(p_cliente_id);
    if v_limite is not null and v_saldo + v_fiado > v_limite then
      raise exception 'Limite de fiado excedido: deve R$ %, limite R$ %', v_saldo, v_limite;
    end if;
  end if;

  if v_dinheiro > 0 and v_recebido is not null and v_recebido < v_dinheiro then
    raise exception 'Valor recebido menor que o valor em dinheiro (R$ %)', v_dinheiro;
  end if;

  insert into vendas (user_id, loja_id, caixa_id, cliente_id, forma_pagamento, subtotal, desconto, total, valor_recebido, troco)
  values (v_uid, v_loja, v_caixa, p_cliente_id,
          case jsonb_array_length(v_pags)
            when 0 then (select forma from _pagamentos(p_pagamentos) limit 1)
            when 1 then v_pags->0->>'forma'
            else 'misto' end,
          v_subtotal, v_desconto, v_total,
          case when v_dinheiro > 0 then coalesce(v_recebido, v_dinheiro) end,
          case when v_dinheiro > 0 then coalesce(v_recebido, v_dinheiro) - v_dinheiro else 0 end)
  returning id into v_venda;

  insert into venda_pagamentos (user_id, venda_id, forma, valor)
  select v_uid, v_venda, x->>'forma', (x->>'valor')::numeric from jsonb_array_elements(v_pags) x;

  insert into venda_itens (user_id, venda_id, produto_id, descricao, quantidade, preco_unitario, custo_unitario, total, promocao_id)
  select v_uid, v_venda, p.id, p.nome, q.quantidade, p.preco_venda, p.preco_custo, t.total, t.promocao_id
  from _itens_agrupados(p_itens) q
  join produtos p on p.id = q.produto_id and p.user_id = v_uid
  cross join lateral _total_item(v_uid, p.id, q.quantidade, p.preco_venda, p.unidade) t;

  for r in select produto_id, quantidade from _itens_agrupados(p_itens) loop
    perform _mover_estoque(v_uid, r.produto_id, v_loja, -r.quantidade, 'venda', null, v_venda);
  end loop;

  if v_fiado > 0 then
    insert into fiado_lancamentos (user_id, cliente_id, tipo, valor, venda_id, caixa_id, loja_id)
    values (v_uid, p_cliente_id, 'compra', v_fiado, v_venda, v_caixa, v_loja);
  end if;

  return v_venda;
end $$;

-- shortcut: assinatura antiga só para a versão publicada do app seguir vendendo até ser atualizada; apagar na próxima migração
create or replace function public.finalizar_venda(
  p_loja_id uuid, p_itens jsonb, p_forma_pagamento text, p_desconto numeric default 0,
  p_cliente_id uuid default null, p_valor_recebido numeric default null
) returns uuid
language sql set search_path = public, pg_temp as $$
  select finalizar_venda(p_loja_id, p_itens,
                         jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('forma', p_forma_pagamento, 'recebido', p_valor_recebido))),
                         p_desconto, p_cliente_id)
$$;

create or replace function public.cancelar_venda(p_venda_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v record;
  i record;
begin
  select ve.*, c.fechado_em as caixa_fechado_em into v
  from vendas ve join caixas c on c.id = ve.caixa_id
  where ve.id = p_venda_id and ve.user_id = v_uid
  for update of ve;

  if not found then raise exception 'Venda não encontrada'; end if;
  if v.cancelada_em is not null then raise exception 'Venda já cancelada'; end if;
  if v.caixa_fechado_em is not null then raise exception 'Só dá para cancelar vendas do caixa aberto'; end if;
  if exists (select 1 from devolucoes where venda_id = p_venda_id) then
    raise exception 'Esta venda já teve devolução: devolva o resto dos itens em vez de cancelar';
  end if;

  update vendas set cancelada_em = now() where id = p_venda_id;
  for i in select produto_id, quantidade from venda_itens where venda_id = p_venda_id loop
    perform _mover_estoque(v_uid, i.produto_id, v.loja_id, i.quantidade, 'cancelamento', null, p_venda_id);
  end loop;
  delete from fiado_lancamentos where venda_id = p_venda_id;
end $$;

-- ============ DEVOLUÇÃO ============

-- itens: [{"venda_item_id": "...", "quantidade": 1}]
-- forma: como o valor volta para o cliente; 'fiado' = crédito na conta dele; 'dinheiro' sai da gaveta do caixa aberto
create function public.devolver_itens(
  p_loja_id uuid, p_venda_id uuid, p_itens jsonb, p_forma text, p_motivo text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
  v_caixa uuid := _caixa_aberto(v_uid, v_loja);
  v vendas;
  v_id uuid;
  v_ja numeric(12,2);
  v_valor numeric(12,2);
  v_custo numeric(12,2);
  v_ruim text;
  r record;
begin
  select * into v from vendas where id = p_venda_id and user_id = v_uid for update;
  if not found then raise exception 'Venda não encontrada'; end if;
  if v.cancelada_em is not null then raise exception 'Esta venda foi cancelada'; end if;
  if p_forma is null or p_forma not in ('dinheiro', 'pix', 'debito', 'credito', 'fiado') then
    raise exception 'Forma de devolução inválida';
  end if;
  if p_forma = 'dinheiro' and v_caixa is null then raise exception 'Abra o caixa para devolver em dinheiro'; end if;
  if p_forma = 'fiado' and v.cliente_id is null then raise exception 'A venda não tem cliente para lançar o crédito no fiado'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Escolha os itens devolvidos';
  end if;

  if exists (select 1 from _itens_devolucao(p_venda_id, p_itens) where produto_id is null) then
    raise exception 'Item não é desta venda';
  end if;
  if exists (select 1 from _itens_devolucao(p_venda_id, p_itens)
             where pedido is null or pedido < 0.001 or (unidade = 'UN' and pedido <> trunc(pedido))) then
    raise exception 'Quantidade inválida';
  end if;
  select descricao into v_ruim from _itens_devolucao(p_venda_id, p_itens) where pedido > restante limit 1;
  if v_ruim is not null then raise exception 'Devolução maior que o que foi vendido de %', v_ruim; end if;

  select coalesce(sum(valor), 0) into v_ja from devolucoes where venda_id = p_venda_id;

  insert into devolucoes (user_id, venda_id, loja_id, caixa_id, forma, valor, custo, motivo)
  values (v_uid, p_venda_id, v_loja, case when p_forma = 'dinheiro' then v_caixa end, p_forma, 0, 0, nullif(trim(p_motivo), ''))
  returning id into v_id;

  -- valor proporcional ao que o cliente pagou no item, já com o desconto da venda rateado
  insert into devolucao_itens (user_id, devolucao_id, venda_item_id, quantidade, valor, custo)
  select v_uid, v_id, item_id, pedido,
         round(total * pedido / vendido * case when v.subtotal > 0 then v.total / v.subtotal else 0 end, 2),
         round(custo_unitario * pedido, 2)
  from _itens_devolucao(p_venda_id, p_itens);

  select sum(valor), sum(custo) into v_valor, v_custo from devolucao_itens where devolucao_id = v_id;
  if exists (select 1 from venda_itens i where i.venda_id = p_venda_id
             and i.quantidade > (select coalesce(sum(di.quantidade), 0) from devolucao_itens di where di.venda_item_id = i.id)) then
    v_valor := least(v_valor, v.total - v_ja);
  else
    v_valor := v.total - v_ja;   -- devolveu tudo: acerta os centavos do rateio
  end if;
  update devolucoes set valor = v_valor, custo = v_custo where id = v_id;

  for r in select produto_id, pedido from _itens_devolucao(p_venda_id, p_itens) loop
    perform _mover_estoque(v_uid, r.produto_id, v_loja, r.pedido, 'devolucao', null, p_venda_id, null, nullif(trim(p_motivo), ''));
  end loop;

  if p_forma = 'fiado' and v_valor > 0 then
    insert into fiado_lancamentos (user_id, cliente_id, tipo, valor, venda_id, caixa_id, loja_id, observacao)
    values (v_uid, v.cliente_id, 'devolucao', v_valor, p_venda_id, v_caixa, v_loja, 'Devolução de mercadoria');
  end if;

  return v_id;
end $$;

-- ============ CAIXA, PAINEL, FLUXO E RESULTADO (agora com devoluções) ============

create or replace function public.resumo_caixa(p_loja_id uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_caixa uuid := _caixa_aberto(v_uid, _exigir_loja(v_uid, p_loja_id));
begin
  if v_caixa is null then return null; end if;
  return (
    select jsonb_build_object(
      'caixa_id', c.id,
      'aberto_em', c.aberto_em,
      'valor_abertura', c.valor_abertura,
      'qtd_vendas', (select count(*) from vendas where caixa_id = c.id and cancelada_em is null),
      'total_vendas', (select coalesce(sum(total), 0) from vendas where caixa_id = c.id and cancelada_em is null),
      'por_forma', (select coalesce(jsonb_object_agg(forma, t), '{}'::jsonb) from (
                      select vp.forma, sum(vp.valor) t from venda_pagamentos vp join vendas v on v.id = vp.venda_id
                      where v.caixa_id = c.id and v.cancelada_em is null group by 1) x),
      'suprimentos', (select coalesce(sum(valor), 0) from caixa_movimentos where caixa_id = c.id and tipo = 'suprimento'),
      'sangrias', (select coalesce(sum(valor), 0) from caixa_movimentos where caixa_id = c.id and tipo = 'sangria'),
      'fiado_recebido', (select coalesce(sum(valor), 0) from fiado_lancamentos where caixa_id = c.id and tipo = 'pagamento'),
      'devolucoes', (select coalesce(sum(valor), 0) from devolucoes where caixa_id = c.id and forma = 'dinheiro'),
      'dinheiro_esperado', _dinheiro_esperado(c.id))
    from caixas c where c.id = v_caixa);
end $$;

create or replace function public.painel(p_inicio date, p_fim date, p_loja_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_hoje date := (now() at time zone 'America/Fortaleza')::date;
begin
  if p_loja_id is not null then perform _exigir_loja(v_uid, p_loja_id); end if;
  return (
    with v as (
      select * from vendas
      where user_id = v_uid and cancelada_em is null
        and (p_loja_id is null or loja_id = p_loja_id)
        and (criado_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim
    ),
    i as (select i.* from venda_itens i join v on v.id = i.venda_id),
    d as (
      select * from devolucoes
      where user_id = v_uid and (p_loja_id is null or loja_id = p_loja_id)
        and (criado_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim
    )
    select jsonb_build_object(
      'faturamento', (select coalesce(sum(total), 0) from v),
      'qtd_vendas', (select count(*) from v),
      'ticket_medio', (select coalesce(round(avg(total), 2), 0) from v),
      'descontos', (select coalesce(sum(desconto), 0) from v),
      'devolucoes', (select coalesce(sum(valor), 0) from d),
      'lucro_bruto', (select coalesce(sum(i.total - round(i.custo_unitario * i.quantidade, 2)), 0) from i)
                     - (select coalesce(sum(desconto), 0) from v)
                     - (select coalesce(sum(valor - custo), 0) from d),
      'por_forma', (select coalesce(jsonb_agg(x order by x.total desc), '[]'::jsonb) from (
                      select vp.forma, sum(vp.valor) as total, count(distinct vp.venda_id) as qtd
                      from venda_pagamentos vp join v on v.id = vp.venda_id group by 1) x),
      'por_dia', (select coalesce(jsonb_agg(x order by x.dia), '[]'::jsonb) from (
                    select (criado_em at time zone 'America/Fortaleza')::date as dia, sum(total) as total, count(*) as qtd
                    from v group by 1) x),
      'por_loja', (select coalesce(jsonb_agg(x order by x.total desc), '[]'::jsonb) from (
                     select l.nome as loja, sum(v.total) as total, count(*) as qtd
                     from v join lojas l on l.id = v.loja_id group by l.nome) x),
      'top_produtos', (select coalesce(jsonb_agg(x order by x.receita desc), '[]'::jsonb) from (
                         select descricao as nome, sum(quantidade) as quantidade, sum(total) as receita
                         from i group by produto_id, descricao order by sum(total) desc limit 10) x),
      'fiado_a_receber', (select coalesce(sum(case tipo when 'compra' then valor else -valor end), 0)
                          from fiado_lancamentos where user_id = v_uid),
      'clientes_devendo', (select count(*) from (
                             select cliente_id from fiado_lancamentos where user_id = v_uid group by 1
                             having sum(case tipo when 'compra' then valor else -valor end) > 0) x),
      'abaixo_minimo', (select coalesce(jsonb_agg(x order by x.nome), '[]'::jsonb) from (
                          select p.id, p.nome, l.nome as loja, e.quantidade as estoque, e.minimo as estoque_minimo
                          from estoques e join produtos p on p.id = e.produto_id join lojas l on l.id = e.loja_id
                          where e.user_id = v_uid and p.ativo and e.minimo > 0 and e.quantidade <= e.minimo
                            and (p_loja_id is null or e.loja_id = p_loja_id)
                          order by p.nome limit 30) x),
      -- shortcut: validade vem da nota de entrada, não do que ainda resta de cada lote; controlar lote a lote se precisar de precisão
      'vencendo', (select coalesce(jsonb_agg(x order by x.validade), '[]'::jsonb) from (
                     select p.nome, l.nome as loja, ei.validade, ei.quantidade
                     from entrada_itens ei join entradas en on en.id = ei.entrada_id
                     join produtos p on p.id = ei.produto_id join lojas l on l.id = en.loja_id
                     where ei.user_id = v_uid and ei.validade between v_hoje - 7 and v_hoje + 30
                       and (p_loja_id is null or en.loja_id = p_loja_id)
                     order by ei.validade limit 30) x)
    ));
end $$;

create or replace function public.fluxo_caixa(p_inicio date, p_fim date, p_loja_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_hoje date := (now() at time zone 'America/Fortaleza')::date;
begin
  if p_loja_id is not null then perform _exigir_loja(v_uid, p_loja_id); end if;
  return (
    with mov as (
      -- vendas recebidas na hora (fiado só entra quando o cliente paga)
      select (v.criado_em at time zone 'America/Fortaleza')::date as dia, 'vendas' as origem, vp.valor as entrada, 0::numeric as saida
      from venda_pagamentos vp join vendas v on v.id = vp.venda_id
      where v.user_id = v_uid and v.cancelada_em is null and vp.forma <> 'fiado' and (p_loja_id is null or v.loja_id = p_loja_id)
      union all
      select (f.criado_em at time zone 'America/Fortaleza')::date, 'fiado', f.valor, 0
      from fiado_lancamentos f
      where f.user_id = v_uid and f.tipo = 'pagamento' and (p_loja_id is null or f.loja_id = p_loja_id)
      union all
      select c.pago_em, case c.tipo when 'pagar' then 'contas_pagas' else 'contas_recebidas' end,
             case c.tipo when 'receber' then c.valor_pago else 0 end, case c.tipo when 'pagar' then c.valor_pago else 0 end
      from contas c
      where c.user_id = v_uid and c.pago_em is not null and (p_loja_id is null or c.loja_id = p_loja_id)
      union all
      -- devolução que devolveu dinheiro de verdade (crédito no fiado não mexe no caixa)
      select (d.criado_em at time zone 'America/Fortaleza')::date, 'devolucoes', 0, d.valor
      from devolucoes d
      where d.user_id = v_uid and d.forma <> 'fiado' and d.valor > 0 and (p_loja_id is null or d.loja_id = p_loja_id)
    ),
    real as (select * from mov where dia between p_inicio and p_fim),
    aberto as (
      select * from contas
      where user_id = v_uid and pago_em is null and (p_loja_id is null or loja_id = p_loja_id)
    )
    select jsonb_build_object(
      'entradas', (select coalesce(sum(entrada), 0) from real),
      'saidas', (select coalesce(sum(saida), 0) from real),
      'por_origem', (select coalesce(jsonb_object_agg(origem, t), '{}'::jsonb) from (
                       select origem, sum(entrada + saida) t from real group by 1) x),
      'por_dia', (select coalesce(jsonb_agg(x order by x.dia), '[]'::jsonb) from (
                    select dia, sum(entrada) as entradas, sum(saida) as saidas from real group by dia) x),
      'a_pagar', (select coalesce(sum(valor), 0) from aberto where tipo = 'pagar' and vencimento between p_inicio and p_fim),
      'a_receber', (select coalesce(sum(valor), 0) from aberto where tipo = 'receber' and vencimento between p_inicio and p_fim),
      'vencidas_pagar', (select jsonb_build_object('qtd', count(*), 'total', coalesce(sum(valor), 0))
                         from aberto where tipo = 'pagar' and vencimento < v_hoje),
      'vencidas_receber', (select jsonb_build_object('qtd', count(*), 'total', coalesce(sum(valor), 0))
                           from aberto where tipo = 'receber' and vencimento < v_hoje),
      'fiado_a_receber', (select coalesce(sum(case tipo when 'compra' then valor else -valor end), 0)
                          from fiado_lancamentos where user_id = v_uid)
    ));
end $$;

-- shortcut: despesa entra pelo vencimento (competência aproximada); "Mercadoria" fica fora porque já está no custo das vendas
create or replace function public.dre(p_inicio date, p_fim date, p_loja_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_bruta numeric;
  v_desc numeric;
  v_dev numeric;
  v_dev_custo numeric;
  v_cmv numeric;
  v_desp numeric;
  v_outras numeric;
begin
  if p_loja_id is not null then perform _exigir_loja(v_uid, p_loja_id); end if;
  select coalesce(sum(subtotal), 0), coalesce(sum(desconto), 0) into v_bruta, v_desc
  from vendas where user_id = v_uid and cancelada_em is null and (p_loja_id is null or loja_id = p_loja_id)
    and (criado_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim;
  select coalesce(sum(valor), 0), coalesce(sum(custo), 0) into v_dev, v_dev_custo
  from devolucoes where user_id = v_uid and (p_loja_id is null or loja_id = p_loja_id)
    and (criado_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim;
  select coalesce(sum(round(i.custo_unitario * i.quantidade, 2)), 0) - v_dev_custo into v_cmv
  from venda_itens i join vendas v on v.id = i.venda_id
  where v.user_id = v_uid and v.cancelada_em is null and (p_loja_id is null or v.loja_id = p_loja_id)
    and (v.criado_em at time zone 'America/Fortaleza')::date between p_inicio and p_fim;
  select coalesce(sum(valor) filter (where tipo = 'pagar' and categoria <> 'Mercadoria'), 0),
         coalesce(sum(valor) filter (where tipo = 'receber'), 0)
    into v_desp, v_outras
  from contas where user_id = v_uid and (p_loja_id is null or loja_id = p_loja_id) and vencimento between p_inicio and p_fim;

  return jsonb_build_object(
    'receita_bruta', v_bruta,
    'descontos', v_desc,
    'devolucoes', v_dev,
    'receita_liquida', v_bruta - v_desc - v_dev,
    'cmv', v_cmv,
    'lucro_bruto', v_bruta - v_desc - v_dev - v_cmv,
    'despesas', v_desp,
    'despesas_por_categoria', (select coalesce(jsonb_agg(x order by x.total desc), '[]'::jsonb) from (
                                 select categoria, sum(valor) as total from contas
                                 where user_id = v_uid and tipo = 'pagar' and categoria <> 'Mercadoria'
                                   and (p_loja_id is null or loja_id = p_loja_id) and vencimento between p_inicio and p_fim
                                 group by categoria) x),
    'outras_receitas', v_outras,
    'resultado', v_bruta - v_desc - v_dev - v_cmv - v_desp + v_outras);
end $$;

-- ============ PERMISSÕES ============

revoke execute on function public._total_item(uuid, uuid, numeric, numeric, text), public._pagamentos(jsonb),
  public._itens_devolucao(uuid, jsonb) from public, anon, authenticated;

revoke execute on function public.finalizar_venda(uuid, jsonb, jsonb, numeric, uuid),
  public.devolver_itens(uuid, uuid, jsonb, text, text) from public, anon;
grant execute on function public.finalizar_venda(uuid, jsonb, jsonb, numeric, uuid),
  public.devolver_itens(uuid, uuid, jsonb, text, text) to authenticated;

-- ============ BI ============

create view bi.itens_vendidos as
select i.venda_id, l.nome as loja,
       (v.criado_em at time zone 'America/Fortaleza') as data_hora,
       (v.criado_em at time zone 'America/Fortaleza')::date as data,
       i.produto_id, i.descricao as produto, p.categoria, p.unidade,
       i.quantidade, i.preco_unitario, i.custo_unitario,
       i.total as receita,
       round(i.custo_unitario * i.quantidade, 2) as custo,
       i.total - round(i.custo_unitario * i.quantidade, 2) as lucro_bruto,
       v.forma_pagamento,
       round(i.preco_unitario * i.quantidade, 2) - i.total as desconto_promocao
from public.venda_itens i
join public.vendas v on v.id = i.venda_id
join public.produtos p on p.id = i.produto_id
join public.lojas l on l.id = v.loja_id
where v.cancelada_em is null;

create view bi.devolucoes as
select d.id as devolucao_id, d.venda_id, l.nome as loja,
       (d.criado_em at time zone 'America/Fortaleza') as data_hora,
       (d.criado_em at time zone 'America/Fortaleza')::date as data,
       i.descricao as produto, p.categoria, di.quantidade, di.valor, di.custo, d.forma, d.motivo
from public.devolucao_itens di
join public.devolucoes d on d.id = di.devolucao_id
join public.venda_itens i on i.id = di.venda_item_id
join public.produtos p on p.id = i.produto_id
join public.lojas l on l.id = d.loja_id;

grant select on bi.itens_vendidos, bi.devolucoes to bi_leitura;

commit;
