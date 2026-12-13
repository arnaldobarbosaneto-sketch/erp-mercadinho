-- Roda DEPOIS de teste_015.sql e da migração 016.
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
       '11111111-1111-1111-1111-111111111111'::uuid dono,
       '33333333-3333-3333-3333-333333333333'::uuid maria;
grant select on ids to authenticated;
delete from notificacoes;

set role authenticated;
-- ===== o que a Maria faz chega ao dono na hora =====
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$
declare v uuid;
begin
  begin perform abrir_caixa((select l1 from ids), 0); exception when others then null; end;
  v := finalizar_venda((select l1 from ids), jsonb_build_array(jsonb_build_object('produto_id', (select arroz from ids), 'quantidade', 1)), '[{"forma":"dinheiro"}]');
  perform cancelar_venda(v);
  perform bater_ponto((select l1 from ids));
end $$;
select testar_notificacao();
do $$
begin
  assert (select count(*) from notificacoes) = 1 and (select tipo from notificacoes) = 'teste', 'Maria só vê a dela';
end $$;

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$
begin
  assert exists (select 1 from notificacoes where tipo = 'na_hora' and titulo like 'Venda cancelada: R$ %' and corpo = 'Maria' and rota = '/auditoria'), 'cancelamento';
  assert exists (select 1 from notificacoes where tipo = 'na_hora' and titulo like 'Maria bateu a entrada às %'), 'ponto';
end $$;
-- o que o próprio dono faz não vira aviso
do $$
declare v uuid;
begin
  begin perform abrir_caixa((select l1 from ids), 0); exception when others then null; end;
  v := finalizar_venda((select l1 from ids), jsonb_build_array(jsonb_build_object('produto_id', (select arroz from ids), 'quantidade', 1)), '[{"forma":"dinheiro"}]');
  perform cancelar_venda(v);
  assert (select count(*) from notificacoes where titulo like 'Venda cancelada%') = 1, 'dono não se avisa';
end $$;

-- tarefa e comunicado chegam à equipe
insert into tarefas (titulo, responsavel_id, prazo) values ('Limpar balcão', (select maria from ids), current_date);
insert into tarefas (titulo, responsavel_id) values ('Só para o dono', (select dono from ids));
insert into comunicados (titulo, texto) values ('Feriado', 'Abrimos às 9h');
reset role;
do $$
begin
  assert exists (select 1 from notificacoes where para_usuario = (select maria from ids) and titulo = 'Nova tarefa: Limpar balcão'
                 and corpo = 'Prazo ' || to_char(current_date, 'DD/MM')), 'tarefa';
  assert not exists (select 1 from notificacoes where titulo = 'Nova tarefa: Só para o dono'), 'tarefa de outro não avisa a Maria';
  assert exists (select 1 from notificacoes where para_usuario = (select maria from ids) and titulo = 'Comunicado: Feriado' and corpo = 'Abrimos às 9h'), 'comunicado';
end $$;

-- desconto grande, sangria e caixa com falta (a Maria, de novo)
set role authenticated;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$
begin
  perform finalizar_venda((select l1 from ids), jsonb_build_array(jsonb_build_object('produto_id', (select arroz from ids), 'quantidade', 40)), '[{"forma":"dinheiro"}]', 12);
  perform finalizar_venda((select l1 from ids), jsonb_build_array(jsonb_build_object('produto_id', (select arroz from ids), 'quantidade', 1)), '[{"forma":"dinheiro"}]', 0.10);
  perform movimentar_caixa((select l1 from ids), 'sangria', 5, 'troco do banco');
  perform fechar_caixa((select l1 from ids), 0);
end $$;
reset role;
do $$
begin
  assert (select count(*) from notificacoes where titulo like 'Desconto de %') = 1, 'só o desconto grande avisa';
  assert exists (select 1 from notificacoes where titulo ~ '^Desconto de R\$ [0-9.,]+ \([0-9,]+%\)$' and corpo like 'Maria · venda de R$ %'), 'percentual do desconto';
  assert exists (select 1 from notificacoes where titulo = 'Sangria de R$ 5,00' and corpo = 'Maria · troco do banco'), 'sangria';
  assert exists (select 1 from notificacoes where titulo like 'Caixa fechado com falta de R$ %' and corpo like 'Maria · esperado %'), 'falta no caixa';
