-- Roda DEPOIS de teste_016.sql e da migração 018 (a 017 é só o relógio do Supabase).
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
       (select id from vendas where user_id = '11111111-1111-1111-1111-111111111111' and cancelada_em is null order by criado_em desc limit 1) venda,
       (select chave from vendas where user_id = '11111111-1111-1111-1111-111111111111' and chave is not null limit 1) venda_offline;
grant select on ids to authenticated;

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
-- dados fiscais: o dono preenche; formatos conferidos
update lojas set cnpj = '12345678000195', ie = '200000001', razao_social = 'Mercadinho Teste LTDA', cod_municipio = '2408102', municipio = 'Natal', cep = '59000000'
where id = (select l1 from ids);
select pg_temp.deve_falhar($q$update lojas set cnpj = '12.345.678/0001-95' where id = (select l1 from ids)$q$, 'check');
update produtos set ncm = '10063021' where codigo_barras = '7891';
select pg_temp.deve_falhar($q$update produtos set ncm = '1006' where codigo_barras = '7891'$q$, 'check');
select pg_temp.deve_falhar($q$update produtos set csosn = '101' where codigo_barras = '7891'$q$, 'check');
do $$ begin assert (select cfop || csosn || origem from produtos where codigo_barras = '7891') = '51021020', 'padrões fiscais'; end $$;

-- a Maria (caixa) emite e registra
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select registrar_nfce(jsonb_build_object('chave', '24261212345678000195650010000000011000000016', 'loja_id', (select l1 from ids), 'venda_id', (select venda from ids),
  'ambiente', 2, 'serie', 1, 'numero', 1, 'status', 'autorizada', 'protocolo', '324260000000001', 'total', 12.5, 'cpf', '12345678909',
  'emitida_em', now(), 'autorizada_em', now(), 'xml', '<nfeProc/>'));
-- sem internet: em contingência, ligada à venda que ainda não subiu
select registrar_nfce(jsonb_build_object('chave', '24261212345678000195650010000000029000000027', 'loja_id', (select l1 from ids), 'venda_chave', (select venda_offline from ids),
  'ambiente', 2, 'serie', 1, 'numero', 2, 'tp_emis', 9, 'status', 'contingencia', 'total', 7, 'emitida_em', now(), 'xml', '<NFe/>'));
do $$
begin
  assert (select count(*) from notas_fiscais) = 2, 'caixa vê as notas';
  assert (select quem from notas_fiscais where numero = 1) = 'Maria', 'quem emitiu';
  assert (select venda_id from notas_fiscais where numero = 2) = (select id from vendas where chave = (select venda_offline from ids)), 'ligou a venda sem internet';
  assert ultimo_numero_nfce((select l1 from ids), 1, 2) = 2, 'último número';
  assert ultimo_numero_nfce((select l1 from ids), 1, 1) = 0, 'produção separada';
end $$;
-- transmitida depois: vira autorizada e guarda o protocolo
select registrar_nfce(jsonb_build_object('chave', '24261212345678000195650010000000029000000027', 'loja_id', (select l1 from ids),
  'ambiente', 2, 'serie', 1, 'numero', 2, 'tp_emis', 9, 'status', 'autorizada', 'protocolo', '324260000000002', 'total', 7, 'emitida_em', now(), 'autorizada_em', now(), 'xml', '<nfeProc/>'));
-- cancelada fica no histórico e não "descancela"
select registrar_nfce(jsonb_build_object('chave', '24261212345678000195650010000000011000000016', 'loja_id', (select l1 from ids),
  'ambiente', 2, 'serie', 1, 'numero', 1, 'status', 'cancelada', 'motivo', 'Cliente desistiu da compra', 'total', 12.5, 'emitida_em', now(), 'cancelada_em', now()));
select registrar_nfce(jsonb_build_object('chave', '24261212345678000195650010000000011000000016', 'loja_id', (select l1 from ids),
  'ambiente', 2, 'serie', 1, 'numero', 1, 'status', 'autorizada', 'total', 12.5, 'emitida_em', now()));
