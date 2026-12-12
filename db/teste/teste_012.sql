-- Roda DEPOIS de teste_011.sql e da migração 012.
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

create temp table ids as
select (select id from lojas where nome = 'Loja principal' and user_id = '11111111-1111-1111-1111-111111111111') l1,
       (select id from lojas where nome <> 'Loja principal' and user_id = '11111111-1111-1111-1111-111111111111' limit 1) l2,
       (select id from produtos where codigo_barras = '7891') arroz;
grant select on ids to authenticated;
create temp table t (k text primary key, v uuid);
grant all on t to authenticated;

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
update equipe set ativo = true;   -- Maria volta a trabalhar
update lojas set taxa_credito = 3, prazo_credito = 30, taxa_debito = 1, prazo_debito = 1 where id = (select l1 from ids);

-- ===== bancos, transferência, saldo, extrato =====
insert into bancos (nome, tipo, saldo_inicial) values ('Banco do Brasil', 'banco', 1000), ('Cofre', 'cofre', 200);
insert into t select 'bb', id from bancos where nome = 'Banco do Brasil';
insert into t select 'cofre', id from bancos where nome = 'Cofre';
select transferir_entre_bancos((select v from t where k = 'cofre'), (select v from t where k = 'bb'), 150, current_date);
select pg_temp.deve_falhar($q$select transferir_entre_bancos((select v from t where k = 'bb'), (select v from t where k = 'bb'), 1)$q$, 'diferentes');
select pg_temp.deve_falhar($q$select transferir_entre_bancos((select v from t where k = 'bb'), (select v from t where k = 'cofre'), 0)$q$, 'maior que zero');
do $$
declare s jsonb := saldos_bancos();
begin
  assert (select (e->>'saldo')::numeric from jsonb_array_elements(s) e where e->>'nome' = 'Banco do Brasil') = 1150, 'saldo do banco';
  assert (select (e->>'saldo')::numeric from jsonb_array_elements(s) e where e->>'nome' = 'Cofre') = 50, 'saldo do cofre';
end $$;

-- conta paga pelo banco entra no saldo e no extrato
select lancar_contas((select l1 from ids), 'pagar', 'Internet', 100, current_date, 1, null, 'Internet');
insert into t select 'net', id from contas where descricao = 'Internet' order by criado_em desc limit 1;
select pagar_pelo_banco((select v from t where k = 'net'), (select v from t where k = 'bb'), 'pix');
do $$
declare e jsonb := extrato_banco((select v from t where k = 'bb'), current_date - 1, current_date);
begin
  assert (e->>'saldo_inicial')::numeric = 1000, 'saldo antes do período';
  assert jsonb_array_length(e->'linhas') = 2, 'transferência + conta';
  assert (e->'linhas'->-1->>'saldo')::numeric = 1050, 'saldo corrido no fim';
end $$;

-- ===== cartão vira recebível; cancelar tira da agenda =====
do $$
declare
  l uuid := (select l1 from ids);
  v uuid;
begin
  begin perform abrir_caixa(l, 0); exception when others then null; end;
  v := finalizar_venda(l, jsonb_build_array(jsonb_build_object('produto_id', (select arroz from ids), 'quantidade', 1)),
                       '[{"forma":"credito"}]'::jsonb);
  insert into t values ('v_cred', v);
  v := finalizar_venda(l, jsonb_build_array(jsonb_build_object('produto_id', (select arroz from ids), 'quantidade', 1)),
                       '[{"forma":"debito"}]'::jsonb);
  insert into t values ('v_deb', v);
end $$;
do $$
declare r record;
begin
  select * into r from recebiveis where venda_id = (select v from t where k = 'v_cred');
  assert r.previsto = current_date + 30 and r.taxa = round(r.bruto * 0.03, 2) and r.liquido = r.bruto - r.taxa, 'crédito em 30 dias com 3%';
  assert (select previsto from recebiveis where venda_id = (select v from t where k = 'v_deb')) = current_date + 1, 'débito em 1 dia';
end $$;
select cancelar_venda((select v from t where k = 'v_deb'));
do $$ begin assert not exists (select 1 from recebiveis where venda_id = (select v from t where k = 'v_deb')), 'cancelada sai da agenda'; end $$;

-- antecipação: simula e recebe hoje com desconto
insert into financeiro_config (antecipacao_mes) values (3);
do $$
declare
  s jsonb := simular_antecipacao(null);
  r record;
  rec numeric;
