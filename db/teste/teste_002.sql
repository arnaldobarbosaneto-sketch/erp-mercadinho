-- Roda DEPOIS de: supabase_stub.sql, 001_inicial.sql, teste.sql (que deixa dados do jeito antigo) e 002.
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

-- ===== 1. a migração levou os dados antigos para a "Loja principal" =====
do $$ begin
  assert (select count(*) from lojas) = 1 and (select nome from lojas) = 'Loja principal', 'loja principal';
  assert (select quantidade from vw_estoque where nome = 'Arroz 1kg') = 3, 'estoque arroz migrado';
  assert (select quantidade from vw_estoque where nome = 'Queijo coalho') = 2.150, 'estoque queijo migrado';
  assert (select count(*) from caixas where loja_id is null) = 0, 'caixa sem loja';
  assert (select count(*) from vendas where loja_id is null) = 0, 'venda sem loja';
  assert (select count(*) from venda_pagamentos) = 3, 'pagamentos migrados';
  assert (select sum(valor) from venda_pagamentos where forma = 'fiado') = 25, 'pagamento fiado migrado';
  assert (select saldo from vw_fiado_saldos where nome = 'Dona Maria') = 10, 'fiado intacto';
  assert not exists (
    select 1 from estoques e
    where e.quantidade <> coalesce((select sum(quantidade) from estoque_movimentos m
                                    where m.produto_id = e.produto_id and m.loja_id = e.loja_id), 0)
  ), 'histórico não bate com o estoque (migração)';
end $$;

create temp table ids as
select (select id from lojas) l1,
       (select id from produtos where codigo_barras = '7891') arroz,
       (select id from produtos where codigo_barras = '2001') queijo,
       (select id from clientes where nome = 'Dona Maria') maria;
insert into lojas (nome) values ('Loja 2');
alter table ids add column l2 uuid;
update ids set l2 = (select id from lojas where nome = 'Loja 2');
insert into fornecedores (nome, documento) values ('Atacadão Natal', '00.000.000/0001-00');
alter table ids add column forn uuid;
update ids set forn = (select id from fornecedores);

-- ===== 2. um caixa aberto por loja =====
select abrir_caixa(l1, 50) from ids;
select pg_temp.deve_falhar(format('select abrir_caixa(%L, 10)', l1), 'Já existe um caixa aberto') from ids;
select abrir_caixa(l2, 30) from ids;

-- ===== 3. entrada de mercadoria e custo médio =====
select registrar_entrada(l1, format('[{"produto_id":"%s","quantidade":10,"custo_unitario":4},
                                      {"produto_id":"%s","quantidade":1.5,"custo_unitario":30,"validade":"%s"}]',
                                     arroz, queijo, current_date + 10)::jsonb, forn, 'NF 123') from ids;
do $$ begin
  assert (select quantidade from vw_estoque v join ids on v.loja_id = ids.l1 where nome = 'Arroz 1kg') = 13, 'entrada arroz';
  -- (3 x 3,50 + 10 x 4,00) / 13 = 3,88
  assert (select preco_custo from produtos where codigo_barras = '7891') = 3.88, 'custo médio arroz';
  -- (2,15 x 28 + 1,5 x 30) / 3,65 = 28,82
  assert (select preco_custo from produtos where codigo_barras = '2001') = 28.82, 'custo médio queijo';
  assert (select total from entradas) = 85, 'total da entrada';
  assert (select count(*) from entrada_itens) = 2, 'itens da entrada';
end $$;
select pg_temp.deve_falhar(format($q$select registrar_entrada('%s', '[{"produto_id":"%s","quantidade":1.5,"custo_unitario":4}]')$q$, l1, arroz), 'não aceita fração') from ids;
select pg_temp.deve_falhar(format($q$select registrar_entrada('%s', '[]')$q$, l1), 'não tem itens') from ids;
select pg_temp.deve_falhar(format($q$select registrar_entrada('%s', '[{"produto_id":"%s","quantidade":1,"custo_unitario":-1}]')$q$, l1, arroz), 'Custo inválido') from ids;
select pg_temp.deve_falhar(format($q$select registrar_entrada('%s', '[{"produto_id":"%s","quantidade":1,"custo_unitario":1}]', '00000000-0000-0000-0000-000000000000')$q$, l1, arroz), 'Fornecedor não encontrado') from ids;

-- ===== 4. venda baixa o estoque só da loja dela =====
create temp table v2 as
select finalizar_venda(l2, format('[{"produto_id":"%s","quantidade":2}]', arroz)::jsonb, 'pix') id from ids;
do $$ begin
  assert (select quantidade from vw_estoque v join ids on v.loja_id = ids.l2 where nome = 'Arroz 1kg') = -2, 'estoque loja 2 (pode ficar negativo)';
  assert (select quantidade from vw_estoque v join ids on v.loja_id = ids.l1 where nome = 'Arroz 1kg') = 13, 'loja 1 intacta';
  assert (select loja_id from vendas where id = (select id from v2)) = (select l2 from ids), 'venda na loja 2';
  assert (select forma from venda_pagamentos where venda_id = (select id from v2)) = 'pix', 'pagamento gravado';
end $$;
select pg_temp.deve_falhar(format($q$select finalizar_venda('%s', '[{"produto_id":"%s","quantidade":1}]', 'pix')$q$, l1, arroz), 'ERA PRA FALHAR')
  from ids where false;  -- (loja 1 tem caixa aberto; venda lá é permitida)

