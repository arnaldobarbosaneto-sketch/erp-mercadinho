-- Roda DEPOIS de teste_003.sql e da migração 004.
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

insert into produtos (codigo_barras, nome, unidade, preco_custo, preco_venda) values ('0123', 'Mortadela', 'KG', 25, 39.90);

create temp table ids as
select (select id from lojas where nome = 'Loja principal') l1,
       (select id from lojas where nome = 'Loja 2') l2,
       (select id from produtos where codigo_barras = '7891') arroz,
       (select id from produtos where codigo_barras = '2001') queijo,
       (select id from produtos where codigo_barras = '0123') mortadela,
       (select id from clientes where nome = 'Dona Maria') maria,
       (select resumo_caixa(id)->>'dinheiro_esperado' from lojas where nome = 'Loja principal')::numeric d0;

-- ===== 1. migração =====
do $$ begin
  assert (select count(*) from fiado_lancamentos where loja_id is null) = 0, 'fiado sem loja';
  assert not exists (select 1 from pg_trigger where tgname = 'fiado_loja_do_caixa'), 'gatilho provisório ficou';
end $$;

-- ===== 2. promoções: cadastro direto, regras no banco =====
insert into promocoes (produto_id, tipo, leve, pague) select arroz, 'leve_pague', 3, 2 from ids;
insert into promocoes (produto_id, tipo, preco, a_partir_de) select queijo, 'preco', 36, 1 from ids;   -- atacado: a partir de 1 kg
insert into promocoes (produto_id, tipo, preco, inicio, fim) select arroz, 'preco', 1, current_date - 10, current_date - 1 from ids;  -- acabou
insert into promocoes (produto_id, tipo, preco, inicio) select arroz, 'preco', 1, current_date + 1 from ids;                        -- ainda não começou
insert into promocoes (produto_id, tipo, preco, ativo) select arroz, 'preco', 1, false from ids;                                    -- desligada
select pg_temp.deve_falhar(format($q$insert into promocoes (produto_id, tipo, leve, pague) values ('%s', 'leve_pague', 3, 3)$q$, arroz), 'check') from ids;
select pg_temp.deve_falhar(format($q$insert into promocoes (produto_id, tipo) values ('%s', 'preco')$q$, arroz), 'check') from ids;
select pg_temp.deve_falhar(format($q$insert into promocoes (produto_id, tipo, preco, inicio, fim) values ('%s', 'preco', 1, current_date, current_date - 1)$q$, arroz), 'check') from ids;

-- ===== 3. venda com pagamento dividido e promoção =====
-- arroz 7 = 35,00 com leve 3 pague 2 (2 grátis) = 25,00; queijo 0,5 kg abaixo do atacado = 20,00; desconto 1 => total 44,00
create temp table va as
select finalizar_venda(l1,
  format('[{"produto_id":"%s","quantidade":4},{"produto_id":"%s","quantidade":0.5},{"produto_id":"%s","quantidade":3}]', arroz, queijo, arroz)::jsonb,
  '[{"forma":"pix","valor":10},{"forma":"dinheiro","recebido":50}]'::jsonb, 1) id from ids;

do $$ declare v vendas; begin
  select * into v from vendas where id = (select id from va);
  assert v.forma_pagamento = 'misto', 'misto';
  assert v.subtotal = 45 and v.desconto = 1 and v.total = 44, format('totais %s %s', v.subtotal, v.total);
  assert v.valor_recebido = 50 and v.troco = 16, format('troco %s', v.troco);
  assert (select jsonb_object_agg(forma, valor) from venda_pagamentos where venda_id = v.id) = '{"pix": 10.00, "dinheiro": 34.00}', 'pagamentos';
  assert (select total from venda_itens i join produtos p on p.id = i.produto_id where venda_id = v.id and p.codigo_barras = '7891') = 25, 'leve 3 pague 2';
  assert (select promocao_id is not null from venda_itens i join produtos p on p.id = i.produto_id where venda_id = v.id and p.codigo_barras = '7891'), 'promoção registrada';
  assert (select total from venda_itens i join produtos p on p.id = i.produto_id where venda_id = v.id and p.codigo_barras = '2001') = 20, 'abaixo do atacado';
  assert (select resumo_caixa(l1)->>'dinheiro_esperado' from ids)::numeric = (select d0 + 34 from ids), 'só os 34 em dinheiro entram na gaveta';
