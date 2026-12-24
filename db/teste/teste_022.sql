-- Roda DEPOIS da migração 022 (e da 021 com seu teste).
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
create function pg_temp.como(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;

create temp table t as
select (select id from lojas where nome = 'Loja principal' and user_id = '11111111-1111-1111-1111-111111111111') l1,
       to_char(now() at time zone 'America/Fortaleza', 'YYYY-MM') mes, ''::text senha;
grant select, update on t to authenticated, anon;

-- ===== XMLs no banco: nota de produção, cancelamento e inutilização =====
set role authenticated;
select pg_temp.como('11111111-1111-1111-1111-111111111111');
select registrar_nfce(jsonb_build_object('chave', '24261212345678000195650020000000101000000101', 'loja_id', (select l1 from t),
  'ambiente', 1, 'serie', 2, 'numero', 10, 'status', 'autorizada', 'protocolo', '124260000000010', 'total', 6.49, 'cpf', '12345678909',
  'emitida_em', now(), 'autorizada_em', now(), 'xml', '<nfeProc>dez</nfeProc>'));
select registrar_nfce(jsonb_build_object('chave', '24261212345678000195650020000000111000000111', 'loja_id', (select l1 from t),
  'ambiente', 1, 'serie', 2, 'numero', 11, 'status', 'autorizada', 'total', 3, 'emitida_em', now(), 'xml', '<nfeProc>onze</nfeProc>'));
-- cancelou: o evento chega junto e fica guardado; o XML da nota não se perde
select registrar_nfce(jsonb_build_object('chave', '24261212345678000195650020000000111000000111', 'loja_id', (select l1 from t),
  'ambiente', 1, 'serie', 2, 'numero', 11, 'status', 'cancelada', 'motivo', 'Cliente desistiu', 'total', 3, 'emitida_em', now(), 'cancelada_em', now(),
  'evento_xml', '<procEventoNFe>cancela</procEventoNFe>'));
-- ainda sem internet: não vai para o contador
select registrar_nfce(jsonb_build_object('chave', '24261212345678000195650020000000129000000129', 'loja_id', (select l1 from t),
  'ambiente', 1, 'serie', 2, 'numero', 12, 'tp_emis', 9, 'status', 'contingencia', 'total', 1, 'emitida_em', now(), 'xml', '<NFe/>'));
select registrar_inutilizacao(jsonb_build_object('loja_id', (select l1 from t), 'ambiente', 1, 'serie', 2, 'inicio', 1, 'fim', 1,
  'protocolo', '124260000000001', 'justificativa', 'Numero ja usado no outro sistema', 'xml', '<ProcInutNFe/>'));
do $$
begin
  assert (select xml || evento_xml from notas_fiscais where numero = 11 and ambiente = 1) = '<nfeProc>onze</nfeProc><procEventoNFe>cancela</procEventoNFe>', 'guardou nota e cancelamento';
  assert (select xml from inutilizacoes where ambiente = 1 and serie = 2) = '<ProcInutNFe/>', 'guardou a inutilização';
end $$;

-- ===== senha do contador: só o dono, e só com CNPJ =====
select pg_temp.como('33333333-3333-3333-3333-333333333333');
select pg_temp.deve_falhar($q$select contador_senha_nova((select l1 from t))$q$, 'Só o dono');
select pg_temp.como('22222222-2222-2222-2222-222222222222');
select pg_temp.deve_falhar($q$select contador_senha_nova((select l1 from t))$q$, 'Loja não encontrada');
select pg_temp.deve_falhar($q$select contador_senha_nova((select id from lojas limit 1))$q$, 'Cadastre o CNPJ');
select pg_temp.como('11111111-1111-1111-1111-111111111111');
do $$ begin assert not (contador_situacao((select l1 from t))->>'ligado')::boolean, 'começa desligado'; end $$;
update t set senha = contador_senha_nova((select l1 from t));
do $$
begin
  assert (select senha from t) ~ '^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$', (select senha from t);
  assert (contador_situacao((select l1 from t))->>'ligado')::boolean, 'ligou';
end $$;
select pg_temp.deve_falhar('select * from acesso_contador', 'permission denied');
reset role;
do $$ begin assert (select senha_hash from acesso_contador) like '$2a$08$%' and position(replace((select senha from t), '-', '') in (select senha_hash from acesso_contador)) = 0, 'guarda só o hash'; end $$;

-- ===== a página do contador, sem login =====
set role anon;
do $$
declare r jsonb; s text := (select senha from t); m text := (select mes from t);
begin
  r := contador_xmls('12.345.678/0001-95', lower(replace(s, '-', ' ')), m); -- digitou com pontos, minúsculas e espaços
  assert r->>'erro' is null, r::text;
  assert r->>'loja' = 'Loja principal' and jsonb_array_length(r->'notas') = 2 and not (r->>'mais')::boolean, r::text;
  assert r->'notas'->0->>'xml' = '<nfeProc>dez</nfeProc>' and r->'notas'->1->>'evento_xml' = '<procEventoNFe>cancela</procEventoNFe>', 'XMLs da produção';
  assert (r->>'esperando')::int = 1 and r->'inutilizacoes'->0->>'xml' = '<ProcInutNFe/>', r::text;
  assert not (r::text like '%<nfeProc/>%'), 'nota de teste (homologação) não vai';
  -- página seguinte (depois da última chave)
  r := contador_xmls('12345678000195', s, m, '24261212345678000195650020000000101000000101');
  assert jsonb_array_length(r->'notas') = 1 and r->'inutilizacoes' = 'null', r::text;
  -- mês sem notas
  assert jsonb_array_length(contador_xmls('12345678000195', s, '2020-01')->'notas') = 0, 'mês vazio';
  assert contador_xmls('123', s, m)->>'erro' like '%14 números%', 'cnpj curto';
  assert contador_xmls('12345678000195', s, '2026-13')->>'erro' = 'Escolha o mês', 'mês inválido';
end $$;
-- senha errada: 5 tentativas e trava aquele CNPJ por 15 minutos (até a senha certa)
do $$
declare i int; s text := (select senha from t); m text := (select mes from t);
begin
  for i in 1..5 loop assert contador_xmls('12345678000195', 'AAAA-AAAA-AAAA', m)->>'erro' like 'CNPJ ou senha%', 'senha errada'; end loop;
  assert contador_xmls('12345678000195', s, m)->>'erro' like 'Muitas tentativas%', 'travou';
  assert contador_xmls('99999999000199', 'X', m)->>'erro' like 'CNPJ ou senha%', 'outro CNPJ segue normal';
end $$;
select pg_temp.deve_falhar('select * from contador_tentativas', 'permission denied');
select pg_temp.deve_falhar($q$select contador_senha_nova((select l1 from t))$q$, 'permission denied');
reset role;
-- tentativa errada fica gravada mesmo com o "erro" (não é exceção)
do $$ begin assert (select count(*) from contador_tentativas where not ok and cnpj = '12345678000195') = 5, 'registrou as erradas'; end $$;
delete from contador_tentativas;

-- trocar a senha derruba a antiga; desligar fecha a porta
set role authenticated;
select pg_temp.como('11111111-1111-1111-1111-111111111111');
do $$
declare velha text := (select senha from t); nova text := contador_senha_nova((select l1 from t)); m text := (select mes from t);
begin
  assert contador_xmls('12345678000195', velha, m)->>'erro' like 'CNPJ ou senha%', 'senha antiga não vale';
  assert contador_xmls('12345678000195', nova, m)->>'erro' is null, 'senha nova vale';
  assert contador_situacao((select l1 from t))->>'ultimo_uso' is not null, 'mostra quando o contador baixou';
  perform contador_desligar((select l1 from t));
  assert contador_xmls('12345678000195', nova, m)->>'erro' like 'CNPJ ou senha%', 'desligado';
end $$;

-- ===== planos por loja =====
do $$
declare a jsonb;
begin
  assert (select string_agg(nome || ':' || preco || ':' || nfce, ' ' order by ordem) from planos where ativo) = 'PDV:35.00:false PDV + Nota fiscal:80.00:true',
    (select string_agg(nome, ',') from planos where ativo);
  -- dono do sistema: cortesia tem nota
  a := minha_assinatura();
  assert (a->>'nfce')::boolean, a::text;
end $$;
select pg_temp.como('22222222-2222-2222-2222-222222222222');
do $$
declare a jsonb; n int := (select count(*) from lojas where ativo);
begin
  a := minha_assinatura();
  assert a->>'plano' = 'PDV + Nota fiscal', 'quem estava num plano antigo foi para o com nota: ' || a::text;
  assert (a->>'lojas')::int = n and (a->>'mensal')::numeric = 80 * n, 'preço por loja: ' || a::text;
  assert (select count(*) from planos) = (select count(*) from planos where ativo) , 'só vê os planos à venda';
end $$;
-- sem limite de lojas: cada uma paga
insert into lojas (nome) values ('Terceira');
reset role;
-- PDV sem nota (pago): não emite; em teste grátis emite
update assinaturas set plano_id = (select id from planos where nome = 'PDV'), status = 'ativa' where dono_id = '22222222-2222-2222-2222-222222222222';
delete from mensalidades where dono_id = '22222222-2222-2222-2222-222222222222' and status = 'informado';
set role authenticated;
select pg_temp.como('22222222-2222-2222-2222-222222222222');
do $$
declare n int := (select count(*) from lojas where ativo);
begin
  assert not (minha_assinatura()->>'nfce')::boolean, 'plano só PDV não emite';
  perform informar_pagamento(2, null);
  assert (minha_assinatura()->'pagamentos'->0->>'valor')::numeric = 35 * n * 2, 'R$ 35 × lojas × meses';
end $$;
reset role;
update assinaturas set status = 'teste' where dono_id = '22222222-2222-2222-2222-222222222222';
set role authenticated;
do $$ begin assert (minha_assinatura()->>'nfce')::boolean, 'no teste grátis vale tudo'; end $$;
select pg_temp.como('11111111-1111-1111-1111-111111111111');
do $$
declare c jsonb := plataforma_contas();
begin
  assert (select (x->>'mensal')::numeric from jsonb_array_elements(c) x where x->>'dono_id' = '22222222-2222-2222-2222-222222222222')
       = 35 * 3, c::text; -- Loja do outro, Filial e Terceira
  -- painel salva o "tem nota" do plano
  perform plataforma_config_salvar(jsonb_build_object('planos', jsonb_build_array(
    jsonb_build_object('id', (select id from planos where nome = 'PDV'), 'nome', 'PDV', 'preco', 35, 'nfce', false, 'ativo', true, 'ordem', 1),
    jsonb_build_object('id', (select id from planos where nome = 'PDV + Nota fiscal'), 'nome', 'PDV + Nota fiscal', 'preco', 79.9, 'nfce', true, 'ativo', true, 'ordem', 2))));
  assert (select preco from planos where nome = 'PDV + Nota fiscal') = 79.9 and (select nfce from planos where nome = 'PDV + Nota fiscal'), 'salvou';
end $$;
reset role;
set role anon;
do $$ declare s jsonb := site_publico(); begin assert s->'planos'->1->>'nfce' = 'true' and jsonb_array_length(s->'planos') = 2, s::text; end $$;
reset role;

\echo TESTES DA 022 PASSARAM
