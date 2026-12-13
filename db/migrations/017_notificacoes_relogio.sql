-- ERP Mercadinho — migração 017: o relógio das notificações (pg_cron + pg_net do Supabase).
-- Rode DEPOIS de criar a Edge Function "notificar" (com "Verify JWT" desligado) e depois da 016.
-- Pode rodar de novo sem problema: troca os agendamentos pelos mesmos.
-- Horários em UTC: Fortaleza é UTC−3.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

do $$
declare j text;
begin
  foreach j in array array['erp-enviar-notificacoes', 'erp-lembrete-ponto', 'erp-alertas-manha', 'erp-resumo-noite'] loop
    if exists (select 1 from cron.job where jobname = j) then perform cron.unschedule(j); end if;
  end loop;
end $$;

-- a cada minuto: manda o que está na fila (a chave abaixo é a pública do app, a mesma do site)
select cron.schedule('erp-enviar-notificacoes', '* * * * *', $$
  select net.http_post(
    url := 'https://tqdwveirghuvjivlstje.supabase.co/functions/v1/notificar',
    headers := '{"Content-Type": "application/json", "apikey": "sb_publishable_5QrsRB-EV-MdCZKo5cL3xw_ITsD8b4D"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 30000)
  where exists (select 1 from public.notificacoes where enviada_em is null)
     or not exists (select 1 from public.push_config)
$$);

-- a cada 5 minutos: lembra quem não bateu o ponto
select cron.schedule('erp-lembrete-ponto', '*/5 * * * *', 'select public._lembrar_ponto()');

-- 8h da manhã: alertas do dia
select cron.schedule('erp-alertas-manha', '0 11 * * *', 'select public._notificar_alertas()');

-- 21h: resumo do dia
select cron.schedule('erp-resumo-noite', '0 0 * * *', 'select public._notificar_resumos()');