end $$;

-- ===== preferências =====
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into preferencias_notificacao (na_hora) values (false);
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
do $$ begin perform bater_ponto((select l1 from ids)); exception when others then null; end $$;
reset role;
do $$ begin assert (select count(*) from notificacoes where titulo like 'Maria bateu%') = 1, 'na hora desligado'; end $$;
update preferencias_notificacao set na_hora = true;

-- ===== lembrete do ponto =====
delete from ponto where usuario_id = (select maria from ids);
delete from escala where usuario_id = (select maria from ids);
insert into escala (dono_id, usuario_id, dia_semana, entrada, saida) values ((select dono from ids), (select maria from ids), extract(dow from (now() at time zone 'America/Fortaleza'))::int, '00:00', '23:59');
do $$
begin
  assert _lembrar_ponto() = 1, 'lembra uma vez';
  assert _lembrar_ponto() = 0, 'não repete no dia';
  assert exists (select 1 from notificacoes where para_usuario = (select maria from ids) and titulo = 'Bater o ponto' and rota = '/ponto'), 'lembrete';
end $$;

-- ===== agendados: alertas da manhã e resumo da noite =====
do $$
begin
  assert _notificar_alertas() >= 1, 'alertas';
  assert exists (select 1 from notificacoes where para_usuario = (select dono from ids) and tipo = 'alertas' and rota = '/alertas' and corpo <> ''), 'aviso de alertas';
  assert _notificar_resumos() >= 1, 'resumo';
  assert exists (select 1 from notificacoes where para_usuario = (select dono from ids) and tipo = 'resumo' and titulo like 'Resumo de %' and corpo like 'Vendeu%'), 'aviso de resumo';
  assert auth.uid() is null, 'não deixa o usuário trocado';
  assert not exists (select 1 from _donos() d where d = (select maria from ids)), 'a Maria não é dona';
end $$;

-- ===== aparelhos e fila para a função notificar =====
set role authenticated;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
insert into push_inscricoes (endpoint, p256dh, auth, aparelho) values ('https://push.exemplo/maria', 'BPk', 'aut', 'Android');
select pg_temp.deve_falhar($q$insert into push_inscricoes (endpoint, usuario_id, p256dh, auth) values ('https://x', '11111111-1111-1111-1111-111111111111', 'a', 'b')$q$, 'row-level security');
select pg_temp.deve_falhar($q$select * from push_config$q$, 'permission denied');
select pg_temp.deve_falhar($q$select push_pegar()$q$, 'permission denied');
select pg_temp.deve_falhar($q$select _notificar_alertas()$q$, 'permission denied');
do $$ begin assert chave_push() is null, 'sem chave até a função rodar'; end $$;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
do $$ begin assert (select count(*) from push_inscricoes) = 0, 'não vê o aparelho dos outros'; end $$;
reset role;
insert into push_config (publica, privada) values ('BPUBLICA', '{"kty":"EC"}');
do $$
declare
  falta int := (select count(*) from notificacoes where enviada_em is null);
  p jsonb := push_pegar();
begin
  assert jsonb_array_length(p) = falta and falta > 0, 'fila completa';
  assert not exists (select 1 from notificacoes where enviada_em is null), 'marcadas como enviadas';
  assert jsonb_array_length(push_pegar()) = 0, 'não manda duas vezes';
  assert (select x->'aparelhos'->0->>'endpoint' from jsonb_array_elements(p) x where x->>'titulo' = 'Bater o ponto') = 'https://push.exemplo/maria', 'aparelho da Maria';
  assert (select jsonb_array_length(x->'aparelhos') from jsonb_array_elements(p) x where x->>'tipo' = 'resumo' limit 1) = 0, 'dono sem aparelho';
end $$;
set role authenticated;
do $$ begin assert chave_push() = 'BPUBLICA', 'chave pública para o app'; end $$;
set role anon;
select pg_temp.deve_falhar($q$select chave_push()$q$, 'permission denied');
reset role;

\echo TESTES DA 016 PASSARAM