begin
  select * into r from recebiveis where venda_id = (select v from t where k = 'v_cred');
  assert (s->>'custo')::numeric = round(r.liquido * 0.03, 2), 'custo de 30 dias a 3% ao mês';
  rec := antecipar_recebiveis(array[r.id], (select v from t where k = 'bb'));
  assert rec = r.liquido - round(r.liquido * 0.03, 2), 'recebe o líquido menos o custo';
  assert (select recebido_em from recebiveis where id = r.id) = current_date, 'marcado como recebido';
end $$;

-- ===== empréstimo: Price e SAC =====
do $$
declare
  p jsonb := tabela_emprestimo(10000, 2, 12, 'price');
  s jsonb := tabela_emprestimo(12000, 1, 12, 'sac');
begin
  assert (p->0->>'parcela')::numeric = 945.60, 'parcela Price de 10 mil, 2% ao mês, 12x: ' || (p->0->>'parcela');
  assert (p->-1->>'saldo')::numeric = 0, 'quita no fim';
  assert abs((p->-1->>'parcela')::numeric - 945.60) <= 0.05, 'última parcela quase igual';
  assert (s->0->>'amortizacao')::numeric = 1000 and (s->0->>'parcela')::numeric = 1120 and (s->-1->>'parcela')::numeric = 1010, 'SAC';
  assert (tabela_emprestimo(1200, 0, 12)->0->>'parcela')::numeric = 100, 'sem juros';
end $$;
select pg_temp.deve_falhar($q$select tabela_emprestimo(1000, 2, 0)$q$, 'Parcelas');
select criar_emprestimo((select l1 from ids), 'Capital de giro', 10000, 2, 12, current_date + 30, 'price', (select v from t where k = 'bb'));
do $$
begin
  assert (select count(*) from contas where descricao = 'Capital de giro' and categoria = 'Empréstimos') = 12, '12 parcelas a pagar';
  assert (select max(vencimento) from contas where descricao = 'Capital de giro') = (current_date + 30 + interval '11 months')::date, 'mês a mês';
  assert (select (e->>'saldo')::numeric from jsonb_array_elements(saldos_bancos()) e where e->>'nome' = 'Banco do Brasil')
         > 11000, 'dinheiro do empréstimo entrou no banco';
end $$;

-- ===== rateio entre lojas =====
select lancar_contas((select l1 from ids), 'pagar', 'Aluguel depósito', 1000, current_date + 5, 1, null, 'Aluguel');
insert into t select 'alug', id from contas where descricao = 'Aluguel depósito';
select pg_temp.deve_falhar(format($q$select ratear_conta('%s', '[{"loja_id":"%s","pct":60},{"loja_id":"%s","pct":30}]')$q$,
       (select v from t where k = 'alug'), (select l1 from ids), (select l2 from ids)), 'somar 100');
select ratear_conta((select v from t where k = 'alug'),
       jsonb_build_array(jsonb_build_object('loja_id', (select l1 from ids), 'pct', 60), jsonb_build_object('loja_id', (select l2 from ids), 'pct', 40)));
do $$
begin
  assert (select sum(valor) from contas where descricao like 'Aluguel depósito (%') = 1000, 'soma bate';
  assert (select valor from contas where descricao = 'Aluguel depósito (60%)') = 600, '60%';
  assert not exists (select 1 from contas where descricao = 'Aluguel depósito'), 'a original some';
end $$;

-- ===== orçamento e metas =====
insert into orcamentos (mes, categoria, valor) values (date_trunc('month', current_date), 'Internet', 80), (date_trunc('month', current_date), 'Limpeza', 50);
do $$
declare o jsonb := orcamento_realizado(current_date);
begin
  assert (select (e->>'pct')::numeric from jsonb_array_elements(o) e where e->>'categoria' = 'Internet') = 125, 'estourou 25%';
  assert (select (e->>'realizado')::numeric from jsonb_array_elements(o) e where e->>'categoria' = 'Limpeza') = 0, 'orçado sem gasto';
end $$;
insert into metas (mes, loja_id, valor) values (date_trunc('month', current_date), (select l1 from ids), 50000);
insert into metas (mes, usuario_id, valor) values (date_trunc('month', current_date), '33333333-3333-3333-3333-333333333333', 3000);
do $$
declare m jsonb := acompanhar_metas(current_date);
begin
  assert jsonb_array_length(m) = 2, 'duas metas';
  assert (select (e->>'vendido')::numeric > 0 and (e->>'falta')::numeric < 50000 from jsonb_array_elements(m) e where e->>'loja_id' is not null), 'meta da loja';
  assert (select e->>'pessoa' from jsonb_array_elements(m) e where e->>'usuario_id' is not null) = 'Maria', 'meta da Maria';
end $$;

