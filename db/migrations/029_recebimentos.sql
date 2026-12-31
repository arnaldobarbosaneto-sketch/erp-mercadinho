-- 029: mensalidades recebidas, para o controle do mês no painel. Só leitura. Pode rodar mais de uma vez.
begin;
create or replace function public.plataforma_recebimentos() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform _exigir_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', m.id, 'dia', (m.confirmado_em at time zone 'America/Fortaleza')::date, 'valor', m.valor, 'meses', m.meses,
      'origem', case when m.obs = 'InfinitePay' then 'InfinitePay' when m.obs = 'Registrado pelo dono do sistema' then 'Registrado por você' else 'Pix' end,
      'loja', coalesce((select nome from lojas l where l.user_id = m.dono_id order by criado_em limit 1), u.email)) order by m.confirmado_em desc)
    from mensalidades m join auth.users u on u.id = m.dono_id
    where m.status = 'confirmado' and m.confirmado_em > now() - interval '13 months'), '[]');
end $$;
revoke execute on function public.plataforma_recebimentos() from public, anon;
grant execute on function public.plataforma_recebimentos() to authenticated;
commit;
notify pgrst, 'reload schema';
