-- 027: entrar com usuário (ou e-mail) e senha de 6 números.
-- Senha curta só é segura com trava de tentativas, e o login direto do Supabase não tem trava por conta. Por isso a senha
-- que fica no Supabase é derivada (usuário + senha + segredo do banco): só entra quem passa por entrar_acesso, que conta os erros.
-- Quem já tem conta continua entrando com o e-mail e a senha de sempre. Pode rodar mais de uma vez.
begin;

create table if not exists public.usuarios (
  user_id uuid primary key references auth.users on delete cascade,
  usuario text not null unique check (usuario ~ '^[a-z][a-z0-9._-]{2,29}$')
);
create table if not exists public.acesso_segredo (id int primary key default 1 check (id = 1), segredo text not null);
insert into public.acesso_segredo (segredo) values (encode(extensions.gen_random_bytes(32), 'hex')) on conflict do nothing;
create table if not exists public.acesso_tentativas (
  id bigint generated always as identity primary key,
  chave text not null, -- id da conta; se ela não existe, o que foi digitado (só o resumo)
  quando timestamptz not null default now()
);
create index if not exists acesso_tentativas_chave on public.acesso_tentativas (chave, quando desc);
alter table public.usuarios enable row level security; -- tudo só pelas funções abaixo
alter table public.acesso_segredo enable row level security;
alter table public.acesso_tentativas enable row level security;
revoke all on public.usuarios, public.acesso_segredo, public.acesso_tentativas from anon, authenticated;

create or replace function public._chave_acesso(p_user uuid, p_senha text) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select encode(extensions.hmac(p_user::text || ':' || p_senha, segredo, 'sha256'), 'hex') from acesso_segredo where id = 1
$$;

create or replace function public._usuario_ok(p text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare v text := lower(trim(coalesce(p, '')));
begin
  if v !~ '^[a-z][a-z0-9._-]{2,29}$' then
    raise exception 'O usuário tem de 3 a 30 letras ou números, começa com letra e não leva espaço nem acento';
  end if;
  return v;
end $$;

create or replace function public._senha_ok(p text) returns void
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if length(coalesce(p, '')) < 6 or length(p) > 72 then raise exception 'A senha precisa ter 6 números ou mais'; end if;
  if p ~ '^(.)\1+$' or position(p in '01234567890123456789') > 0 or position(p in '98765432109876543210') > 0 then
    raise exception 'Essa senha é muito fácil de adivinhar. Não use números repetidos nem em sequência.';
  end if;
end $$;

create or replace function public.usuario_livre(p_usuario text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select not exists (select 1 from usuarios where usuario = _usuario_ok(p_usuario))
$$;

-- confere e devolve o que o aplicativo usa para abrir a sessão. Erro volta como resposta (exceção desfaria a contagem)
create or replace function public.entrar_acesso(p_login text, p_senha text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_login text := lower(trim(coalesce(p_login, '')));
  u record;
  v_chave text;
  v_desde timestamptz := now() - interval '1 day';
begin
  select x.id, x.email, x.encrypted_password as hash into u from auth.users x
   where case when position('@' in v_login) > 0 then lower(x.email) = v_login else x.id = (select user_id from usuarios where usuario = v_login) end
   limit 1;
  v_chave := coalesce(u.id::text, encode(extensions.digest(v_login, 'sha256'), 'hex'));
  perform pg_advisory_xact_lock(hashtext('acesso:' || v_chave)); -- tentativas ao mesmo tempo não furam a contagem
  if (select count(*) from acesso_tentativas where chave = v_chave and quando > now() - interval '15 minutes') >= 5 then
    return jsonb_build_object('erro', 'Muitas tentativas erradas. Espere 15 minutos ou toque em "Esqueci minha senha".');
  end if;
  if (select count(*) from acesso_tentativas where chave = v_chave and quando > v_desde) >= 30 then
    return jsonb_build_object('erro', 'Muitas tentativas erradas hoje. Toque em "Esqueci minha senha" para criar outra.');
  end if;
  if u.hash like '$2%' and length(p_senha) between 1 and 72 then
    if extensions.crypt(_chave_acesso(u.id, p_senha), u.hash) = u.hash then
      delete from acesso_tentativas where chave = v_chave;
      return jsonb_build_object('email', u.email, 'chave', _chave_acesso(u.id, p_senha));
    elsif extensions.crypt(p_senha, u.hash) = u.hash then -- senha criada antes da 027
      delete from acesso_tentativas where chave = v_chave;
      return jsonb_build_object('email', u.email, 'chave', p_senha);
    end if;
  end if;
  insert into acesso_tentativas (chave) values (v_chave);
  delete from acesso_tentativas where quando < now() - interval '2 days';
  return jsonb_build_object('erro', 'Usuário ou senha incorretos');
end $$;

create or replace function public._gravar_acesso(p_user uuid, p_usuario text, p_senha text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into usuarios (user_id, usuario) values (p_user, _usuario_ok(p_usuario)) on conflict (user_id) do update set usuario = excluded.usuario;
  if p_senha is null then return; end if; -- quem já tem conta pode criar só o usuário e manter a senha
  perform _senha_ok(p_senha);
  update auth.users set encrypted_password = extensions.crypt(_chave_acesso(p_user, p_senha), extensions.gen_salt('bf', 10)), updated_at = now() where id = p_user;
  delete from acesso_tentativas where chave = p_user::text;
exception when unique_violation then
  raise exception 'Este usuário já existe. Escolha outro.';
end $$;

-- logo depois do cadastro: troca a senha provisória (sorteada pelo aplicativo) pelo usuário e a senha escolhidos
create or replace function public.criar_acesso(p_email text, p_provisoria text, p_usuario text, p_senha text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v uuid;
begin
  select id into v from auth.users where lower(email) = lower(trim(p_email)) and created_at > now() - interval '10 minutes'
    and length(p_provisoria) >= 32 and encrypted_password = extensions.crypt(p_provisoria, encrypted_password);
  if v is null then raise exception 'Não deu para concluir o cadastro. Use "Esqueci minha senha" para criar a senha.'; end if;
  perform _gravar_acesso(v, p_usuario, coalesce(p_senha, ''));
end $$;

-- já dentro do sistema (Ajustes ou link de "esqueci minha senha")
create or replace function public.trocar_acesso(p_usuario text, p_senha text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Entre na sua conta'; end if;
  perform _gravar_acesso(auth.uid(), p_usuario, p_senha);
end $$;

create or replace function public.meu_usuario() returns text
language sql stable security definer set search_path = public, pg_temp as $$ select usuario from usuarios where user_id = auth.uid() $$;

revoke execute on function public._chave_acesso(uuid, text), public._usuario_ok(text), public._senha_ok(text), public._gravar_acesso(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.usuario_livre(text), public.entrar_acesso(text, text), public.criar_acesso(text, text, text, text), public.trocar_acesso(text, text), public.meu_usuario() from public, anon;
grant execute on function public.usuario_livre(text), public.entrar_acesso(text, text), public.criar_acesso(text, text, text, text) to anon, authenticated;
grant execute on function public.trocar_acesso(text, text), public.meu_usuario() to authenticated;
commit;
notify pgrst, 'reload schema';
