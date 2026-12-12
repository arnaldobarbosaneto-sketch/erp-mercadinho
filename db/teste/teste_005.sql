-- Roda DEPOIS de teste_004.sql e da migração 005.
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
       (select id from produtos where codigo_barras = '7891') arroz,
       (select id from clientes where nome = 'Dona Maria') maria,
       (select id from clientes where nome = 'Seu João') joao,
       (select resumo_caixa(id)->>'dinheiro_esperado' from lojas where nome = 'Loja principal')::numeric d0;

create function pg_temp.est(p_produto uuid) returns numeric language sql as $$
  select coalesce((select quantidade from estoques where produto_id = p_produto and loja_id = (select l1 from ids)), 0)
$$;

-- ===== 1. a ponte da 004 saiu; a chamada do app publicado (sem comprador) continua valendo =====
do $$ begin
  assert (select count(*) from pg_proc where proname = 'finalizar_venda') = 1, 'sobrou finalizar_venda antiga';
end $$;
select finalizar_venda(p_loja_id => l1, p_itens => format('[{"produto_id":"%s","quantidade":1}]', arroz)::jsonb,
                       p_pagamentos => '[{"forma":"pix"}]'::jsonb, p_desconto => 0) from ids;

-- ===== 2. importar produtos =====
do $$ declare r jsonb; begin
  r := importar_produtos((select l1 from ids), '[
    {"linha":2,"nome":"Sabão em barra","codigo_barras":"9001","unidade":"un","preco_venda":3.5,"preco_custo":2,"estoque":10},
    {"linha":3,"nome":"Arroz 1kg","codigo_barras":"7891","preco_venda":5,"estoque":50},
    {"linha":4,"nome":"Carne de sol","codigo_barras":"9002","unidade":"KG","preco_venda":45.9,"estoque":2.5},
    {"linha":5,"nome":"Fermento","preco_venda":4}]'::jsonb);
  assert r = '{"criados": 3, "atualizados": 1}', r::text;
  assert pg_temp.est((select id from produtos where codigo_barras = '9001')) = 10, 'estoque novo';
  assert pg_temp.est((select arroz from ids)) = 50, 'estoque ajustado';
  assert (select tipo from estoque_movimentos where produto_id = (select id from produtos where codigo_barras = '9001')) = 'saldo_inicial', 'saldo inicial';
  assert (select preco_custo from produtos where codigo_barras = '7891') = 3.90, 'custo mantido quando não vem';
end $$;
select pg_temp.deve_falhar(format($q$select importar_produtos('%s', '[{"linha":7,"nome":"Novo","codigo_barras":"9100","preco_venda":1},{"linha":8,"preco_venda":1}]'::jsonb)$q$, l1), 'Linha 8: falta o nome') from ids;
select pg_temp.deve_falhar(format($q$select importar_produtos('%s', '[{"nome":"X","preco_venda":1,"unidade":"CX"}]'::jsonb)$q$, l1), 'Linha 1: unidade') from ids;
select pg_temp.deve_falhar(format($q$select importar_produtos('%s', '[{"nome":"X","preco_venda":1,"estoque":1.5}]'::jsonb)$q$, l1), 'não aceita fração') from ids;
select pg_temp.deve_falhar(format($q$select importar_produtos('%s', '[{"nome":"X"}]'::jsonb)$q$, l1), 'preço de venda inválido') from ids;
do $$ begin assert not exists (select 1 from produtos where codigo_barras = '9100'), 'importação com erro gravou parte'; end $$;

-- ===== 3. importar clientes =====
do $$ declare r jsonb; begin
  r := importar_clientes((select l1 from ids), '[
    {"nome":"Zé da Esquina","telefone":"84 98888-0000","saldo":20},
    {"nome":"dona maria","telefone":"84 97777-0000","saldo":99}]'::jsonb);
  assert r = '{"criados": 1, "atualizados": 1}', r::text;
  assert (select saldo from vw_fiado_saldos where nome = 'Zé da Esquina') = 20, 'saldo trazido';
  assert (select loja_id from fiado_lancamentos f join clientes c on c.id = f.cliente_id where c.nome = 'Zé da Esquina') = (select l1 from ids), 'loja do saldo';
  assert (select saldo from vw_fiado_saldos where nome = 'Dona Maria') = 15, 'saldo de quem já existe não muda';
  assert (select telefone from clientes where nome = 'Dona Maria') = '84 97777-0000', 'telefone atualizado';
end $$;

