-- Imita o mínimo do Supabase pra testar localmente: auth.users, auth.uid(), papéis e permissões padrão.
create schema auth;
create table auth.users (id uuid primary key, raw_user_meta_data jsonb not null default '{}', email text, encrypted_password text, updated_at timestamptz, email_confirmed_at timestamptz default now(), last_sign_in_at timestamptz, created_at timestamptz not null default now());
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to public;
-- projeto novo do Supabase: tabelas novas NÃO são liberadas automaticamente; funções sim (padrão do Postgres)
alter default privileges in schema public grant all on functions to anon, authenticated;
insert into auth.users (id, email, created_at) values ('11111111-1111-1111-1111-111111111111', 'dono1@teste.com', now() - interval '1 year'), ('22222222-2222-2222-2222-222222222222', 'dono2@teste.com', now());
