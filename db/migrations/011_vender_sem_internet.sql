-- ERP Mercadinho — migração 011: vender sem internet.
-- Cada venda leva um código único gerado no aparelho: se a mesma venda chegar duas vezes (internet caiu no meio),
-- ela é gravada uma vez só. Vendas guardadas sem internet sobem com a hora em que foram feitas.
-- Rode UMA vez no SQL Editor do Supabase (depois da 010).

begin;

alter table public.vendas add column chave uuid;
create unique index vendas_chave on public.vendas (user_id, chave) where chave is not null;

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
      -- venda feita sem internet já foi conferida no aparelho pelo último saldo guardado: entra e fica registrada
      if coalesce(current_setting('erp.venda_offline', true), '') = '1' then
        perform _registrar(v_uid, v_loja, 'Fiado acima do limite (venda sem internet)',
                           jsonb_build_object('cliente', (select nome from clientes where id = p_cliente_id), 'deve', v_saldo, 'compra', v_fiado, 'limite', v_limite));
      else
        raise exception 'Limite de fiado excedido: deve R$ %, limite R$ %', v_saldo, v_limite;
      end if;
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

create function public.finalizar_venda_chave(
  p_chave uuid,
  p_quando timestamptz,
  p_offline boolean,
  p_loja_id uuid,
  p_itens jsonb,
  p_pagamentos jsonb,
  p_desconto numeric default 0,
  p_cliente_id uuid default null,
  p_comprador text default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_id uuid;
  v_quando timestamptz;
begin
  if p_chave is null then raise exception 'Venda sem código'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_chave::text, 0));
  select id into v_id from vendas where user_id = v_uid and chave = p_chave;
  if v_id is not null then return v_id; end if;   -- já tinha chegado

  perform set_config('erp.venda_offline', case when p_offline then '1' else '' end, true);
  v_id := _registrar_venda(v_uid, p_loja_id, p_itens, p_pagamentos, p_desconto, p_cliente_id, p_comprador, null);
  perform set_config('erp.venda_offline', '', true);

  -- hora real da venda (relógio do aparelho limitado aos últimos 7 dias, nunca no futuro)
  v_quando := least(greatest(coalesce(p_quando, now()), now() - interval '7 days'), now());
  update vendas set chave = p_chave, criado_em = v_quando where id = v_id;
  update fiado_lancamentos set criado_em = v_quando where venda_id = v_id;
  return v_id;
end $$;

revoke execute on function public.finalizar_venda_chave(uuid, timestamptz, boolean, uuid, jsonb, jsonb, numeric, uuid, text) from public, anon;
grant execute on function public.finalizar_venda_chave(uuid, timestamptz, boolean, uuid, jsonb, jsonb, numeric, uuid, text) to authenticated;

commit;
