-- ERP Mercadinho — migração 009: contas fixas automáticas, preço de atacado por cliente e pesquisa de satisfação.
-- Rode UMA vez no SQL Editor do Supabase (depois da 008).

begin;

-- ============ CONTAS FIXAS AUTOMÁTICAS ============
-- Aluguel, luz, internet, salários... O app chama gerar_contas_fixas() ao abrir e a conta do mês aparece sozinha.
create table public.contas_fixas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  loja_id uuid not null references public.lojas on delete cascade,
  tipo text not null default 'pagar' check (tipo in ('pagar', 'receber')),
  descricao text not null check (length(trim(descricao)) > 0),
  categoria text not null default 'Outras',
  valor numeric(12,2) not null check (valor > 0),
  dia int not null check (dia between 1 and 31),
  fornecedor_id uuid references public.fornecedores on delete set null,
  ativo boolean not null default true,
  proximo date not null,           -- próximo vencimento ainda não lançado
  criado_em timestamptz not null default now()
);
alter table public.contas_fixas enable row level security;
create policy dono_le on public.contas_fixas for select to authenticated using (user_id = auth.uid());
create policy dono_apaga on public.contas_fixas for delete to authenticated using (user_id = auth.uid());
grant select, delete on public.contas_fixas to authenticated;

-- dia do vencimento dentro do mês (31 em fevereiro vira o último dia)
create function public._dia_no_mes(p_mes date, p_dia int) returns date
language sql immutable as $$
  select make_date(extract(year from p_mes)::int, extract(month from p_mes)::int,
                   least(p_dia, extract(day from (date_trunc('month', p_mes) + interval '1 month - 1 day'))::int))
$$;

create function public.salvar_conta_fixa(
  p_id uuid, p_loja_id uuid, p_tipo text, p_descricao text, p_categoria text, p_valor numeric, p_dia int,
  p_fornecedor_id uuid default null, p_ativo boolean default true
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
  v_hoje date := (now() at time zone 'America/Fortaleza')::date;
  v_prox date;
  v_id uuid;
begin
  if p_tipo not in ('pagar', 'receber') then raise exception 'Tipo inválido'; end if;
  if p_descricao is null or length(trim(p_descricao)) = 0 then raise exception 'Informe a descrição'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'O valor precisa ser maior que zero'; end if;
  if p_dia is null or p_dia not between 1 and 31 then raise exception 'Dia do vencimento entre 1 e 31'; end if;
  if p_fornecedor_id is not null and not exists (select 1 from fornecedores where id = p_fornecedor_id and user_id = v_uid) then
    raise exception 'Fornecedor não encontrado';
  end if;
  if p_id is null then
    -- primeiro vencimento: o deste mês se ainda não passou, senão o do mês que vem
    v_prox := _dia_no_mes(v_hoje, p_dia);
    if v_prox < v_hoje then v_prox := _dia_no_mes((date_trunc('month', v_hoje) + interval '1 month')::date, p_dia); end if;
    insert into contas_fixas (user_id, loja_id, tipo, descricao, categoria, valor, dia, fornecedor_id, ativo, proximo)
    values (v_uid, v_loja, p_tipo, trim(p_descricao), coalesce(nullif(trim(p_categoria), ''), 'Outras'), round(p_valor, 2), p_dia, p_fornecedor_id, coalesce(p_ativo, true), v_prox)
    returning id into v_id;
  else
    update contas_fixas set loja_id = v_loja, tipo = p_tipo, descricao = trim(p_descricao),
      categoria = coalesce(nullif(trim(p_categoria), ''), 'Outras'), valor = round(p_valor, 2), dia = p_dia,
      fornecedor_id = p_fornecedor_id, ativo = coalesce(p_ativo, true),
      proximo = _dia_no_mes(proximo, p_dia)          -- mesmo mês, só muda o dia
    where id = p_id and user_id = v_uid
    returning id into v_id;
    if v_id is null then raise exception 'Conta fixa não encontrada'; end if;
  end if;
  return v_id;
end $$;

-- lança as contas fixas do mês atual que ainda não foram lançadas (pode chamar quantas vezes quiser)
create function public.gerar_contas_fixas() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_mes date := date_trunc('month', (now() at time zone 'America/Fortaleza'))::date;
  v_n int := 0;
  f record;
begin
  for f in select * from contas_fixas where user_id = v_uid and ativo and proximo < v_mes + interval '1 month'
           order by proximo for update loop
    while f.proximo < v_mes + interval '1 month' loop
      perform _lancar_contas(v_uid, f.loja_id, f.tipo, f.descricao, f.valor, f.proximo, 1, null, f.categoria,
                             f.fornecedor_id, null, 'Conta fixa', false, null);
      f.proximo := _dia_no_mes((date_trunc('month', f.proximo) + interval '1 month')::date, f.dia);
      v_n := v_n + 1;
    end loop;
    update contas_fixas set proximo = f.proximo where id = f.id;
  end loop;
  return v_n;
end $$;

-- ============ PREÇO DE ATACADO POR CLIENTE ============
create table public.tabelas_preco (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  nome text not null check (length(trim(nome)) > 0),
  desconto numeric(5,2) not null default 0 check (desconto between 0 and 90),  -- % em tudo que não tem preço próprio
  criado_em timestamptz not null default now()
);
create table public.tabela_preco_itens (
  tabela_id uuid not null references public.tabelas_preco on delete cascade,
  produto_id uuid not null references public.produtos on delete cascade,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  preco numeric(12,2) not null check (preco > 0),
  primary key (tabela_id, produto_id)
);
alter table public.tabelas_preco enable row level security;
alter table public.tabela_preco_itens enable row level security;
create policy dono_tudo on public.tabelas_preco for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy dono_tudo on public.tabela_preco_itens for all to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid()
              and exists (select 1 from tabelas_preco t where t.id = tabela_id and t.user_id = auth.uid())
              and exists (select 1 from produtos p where p.id = produto_id and p.user_id = auth.uid()));
