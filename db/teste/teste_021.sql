-- Roda DEPOIS da migração 021 (e da 020 com seu teste).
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

-- visitante sem login: vê planos e manda o formulário, nada mais
set role anon;
do $$
declare s jsonb := site_publico();
begin
  assert (s->>'dias_teste')::int = 30 and jsonb_array_length(s->'planos') = 3 and s->'planos'->0->>'nome' = 'Essencial', s::text;
  assert not (s ? 'pix_chave'), 'chave Pix não vai para o site';
end $$;
select registrar_interesse('{"nome":"Zé da Padaria","loja":"Pão Quente","cidade":"Natal","telefone":"(84) 99999-0001","ramo":"padaria","mensagem":"Quero testar"}');
select registrar_interesse('{"nome":"Zé","telefone":"84999990001"}');
select registrar_interesse('{"nome":"Zé","telefone":"84 9 9999 0001"}');
select pg_temp.deve_falhar($q$select registrar_interesse('{"nome":"Zé","telefone":"84999990001"}')$q$, 'Recebemos seu contato');
select pg_temp.deve_falhar($q$select registrar_interesse('{"nome":"Z","telefone":"84999990002"}')$q$, 'Informe seu nome');
select pg_temp.deve_falhar($q$select registrar_interesse('{"nome":"Ana","telefone":"9999"}')$q$, 'WhatsApp com DDD');
select pg_temp.deve_falhar('select * from interessados', 'permission denied');
select pg_temp.deve_falhar('select plataforma_interessados()', 'permission denied');
reset role;

set role authenticated;
select pg_temp.como('22222222-2222-2222-2222-222222222222');
select pg_temp.deve_falhar('select plataforma_interessados()', 'Só o dono do sistema');
select pg_temp.deve_falhar($q$select plataforma_config_salvar_whatsapp('84999990000')$q$, 'Só o dono do sistema');

select pg_temp.como('11111111-1111-1111-1111-111111111111');
do $$
declare l jsonb := plataforma_interessados();
begin
  assert jsonb_array_length(l) = 3 and l->0->>'telefone' = '84999990001', l::text;
  perform plataforma_atender((l->0->>'id')::bigint, true);
  assert (select count(*) from jsonb_array_elements(plataforma_interessados()) e where (e->>'atendido')::boolean) = 1;
  perform plataforma_config_salvar_whatsapp('(84) 9 8888-7777');
  assert site_publico()->>'whatsapp' = '84988887777';
end $$;
select pg_temp.deve_falhar($q$select plataforma_config_salvar_whatsapp('123')$q$, 'WhatsApp com DDD');
reset role;

\echo TESTES DA 021 PASSARAM