end $$;

-- ===== 4. etiqueta de balança com preço: o total bate com a etiqueta =====
-- 1,234444 kg de queijo no atacado (36/kg) = 44,44; mortadela 39,90/kg em duas etiquetas de 12,34 e 5,55 = 17,89
create temp table vb as
select finalizar_venda(l1,
  format('[{"produto_id":"%s","quantidade":1.234444},{"produto_id":"%s","quantidade":0.309273},{"produto_id":"%s","quantidade":0.139098}]', queijo, mortadela, mortadela)::jsonb,
  '[{"forma":"pix"}]'::jsonb) id from ids;
do $$ begin
  assert (select total from vendas where id = (select id from vb)) = 62.33, 'etiquetas';
  assert (select quantidade from venda_itens i join produtos p on p.id = i.produto_id where venda_id = (select id from vb) and p.nome = 'Mortadela') = 0.448371, 'quantidade fina';
  assert (select quantidade from estoque_movimentos where venda_id = (select id from vb) and produto_id = (select mortadela from ids)) = -0.448, 'estoque com 3 casas';
  assert (select forma_pagamento from vendas where id = (select id from vb)) = 'pix', 'forma única';
end $$;
select pg_temp.deve_falhar(format($q$select finalizar_venda('%s', '[{"produto_id":"%s","quantidade":0.0004}]'::jsonb, '[{"forma":"pix"}]'::jsonb)$q$, l1, queijo), 'Quantidade inválida') from ids;

-- ===== 5. fiado dividido, com a loja gravada =====
-- arroz 5 = 25,00 - 5,00 (1 grátis) = 20,00: 15 no fiado + 5 em dinheiro
create temp table vf as
select finalizar_venda(l1, format('[{"produto_id":"%s","quantidade":5}]', arroz)::jsonb,
  '[{"forma":"fiado","valor":15},{"forma":"dinheiro"}]'::jsonb, 0, maria) id from ids;
do $$ begin
  assert (select saldo from vw_fiado_saldos where nome = 'Dona Maria') = 19, 'saldo 4 + 15';
  assert (select loja_id from fiado_lancamentos where venda_id = (select id from vf)) = (select l1 from ids), 'loja no fiado';
end $$;
select pg_temp.deve_falhar(format($q$select finalizar_venda('%s', '[{"produto_id":"%s","quantidade":4}]'::jsonb, '[{"forma":"fiado"}]'::jsonb, 0, '%s')$q$, l1, arroz, maria), 'Limite de fiado excedido') from ids;