grant select, insert, update, delete on public.tabelas_preco, public.tabela_preco_itens to authenticated;

alter table public.clientes add column tabela_id uuid references public.tabelas_preco on delete set null;

-- preço de um produto para o cliente: o da tabela dele, senão o desconto geral da tabela, senão o normal
create function public._preco_cliente(p_uid uuid, p_cliente uuid, p_produto uuid, p_preco numeric) returns numeric
language sql stable set search_path = public, pg_temp as $$
  select coalesce(
    (select i.preco from clientes c
       join tabelas_preco t on t.id = c.tabela_id and t.user_id = p_uid
       join tabela_preco_itens i on i.tabela_id = t.id and i.produto_id = p_produto
     where c.id = p_cliente and c.user_id = p_uid),
    (select round(p_preco * (1 - t.desconto / 100), 2) from clientes c
       join tabelas_preco t on t.id = c.tabela_id and t.user_id = p_uid
     where c.id = p_cliente and c.user_id = p_uid and t.desconto > 0),
    p_preco)
$$;

-- a venda passa a usar o preço do cliente (promoção continua valendo se sair mais barato)
create or replace function public._registrar_venda(
  p_uid uuid, p_loja_id uuid, p_itens jsonb, p_pagamentos jsonb, p_desconto numeric,
  p_cliente_id uuid, p_comprador text, p_troca numeric
) returns uuid
language plpgsql set search_path = public, pg_temp as $$
declare
  v_uid uuid := p_uid;
  v_loja uuid := _exigir_loja(p_uid, p_loja_id);
  v_caixa uuid := _caixa_aberto(p_uid, v_loja);
  v_venda uuid;
  v_entrada jsonb;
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
  v_comprador text := nullif(trim(p_comprador), '');
  r record;