-- ===== 4. kits: a cesta baixa os itens =====
insert into produtos (codigo_barras, nome, unidade, preco_venda) values ('9500', 'Cesta básica', 'UN', 20);
insert into kit_itens (kit_id, produto_id, quantidade)
select (select id from produtos where codigo_barras = '9500'), arroz, 2 from ids
union all select (select id from produtos where codigo_barras = '9500'), (select id from produtos where codigo_barras = '9001'), 1;
create temp table vk as
select finalizar_venda(l1, format('[{"produto_id":"%s","quantidade":1}]', (select id from produtos where codigo_barras = '9500'))::jsonb, '[{"forma":"pix"}]'::jsonb) id from ids;
do $$ begin
  assert pg_temp.est((select arroz from ids)) = 48, 'arroz da cesta';
  assert pg_temp.est((select id from produtos where codigo_barras = '9001')) = 9, 'sabão da cesta';
  assert pg_temp.est((select id from produtos where codigo_barras = '9500')) = 0, 'a cesta não tem estoque próprio';
  assert (select total = 20 and custo_unitario = 9.80 from venda_itens where venda_id = (select id from vk)), 'preço e custo da cesta';
end $$;
select cancelar_venda(id) from vk;
do $$ begin assert pg_temp.est((select arroz from ids)) = 50 and pg_temp.est((select id from produtos where codigo_barras = '9001')) = 10, 'cancelar devolve os itens'; end $$;

-- ===== 5. autorizados na conta =====
insert into autorizados (cliente_id, nome) select maria, 'Joãozinho' from ids;
create temp table va as
select finalizar_venda(l1, format('[{"produto_id":"%s","quantidade":1}]', arroz)::jsonb, '[{"forma":"fiado"}]'::jsonb, 0, maria, ' joãozinho ') id from ids;
do $$ begin
  assert (select comprador from vendas where id = (select id from va)) = 'joãozinho', 'comprador';
  assert (select observacao from fiado_lancamentos where venda_id = (select id from va)) = 'Comprado por joãozinho', 'extrato com o comprador';
end $$;
select pg_temp.deve_falhar(format($q$select finalizar_venda('%s', '[{"produto_id":"%s","quantidade":1}]'::jsonb, '[{"forma":"fiado"}]'::jsonb, 0, '%s', 'Estranho')$q$, l1, arroz, maria), 'não está autorizada') from ids;
select pg_temp.deve_falhar(format($q$select finalizar_venda('%s', '[{"produto_id":"%s","quantidade":1}]'::jsonb, '[{"forma":"pix"}]'::jsonb, 0, null, 'Joãozinho')$q$, l1, arroz), 'não está autorizada') from ids;

-- ===== 6. troca =====
create temp table vt as
select finalizar_venda(l1, format('[{"produto_id":"%s","quantidade":2}]', arroz)::jsonb, '[{"forma":"pix"}]'::jsonb) id from ids;  -- 10,00
-- devolve 1 arroz (5,00) e leva 2 sabões (7,00): 5 de troca + 2 em dinheiro
create temp table vt2 as
select trocar(l1, vt.id, jsonb_build_array(jsonb_build_object('venda_item_id', i.id, 'quantidade', 1)),
              format('[{"produto_id":"%s","quantidade":2}]', (select id from produtos where codigo_barras = '9001'))::jsonb,
              '[{"forma":"dinheiro"}]'::jsonb) id
from ids, vt, venda_itens i where i.venda_id = vt.id;
do $$ begin
  assert (select forma = 'troca' and valor = 5 and venda_troca_id = (select id from vt2) from devolucoes where venda_id = (select id from vt)), 'devolução de troca';
  assert (select forma_pagamento from vendas where id = (select id from vt2)) = 'misto', 'venda mista';
  assert (select jsonb_object_agg(forma, valor) from venda_pagamentos where venda_id = (select id from vt2)) = '{"troca": 5.00, "dinheiro": 2.00}', 'pagamentos da troca';
  assert pg_temp.est((select arroz from ids)) = 48, 'arroz voltou';   -- 50 (importado) - 1 (fiado) - 2 (venda) + 1 (troca)
  assert pg_temp.est((select id from produtos where codigo_barras = '9001')) = 8, 'sabão saiu';
end $$;
select pg_temp.deve_falhar(format($q$select trocar('%s', '%s', '[{"venda_item_id":"%s","quantidade":1}]'::jsonb, '[{"produto_id":"%s","quantidade":1}]'::jsonb, '[{"forma":"pix"}]'::jsonb)$q$,
  l1, vt.id, i.id, (select id from produtos where codigo_barras = '9001')), 'precisa levar pelo menos R$ 5.00') from ids, vt, venda_itens i where i.venda_id = vt.id;
