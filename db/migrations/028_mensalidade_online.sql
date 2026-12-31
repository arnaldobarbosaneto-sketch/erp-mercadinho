-- Migração 028: mensalidade paga pela InfinitePay (Pix ou cartão), com liberação automática, e fim do teste grátis.
-- Rode DEPOIS da 027 e publique a Edge Function "mensalidade". Pode rodar de novo sem problema.
-- Só liga quando a InfiniteTag é preenchida em Configurações do painel; vazia, vale o Pix com confirmação à mão.
begin;

alter table public.plataforma_config add column if not exists infinite_tag text;

-- cada toque em "Pagar" gera uma cobrança com o valor calculado aqui; ela vale uma vez só
create table if not exists public.cobrancas (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null references auth.users(id) on delete cascade,
  plano_id int not null references public.planos(id),
  meses int not null check (meses between 1 and 12),
  valor numeric(10,2) not null check (valor > 0),
  criada_em timestamptz not null default now(),
  paga_em timestamptz,
  -- os dois códigos da InfinitePay, sem repetir: um pagamento não libera duas cobranças
  transacao text unique,
  fatura text unique
);
create index if not exists cobrancas_dono on public.cobrancas (dono_id);
alter table public.cobrancas enable row level security; -- só pelas funções abaixo
revoke all on public.cobrancas from anon, authenticated;

create or replace function public.cobranca_criar(p_meses int, p_plano_id int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  v_tag text := (select infinite_tag from plataforma_config);
  p planos;
  c cobrancas;
begin
  perform _exigir_dono();
  perform _assinatura(u);
  if v_tag is null then raise exception 'O pagamento pela InfinitePay está desligado'; end if;
  if p_meses is null or p_meses not between 1 and 12 then raise exception 'Escolha de 1 a 12 meses'; end if;
  select * into p from planos where id = p_plano_id and ativo;
  if not found then raise exception 'Plano não encontrado'; end if;
  if p.preco <= 0 then raise exception 'Este plano não tem cobrança'; end if;
  insert into cobrancas (dono_id, plano_id, meses, valor) values (u, p.id, p_meses, p.preco * _lojas_cobradas(u) * p_meses) returning * into c;
  return jsonb_build_object('id', c.id, 'tag', v_tag, 'centavos', (c.valor * 100)::int,
    'descricao', 'Ecila Sistemas: ' || p.nome || case when p_meses = 1 then ', 1 mês' else ', ' || p_meses || ' meses' end);
end $$;

-- só a Edge Function chama, e só depois de a InfinitePay responder que o pagamento existe
create or replace function public.cobranca_paga(p_id uuid, p_transacao text, p_fatura text, p_centavos int) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare c cobrancas;
begin
  select * into c from cobrancas where id = p_id for update;
  if not found then raise exception 'Cobrança não encontrada'; end if;
  if c.paga_em is not null then return false; end if; -- o aviso e a volta do cliente chegam os dois
  -- a InfiniteTag é pública: um link de valor menor, feito por outra pessoa, não vale
  if p_centavos is null or p_centavos < c.valor * 100 then raise exception 'Valor pago menor que o da cobrança'; end if;
  update cobrancas set paga_em = now(), transacao = lower(p_transacao), fatura = lower(p_fatura) where id = c.id;
  insert into mensalidades (dono_id, valor, meses, status, confirmado_em, obs) values (c.dono_id, c.valor, c.meses, 'confirmado', now(), 'InfinitePay');
  update assinaturas set plano_id = c.plano_id, status = case when status = 'cortesia' then status else 'ativa' end,
                         vence_em = greatest(vence_em, current_date) + make_interval(months => c.meses)
  where dono_id = c.dono_id;
  return true;
end $$;

create or replace function public.plataforma_config_salvar_infinite(p_tag text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v text := nullif(ltrim(trim(coalesce(p_tag, '')), '$'), '');
begin
  perform _exigir_admin();
  if v !~ '^[A-Za-z0-9._-]{1,60}$' then raise exception 'Confira a InfiniteTag: só o nome, sem $ e sem espaços'; end if;
  update plataforma_config set infinite_tag = v where id = 1;
end $$;

-- ===== sem teste grátis =====
-- conta nova cadastra tudo, mas o caixa só abre com o primeiro pagamento. Quem já tem conta fica como está.
update public.plataforma_config set dias_teste = 0;
create or replace function public._assinatura(p_dono uuid) returns assinaturas
language plpgsql security definer set search_path = public, pg_temp as $$
declare a assinaturas;
begin
  select * into a from assinaturas where dono_id = p_dono;
  if found then return a; end if;
  insert into assinaturas (dono_id, plano_id, status, vence_em)
  select p_dono, (select id from planos where ativo order by ordem, id limit 1),
         case when exists (select 1 from plataforma_admins where user_id = p_dono) then 'cortesia' else 'teste' end,
         -- sem teste, nasce além do maior prazo de tolerância (60 dias): só consulta até pagar
         current_date + coalesce(nullif((select dias_teste from plataforma_config), 0), -61)
  on conflict (dono_id) do nothing;
  select * into a from assinaturas where dono_id = p_dono;
  return a;
end $$;

-- a mesma da 022, mais "online"
create or replace function public.minha_assinatura() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  d uuid := _dono();
  a assinaturas := _assinatura(d);
  p planos;
  c plataforma_config;
  n int := _lojas_cobradas(d);
begin
  select * into p from planos where id = a.plano_id;
  select * into c from plataforma_config;
  return jsonb_build_object(
    'status', a.status, 'situacao', _situacao(a), 'vence_em', a.vence_em,
    'dias', a.vence_em - current_date, 'aviso_em', a.vence_em - c.dias_aviso, 'bloqueio_em', a.vence_em + c.dias_carencia,
    'plano', p.nome, 'preco', p.preco, 'max_lojas', p.max_lojas, 'plano_id', p.id,
    'lojas', n, 'mensal', p.preco * n, 'nfce', _tem_nfce(a),
    'pix_chave', c.pix_chave, 'pix_nome', c.pix_nome, 'pix_cidade', c.pix_cidade,
    'online', c.infinite_tag is not null, 'admin', _admin(),
    'informado', exists (select 1 from mensalidades where dono_id = d and status = 'informado'),
    'pagamentos', coalesce((select jsonb_agg(jsonb_build_object('valor', valor, 'meses', meses, 'status', status, 'informado_em', informado_em, 'confirmado_em', confirmado_em) order by informado_em desc)
                            from (select * from mensalidades where dono_id = d order by informado_em desc limit 12) m), '[]'));
end $$;

create or replace function public._avisar_pagamento() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not _admin() then -- pagamento que o próprio dono do sistema registra não avisa
    perform _avisar_admins(case when new.status = 'confirmado' then 'Mensalidade paga e liberada' else 'Avisaram que pagaram' end,
                           concat_ws(' · ', (select nome from lojas where user_id = new.dono_id order by criado_em limit 1), _brl(new.valor)), 'inicio');
  end if;
  return new;
end $$;

revoke execute on function public.cobranca_criar(int, int), public.plataforma_config_salvar_infinite(text) from public, anon;
grant execute on function public.cobranca_criar(int, int), public.plataforma_config_salvar_infinite(text) to authenticated;
revoke execute on function public.cobranca_paga(uuid, text, text, int) from public, anon, authenticated;
grant execute on function public.cobranca_paga(uuid, text, text, int) to service_role;

commit;
