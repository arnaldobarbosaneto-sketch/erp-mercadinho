-- Roda DEPOIS da migração 023.
\set ON_ERROR_STOP on
\set QUIET on
create function pg_temp.deve_falhar(p_sql text, p_trecho text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'ERA PRA FALHAR: %', p_sql;
exception when others then
  if sqlerrm like 'ERA PRA FALHAR%' or position(p_trecho in sqlerrm) = 0 then raise exception 'Erro errado em [%]: %', p_sql, sqlerrm; end if;
end $$;
create function pg_temp.como(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;

-- ===== importar: nome igual não duplica, e o XML depois completa o código =====
set role authenticated;
select pg_temp.como('22222222-2222-2222-2222-222222222222');
do $$
declare l uuid := (select id from lojas order by criado_em limit 1); r jsonb;
begin
  r := importar_produtos(l, '[{"linha":2,"nome":"GUARANA TESTE 2L","preco_venda":9.5,"ncm":"22021000"},{"linha":3,"nome":"SABOR UVA","codigo_barras":"7890000000011","preco_venda":1}]');
  assert r = '{"criados": 2, "atualizados": 0}', r::text;
  r := importar_produtos(l, '[{"linha":2,"nome":"guarana teste 2l ","preco_venda":9.9}]');
  assert r = '{"criados": 0, "atualizados": 1}', 'planilha de novo: ' || r::text;
  r := importar_produtos(l, '[{"linha":2,"nome":"GUARANA TESTE 2L","codigo_barras":"7890000000028","preco_venda":10}]');
  assert r = '{"criados": 0, "atualizados": 1}', 'XML completa: ' || r::text;
  assert (select codigo_barras || ' ' || preco_venda || ' ' || ncm from produtos where nome = 'GUARANA TESTE 2L') = '7890000000028 10.00 22021000', 'ganhou o código e manteve o NCM';
  r := importar_produtos(l, '[{"linha":2,"nome":"GUARANA TESTE 2L","preco_venda":11}]');
  assert (select codigo_barras from produtos where nome = 'GUARANA TESTE 2L') = '7890000000028', 'planilha sem código não apaga o código';
  r := importar_produtos(l, '[{"linha":2,"nome":"SABOR UVA","codigo_barras":"7890000000035","preco_venda":2}]');
  assert r = '{"criados": 1, "atualizados": 0}', 'códigos diferentes são produtos diferentes';
end $$;

-- ===== erros =====
do $$ begin
  perform registrar_erro('{"tela":"Vender","mensagem":"x is undefined","detalhe":"pilha","aparelho":"Windows"}');
  perform registrar_erro('{"tela":"Vender","mensagem":"x is undefined"}');
end $$;
select pg_temp.deve_falhar('select plataforma_erros()', 'Só o dono do sistema');
select pg_temp.deve_falhar('select * from erros_app', 'permission denied');
select pg_temp.deve_falhar($q$select plataforma_excluir_conta('11111111-1111-1111-1111-111111111111', 'dono1@teste.com')$q$, 'Só o dono do sistema');
do $$ begin for i in 1..40 loop perform registrar_erro(jsonb_build_object('tela', 'T', 'mensagem', 'm' || i)); end loop; end $$;
select pg_temp.como('11111111-1111-1111-1111-111111111111');
do $$
declare e jsonb := plataforma_erros(); x jsonb;
begin
  assert jsonb_array_length(e) = 30, 'limite por dia: ' || jsonb_array_length(e);
  select v into x from jsonb_array_elements(e) v where v->>'tela' = 'Vender';
  assert (x->>'vezes')::int = 2 and x->>'quem' = 'dono2@teste.com' and x->>'detalhe' = 'pilha', x::text;
  assert (select count(*) from notificacoes where titulo like 'Erro em %' and corpo like 'Vender:%') = 1, 'avisou uma vez só';
  perform plataforma_erro_resolvido((x->>'id')::bigint);
  assert jsonb_array_length(plataforma_erros()) = 29, 'resolvido sai da lista';
end $$;
reset role;
set role anon;
select pg_temp.deve_falhar($q$select registrar_erro('{}')$q$, 'permission denied');
reset role;

-- ===== excluir conta: com venda, nota, mês fechado e funcionário =====
insert into auth.users (id, email) values ('99999999-9999-9999-9999-999999999999', 'func@teste.com');
insert into equipe (usuario_id, dono_id, nome) values ('99999999-9999-9999-9999-999999999999', '22222222-2222-2222-2222-222222222222', 'Func');
create temp table antes as select (select count(*) from vendas where user_id = '11111111-1111-1111-1111-111111111111') v, (select count(*) from produtos where user_id = '11111111-1111-1111-1111-111111111111') p;
set role authenticated;
select pg_temp.como('99999999-9999-9999-9999-999999999999');
do $$
declare l uuid; p uuid; c uuid;
begin
  select id into l from lojas order by criado_em limit 1;
  assert l is not null, 'funcionário vê a loja';
end $$;
reset role;
do $$
declare d uuid := '22222222-2222-2222-2222-222222222222'; f uuid := '99999999-9999-9999-9999-999999999999';
        l uuid := (select id from lojas where user_id = d order by criado_em limit 1); c uuid; v uuid;
begin
  insert into caixas (user_id, loja_id, valor_abertura, operador_id, fechado_em) values (d, l, 10, f, now()) returning id into c;
  insert into vendas (user_id, loja_id, caixa_id, forma_pagamento, subtotal, desconto, total, vendedor_id) values (d, l, c, 'dinheiro', 5, 0, 5, f) returning id into v;
  insert into venda_itens (user_id, venda_id, produto_id, descricao, quantidade, preco_unitario, custo_unitario, total)
    select d, v, id, nome, 1, 5, 0, 5 from produtos where user_id = d limit 1;
  insert into notas_fiscais (chave, dono_id, loja_id, venda_id, ambiente, serie, numero, status, total, emitida_em) values (repeat('7', 44), d, l, v, 1, 1, 1, 'autorizada', 5, now());
  insert into contas (user_id, loja_id, tipo, descricao, valor, vencimento, pago_em, valor_pago) values (d, l, 'pagar', 'Luz', 5, '2020-01-10', '2020-01-10', 5);
  insert into financeiro_config (dono_id, fechado_ate) values (d, '2020-02-01') on conflict (dono_id) do update set fechado_ate = excluded.fechado_ate;
end $$;
set role authenticated;
select pg_temp.como('11111111-1111-1111-1111-111111111111');
select pg_temp.deve_falhar($q$select plataforma_excluir_conta('22222222-2222-2222-2222-222222222222', 'errado@teste.com')$q$, 'não é o desta conta');
select pg_temp.deve_falhar($q$select plataforma_excluir_conta('11111111-1111-1111-1111-111111111111', 'dono1@teste.com')$q$, 'dono do sistema não pode');
select plataforma_excluir_conta('22222222-2222-2222-2222-222222222222', ' Dono2@teste.com');
reset role;
do $$
declare r record; n int;
begin
  for r in select table_name t, column_name c from information_schema.columns where table_schema = 'public' and column_name in ('user_id', 'dono_id', 'usuario_id')
           and table_name in (select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE') loop
    execute format('select count(*) from public.%I where %I in (''22222222-2222-2222-2222-222222222222'', ''99999999-9999-9999-9999-999999999999'')', r.t, r.c) into n;
    assert n = 0, format('sobrou em %s.%s: %s', r.t, r.c, n);
  end loop;
  assert not exists (select 1 from auth.users where id in ('22222222-2222-2222-2222-222222222222', '99999999-9999-9999-9999-999999999999')), 'logins apagados';
  assert (select count(*) from vendas where user_id = '11111111-1111-1111-1111-111111111111') = (select v from antes)
     and (select count(*) from produtos where user_id = '11111111-1111-1111-1111-111111111111') = (select p from antes), 'a outra loja ficou intacta';
end $$;
\echo TESTES DA 023 PASSARAM