select registrar_inutilizacao(jsonb_build_object('loja_id', (select l1 from ids), 'ambiente', 2, 'serie', 1, 'inicio', 3, 'fim', 5,
  'protocolo', '324260000000003', 'justificativa', 'Numeros pulados por falha no sistema'));
select pg_temp.deve_falhar($q$insert into notas_fiscais (chave, dono_id, loja_id, ambiente, serie, numero, status, total, emitida_em) values ('24261212345678000195650010000000039000000038', auth.uid(), (select l1 from ids), 2, 1, 3, 'autorizada', 1, now())$q$, 'permission denied');
select pg_temp.deve_falhar($q$delete from notas_fiscais returning 1$q$, 'permission denied');
-- número 6: rejeitada, depois reemitida (outra chave) e a contingência substituída pela original
select registrar_nfce(jsonb_build_object('chave', '24261212345678000195650010000000061000000061', 'loja_id', (select l1 from ids),
  'ambiente', 2, 'serie', 1, 'numero', 6, 'status', 'rejeitada', 'motivo', '778 - NCM inexistente', 'total', 3, 'emitida_em', now()));
select registrar_nfce(jsonb_build_object('chave', '24261212345678000195650010000000061000000062', 'loja_id', (select l1 from ids),
  'ambiente', 2, 'serie', 1, 'numero', 6, 'status', 'autorizada', 'total', 3, 'emitida_em', now()));
select registrar_nfce(jsonb_build_object('chave', '24261212345678000195650010000000069000000063', 'loja_id', (select l1 from ids),
  'ambiente', 2, 'serie', 1, 'numero', 6, 'tp_emis', 9, 'status', 'rejeitada', 'motivo', 'Substituída', 'total', 3, 'emitida_em', now()));
-- número 7: a original cancelada por substituição e a contingência autorizada convivem
select registrar_nfce(jsonb_build_object('chave', '24261212345678000195650010000000071000000071', 'loja_id', (select l1 from ids),
  'ambiente', 2, 'serie', 1, 'numero', 7, 'status', 'cancelada', 'total', 4, 'emitida_em', now(), 'cancelada_em', now()));
select registrar_nfce(jsonb_build_object('chave', '24261212345678000195650010000000079000000072', 'loja_id', (select l1 from ids),
  'ambiente', 2, 'serie', 1, 'numero', 7, 'tp_emis', 9, 'status', 'autorizada', 'total', 4, 'emitida_em', now()));
do $$
begin
  assert (select array_agg(chave) from notas_fiscais where numero = 6) = array['24261212345678000195650010000000061000000062'], 'só fica a válida do número 6';
  assert (select count(*) from notas_fiscais where numero = 7) = 2, 'original cancelada e contingência';
  assert (select status from notas_fiscais where numero = 2) = 'autorizada' and (select protocolo from notas_fiscais where numero = 2) = '324260000000002', 'transmitida';
  assert (select status from notas_fiscais where numero = 1) = 'cancelada', 'cancelada não volta';
  assert ultimo_numero_nfce((select l1 from ids), 1, 2) = 7, 'conta a inutilização e as novas';
end $$;
reset role;
do $$
begin
  assert exists (select 1 from auditoria where acao = 'Cancelou nota fiscal' and quem = 'Maria'), 'cancelamento no histórico';
  assert exists (select 1 from auditoria where acao = 'Inutilizou numeração de nota'), 'inutilização no histórico';
end $$;

-- outro dono não vê nem grava na loja dos outros
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin assert (select count(*) from notas_fiscais) = 0, 'isolado'; end $$;
select pg_temp.deve_falhar($q$select registrar_nfce(jsonb_build_object('chave', '24261212345678000195650010000000011000000016', 'loja_id', (select l1 from ids), 'ambiente', 2, 'serie', 1, 'numero', 1, 'status', 'autorizada', 'total', 1, 'emitida_em', now()))$q$, 'Loja não encontrada');
set role anon;
select pg_temp.deve_falhar($q$select ultimo_numero_nfce((select l1 from ids), 1, 2)$q$, 'permission denied');
reset role;
do $$ begin assert (select count(*) from bi.notas_fiscais) = 5, 'BI'; end $$;

\echo TESTES DA 018 PASSARAM