-- ===== 6. pagamento: validações =====
select pg_temp.deve_falhar(format($q$select finalizar_venda('%s', '[{"produto_id":"%s","quantidade":1}]'::jsonb, '[{"forma":"pix","valor":6}]'::jsonb)$q$, l1, arroz), 'mais que o total') from ids;
select pg_temp.deve_falhar(format($q$select finalizar_venda('%s', '[{"produto_id":"%s","quantidade":1}]'::jsonb, '[{"forma":"pix","valor":4}]'::jsonb)$q$, l1, arroz), 'Faltam R$ 1.00') from ids;
select pg_temp.deve_falhar(format($q$select finalizar_venda('%s', '[{"produto_id":"%s","quantidade":1}]'::jsonb, '[{"forma":"pix"},{"forma":"debito"}]'::jsonb)$q$, l1, arroz), 'Só uma forma') from ids;
select pg_temp.deve_falhar(format($q$select finalizar_venda('%s', '[{"produto_id":"%s","quantidade":1}]'::jsonb, '[{"forma":"pix","valor":1},{"forma":"pix"}]'::jsonb)$q$, l1, arroz), 'repetida') from ids;
select pg_temp.deve_falhar(format($q$select finalizar_venda('%s', '[{"produto_id":"%s","quantidade":1}]'::jsonb, '[{"forma":"boleto"}]'::jsonb)$q$, l1, arroz), 'Forma de pagamento inválida') from ids;
select pg_temp.deve_falhar(format($q$select finalizar_venda('%s', '[{"produto_id":"%s","quantidade":1}]'::jsonb, '[{"forma":"pix","valor":0},{"forma":"debito"}]'::jsonb)$q$, l1, arroz), 'Valor de pagamento inválido') from ids;
select pg_temp.deve_falhar(format($q$select finalizar_venda('%s', '[{"produto_id":"%s","quantidade":1}]'::jsonb, '[{"forma":"pix","valor":2},{"forma":"fiado"}]'::jsonb)$q$, l1, arroz), 'Escolha o cliente') from ids;
select pg_temp.deve_falhar(format($q$select finalizar_venda('%s', '[{"produto_id":"%s","quantidade":2}]'::jsonb, '[{"forma":"pix","valor":2},{"forma":"dinheiro","recebido":5}]'::jsonb)$q$, l1, arroz), 'Valor recebido menor') from ids;
select pg_temp.deve_falhar(format($q$select finalizar_venda('%s', '[{"produto_id":"%s","quantidade":1}]'::jsonb, '[]'::jsonb)$q$, l1, arroz), 'Informe a forma') from ids;
select pg_temp.deve_falhar(format($q$select _total_item('%s', '%s', 1, 5, 'UN')$q$, l1, arroz), 'permission denied') from ids;

-- ===== 7. o app antigo (assinatura de antes) continua vendendo =====
create temp table vw as
select finalizar_venda(l1, format('[{"produto_id":"%s","quantidade":1}]', arroz)::jsonb, 'dinheiro'::text, 0::numeric, null::uuid, 20::numeric) id from ids;
do $$ begin
  assert (select forma_pagamento = 'dinheiro' and total = 5 and troco = 15 from vendas where id = (select id from vw)), 'assinatura antiga';
end $$;

-- ===== 8. a melhor promoção vence =====
insert into promocoes (produto_id, tipo, preco) select arroz, 'preco', 4.50 from ids;
do $$ declare
  -- 2 unidades: preço 4,50 (9,00) vence o normal 10,00; leve 3 não se aplica
  x uuid := finalizar_venda((select l1 from ids), format('[{"produto_id":"%s","quantidade":2}]', (select arroz from ids))::jsonb, '[{"forma":"pix"}]'::jsonb);
begin
  assert (select total from vendas where id = x) = 9, 'preço promocional';
end $$;
reset role;
do $$ begin
  -- conta pela própria função (só o banco a executa)
  assert (select total from public._total_item('11111111-1111-1111-1111-111111111111', (select id from produtos where codigo_barras = '7891'), 3, 5, 'UN')) = 10, 'leve 3 vence';
  assert (select total from public._total_item('11111111-1111-1111-1111-111111111111', (select id from produtos where codigo_barras = '7891'), 4, 5, 'UN')) = 15, 'leve 3 + 1 (15) vence preço (18)';
  assert (select total from public._total_item('11111111-1111-1111-1111-111111111111', (select id from produtos where codigo_barras = '2001'), 0.999, 40, 'KG')) = 39.96, 'abaixo do atacado';
  assert (select total from public._total_item('11111111-1111-1111-1111-111111111111', (select id from produtos where codigo_barras = '2001'), 1, 40, 'KG')) = 36, 'atacado';
end $$;
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
update promocoes set ativo = false where preco = 4.50;

-- ===== 9. devolução =====
select cancelar_venda(id) from vw;
create temp table antes as select painel(current_date, current_date, l1) p from ids;

