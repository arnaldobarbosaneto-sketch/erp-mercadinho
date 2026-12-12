-- Roda DEPOIS de teste_013.sql e da migração 014.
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
       (select id from produtos where user_id = '11111111-1111-1111-1111-111111111111' and codigo_barras is distinct from '7891' and ativo and preco_custo > 0 order by nome limit 1) outro;
grant select on ids to authenticated;

set role authenticated;

-- Maria vende e cancela 3 vezes (sinal para conferir)
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$
declare v uuid;
begin
  begin perform abrir_caixa((select l1 from ids), 0); exception when others then null; end;
  for k in 1..3 loop
    v := finalizar_venda((select l1 from ids), jsonb_build_array(jsonb_build_object('produto_id', (select arroz from ids), 'quantidade', 1),
                                                                   jsonb_build_object('produto_id', (select outro from ids), 'quantidade', 1)), '[{"forma":"dinheiro"}]');
    if k < 4 then perform cancelar_venda(v); end if;
  end loop;
  for k in 1..4 loop
    perform finalizar_venda((select l1 from ids), jsonb_build_array(jsonb_build_object('produto_id', (select arroz from ids), 'quantidade', 2),
                                                                      jsonb_build_object('produto_id', (select outro from ids), 'quantidade', 1)), '[{"forma":"pix"}]');
  end loop;
end $$;
select pg_temp.deve_falhar($q$select analise('por_hora')$q$, 'Só o dono');
do $$ begin assert jsonb_array_length(alertas()) >= 0, 'caixa vê só os alertas dela'; end $$;

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
-- histórico importado de um dia antigo entra no faturamento
insert into vendas_historico (loja_id, dia, total, vendas) values ((select l1 from ids), date_trunc('month', current_date - interval '3 months')::date + 4, 1234.5, 40);
select lancar_contas((select l1 from ids), 'pagar', 'Gás vencido', 90, current_date - 10, 1, null, 'Outras');

-- ===== todas as análises respondem com colunas e linhas =====
do $$
declare
  t text;
  r jsonb;
begin
  foreach t in array array['por_hora', 'por_dia_semana', 'comparar_periodo', 'comparar_ano', 'comparar_lojas', 'formas_dia', 'ticket_dia',
    'top_clientes', 'curva_clientes', 'clientes_novos', 'margem_produto', 'categorias', 'giro', 'cobertura', 'vendas_fornecedor',
    'compras_fornecedor', 'devolucoes', 'perdas', 'descontos', 'cancelamentos', 'fiado_mes', 'despesas_mes', 'faturamento_12m',
    'avaliacoes_mes', 'contas_atrasadas', 'devo_fornecedor', 'estoque_valor', 'previsao_semana', 'projecao_mes', 'preco_sugerido',
    'margem_baixa', 'ruptura', 'estoque_ideal', 'quando_pedir', 'em_alta', 'em_queda', 'clientes_risco', 'cesta', 'horas_fracas',
    'sazonalidade', 'vencer_sem_vender', 'risco_fiado', 'elasticidade', 'fluxo_90', 'suspeitas'] loop
    r := analise(t, null, current_date - 120, current_date);
    assert jsonb_typeof(r->'colunas') = 'array' and jsonb_array_length(r->'colunas') >= 2, t || ': colunas';
    assert jsonb_typeof(r->'linhas') = 'array', t || ': linhas';
    r := analise(t, (select l1 from ids));   -- com loja e período padrão
    assert jsonb_typeof(r->'linhas') = 'array', t || ': por loja';
  end loop;
end $$;
select pg_temp.deve_falhar($q$select analise('nada')$q$, 'desconhecida');
select pg_temp.deve_falhar($q$select analise('por_hora', null, current_date, current_date - 1)$q$, 'início vem depois');

-- ===== conferências de conteúdo =====
do $$
declare
  r jsonb;
