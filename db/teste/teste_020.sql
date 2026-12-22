-- Roda DEPOIS da migração 020 (e de teste_010, que cria o caixa 3333 da conta 1111).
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

do $$ begin
  assert (select array_agg(user_id) from plataforma_admins) = array['11111111-1111-1111-1111-111111111111'::uuid], 'a primeira conta é a dona do sistema';
end $$;

set role authenticated;

-- conta nova: 14 dias de teste; a conta do dono do sistema não paga, e o caixa vê a do patrão
select pg_temp.como('22222222-2222-2222-2222-222222222222');
do $$
declare a jsonb := minha_assinatura();
begin
  assert a->>'status' = 'teste' and a->>'situacao' = 'ok' and (a->>'vence_em')::date = current_date + 14 and a->>'plano' = 'Essencial' and not (a->>'admin')::boolean, a::text;
end $$;
select pg_temp.como('33333333-3333-3333-3333-333333333333');
do $$ begin assert minha_assinatura()->>'status' = 'cortesia', 'caixa vê a assinatura do dono'; end $$;
select pg_temp.deve_falhar('select informar_pagamento(1)', 'Só o dono');
select pg_temp.deve_falhar('select plataforma_contas()', 'Só o dono do sistema');

-- a loja avisa o Pix (uma vez) e não mexe em nada do painel
select pg_temp.como('22222222-2222-2222-2222-222222222222');
select informar_pagamento(2);
select pg_temp.deve_falhar('select informar_pagamento(1)', 'já avisou');
select pg_temp.deve_falhar('select plataforma_contas()', 'Só o dono do sistema');
select pg_temp.deve_falhar($q$select plataforma_ajustar('22222222-2222-2222-2222-222222222222', '{"status":"cortesia"}')$q$, 'Só o dono do sistema');
select pg_temp.deve_falhar('select * from assinaturas', 'permission denied');
select pg_temp.deve_falhar('select * from mensalidades', 'permission denied');
do $$ begin
  assert (minha_assinatura()->>'informado')::boolean, 'aviso aberto';
  assert (select count(*) from planos) = 2, 'planos ativos visíveis';
end $$;

-- painel: confirma o Pix (2 meses a partir do vencimento)
select pg_temp.como('11111111-1111-1111-1111-111111111111');
do $$
declare c jsonb := plataforma_contas(); x jsonb; v_antes date;
begin
  select e into x from jsonb_array_elements(c) e where e->>'dono_id' = '22222222-2222-2222-2222-222222222222';
  assert x->'informado'->>'valor' = '159.80' and x->>'email' = 'dono2@teste.com', x::text;
  assert (c->0->>'dono_id') = '22222222-2222-2222-2222-222222222222', 'quem avisou pagamento vem primeiro';
  v_antes := (x->>'vence_em')::date;
  perform plataforma_confirmar((x->'informado'->>'id')::bigint, true);
  select e into x from jsonb_array_elements(plataforma_contas()) e where e->>'dono_id' = '22222222-2222-2222-2222-222222222222';
  assert x->>'status' = 'ativa' and (x->>'vence_em')::date = v_antes + interval '2 months' and x->'informado' = 'null', x::text;
end $$;
select pg_temp.deve_falhar('select plataforma_confirmar(999999, true)', 'não encontrado');

-- prazos: aviso, atraso com carência e bloqueio (só consulta)
do $$
declare d uuid := '22222222-2222-2222-2222-222222222222';
begin
  perform plataforma_ajustar(d, jsonb_build_object('vence_em', current_date + 3));
  perform pg_temp.como(d::text); assert minha_assinatura()->>'situacao' = 'avisar'; perform pg_temp.como('11111111-1111-1111-1111-111111111111');
  perform plataforma_ajustar(d, jsonb_build_object('vence_em', current_date - 10));
  perform pg_temp.como(d::text); assert minha_assinatura()->>'situacao' = 'atrasada'; perform pg_temp.como('11111111-1111-1111-1111-111111111111');
  perform plataforma_ajustar(d, jsonb_build_object('vence_em', current_date - 11));
  perform pg_temp.como(d::text); assert minha_assinatura()->>'situacao' = 'bloqueada'; perform pg_temp.como('11111111-1111-1111-1111-111111111111');
  -- pagamento por fora: conta a partir de hoje, porque já tinha vencido
  perform plataforma_registrar(d, 79.90, 1);
  perform pg_temp.como(d::text);
  assert minha_assinatura()->>'situacao' = 'ok' and (minha_assinatura()->>'vence_em')::date = current_date + interval '1 month', minha_assinatura()::text;
  perform pg_temp.como('11111111-1111-1111-1111-111111111111');
  perform plataforma_ajustar(d, '{"status":"cancelada","obs":"fechou a loja"}');
  perform pg_temp.como(d::text); assert minha_assinatura()->>'situacao' = 'bloqueada'; perform pg_temp.como('11111111-1111-1111-1111-111111111111');
  perform plataforma_ajustar(d, '{"status":"ativa"}');
end $$;

-- o plano limita as lojas (Essencial: 1); o Rede libera
select pg_temp.como('22222222-2222-2222-2222-222222222222');
do $$ begin if not exists (select 1 from lojas) then insert into lojas (nome) values ('Primeira'); end if; end $$;
select pg_temp.deve_falhar($q$insert into lojas (nome) values ('Filial')$q$, 'Seu plano permite 1 loja');
select pg_temp.como('11111111-1111-1111-1111-111111111111');
select plataforma_ajustar('22222222-2222-2222-2222-222222222222', jsonb_build_object('plano_id', (select id from planos where nome = 'Rede')));
select pg_temp.como('22222222-2222-2222-2222-222222222222');
insert into lojas (nome) values ('Filial');
-- conta do dono do sistema (cortesia) não tem limite
select pg_temp.como('11111111-1111-1111-1111-111111111111');
insert into lojas (nome) values ('Mais uma'), ('E outra');

-- configurações e planos pelo painel
do $$
declare c jsonb;
begin
  c := plataforma_config_ver();
  perform plataforma_config_salvar(jsonb_build_object('pix_chave', 'arnaldo@pix.com', 'pix_nome', 'Arnaldo', 'pix_cidade', 'natal', 'dias_teste', 30,
    'planos', jsonb_build_array(jsonb_build_object('id', c->'planos'->0->'id', 'nome', 'Essencial', 'preco', 69.90, 'max_lojas', 1),
                                jsonb_build_object('nome', 'Sem limite', 'preco', 249.90, 'max_lojas', ''))));
  c := plataforma_config_ver();
  assert c->>'pix_chave' = 'arnaldo@pix.com' and c->>'pix_cidade' = 'NATAL' and (c->>'dias_teste')::int = 30, c::text;
  assert jsonb_array_length(c->'planos') = 3 and (c->'planos'->0->>'preco')::numeric = 69.90 and c->'planos'->2->'max_lojas' = 'null', c::text;
end $$;
select pg_temp.como('22222222-2222-2222-2222-222222222222');
do $$ begin assert minha_assinatura()->>'pix_chave' = 'arnaldo@pix.com', 'loja vê o Pix para pagar'; end $$;
select pg_temp.deve_falhar('select plataforma_config_ver()', 'Só o dono do sistema');
select pg_temp.deve_falhar($q$select _situacao(null::assinaturas)$q$, 'permission denied');
reset role;

\echo TESTES DA 020 PASSARAM
