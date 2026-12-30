-- 025: login separado para o dono do sistema. Só vê o painel de controle; a conta da loja deixa de administrar.
-- Antes: Supabase > Authentication > Users > Add user > Create new user (e-mail e senha novos, com Auto Confirm User marcado).
-- Depois: troque o e-mail da linha abaixo pelo do login novo e rode.
do $$
declare
  v_email text := 'COLOQUE-O-EMAIL-NOVO-AQUI';
  v_novo uuid;
begin
  select id into v_novo from auth.users where lower(email) = lower(trim(v_email));
  if v_novo is null then raise exception 'Não achei nenhum login com o e-mail %. Crie primeiro em Authentication > Users', v_email; end if;
  if exists (select 1 from public.vendas where user_id = v_novo) or exists (select 1 from public.equipe where usuario_id = v_novo) then
    raise exception 'O login % já é de uma loja. Use um e-mail só para o painel', v_email;
  end if;
  update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}') || '{"painel": true}' where id = v_novo;
  insert into public.plataforma_admins (user_id) values (v_novo) on conflict do nothing;
  delete from public.plataforma_admins where user_id <> v_novo;
end $$;
