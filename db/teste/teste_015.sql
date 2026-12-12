-- Roda DEPOIS de teste_014.sql e da migração 015.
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
       (select id from produtos where codigo_barras = '7891') arroz,
       (select cliente_id from vw_fiado_saldos where nome = 'Lanchonete do Zé') ze,
       '33333333-3333-3333-3333-333333333333'::uuid maria;
grant select on ids to authenticated;

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

-- ===== mensagens de hoje =====
update clientes set nascimento = make_date(1990, extract(month from current_date)::int, extract(day from current_date)::int), telefone = coalesce(telefone, '84999990001')
where id = (select ze from ids);
update equipe set telefone = '84988887777', nascimento = make_date(2000, extract(month from current_date)::int, extract(day from current_date)::int) where usuario_id = (select maria from ids);
insert into tarefas (titulo, prazo) values ('Repor bebidas', current_date);
reset role;
-- fiado do Zé parado há 40 dias
update fiado_lancamentos set criado_em = now() - interval '40 days' where cliente_id = (select ze from ids);
insert into avisos (user_id, cliente_id, produto_id) values ('11111111-1111-1111-1111-111111111111', (select ze from ids), (select arroz from ids));
set role authenticated;
do $$
declare
  m jsonb := mensagens_hoje();
begin
  assert exists (select 1 from jsonb_array_elements(m) x where x->>'tipo' = 'aniversario' and x->>'nome' = 'Lanchonete do Zé' and not (x->>'enviada')::boolean), 'aniversário do cliente';
  assert exists (select 1 from jsonb_array_elements(m) x where x->>'tipo' = 'aniversario' and x->>'nome' = 'Maria'), 'aniversário da equipe';
  assert (select (x->'dados'->>'valor')::numeric > 0 from jsonb_array_elements(m) x where x->>'tipo' = 'cobranca' and x->>'nome' = 'Lanchonete do Zé'), 'cobrança com valor';
  assert exists (select 1 from jsonb_array_elements(m) x where x->>'tipo' = 'chegou' and x->'dados'->>'produto' is not null), 'produto chegou';
  assert (select x->'dados'->>'tarefas' like '%Repor bebidas%' from jsonb_array_elements(m) x where x->>'tipo' = 'equipe'), 'tarefas para a Maria';
end $$;
select registrar_envio('cobranca', 'Olá, Zé', (select ze from ids));
create temp table av as select (x->>'referencia') ref from jsonb_array_elements(mensagens_hoje()) x where x->>'tipo' = 'chegou' limit 1;
select registrar_envio('chegou', 'Chegou!', (select ze from ids), null, (select ref from av));
do $$
declare m jsonb := mensagens_hoje();
begin
  assert (select (x->>'enviada')::boolean from jsonb_array_elements(m) x where x->>'tipo' = 'cobranca' and x->>'nome' = 'Lanchonete do Zé'), 'cobrança marcada';
  assert not exists (select 1 from jsonb_array_elements(m) x where x->>'referencia' = (select ref from av)), 'aviso atendido sai da lista';
  assert (select enviado_por from mensagens_enviadas where tipo = 'cobranca') = 'Dono', 'histórico';
end $$;
select pg_temp.deve_falhar($q$select registrar_envio('livre', '  ')$q$, 'vazia');
-- quem não aceita mensagem não aparece
update clientes set aceita_mensagens = false where id = (select ze from ids);
do $$
begin
  assert not exists (select 1 from jsonb_array_elements(mensagens_hoje()) x where x->>'nome' = 'Lanchonete do Zé'), 'opt-out';
  assert jsonb_array_length(publico_alvo('{}')) = (select count(*) from clientes where ativo and aceita_mensagens and telefone is not null), 'público sem filtro';
end $$;
update clientes set aceita_mensagens = true where id = (select ze from ids);
do $$
begin
  assert exists (select 1 from jsonb_array_elements(publico_alvo('{"com_fiado": true}')) x where x->>'nome' = 'Lanchonete do Zé'), 'filtro fiado';
  assert exists (select 1 from jsonb_array_elements(publico_alvo('{"aniversario_mes": true}')) x where x->>'nome' = 'Lanchonete do Zé'), 'filtro aniversário';
  assert jsonb_array_length(publico_alvo('{"gastou_min": 99999999}')) = 0, 'filtro gasto';
  assert jsonb_typeof(oferta_personalizada((select ze from ids))) = 'array', 'oferta';
