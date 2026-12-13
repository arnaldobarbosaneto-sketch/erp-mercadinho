-- Roda DEPOIS de teste_009.sql e da migração 010.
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

-- Maria: conta nova, vai ser caixa do dono 1111
insert into auth.users (id) values ('33333333-3333-3333-3333-333333333333');
create temp table ids as
select (select id from lojas where nome = 'Loja principal') l1,
       (select id from produtos where codigo_barras = '7891') arroz,
       (select cliente_id from vw_fiado_saldos where nome = 'Lanchonete do Zé') ze;
grant select on ids to authenticated;

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

-- ===== o dono continua fazendo tudo (funções com porteiro) =====
do $$
declare l uuid := (select l1 from ids);
begin
  assert (meu_acesso()->>'papel') = 'dono', 'dono';
  assert painel(current_date - 30, current_date, l) ? 'faturamento', 'painel do dono';
  assert dre(current_date - 30, current_date) ? 'resultado', 'dre do dono';
  assert jsonb_typeof(relatorio('abc', l)) = 'array', 'relatório do dono';
  perform definir_estoque_minimo(l, (select arroz from ids), 3);   -- void
  assert (select minimo from estoques where loja_id = l and produto_id = (select arroz from ids)) = 3, 'void funciona';
  assert ajustar_estoque(l, (select arroz from ids), 200, 'contagem') is not null, 'retorno numérico';
end $$;
create temp table convite as select criar_convite('Maria') codigo;
grant select on convite to authenticated;
select pg_temp.deve_falhar(format($q$select entrar_equipe('%s')$q$, (select codigo from convite)), 'é seu');

-- ===== Maria entra =====
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin assert (meu_acesso()->>'papel') = 'dono' and (select count(*) from lojas) = 0, 'antes de entrar, conta vazia'; end $$;
select entrar_equipe(lower(' ' || (select codigo from convite) || ' '));
do $$
begin
  assert (meu_acesso()->>'papel') = 'caixa' and meu_acesso()->>'nome' = 'Maria', 'virou caixa';
  assert (select count(*) from lojas) > 0 and (select count(*) from produtos) > 0, 'vê a loja e os produtos do dono';
  assert (select count(*) from contas) = 0 and (select count(*) from estoque_movimentos) = 0 and (select count(*) from entradas) = 0, 'não vê financeiro nem compras';
  assert (select count(*) from auditoria) = 0, 'não vê o registro';
end $$;
select pg_temp.deve_falhar(format($q$select entrar_equipe('%s')$q$, (select codigo from convite)), 'inválido');
select pg_temp.deve_falhar($q$select painel(current_date, current_date)$q$, 'Só o dono');
select pg_temp.deve_falhar($q$select dre(current_date, current_date)$q$, 'Só o dono');
select pg_temp.deve_falhar(format($q$select ajustar_estoque('%s', '%s', 1, 'x')$q$, (select l1 from ids), (select arroz from ids)), 'Só o dono');
select pg_temp.deve_falhar(format($q$select lancar_contas(p_loja_id => '%s', p_tipo => 'pagar', p_descricao => 'x', p_valor_total => 1, p_vencimento => current_date)$q$, (select l1 from ids)), 'Só o dono');
select pg_temp.deve_falhar($q$select criar_convite('Zé')$q$, 'Só o dono');
select pg_temp.deve_falhar($q$select gerar_contas_fixas()$q$, 'Só o dono');
do $$ begin
  update produtos set preco_venda = 0.01;               -- bloqueado: não mexe em nada
  assert (select count(*) from produtos where preco_venda = 0.01) = 0, 'caixa não muda preço';
end $$;
select pg_temp.deve_falhar($q$insert into produtos (nome, preco_venda) values ('x', 1)$q$, 'row-level security');
update equipe set nome = 'Chefe';
do $$ begin assert meu_acesso()->>'nome' = 'Maria', 'caixa não muda a equipe'; end $$;

-- caixa próprio, mesmo com o caixa do dono aberto na mesma loja
select abrir_caixa(l1, 50) from ids;
do $$ begin
  assert (select count(*) from caixas where fechado_em is null and loja_id = (select l1 from ids)) = 2, 'dois caixas abertos na loja';
  assert (resumo_caixa((select l1 from ids))->>'valor_abertura')::numeric = 50, 'resumo é o caixa da Maria';
end $$;
-- desconto até 10%
select pg_temp.deve_falhar(format($q$select finalizar_venda('%s', '[{"produto_id":"%s","quantidade":10}]'::jsonb, '[{"forma":"pix"}]'::jsonb, 20)$q$,
                                  (select l1 from ids), (select arroz from ids)), 'até 10% de desconto');
create temp table v as
select finalizar_venda(l1, format('[{"produto_id":"%s","quantidade":10}]', arroz)::jsonb, '[{"forma":"pix"}]'::jsonb, 2) id from ids;
do $$ begin
  assert (select vendedor_id from vendas where id = (select id from v)) = '33333333-3333-3333-3333-333333333333', 'vendedor';
  assert (select user_id from vendas where id = (select id from v)) = '11111111-1111-1111-1111-111111111111', 'venda é do dono';
  assert (select operador_id from caixas where id = (select caixa_id from vendas where id = (select id from v))) = '33333333-3333-3333-3333-333333333333', 'no caixa da Maria';
end $$;
-- fiado, cancelamento, sangria e devolução pela Maria
select finalizar_venda(l1, format('[{"produto_id":"%s","quantidade":1}]', arroz)::jsonb, '[{"forma":"fiado"}]'::jsonb, 0, ze) from ids;
select cancelar_venda((select id from v));
select movimentar_caixa(l1, 'sangria', 20, 'troco para o banco') from ids;
select receber_fiado(l1, ze, 1, 'dinheiro') from ids;

-- ===== o dono vê quem fez o quê =====
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin
  assert (select count(*) from auditoria where quem = 'Maria' and acao = 'Deu desconto') = 1, 'desconto registrado';
  assert (select count(*) from auditoria where quem = 'Maria' and acao = 'Cancelou venda') = 1, 'cancelamento registrado';
  assert (select count(*) from auditoria where quem = 'Maria' and acao = 'Fez sangria') = 1, 'sangria registrada';
  assert (select count(*) from auditoria where quem = 'Dono' and acao = 'Ajustou estoque') >= 1, 'ajuste do dono registrado';
  assert (select count(*) from equipe) = 1, 'dono vê a equipe';
end $$;
update produtos set preco_venda = preco_venda + 1 where codigo_barras = '7891';
do $$ begin assert (select count(*) from auditoria where acao = 'Mudou preço') = 1, 'preço registrado'; end $$;
-- desliga a Maria
update equipe set ativo = false;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin
  assert (meu_acesso()->>'papel') = 'dono' and (select count(*) from lojas) = 0 and (select count(*) from vendas) = 0, 'desligada: não vê mais nada';
end $$;

-- conta que já vende não vira funcionária
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
create temp table c2 as select criar_convite('Outro') codigo;
grant select on c2 to authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select pg_temp.deve_falhar(format($q$select entrar_equipe('%s')$q$, (select codigo from c2)), 'vendas próprias');
reset role;

set role anon;
select pg_temp.deve_falhar($q$select meu_acesso()$q$, 'permission denied');
reset role;
set role bi_leitura;
do $$ begin assert (select count(*) from bi.auditoria where quem = 'Maria') >= 3, 'bi.auditoria'; end $$;
reset role;

\echo TESTES DA 010 PASSARAM