-- ===== 5. transferência, inventário e mínimo =====
select transferir_estoque(l1, l2, arroz, 5) from ids;
do $$ begin
  assert (select quantidade from vw_estoque v join ids on v.loja_id = ids.l1 where nome = 'Arroz 1kg') = 8, 'transferência saiu';
  assert (select quantidade from vw_estoque v join ids on v.loja_id = ids.l2 where nome = 'Arroz 1kg') = 3, 'transferência entrou';
end $$;
select pg_temp.deve_falhar(format('select transferir_estoque(%L, %L, %L, 1)', l1, l1, arroz), 'lojas diferentes') from ids;
select pg_temp.deve_falhar(format('select transferir_estoque(%L, %L, %L, 0.5)', l1, l2, arroz), 'não aceita fração') from ids;
do $$ begin
  assert (select ajustar_estoque(l1, arroz, 7, 'contagem') from ids) = -1, 'ajuste devolve a diferença';
  assert (select quantidade from vw_estoque v join ids on v.loja_id = ids.l1 where nome = 'Arroz 1kg') = 7, 'ajuste aplicado';
end $$;
select pg_temp.deve_falhar(format('select ajustar_estoque(%L, %L, -1)', l1, arroz), 'Quantidade inválida') from ids;
select definir_estoque_minimo(l1, arroz, 10) from ids;
do $$ declare p1 jsonb; p2 jsonb; todas jsonb; begin
  select painel(current_date, current_date, l1), painel(current_date, current_date, l2), painel(current_date, current_date)
    into p1, p2, todas from ids;
  assert jsonb_array_length(p1->'abaixo_minimo') = 1, 'mínimo loja 1';
  assert jsonb_array_length(p2->'abaixo_minimo') = 0, 'mínimo só na loja 1';
  assert jsonb_array_length(p1->'vencendo') = 1 and p1->'vencendo'->0->>'nome' = 'Queijo coalho', 'vencendo';
  assert jsonb_array_length(p2->'vencendo') = 0, 'vencendo só na loja 1';
  assert (p2->>'faturamento')::numeric = 10, 'faturamento loja 2';
  assert (todas->>'faturamento')::numeric = (p1->>'faturamento')::numeric + 10, 'todas as lojas somadas';
  assert jsonb_array_length(todas->'por_loja') = 2, 'por loja';
end $$;

-- ===== 6. caixa por loja, fiado e cancelamento =====
select receber_fiado(l1, maria, 5, 'dinheiro') from ids;
do $$ begin
  assert (resumo_caixa((select l1 from ids))->>'dinheiro_esperado')::numeric = 55, 'esperado loja 1';
  assert (resumo_caixa((select l2 from ids))->'por_forma'->>'pix')::numeric = 10, 'por forma loja 2';
end $$;
select cancelar_venda(id) from v2;
do $$ begin
  assert (select quantidade from vw_estoque v join ids on v.loja_id = ids.l2 where nome = 'Arroz 1kg') = 5, 'cancelamento devolve na loja 2';
end $$;
select fechar_caixa(l2, 30) from ids;
do $$ begin
  assert resumo_caixa((select l2 from ids)) is null, 'loja 2 fechada';
  assert resumo_caixa((select l1 from ids)) is not null, 'loja 1 continua aberta';
end $$;

-- ===== 7. histórico sempre bate com o estoque =====
do $$ begin
  assert not exists (
    select 1 from estoques e
    where e.quantidade <> coalesce((select sum(quantidade) from estoque_movimentos m
                                    where m.produto_id = e.produto_id and m.loja_id = e.loja_id), 0)
  ), 'histórico não bate com o estoque';
end $$;

-- ===== 8. o app não grava direto em estoque, entradas nem pagamentos =====
select pg_temp.deve_falhar(format('insert into estoques (produto_id, loja_id, quantidade) values (%L, %L, 99)', arroz, l1), 'permission denied') from ids;
select pg_temp.deve_falhar('update estoques set quantidade = 99', 'permission denied');
select pg_temp.deve_falhar(format('insert into entradas (loja_id, data, total) values (%L, current_date, 1)', l1), 'permission denied') from ids;
select pg_temp.deve_falhar('delete from venda_pagamentos', 'permission denied');

-- ===== 9. outro usuário não mexe nas minhas lojas =====
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin
  assert (select count(*) from lojas) = 0 and (select count(*) from vw_estoque) = 0 and (select count(*) from fornecedores) = 0, 'vazou';
end $$;
select pg_temp.deve_falhar(format('select abrir_caixa(%L, 1)', l1), 'Loja não encontrada') from ids;
select pg_temp.deve_falhar(format('select painel(current_date, current_date, %L)', l1), 'Loja não encontrada') from ids;
insert into lojas (nome) values ('Loja do outro');
select pg_temp.deve_falhar(format('select transferir_estoque((select id from lojas), %L, %L, 1)', l1, arroz), 'Loja não encontrada') from ids;
select pg_temp.deve_falhar(format('select ajustar_estoque((select id from lojas), %L, 1)', arroz), 'Produto não encontrado') from ids;
reset role;

-- ===== 10. BI =====
set role bi_leitura;
do $$ begin
  assert (select count(*) from bi.lojas) = 3, 'bi.lojas';
  assert (select count(*) from bi.compras) = 2, 'bi.compras';
  assert (select sum(quantidade) from bi.estoque where produto = 'Arroz 1kg' and loja = 'Loja principal') = 7, 'bi.estoque';
  assert (select count(*) from bi.movimentos_estoque) > 0, 'bi.movimentos_estoque';
  assert (select count(*) from bi.pagamentos where loja = 'Loja 2') = 0, 'bi.pagamentos sem canceladas';
end $$;
reset role;

\echo TESTES DA 002 PASSARAM