end $$;
insert into modelos_mensagem (tipo, nome, texto) values ('cobranca', 'Cobrança gentil', 'Oi {nome}, seu fiado está em {valor}.');

-- ===== importações =====
do $$
declare r jsonb;
begin
  r := importar_fornecedores('[{"nome":"Distribuidora Nova","documento":"12.345.678/0001-90","telefone":"84 3333-0000"},{"nome":"distribuidora nova","contato":"Carlos"}]');
  assert r->>'criados' = '1' and r->>'atualizados' = '1', 'fornecedor criado e completado';
  assert (select contato from fornecedores where nome = 'Distribuidora Nova') = 'Carlos', 'completou contato';
  r := importar_contas((select l1 from ids), '[{"tipo":"Pagar","descricao":"Energia","valor":321.5,"vencimento":"10/01/2027","categoria":"Energia","fornecedor":"Distribuidora Nova"},
                                               {"tipo":"receber","descricao":"Convênio","valor":100,"vencimento":"2026-11-30","pago_em":"30/11/26"}]');
  assert r->>'criados' = '2', 'contas';
  assert (select vencimento from contas where descricao = 'Energia' and valor = 321.5) = '2027-01-10' and
         (select fornecedor_id is not null from contas where descricao = 'Energia' and valor = 321.5), 'data BR e fornecedor';
  assert (select pago_em from contas where descricao = 'Convênio') = '2026-11-30', 'já paga';
  r := importar_estoque((select l1 from ids), '[{"codigo_barras":"7891","estoque":77}]');
  assert (select quantidade from estoques where loja_id = (select l1 from ids) and produto_id = (select arroz from ids)) = 77, 'estoque importado';
  r := importar_custos('[{"codigo_barras":"7891","preco_custo":4.1}]');
  assert (select preco_custo from produtos where id = (select arroz from ids)) = 4.1, 'custo atualizado';
  r := importar_vendas_antigas((select l1 from ids), '[{"dia":"01/02/2025","total":500},{"dia":"01/02/2025","total":250.5},{"dia":"02/02/2025","total":90,"vendas":7}]');
  assert (select total from vendas_historico where dia = '2025-02-01') = 750.5 and (select vendas from vendas_historico where dia = '2025-02-01') = 2, 'soma o mesmo dia';
end $$;
select pg_temp.deve_falhar($q$select importar_contas((select l1 from ids), '[{"descricao":"x","valor":1,"vencimento":"31/02/2026"}]')$q$, 'inválida');
select pg_temp.deve_falhar($q$select importar_contas((select l1 from ids), '[{"descricao":"x","valor":1,"vencimento":"amanhã"}]')$q$, 'não reconhecida');
select pg_temp.deve_falhar($q$select importar_estoque((select l1 from ids), '[{"nome":"Não existe","estoque":1}]')$q$, 'produto não encontrado');
select pg_temp.deve_falhar($q$select importar_vendas_antigas((select l1 from ids), format('[{"dia":"%s","total":1}]', current_date)::jsonb)$q$, 'já passaram');
select pg_temp.deve_falhar($q$select importar_fornecedores('[]')$q$, 'vazia');

-- ===== caixa =====
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$
declare m jsonb := mensagens_hoje();
begin
  assert not exists (select 1 from jsonb_array_elements(m) x where x->>'tipo' in ('cobranca', 'equipe', 'sumido')), 'caixa não vê cobrança nem equipe';
  assert (select count(*) from modelos_mensagem) = 1, 'caixa usa os modelos';
end $$;
select registrar_envio('aniversario', 'Parabéns!', (select ze from ids));
select pg_temp.deve_falhar($q$insert into modelos_mensagem (tipo, nome, texto) values ('livre', 'x', 'y')$q$, 'row-level security');
select pg_temp.deve_falhar($q$select publico_alvo('{}')$q$, 'Só o dono');
select pg_temp.deve_falhar($q$select importar_custos('[{"codigo_barras":"7891","preco_custo":1}]')$q$, 'Só o dono');

set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from mensagens_enviadas) = 0 and (select count(*) from modelos_mensagem) = 0, 'isolado'; end $$;
select pg_temp.deve_falhar($q$select oferta_personalizada((select ze from ids))$q$, 'não encontrado');
set role anon;
select pg_temp.deve_falhar($q$select mensagens_hoje()$q$, 'permission denied');
reset role;

\echo TESTES DA 015 PASSARAM