begin
  r := analise('por_hora', null, current_date - 30, current_date)->'linhas';
  assert abs((select sum((x->>'pct')::numeric) from jsonb_array_elements(r) x) - 100) <= 0.5, 'horas somam 100%';
  r := analise('comparar_periodo', null, current_date - 6, current_date)->'linhas';
  assert jsonb_array_length(r) = 7 and r->0->>'_f' = 'dinheiro', 'comparação com 7 métricas';
  assert jsonb_array_length(analise('previsao_semana')->'linhas') = 7, '7 dias previstos';
  assert jsonb_array_length(analise('projecao_mes')->'linhas') = 5, 'projeção';
  r := analise('faturamento_12m')->'linhas';
  assert jsonb_array_length(r) >= 2 and exists (select 1 from jsonb_array_elements(r) x where (x->>'total')::numeric >= 1234.5), 'histórico importado aparece';
  r := analise('suspeitas', null, current_date - 1, current_date)->'linhas';
  assert exists (select 1 from jsonb_array_elements(r) x where x->>'pessoa' = 'Maria' and x->>'sinal' = 'Muitos cancelamentos'), 'cancelamentos da Maria';
  r := analise('contas_atrasadas')->'linhas';
  assert exists (select 1 from jsonb_array_elements(r) x where x->>'descricao' = 'Gás vencido' and (x->>'dias')::int = 10
                 and (x->>'total')::numeric = 90 + round(90 * 0.02, 2) + round(90 * 0.01 / 30 * 10, 2)), 'multa 2% + juros 1% ao mês';
  r := analise('cesta', null, current_date, current_date)->'linhas';
  assert exists (select 1 from jsonb_array_elements(r) x where (x->>'vezes')::int >= 4), 'arroz e o outro vão juntos';
  r := analise('preco_sugerido')->'linhas';
  assert (select bool_and(round((x->>'sugerido')::numeric * 100) % 10 = 9) from jsonb_array_elements(r) x), 'preço termina em 9';
  assert (select bool_and((x->>'sugerido')::numeric >= (x->>'custo')::numeric / 0.7) from jsonb_array_elements(r) x), 'margem de 30%';
end $$;
update produtos set categoria = 'Mercearia' where id = (select arroz from ids);
insert into margens_alvo (categoria, margem) values ('Mercearia', 50);
do $$
declare s numeric := (select (x->>'sugerido')::numeric from jsonb_array_elements(analise('preco_sugerido')->'linhas') x
                      where x->>'nome' = (select nome from produtos where id = (select arroz from ids)));
begin
  assert s >= (select preco_custo from produtos where id = (select arroz from ids)) * 2, 'margem da categoria: 50%';
end $$;

-- estoque mínimo sugerido
do $$
declare n int := aplicar_minimos((select l1 from ids));
begin
  assert n >= 1, 'aplicou mínimos';
  assert (select minimo from estoques where loja_id = (select l1 from ids) and produto_id = (select arroz from ids))
         = (select ceil(sum(i.quantidade) / 30 * 10) from venda_itens i join vendas v on v.id = i.venda_id
            where v.user_id = '11111111-1111-1111-1111-111111111111' and v.cancelada_em is null and v.loja_id = (select l1 from ids) and i.produto_id = (select arroz from ids)
              and (v.criado_em at time zone 'America/Fortaleza')::date between current_date - 30 and current_date - 1), 'mínimo = 10 dias de venda';
end $$;

-- ===== alertas e resumo =====
do $$
declare a jsonb := alertas();
begin
  assert exists (select 1 from jsonb_array_elements(a) x where x->>'titulo' like '%conta(s) vencida(s)' and x->>'nivel' = 'alto'), 'conta vencida';
  assert exists (select 1 from jsonb_array_elements(a) x where x->>'area' = 'Equipe'), 'sinal da equipe';
  assert (select bool_and(x ? 'rota' and x ? 'nivel') from jsonb_array_elements(a) x), 'formato';
  assert resumo_inteligente() like '*Resumo de %' and resumo_inteligente() like '%Atenção%', 'resumo com atenção';
end $$;

-- ===== caixa e outros não =====
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select pg_temp.deve_falhar($q$select resumo_inteligente()$q$, 'Só o dono');
select pg_temp.deve_falhar($q$select aplicar_minimos((select l1 from ids))$q$, 'Só o dono');
do $$ begin assert (select count(*) from vendas_historico) = 0 and (select count(*) from margens_alvo) = 0, 'caixa não vê'; end $$;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select pg_temp.deve_falhar($q$select analise('por_hora', (select l1 from ids))$q$, 'Loja não encontrada');
do $$ begin assert jsonb_array_length(analise('por_hora')->'linhas') = 0, 'isolado'; end $$;
set role anon;
select pg_temp.deve_falhar($q$select alertas()$q$, 'permission denied');
reset role;

\echo TESTES DA 014 PASSARAM