-- 2 arroz da venda A em dinheiro: 25 * 2/7 * 44/45 = 6,98; custo 2 * 3,90 = 7,80
create temp table d1 as
select devolver_itens(l1, (select id from va),
  (select jsonb_build_array(jsonb_build_object('venda_item_id', i.id, 'quantidade', 2)) from venda_itens i
   join produtos p on p.id = i.produto_id where i.venda_id = (select id from va) and p.codigo_barras = '7891'),
  'dinheiro', 'Embalagem furada') id from ids;
do $$ begin
  assert (select valor = 6.98 and custo = 7.80 and caixa_id is not null from devolucoes where id = (select id from d1)), 'valor da devolução';
  assert (select quantidade from estoque_movimentos where tipo = 'devolucao' and venda_id = (select id from va)) = 2, 'estoque voltou';
  assert (select resumo_caixa(l1)->>'devolucoes' from ids)::numeric = 6.98, 'devolução no caixa';
end $$;

select pg_temp.deve_falhar(format($q$select devolver_itens('%s', '%s', '[{"venda_item_id":"%s","quantidade":6}]', 'pix')$q$, l1, va.id, i.id), 'maior que o que foi vendido de Arroz')
from ids, va, venda_itens i join produtos p on p.id = i.produto_id where i.venda_id = va.id and p.codigo_barras = '7891';
select pg_temp.deve_falhar(format($q$select devolver_itens('%s', '%s', '[{"venda_item_id":"%s","quantidade":1.5}]', 'pix')$q$, l1, va.id, i.id), 'Quantidade inválida')
from ids, va, venda_itens i join produtos p on p.id = i.produto_id where i.venda_id = va.id and p.codigo_barras = '7891';
select pg_temp.deve_falhar(format($q$select devolver_itens('%s', '%s', '[{"venda_item_id":"%s","quantidade":1}]', 'pix')$q$, l1, va.id, i.id), 'Item não é desta venda')
from ids, va, venda_itens i where i.venda_id = (select id from vb) limit 1;
select pg_temp.deve_falhar(format($q$select devolver_itens('%s', '%s', '[{"venda_item_id":"%s","quantidade":1}]', 'dinheiro')$q$, l2, va.id, i.id), 'Abra o caixa')
from ids, va, venda_itens i where i.venda_id = va.id limit 1;
select pg_temp.deve_falhar(format($q$select devolver_itens('%s', '%s', '[{"venda_item_id":"%s","quantidade":1}]', 'fiado')$q$, l1, va.id, i.id), 'não tem cliente')
from ids, va, venda_itens i where i.venda_id = va.id limit 1;
select pg_temp.deve_falhar(format('select cancelar_venda(%L)', id), 'já teve devolução') from va;

-- o resto da venda A em pix: devolveu tudo, então o valor fecha o total (44 - 6,98 = 37,02)
select devolver_itens(l1, va.id, (select jsonb_agg(jsonb_build_object('venda_item_id', i.id,
         'quantidade', i.quantidade - coalesce((select sum(quantidade) from devolucao_itens where venda_item_id = i.id), 0)))
       from venda_itens i where i.venda_id = va.id), 'pix') from ids, va;
do $$ begin
  assert (select sum(valor) from devolucoes where venda_id = (select id from va)) = 44, 'devolução total = total da venda';
end $$;
select pg_temp.deve_falhar(format($q$select devolver_itens('%s', '%s', '[{"venda_item_id":"%s","quantidade":1}]', 'pix')$q$, l1, va.id, i.id), 'maior que o que foi vendido')
from ids, va, venda_itens i where i.venda_id = va.id limit 1;

