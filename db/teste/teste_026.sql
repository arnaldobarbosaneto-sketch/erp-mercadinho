-- Roda DEPOIS da migração 026 e do teste da 023 (cria as próprias contas).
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
insert into auth.users (id, email) values ('77777777-7777-7777-7777-777777777777', 'cli7@teste.com'), ('88888888-8888-8888-8888-888888888888', 'cli8@teste.com');
delete from notificacoes;

set role anon;
select pg_temp.deve_falhar($q$select abrir_chamado('socorro')$q$, 'permission denied');
select pg_temp.deve_falhar('select plataforma_uso()', 'permission denied');
reset role;
set role authenticated;
select pg_temp.como('77777777-7777-7777-7777-777777777777');
insert into lojas (nome) values ('Loja Sete');
select pg_temp.deve_falhar($q$select abrir_chamado('  ')$q$, 'Escreva a mensagem');
select abrir_chamado('Não acho o relatório', 'Vendas', 'Chrome') as pedido \gset
select pg_temp.deve_falhar('select * from chamados', 'permission denied');
select pg_temp.deve_falhar('select plataforma_chamados()', 'Só o dono do sistema');
select pg_temp.deve_falhar('select plataforma_uso()', 'Só o dono do sistema');
select pg_temp.deve_falhar($q$select plataforma_loja('77777777-7777-7777-7777-777777777777')$q$, 'Só o dono do sistema');
select pg_temp.deve_falhar(format('select plataforma_chamado_resolvido(%s, true)', :pedido), 'Só o dono do sistema');
-- outra loja não vê nem responde
select pg_temp.como('88888888-8888-8888-8888-888888888888');
select pg_temp.deve_falhar(format('select chamado_responder(%s, ''intruso'')', :pedido), 'Pedido não encontrado');
do $$ begin assert meus_chamados() = '[]', 'só os próprios pedidos'; end $$;
-- o suporte vê e responde
select pg_temp.como('11111111-1111-1111-1111-111111111111');
do $$
declare c jsonb := plataforma_chamados()->0; f jsonb; g jsonb;
begin
  assert c->>'loja' = 'Loja Sete' and c->>'status' = 'aberto' and c->>'tela' = 'Vendas', c::text;
  perform chamado_responder((c->>'id')::bigint, 'Fica em Relatórios');
  f := plataforma_loja('77777777-7777-7777-7777-777777777777');
  assert (f->>'vendas_7d')::int = 0 and f->'caixas' = '[]' and f->'equipe' = '[]' and f->'notas' ? 'autorizadas', f::text;
  g := plataforma_uso();
  assert jsonb_array_length(g) = 14 and (g->13->>'dia')::date = (now() at time zone 'America/Fortaleza')::date, g::text;
end $$;
select pg_temp.como('77777777-7777-7777-7777-777777777777');
do $$
declare c jsonb := meus_chamados()->0;
begin
  assert c->>'status' = 'respondido' and not (c->>'lido')::boolean and (c->'mensagens'->1->>'suporte')::boolean and not (c->'mensagens'->0->>'suporte')::boolean, c::text;
  perform chamados_lidos();
  assert (meus_chamados()->0->>'lido')::boolean, 'marcou como lido';
  perform chamado_responder((c->>'id')::bigint, 'Achei, obrigado');
  assert meus_chamados()->0->>'status' = 'aberto', 'resposta do cliente reabre';
end $$;
select abrir_chamado('pedido ' || g) from generate_series(2, 10) g;
select pg_temp.deve_falhar($q$select abrir_chamado('mais um')$q$, 'vários pedidos hoje');
select pg_temp.como('11111111-1111-1111-1111-111111111111');
select plataforma_chamado_resolvido(:pedido, true);
reset role;
set role anon;
select registrar_interesse('{"nome":"Paula","cidade":"Natal","telefone":"84977770001"}');
reset role;
do $$ begin
  assert (select count(*) from notificacoes where para_usuario = '77777777-7777-7777-7777-777777777777' and titulo = 'O suporte respondeu') = 1, 'cliente avisado';
  assert (select count(*) from notificacoes where para_usuario = '11111111-1111-1111-1111-111111111111' and rota = '/plataforma?aba=pedidos') = 11, 'suporte avisado';
  assert (select count(*) from notificacoes where rota = '/plataforma?aba=contatos') = 1, 'contato do site avisa';
  assert not exists (select 1 from _donos() d where d = '11111111-1111-1111-1111-111111111111'), 'conta do painel fora dos alertas de loja';
  assert exists (select 1 from _donos() d where d = '77777777-7777-7777-7777-777777777777'), 'loja continua nos alertas';
end $$;
\echo TESTES DA 026 PASSARAM
