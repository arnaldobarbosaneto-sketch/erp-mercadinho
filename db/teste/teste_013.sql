-- Roda DEPOIS de teste_012.sql e da migração 013.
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
       '33333333-3333-3333-3333-333333333333'::uuid maria;
grant select on ids to authenticated;

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
update equipe set salario = 1500, comissao_pct = 2, jornada_min = 480 where usuario_id = (select maria from ids);
select pg_temp.deve_falhar($q$select bater_ponto((select l1 from ids))$q$, 'quem trabalha na equipe');

-- ===== Maria bate o ponto =====
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$
begin
  assert bater_ponto((select l1 from ids)) = 'entrada', '1ª batida';
  assert bater_ponto((select l1 from ids)) = 'saida_intervalo', '2ª batida';
end $$;
select pg_temp.deve_falhar($q$select bater_ponto((select l1 from ids), 'saida')$q$, 'volta intervalo');
do $$
begin
  assert bater_ponto((select l1 from ids), 'volta_intervalo') = 'volta_intervalo', '3ª';
  assert bater_ponto((select l1 from ids)) = 'saida', '4ª';
end $$;
select pg_temp.deve_falhar($q$select bater_ponto((select l1 from ids))$q$, 'já bateu a saída');
select pg_temp.deve_falhar($q$select espelho_ponto('11111111-1111-1111-1111-111111111111', current_date)$q$, 'não encontrada');
do $$ begin assert (select count(*) from ponto) = 4, 'vê o próprio ponto'; end $$;
select pg_temp.deve_falhar($q$insert into ponto (dono_id, usuario_id, tipo) values ('11111111-1111-1111-1111-111111111111', auth.uid(), 'entrada')$q$, 'permission denied');
select pg_temp.deve_falhar($q$select folha(current_date)$q$, 'Só o dono');
select pg_temp.deve_falhar($q$select corrigir_ponto((select maria from ids), now(), 'entrada', 'x')$q$, 'Só o dono');
select pg_temp.deve_falhar($q$insert into vales (usuario_id, valor) values (auth.uid(), 1000)$q$, 'row-level security');

-- ===== o dono acerta o ponto de ontem e vê o espelho =====
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
reset role;
delete from ponto;   -- recomeça com horários conhecidos (ontem: 8h–12h e 13h–17h30)
set role authenticated;
select pg_temp.deve_falhar($q$select corrigir_ponto((select maria from ids), now(), 'entrada', ' ')$q$, 'motivo');
select corrigir_ponto((select maria from ids), ((current_date - 1) + time '08:10') at time zone 'America/Fortaleza', 'entrada', 'esqueceu');
select corrigir_ponto((select maria from ids), ((current_date - 1) + time '12:00') at time zone 'America/Fortaleza', 'saida_intervalo', 'esqueceu');
select corrigir_ponto((select maria from ids), ((current_date - 1) + time '13:00') at time zone 'America/Fortaleza', 'volta_intervalo', 'esqueceu');
select corrigir_ponto((select maria from ids), ((current_date - 1) + time '17:30') at time zone 'America/Fortaleza', 'saida', 'esqueceu');
insert into escala (usuario_id, dia_semana, entrada, saida) select (select maria from ids), g, '08:00', '17:00' from generate_series(0, 6) g;
do $$
declare
  e jsonb := espelho_ponto((select maria from ids), current_date - 1);
  d jsonb := (select x from jsonb_array_elements(e->'dias') x where (x->>'dia')::date = current_date - 1);
begin
  assert (d->>'trabalhado')::int = 230 + 270, 'trabalhou 3h50 + 4h30: ' || (d->>'trabalhado');
  assert (d->>'previsto')::int = 480, 'escala 8h–17h menos 1h de intervalo';
  assert (d->>'saldo')::int = 20 and (d->>'atraso')::int = 10, 'saldo e atraso';
  assert jsonb_array_length(d->'batidas') = 4 and (d->'batidas'->0->>'corrigido')::boolean, 'batidas marcadas';
  assert e->>'pessoa' = 'Maria' and (e->>'atrasos')::int = 1, 'resumo';
end $$;
-- folga zera o previsto; falta conta na folha
insert into ausencias (usuario_id, tipo, inicio, fim) values ((select maria from ids), 'falta', current_date - 3, current_date - 2);
insert into ausencias (usuario_id, tipo, inicio, fim) values ((select maria from ids), 'ferias', current_date + 10, current_date + 20);
select pg_temp.deve_falhar($q$insert into ausencias (usuario_id, tipo, inicio, fim) values ('22222222-2222-2222-2222-222222222222', 'folga', current_date, current_date)$q$, 'row-level security');
do $$
declare h jsonb := equipe_hoje();
begin
  assert jsonb_array_length(h) = 1 and h->0->>'nome' = 'Maria' and h->0->>'entrada' = '08:00:00', 'quem trabalha hoje';