-- ===== DRE mês a mês, por loja, calendário, giro, impostos =====
do $$
declare
  d jsonb := dre_meses(current_date, 3);
  c jsonb := calendario_financeiro(current_date);
  g jsonb := indicadores_giro();
  i jsonb;
begin
  assert jsonb_array_length(d) = 3 and d->-1 ? 'resultado' and (d->-1->>'mes')::date = date_trunc('month', current_date)::date, 'DRE 3 meses';
  assert jsonb_array_length(dre_lojas(current_date - 30, current_date)) >= 2, 'DRE por loja';
  assert jsonb_typeof(c) = 'array', 'calendário';
  assert g ? 'capital_giro' and g ? 'pme', 'giro';
  i := impostos(current_date);
  assert i->>'regime' = 'simples' and (i->>'aliquota')::numeric = 4 and (i->>'valor')::numeric = round((i->>'faturamento_mes')::numeric * 0.04, 2), 'Simples até 180 mil: 4%';
  assert (i->>'vencimento')::date = (date_trunc('month', current_date) + interval '1 month 19 days')::date, 'vence dia 20';
end $$;
reset role;
do $$
begin
  assert abs(_simples_anexo1(300000) - (300000 * 0.073 - 5940) / 300000) < 0.000001, 'faixa 2';
  assert round(_simples_anexo1(1000000) * 100, 2) = 8.45, 'faixa 4: 8,45%';
end $$;
set role authenticated;
select lancar_imposto(current_date, (select l1 from ids));
select pg_temp.deve_falhar($q$select lancar_imposto(current_date, (select l1 from ids))$q$, 'já foi lançado');
update financeiro_config set regime = 'mei', das_mei = 76.9;
do $$ begin assert (impostos(current_date)->>'valor')::numeric = 76.9 and (impostos(current_date)->>'limite_mei')::numeric > 0, 'MEI: DAS fixo'; end $$;

-- ===== fechamento do mês =====
select pg_temp.deve_falhar($q$select fechar_financeiro(current_date + 1)$q$, 'ainda não passou');
select fechar_financeiro(current_date);
select pg_temp.deve_falhar($q$select estornar_conta((select v from t where k = 'net'))$q$, 'fechado até');
select pg_temp.deve_falhar($q$insert into banco_movimentos (banco_id, valor, descricao) values ((select v from t where k = 'bb'), 10, 'x')$q$, 'fechado até');
-- conta em aberto ainda pode ser paga depois (com data nova)
select lancar_contas((select l1 from ids), 'pagar', 'Água', 40, current_date - 3, 1, null, 'Água');
select pagar_conta((select id from contas where descricao = 'Água'), 'pix', 41, current_date + 1);
select fechar_financeiro(null);
select estornar_conta((select v from t where k = 'net'));
do $$ begin assert exists (select 1 from auditoria where acao = 'Fechou o financeiro'), 'fica no histórico'; end $$;

-- ===== caixa não mexe no financeiro =====
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select pg_temp.deve_falhar($q$select saldos_bancos()$q$, 'Só o dono');
select pg_temp.deve_falhar($q$select criar_emprestimo((select l1 from ids), 'x', 1, 1, 1, current_date)$q$, 'Só o dono');
select pg_temp.deve_falhar($q$select fechar_financeiro(current_date)$q$, 'Só o dono');
do $$
begin
  assert (select count(*) from bancos) = 0 and (select count(*) from recebiveis) = 0 and (select count(*) from orcamentos) = 0, 'não vê';
  assert jsonb_array_length(acompanhar_metas(current_date)) = 2, 'vê a meta da loja e a dela';
  assert (select count(*) from metas) = 2, 'lê as metas permitidas';
end $$;
select pg_temp.deve_falhar($q$insert into metas (mes, valor) values (date_trunc('month', current_date), 1)$q$, 'row-level security');

-- ===== outro dono não vê nada =====
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from bancos) = 0 and jsonb_array_length(saldos_bancos()) = 0 and jsonb_array_length(acompanhar_metas(current_date)) = 0, 'isolado'; end $$;
select pg_temp.deve_falhar($q$select transferir_entre_bancos((select v from t where k = 'bb'), (select v from t where k = 'cofre'), 1)$q$, 'não encontrada');

set role anon;
select pg_temp.deve_falhar($q$select saldos_bancos()$q$, 'permission denied');
reset role;
do $$ begin assert (select count(*) from bi.recebiveis) > 0 and (select count(*) from bi.bancos) = 2, 'BI'; end $$;
set role bi_leitura;
do $$ begin assert (select sum(saldo) from bi.bancos) is not null, 'bi_leitura lê o saldo'; end $$;
reset role;

\echo TESTES DA 012 PASSARAM
