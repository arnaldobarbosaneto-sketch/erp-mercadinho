-- Roda DEPOIS de teste_002.sql e da migração 003.
\set ON_ERROR_STOP on
\set QUIET on

create function pg_temp.deve_falhar(p_sql text, p_trecho text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'ERA PRA FALHAR: %', p_sql;
exception when others then
  if sqlerrm like 'ERA PRA FALHAR%' or position(p_trecho in sqlerrm) = 0 then
    raise exception 'Erro errado em [%]: %', p_sql, sqlerrm;
  end if;
end $$;

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

create temp table ids as
select (select id from lojas where nome = 'Loja principal') l1,
       (select id from fornecedores limit 1) forn,
       (select id from produtos where codigo_barras = '7891') arroz,
       (select id from clientes where nome = 'Dona Maria') maria;

-- ===== 1. o fiado antigo ganhou loja =====
do $$ begin
  assert (select count(*) from fiado_lancamentos where loja_id is null) = 0, 'fiado sem loja';
end $$;

-- ===== 2. parcelas mensais: a última absorve o arredondamento =====
select lancar_contas(l1, 'pagar', 'Aluguel', 100, '2027-01-31', 3, null, 'Aluguel') from ids;
do $$ begin
  assert (select array_agg(valor order by vencimento) from contas where descricao like 'Aluguel%') = '{33.33,33.33,33.34}', 'valores das parcelas';
  assert (select array_agg(vencimento order by vencimento) from contas where descricao like 'Aluguel%')
         = '{2027-01-31,2027-02-28,2027-03-31}'::date[], 'vencimentos mensais';
  assert exists (select 1 from contas where descricao = 'Aluguel (2/3)' and parcela = 2 and parcelas = 3), 'descrição da parcela';
end $$;
select lancar_contas(l1, 'pagar', 'Frete', 90, current_date, 3, 15) from ids;
do $$ begin
  assert (select array_agg(vencimento - current_date order by vencimento) from contas where descricao like 'Frete%') = '{0,15,30}', 'intervalo em dias';
end $$;
select pg_temp.deve_falhar(format($q$select lancar_contas('%s', 'pagar', 'X', 10, current_date, 2, null, 'Outras', null, null, true, 'pix')$q$, l1), 'não pode ser parcelada') from ids;
select pg_temp.deve_falhar(format($q$select lancar_contas('%s', 'pagar', 'X', 0, current_date)$q$, l1), 'maior que zero') from ids;
select pg_temp.deve_falhar(format($q$select lancar_contas('%s', 'gastar', 'X', 10, current_date)$q$, l1), 'Tipo inválido') from ids;
select pg_temp.deve_falhar(format($q$select lancar_contas('%s', 'pagar', 'X', 10, current_date, 0)$q$, l1), 'parcelas inválido') from ids;

-- ===== 3. pagar com o dinheiro da gaveta e estornar =====
create temp table energia as
select (lancar_contas(l1, 'pagar', 'Energia', 150, current_date, 1, null, 'Energia'))[1] id from ids;
create temp table antes as select (resumo_caixa(l1)->>'dinheiro_esperado')::numeric v from ids;
select pg_temp.deve_falhar(format('select pagar_conta(%L, %L, null, null, true)', id, 'pix'), 'Só dinheiro') from energia;
select pagar_conta(id, 'dinheiro', null, null, true) from energia;
do $$ begin
  assert (resumo_caixa((select l1 from ids))->>'dinheiro_esperado')::numeric = (select v from antes) - 150, 'saiu da gaveta';
  assert (select pago_em = current_date and valor_pago = 150 and caixa_movimento_id is not null from contas where id = (select id from energia)), 'conta paga';
end $$;
select pg_temp.deve_falhar(format('select pagar_conta(%L, %L)', id, 'pix'), 'já paga') from energia;

-- conta paga não muda nem some por fora
update contas set valor = 1 where id = (select id from energia);
delete from contas where id = (select id from energia);
do $$ begin
  assert (select valor from contas where id = (select id from energia)) = 150, 'conta paga mudou por fora';
end $$;
select pg_temp.deve_falhar(format('update contas set loja_id = %L', l1), 'permission denied') from ids;
select pg_temp.deve_falhar($q$update contas set pago_em = current_date, valor_pago = 1$q$, 'permission denied');
select pg_temp.deve_falhar($q$insert into contas (loja_id, tipo, descricao, valor, vencimento) select l1, 'pagar', 'x', 1, current_date from ids$q$, 'permission denied');

select estornar_conta(id) from energia;
do $$ begin
  assert (resumo_caixa((select l1 from ids))->>'dinheiro_esperado')::numeric = (select v from antes), 'estorno devolveu à gaveta';
  assert (select pago_em is null and caixa_movimento_id is null from contas where id = (select id from energia)), 'conta reaberta';
end $$;
select pg_temp.deve_falhar(format('select estornar_conta(%L)', id), 'não está paga') from energia;

-- conta em aberto pode ser corrigida e apagada
update contas set valor = 160, descricao = 'Energia dezembro' where id = (select id from energia);
delete from contas where descricao = 'Frete (3/3)';
do $$ begin
  assert (select valor from contas where id = (select id from energia)) = 160, 'correção';
  assert not exists (select 1 from contas where descricao = 'Frete (3/3)'), 'apagou em aberto';
end $$;

-- ===== 4. compra gera contas a pagar, tudo ou nada =====
create temp table c1 as
select registrar_compra(l1, format('[{"produto_id":"%s","quantidade":10,"custo_unitario":4}]', arroz)::jsonb, forn, '777', null, null,
                        '{"parcelas":2,"primeiro_vencimento":"2027-02-10","intervalo_dias":30}') id from ids;
do $$ begin
  assert (select count(*) from contas where entrada_id = (select id from c1)) = 2, 'duas parcelas';
  assert (select sum(valor) from contas where entrada_id = (select id from c1)) = (select total from entradas where id = (select id from c1)), 'soma = nota';
  assert (select bool_and(categoria = 'Mercadoria' and fornecedor_id is not null and descricao like 'Compra Atacadão Natal nota 777%')
          from contas where entrada_id = (select id from c1)), 'dados da conta da compra';
  assert (select array_agg(vencimento order by vencimento) from contas where entrada_id = (select id from c1)) = '{2027-02-10,2027-03-12}'::date[], 'vencimentos da compra';
end $$;
create temp table c2 as
select registrar_compra(l1, format('[{"produto_id":"%s","quantidade":2,"custo_unitario":5}]', arroz)::jsonb, null, null, null, null,
                        '{"pago":true,"forma":"pix"}') id from ids;
do $$ begin
  assert (select pago_em = current_date and valor_pago = 10 and forma_pagamento = 'pix' and descricao = 'Compra'
          from contas where entrada_id = (select id from c2)), 'compra à vista já paga';
end $$;
create temp table n_entradas as select count(*) n from entradas;
select pg_temp.deve_falhar(format($q$select registrar_compra('%s', '[{"produto_id":"%s","quantidade":1,"custo_unitario":1}]', null, null, null, null, '{"parcelas":0}')$q$, l1, arroz), 'parcelas inválido') from ids;
do $$ begin
  assert (select count(*) from entradas) = (select n from n_entradas), 'compra com erro deixou entrada';
end $$;
select registrar_compra(l1, format('[{"produto_id":"%s","quantidade":1,"custo_unitario":1}]', arroz)::jsonb) from ids;  -- sem pagamento: sem conta

-- ===== 5. fluxo de caixa =====
select receber_fiado(l1, maria, 1, 'pix') from ids;
do $$ declare f jsonb; v_vendas numeric; v_fiado numeric; begin
  select fluxo_caixa(current_date, current_date, l1) into f from ids;
  select coalesce(sum(vp.valor), 0) into v_vendas from venda_pagamentos vp join vendas v on v.id = vp.venda_id
   where v.cancelada_em is null and vp.forma <> 'fiado' and v.loja_id = (select l1 from ids);
  select coalesce(sum(valor), 0) into v_fiado from fiado_lancamentos where tipo = 'pagamento' and loja_id = (select l1 from ids);
  assert (f->>'entradas')::numeric = v_vendas + v_fiado, 'entradas = vendas na hora + fiado recebido: ' || f::text;
  assert (f->>'saidas')::numeric = 10, 'saídas = compra paga';
  assert (f->>'a_pagar')::numeric = 160 + 30, 'a pagar no período (energia + frete 1/3)';
  assert (f->'vencidas_pagar'->>'qtd')::int = 0, 'nada vencido';
  assert (select loja_id from fiado_lancamentos order by criado_em desc limit 1) = (select l1 from ids), 'fiado novo com loja';
end $$;

-- ===== 6. resultado do mês =====
do $$ declare d jsonb; p jsonb; begin
  select dre(date_trunc('month', current_date)::date, current_date, l1), painel(date_trunc('month', current_date)::date, current_date, l1)
    into d, p from ids;
  assert (d->>'lucro_bruto')::numeric = (p->>'lucro_bruto')::numeric, 'lucro bruto igual ao painel';
  assert (d->>'receita_liquida')::numeric = (p->>'faturamento')::numeric, 'receita igual ao faturamento';
  assert (d->>'despesas')::numeric = 160 + 30, 'despesas sem mercadoria (energia + frete 1/3)';
  assert (d->>'resultado')::numeric = (d->>'lucro_bruto')::numeric - 190, 'resultado';
  assert jsonb_array_length(d->'despesas_por_categoria') = 2, 'por categoria';
end $$;

-- ===== 7. outro usuário =====
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from contas) = 0, 'vazou conta'; end $$;
select pg_temp.deve_falhar(format('select pagar_conta(%L, %L)', id, 'pix'), 'Conta não encontrada') from energia;
select pg_temp.deve_falhar(format('select estornar_conta(%L)', id), 'Conta não encontrada') from energia;
select pg_temp.deve_falhar(format($q$select lancar_contas('%s', 'pagar', 'X', 10, current_date)$q$, l1), 'Loja não encontrada') from ids;
select pg_temp.deve_falhar(format($q$select fluxo_caixa(current_date, current_date, '%s')$q$, l1), 'Loja não encontrada') from ids;
reset role;

set role bi_leitura;
do $$ begin
  assert (select count(*) from bi.contas where situacao = 'paga') = 1, 'bi.contas';
end $$;
reset role;

\echo TESTES DA 003 PASSARAM