begin
  if v_caixa is null then raise exception 'Abra o caixa antes de vender'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'A venda não tem itens';
  end if;
  if p_pagamentos is null or jsonb_typeof(p_pagamentos) <> 'array' or (jsonb_array_length(p_pagamentos) = 0 and p_troca is null) then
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
  v_entrada := case when p_troca is null then p_pagamentos
                    else jsonb_build_array(jsonb_build_object('forma', 'troca', 'valor', p_troca)) || p_pagamentos end;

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
  left join lateral _total_item(v_uid, p.id, q.quantidade, _preco_cliente(v_uid, p_cliente_id, p.id, p.preco_venda), p.unidade) t on true;

  if v_faltando > 0 then raise exception 'Produto não encontrado'; end if;
  if v_inativos > 0 then raise exception 'Há produto desativado na venda'; end if;
  if v_qtd_ruim > 0 then raise exception 'Quantidade inválida (produto por unidade não aceita fração)'; end if;
  if v_desconto < 0 or v_desconto > v_subtotal then raise exception 'Desconto inválido'; end if;
  v_total := v_subtotal - v_desconto;
  if p_troca is not null and v_total < p_troca then
    raise exception 'Na troca o cliente precisa levar pelo menos R$ % (o valor devolvido)', p_troca;
  end if;

  select coalesce(sum(valor), 0) into v_informado from _pagamentos(v_entrada);
  if v_informado > v_total then
    raise exception 'Os pagamentos somam R$ %, mais que o total da venda (R$ %)', v_informado, v_total;
  end if;
  if v_informado < v_total and not exists (select 1 from _pagamentos(v_entrada) where valor is null) then
    raise exception 'Faltam R$ % no pagamento', v_total - v_informado;
  end if;

  -- valor final de cada forma; a que veio sem valor fica com o restante
  select coalesce(jsonb_agg(jsonb_build_object('forma', forma, 'valor', coalesce(valor, v_total - v_informado)) order by forma), '[]'::jsonb)
    into v_pags
  from _pagamentos(v_entrada) where coalesce(valor, v_total - v_informado) > 0;

  select coalesce(sum((x->>'valor')::numeric) filter (where x->>'forma' = 'fiado'), 0),
         coalesce(sum((x->>'valor')::numeric) filter (where x->>'forma' = 'dinheiro'), 0)
    into v_fiado, v_dinheiro
  from jsonb_array_elements(v_pags) x;
  select recebido into v_recebido from _pagamentos(p_pagamentos) where forma = 'dinheiro';

  if p_cliente_id is not null and not exists (
       select 1 from clientes where id = p_cliente_id and user_id = v_uid and ativo) then
    raise exception 'Cliente não encontrado';
  end if;
  if v_comprador is not null and (p_cliente_id is null or not exists (
       select 1 from autorizados where cliente_id = p_cliente_id and user_id = v_uid and lower(nome) = lower(v_comprador))) then
    raise exception 'Essa pessoa não está autorizada na conta do cliente';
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

  insert into vendas (user_id, loja_id, caixa_id, cliente_id, comprador, forma_pagamento, subtotal, desconto, total, valor_recebido, troco)
  values (v_uid, v_loja, v_caixa, p_cliente_id, v_comprador,
          case jsonb_array_length(v_pags)
            when 0 then coalesce((select forma from _pagamentos(v_entrada) limit 1), 'dinheiro')
            when 1 then v_pags->0->>'forma'
            else 'misto' end,
          v_subtotal, v_desconto, v_total,
          case when v_dinheiro > 0 then coalesce(v_recebido, v_dinheiro) end,
          case when v_dinheiro > 0 then coalesce(v_recebido, v_dinheiro) - v_dinheiro else 0 end)
  returning id into v_venda;

  insert into venda_pagamentos (user_id, venda_id, forma, valor)
  select v_uid, v_venda, x->>'forma', (x->>'valor')::numeric from jsonb_array_elements(v_pags) x;

  insert into venda_itens (user_id, venda_id, produto_id, descricao, quantidade, preco_unitario, custo_unitario, total, promocao_id)
  select v_uid, v_venda, p.id, p.nome, q.quantidade, _preco_cliente(v_uid, p_cliente_id, p.id, p.preco_venda), _custo_produto(v_uid, p.id), t.total, t.promocao_id
  from _itens_agrupados(p_itens) q
  join produtos p on p.id = q.produto_id and p.user_id = v_uid
  cross join lateral _total_item(v_uid, p.id, q.quantidade, _preco_cliente(v_uid, p_cliente_id, p.id, p.preco_venda), p.unidade) t;

  for r in select produto_id, quantidade from _itens_agrupados(p_itens) loop
    perform _mover_venda(v_uid, r.produto_id, v_loja, -r.quantidade, 'venda', v_venda);
  end loop;

  if v_fiado > 0 then
    insert into fiado_lancamentos (user_id, cliente_id, tipo, valor, venda_id, caixa_id, loja_id, observacao)
    values (v_uid, p_cliente_id, 'compra', v_fiado, v_venda, v_caixa, v_loja, 'Comprado por ' || v_comprador);
  end if;

  return v_venda;