end $$;

-- ===== vales e folha =====
insert into vales (usuario_id, valor, descricao, data) values ((select maria from ids), 200, 'Adiantamento', current_date);
do $$
declare
  f jsonb := folha(current_date)->0;
  falta_mes int := (select count(*) from generate_series(current_date - 3, current_date - 2, interval '1 day') g where date_trunc('month', g) = date_trunc('month', current_date));
begin
  assert f->>'nome' = 'Maria' and (f->>'salario')::numeric = 1500, 'salário';
  assert (f->>'comissao')::numeric = round((f->>'vendido')::numeric * 0.02, 2), 'comissão de 2%';
  assert (f->>'vales')::numeric = 200, 'vale';
  assert (f->>'faltas')::int = falta_mes and (f->>'desconto_faltas')::numeric = round(1500 / 30.0 * falta_mes, 2), 'faltas descontadas';
  assert (f->>'total')::numeric = 1500 + (f->>'comissao')::numeric - 200 - (f->>'desconto_faltas')::numeric, 'total';
end $$;
do $$ begin assert gerar_folha(current_date, (select l1 from ids)) = 1 and gerar_folha(current_date, (select l1 from ids)) = 0, 'gera uma vez'; end $$;
do $$ begin assert exists (select 1 from contas where categoria = 'Salários' and descricao like 'Salário Maria %'), 'conta do salário'; end $$;

-- ===== desempenho =====
do $$
declare d jsonb := desempenho_equipe(current_date - 60, current_date);
begin
  assert exists (select 1 from jsonb_array_elements(d) x where x->>'nome' = 'Maria' and (x->>'vendas')::int > 0), 'Maria no ranking';
  assert exists (select 1 from jsonb_array_elements(d) x where x->>'nome' = 'Dono'), 'dono no ranking';
end $$;

-- ===== mural, tarefas, ocorrências =====
insert into comunicados (titulo, texto) values ('Inventário sábado', 'Chegar 7h');
insert into tarefas (titulo, responsavel_id, prazo) values ('Limpar freezer', (select maria from ids), current_date);
insert into tarefas (titulo, prazo) values ('Conferir validade', current_date + 1);
insert into tarefas (titulo, responsavel_id) values ('Só do dono', '11111111-1111-1111-1111-111111111111');

set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$
declare m jsonb;
begin
  assert (select count(*) from tarefas) = 2, 'Maria vê as dela e as de todos';
  perform marcar_lido((select id from comunicados));
  m := mural();
  assert (m->0->>'lido')::boolean and m->0->'leram' = 'null'::jsonb, 'leu; não vê quem mais leu';
  perform concluir_tarefa((select id from tarefas where titulo = 'Limpar freezer'));
  assert (select feita_por from tarefas where titulo = 'Limpar freezer') = 'Maria', 'feita pela Maria';
  perform registrar_ocorrencia((select l1 from ids), 'manutencao', 'Freezer 2 pingando');
end $$;
update tarefas set titulo = 'mudou';
do $$ begin assert not exists (select 1 from tarefas where titulo = 'mudou'), 'caixa não edita tarefa'; end $$;
select pg_temp.deve_falhar($q$select concluir_tarefa((select id from tarefas where titulo = 'Conferir validade' and false))$q$, 'não encontrada');

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$
declare m jsonb := mural();
begin
  assert m->0->'leram' = '["Maria"]'::jsonb and (m->0->>'equipe')::int = 1, 'dono vê quem leu';
  assert (select quem from ocorrencias) = 'Maria', 'ocorrência com nome';
end $$;

-- ===== outro dono não vê =====
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from ponto) + (select count(*) from vales) + (select count(*) from tarefas) + (select count(*) from comunicados) + (select count(*) from ocorrencias) = 0, 'isolado'; end $$;
select pg_temp.deve_falhar($q$select espelho_ponto((select maria from ids), current_date)$q$, 'não encontrada');
set role anon;
select pg_temp.deve_falhar($q$select mural()$q$, 'permission denied');
reset role;
do $$ begin assert (select count(*) from bi.ponto) = 4 and (select count(*) from bi.equipe) = 1, 'BI'; end $$;

\echo TESTES DA 013 PASSARAM
