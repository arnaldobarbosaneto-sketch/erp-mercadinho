-- Roda DEPOIS da migração 027 (cria as próprias contas).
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
insert into auth.users (id, email, encrypted_password) values
  ('a7777777-7777-7777-7777-777777777777', 'Antiga@teste.com', extensions.crypt('minhasenha', extensions.gen_salt('bf', 4))),
  ('a8888888-8888-8888-8888-888888888888', 'nova@teste.com', extensions.crypt(repeat('r', 40), extensions.gen_salt('bf', 4)));

set role anon;
select pg_temp.deve_falhar('select * from usuarios', 'permission denied');
select pg_temp.deve_falhar('select * from acesso_segredo', 'permission denied');
select pg_temp.deve_falhar($q$select _chave_acesso('a8888888-8888-8888-8888-888888888888', '482915')$q$, 'permission denied');
select pg_temp.deve_falhar($q$select trocar_acesso('x', '482915')$q$, 'permission denied');
select pg_temp.deve_falhar($q$select criar_acesso('nova@teste.com', 'errada', 'loja.nova', '482915')$q$, 'Não deu para concluir');
select pg_temp.deve_falhar($q$select criar_acesso('nova@teste.com', repeat('r', 40), 'loja nova', '482915')$q$, 'não leva espaço');
select pg_temp.deve_falhar($q$select criar_acesso('nova@teste.com', repeat('r', 40), 'loja.nova', null)$q$, '6 números ou mais');
select pg_temp.deve_falhar($q$select criar_acesso('nova@teste.com', repeat('r', 40), 'loja.nova', '48291')$q$, '6 números ou mais');
select pg_temp.deve_falhar($q$select criar_acesso('nova@teste.com', repeat('r', 40), 'loja.nova', '123456')$q$, 'fácil de adivinhar');
select pg_temp.deve_falhar($q$select criar_acesso('nova@teste.com', repeat('r', 40), 'loja.nova', '777777')$q$, 'fácil de adivinhar');
select pg_temp.deve_falhar($q$select criar_acesso('nova@teste.com', repeat('r', 40), 'loja.nova', '654321')$q$, 'fácil de adivinhar');
select criar_acesso('nova@teste.com', repeat('r', 40), ' Loja.Nova ', '482915');
do $$
declare r jsonb;
begin
  assert not usuario_livre('LOJA.NOVA') and usuario_livre('outra.loja');
  r := entrar_acesso('Loja.Nova', '482915');
  assert r->>'email' = 'nova@teste.com' and length(r->>'chave') = 64, r::text;
  assert entrar_acesso('nova@teste.com', '482915') = r, 'o e-mail também entra';
  -- conta antiga: e-mail e senha de sempre
  r := entrar_acesso('antiga@teste.com', 'minhasenha');
  assert r = '{"email": "Antiga@teste.com", "chave": "minhasenha"}', r::text;
end $$;
reset role;
do $$
declare r jsonb; h text := (select encrypted_password from auth.users where email = 'nova@teste.com');
begin
  assert h = extensions.crypt(entrar_acesso('loja.nova', '482915')->>'chave', h), 'o Supabase aceita a chave devolvida';
  assert h <> extensions.crypt('482915', h), 'os 6 números sozinhos não entram direto no Supabase';
end $$;
-- trocar: usuário repetido não passa; a senha antiga deixa de valer
set role authenticated;
select pg_temp.como('a7777777-7777-7777-7777-777777777777');
select pg_temp.deve_falhar($q$select trocar_acesso('loja.nova', '905172')$q$, 'já existe');
-- só o usuário: a senha de sempre continua, inclusive direto no Supabase (programa do Windows antigo)
select trocar_acesso('antiga.so');
do $$ begin assert entrar_acesso('antiga.so', 'minhasenha') = '{"email": "Antiga@teste.com", "chave": "minhasenha"}', 'usuário novo com a senha de sempre'; end $$;
select trocar_acesso('antiga', '905172');
select trocar_acesso('antiga', '905173');
do $$ begin
  assert meu_usuario() = 'antiga';
  assert entrar_acesso('antiga@teste.com', 'minhasenha') ? 'erro' and entrar_acesso('antiga', '905172') ? 'erro' and entrar_acesso('antiga', '905173') ? 'chave';
end $$;
-- trava: 5 erros seguidos bloqueiam até a senha certa; usuário que não existe responde igual
do $$
declare e text; f text;
begin
  for i in 1..5 loop e := entrar_acesso('antiga', '00000' || i)->>'erro'; f := entrar_acesso('ninguem', '00000' || i)->>'erro'; assert e = f and e = 'Usuário ou senha incorretos', e; end loop;
  e := entrar_acesso('antiga', '905173')->>'erro'; f := entrar_acesso('ninguem', '1')->>'erro';
  assert e = f and e like 'Muitas tentativas%', coalesce(e, 'entrou com a trava');
  assert entrar_acesso('antiga@teste.com', '905173') ? 'erro', 'a trava é da conta: trocar para o e-mail não escapa';
  assert entrar_acesso('loja.nova', '482915') ? 'chave', 'outra conta não é afetada';
end $$;
reset role;
update acesso_tentativas set quando = now() - interval '16 minutes';
do $$ begin assert entrar_acesso('antiga', '905173') ? 'chave', 'libera depois de 15 minutos'; end $$;
insert into acesso_tentativas (chave, quando) select 'a7777777-7777-7777-7777-777777777777', now() - interval '3 hours' from generate_series(1, 30);
do $$ begin assert entrar_acesso('antiga', '905173')->>'erro' like '%hoje%', 'limite do dia'; end $$;
-- recuperar pelo link (já logado) cria outra senha e destrava
set role authenticated;
select trocar_acesso('antiga', '318604');
do $$ begin assert entrar_acesso('antiga', '318604') ? 'chave'; end $$;
reset role;
\echo TESTES DA 027 PASSARAM