end $$;

-- lista de clientes com a tabela de preço no fim (mesmas colunas de antes)
create or replace view public.vw_fiado_saldos with (security_invoker = true) as
select c.id as cliente_id, c.nome, c.telefone, c.limite_fiado, c.ativo,
       coalesce(sum(case l.tipo when 'compra' then l.valor else -l.valor end), 0)::numeric(12,2) as saldo,
       max(l.criado_em) filter (where l.tipo = 'compra') as ultima_compra,
       max(l.criado_em) filter (where l.tipo = 'pagamento') as ultimo_pagamento,
       c.convenio,
       (select max(v.criado_em) from public.vendas v where v.cliente_id = c.id and v.cancelada_em is null) as ultima_venda,
       c.tabela_id
from public.clientes c
left join public.fiado_lancamentos l on l.cliente_id = c.id
group by c.id;

-- ============ PESQUISA DE SATISFAÇÃO ============
-- Cada pedido de avaliação é um link com código único; o cliente responde uma vez, sem login.
create table public.avaliacoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  loja_id uuid not null references public.lojas on delete cascade,
  venda_id uuid references public.vendas on delete set null,
  cliente_id uuid references public.clientes on delete set null,
  nota int check (nota between 1 and 5),
  comentario text check (length(comentario) <= 500),
  criado_em timestamptz not null default now(),
  respondida_em timestamptz
);
alter table public.avaliacoes enable row level security;
create policy dono_le on public.avaliacoes for select to authenticated using (user_id = auth.uid());
create policy dono_cria on public.avaliacoes for insert to authenticated
  with check (user_id = auth.uid() and nota is null
              and exists (select 1 from lojas l where l.id = loja_id and l.user_id = auth.uid())
              and (venda_id is null or exists (select 1 from vendas v where v.id = venda_id and v.user_id = auth.uid()))
              and (cliente_id is null or exists (select 1 from clientes c where c.id = cliente_id and c.user_id = auth.uid())));
create policy dono_apaga on public.avaliacoes for delete to authenticated using (user_id = auth.uid());
grant select, delete on public.avaliacoes to authenticated;
grant insert (loja_id, venda_id, cliente_id) on public.avaliacoes to authenticated;

-- o que a página pública mostra: só o nome da loja e se já foi respondida
create function public.avaliacao_publica(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('loja', l.nome, 'respondida', a.nota is not null,
                            'vencida', a.criado_em < now() - interval '30 days')
  from avaliacoes a join lojas l on l.id = a.loja_id where a.id = p_id
$$;

create function public.avaliar(p_id uuid, p_nota int, p_comentario text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_nota is null or p_nota not between 1 and 5 then raise exception 'Escolha de 1 a 5 estrelas'; end if;
  update avaliacoes set nota = p_nota, comentario = nullif(left(trim(p_comentario), 500), ''), respondida_em = now()
  where id = p_id and nota is null and criado_em >= now() - interval '30 days';
  if not found then raise exception 'Este link não vale mais (já respondido ou passou de 30 dias)'; end if;
end $$;

-- ============ PERMISSÕES ============
revoke execute on function public._dia_no_mes(date, int), public._preco_cliente(uuid, uuid, uuid, numeric)
  from public, anon, authenticated;
revoke execute on function public.salvar_conta_fixa(uuid, uuid, text, text, text, numeric, int, uuid, boolean),
  public.gerar_contas_fixas() from public, anon;
grant execute on function public.salvar_conta_fixa(uuid, uuid, text, text, text, numeric, int, uuid, boolean),
  public.gerar_contas_fixas() to authenticated;
revoke execute on function public.avaliacao_publica(uuid), public.avaliar(uuid, int, text) from public;
grant execute on function public.avaliacao_publica(uuid), public.avaliar(uuid, int, text) to anon, authenticated;

-- ============ BI ============
create view bi.avaliacoes as
select a.criado_em, a.respondida_em, l.nome as loja, c.nome as cliente, a.nota, a.comentario
from public.avaliacoes a join public.lojas l on l.id = a.loja_id left join public.clientes c on c.id = a.cliente_id;
grant select on bi.avaliacoes to bi_leitura;

commit;