do $$ begin assert (select count(*) from devolucoes where venda_id = (select id from vt)) = 1, 'troca recusada deixou devolução'; end $$;
select pg_temp.deve_falhar(format('select cancelar_venda(%L)', id), 'Venda de troca não pode ser cancelada') from vt2;
select pg_temp.deve_falhar(format($q$select devolver_itens('%s', '%s', '[{"venda_item_id":"%s","quantidade":1}]'::jsonb, 'troca')$q$, l1, vt.id, i.id), 'Forma de devolução inválida')
from ids, vt, venda_itens i where i.venda_id = vt.id;
select pg_temp.deve_falhar(format($q$select finalizar_venda('%s', '[{"produto_id":"%s","quantidade":1}]'::jsonb, '[{"forma":"troca","valor":5}]'::jsonb)$q$, l1, arroz), 'Forma de pagamento inválida') from ids;
do $$ declare f jsonb := fluxo_caixa(current_date, current_date, (select l1 from ids)); begin
  assert (select sum(valor) from venda_pagamentos vp join vendas v on v.id = vp.venda_id where v.cancelada_em is null and vp.forma not in ('fiado', 'troca') and v.loja_id = (select l1 from ids))
         = (f->'por_origem'->>'vendas')::numeric, 'fluxo sem a troca';
  assert (f->'por_origem'->>'devolucoes')::numeric = 44, 'devolução de troca não sai do caixa';
end $$;

-- ===== 7. ficha do cliente, limite sugerido e última compra =====
do $$ declare m jsonb := ficha_cliente((select maria from ids)); j jsonb := ficha_cliente((select joao from ids)); begin
  assert (m->>'qtd_compras')::int > 0 and (m->>'total_gasto')::numeric > 0, 'ficha';
  assert (m->>'limite_sugerido')::numeric = ceil((m->>'maior_mes_fiado')::numeric / 10) * 10, format('limite %s', m);
  assert j->'limite_sugerido' = 'null'::jsonb, 'sem pagamento não sugere limite';
  assert (select ultima_venda is not null and not convenio from vw_fiado_saldos where nome = 'Dona Maria'), 'última venda';
end $$;

-- ===== 8. avise quando chegar =====
insert into avisos (cliente_id, produto_id) select joao, (select id from produtos where codigo_barras = '9002') from ids;  -- carne tem estoque
insert into avisos (cliente_id, produto_id) select joao, (select id from produtos where nome = 'Fermento') from ids;       -- fermento não
do $$ begin
  assert (select count(*) from vw_avisos_prontos) = 1 and (select produto from vw_avisos_prontos) = 'Carne de sol', 'aviso pronto';
end $$;
update avisos set avisado_em = now() where produto_id = (select id from produtos where codigo_barras = '9002');
do $$ begin assert (select count(*) from vw_avisos_prontos) = 0, 'aviso feito some'; end $$;

-- ===== 9. segurança =====
select pg_temp.deve_falhar($q$select _registrar_venda(auth.uid(), null, '[]', '[]', 0, null, null, 1)$q$, 'permission denied');
create temp table outro as select (select id from produtos where codigo_barras = '9500') cesta, (select id from produtos where codigo_barras = '0123') mortadela, maria, l1 from ids;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin
  assert (select count(*) from autorizados) + (select count(*) from kit_itens) + (select count(*) from avisos) + (select count(*) from vw_avisos_prontos) = 0, 'vazou cadastro';
end $$;
select pg_temp.deve_falhar(format('select ficha_cliente(%L)', maria), 'Cliente não encontrado') from outro;
select pg_temp.deve_falhar(format($q$select importar_produtos('%s', '[{"nome":"X","preco_venda":1}]'::jsonb)$q$, l1), 'Loja não encontrada') from outro;
insert into kit_itens (kit_id, produto_id, quantidade) select cesta, mortadela, 1 from outro;   -- item alheio na cesta de outra conta
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ declare
  antes numeric := pg_temp.est((select mortadela from outro));
  x uuid := finalizar_venda((select l1 from ids), format('[{"produto_id":"%s","quantidade":1}]', (select cesta from outro))::jsonb, '[{"forma":"pix"}]'::jsonb);
begin
  assert pg_temp.est((select mortadela from outro)) = antes, 'item colocado por outra conta mexeu no estoque';
end $$;
reset role;

\echo TESTES DA 005 PASSARAM