-- 1 arroz da venda fiado da Dona Maria vira crédito: 20 * 1/5 = 4,00; saldo 19 - 4 = 15
select devolver_itens(l1, vf.id, jsonb_build_array(jsonb_build_object('venda_item_id', i.id, 'quantidade', 1)), 'fiado')
from ids, vf, venda_itens i where i.venda_id = vf.id;
do $$ begin
  assert (select saldo from vw_fiado_saldos where nome = 'Dona Maria') = 15, 'crédito no fiado';
  assert (select count(*) from fiado_lancamentos where tipo = 'devolucao' and loja_id is not null) = 1, 'lançamento de devolução';
end $$;

-- venda cancelada não tem devolução
select pg_temp.deve_falhar(format($q$select devolver_itens('%s', '%s', '[{"venda_item_id":"%s","quantidade":1}]', 'pix')$q$, l1, vw.id, i.id), 'foi cancelada')
from ids, vw, venda_itens i where i.venda_id = vw.id;

-- ===== 10. caixa, painel, fluxo e resultado com devoluções =====
do $$
declare
  a jsonb := (select p from antes);
  p jsonb := painel(current_date, current_date, (select l1 from ids));
  r jsonb := dre(current_date, current_date, (select l1 from ids));
  f jsonb := fluxo_caixa(current_date, current_date, (select l1 from ids));
  dev numeric := (select sum(valor) from devolucoes);
  ganho numeric := (select sum(valor - custo) from devolucoes);
begin
  assert dev = 48, format('devoluções %s', dev);
  assert (p->>'devolucoes')::numeric = 48, 'painel devoluções';
  assert (p->>'lucro_bruto')::numeric = (a->>'lucro_bruto')::numeric - ganho, 'painel lucro menos devoluções';
  assert (r->>'devolucoes')::numeric = 48, 'dre devoluções';
  assert (r->>'lucro_bruto')::numeric = (p->>'lucro_bruto')::numeric, format('dre %s x painel %s', r->>'lucro_bruto', p->>'lucro_bruto');
  assert (f->'por_origem'->>'devolucoes')::numeric = 44, 'fluxo: crédito no fiado não sai do caixa';
  assert (select resumo_caixa(l1)->>'dinheiro_esperado' from ids)::numeric = (select d0 + 34 + 5 - 6.98 from ids), 'gaveta';
end $$;

-- ===== 11. segurança =====
select pg_temp.deve_falhar(format($q$insert into devolucoes (venda_id, loja_id, forma, valor, custo) values ('%s', '%s', 'pix', 1, 1)$q$, va.id, l1), 'permission denied') from ids, va;
select pg_temp.deve_falhar(format($q$update venda_itens set total = 0 where venda_id = '%s'$q$, id), 'permission denied') from va;

create temp table outro as select (select id from va) va, (select arroz from ids) arroz;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin
  assert (select count(*) from promocoes) = 0, 'vazou promoção';
  assert (select count(*) from devolucoes) = 0, 'vazou devolução';
end $$;
select pg_temp.deve_falhar(format($q$select devolver_itens(l.id, '%s', '[]', 'pix') from lojas l$q$, va), 'Venda não encontrada') from outro;
-- promoção de outra conta apontando para o produto não muda o preço do dono
insert into promocoes (produto_id, tipo, preco) select arroz, 'preco', 0.01 from outro;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ declare
  x uuid := finalizar_venda((select l1 from ids), format('[{"produto_id":"%s","quantidade":1}]', (select arroz from ids))::jsonb, '[{"forma":"pix"}]'::jsonb);
begin
  assert (select total from vendas where id = x) = 5, 'promoção alheia';
end $$;
reset role;

set role bi_leitura;
do $$ begin
  assert (select sum(desconto_promocao) from bi.itens_vendidos
          where venda_id = (select venda_id from bi.devolucoes where motivo = 'Embalagem furada' limit 1)) = 10, 'bi desconto de promoção';
  assert (select sum(quantidade) from bi.devolucoes
          where venda_id = (select venda_id from bi.devolucoes where motivo = 'Embalagem furada' limit 1)) = 7.5, 'bi devoluções';
end $$;
reset role;

\echo TESTES DA 004 PASSARAM
