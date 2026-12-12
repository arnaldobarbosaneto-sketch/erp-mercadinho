-- Roda DEPOIS de teste_008.sql e da migração 009.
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

-- dia no mês
do $$ begin
  assert _dia_no_mes('2027-02-10', 31) = '2027-02-28', 'fevereiro';
  assert _dia_no_mes('2028-02-10', 31) = '2028-02-29', 'bissexto';
  assert _dia_no_mes('2027-04-01', 5) = '2027-04-05', 'dia comum';
end $$;

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
create temp table ids as
select (select id from lojas where nome = 'Loja principal') l1,
       (select id from produtos where codigo_barras = '7891') arroz,
       (select id from produtos where codigo_barras = '9001') sabao,
       (now() at time zone 'America/Fortaleza')::date hoje;

-- ===== contas fixas =====
-- dia de hoje: entra neste mês; dia que já passou: só no mês que vem
select salvar_conta_fixa(null, l1, 'pagar', 'Aluguel', 'Aluguel', 1200, extract(day from hoje)::int) from ids;
select salvar_conta_fixa(null, l1, 'pagar', 'Internet', 'Outras', 99.9, 1) from ids;
do $$
declare h date := (select hoje from ids);
begin
  assert (select proximo from contas_fixas where descricao = 'Aluguel') = h, 'aluguel vence hoje';
  if extract(day from h) > 1 then
    assert (select proximo from contas_fixas where descricao = 'Internet') = (date_trunc('month', h) + interval '1 month')::date, 'internet só no mês que vem';
  end if;
end $$;
select gerar_contas_fixas();
select gerar_contas_fixas();   -- de novo: não duplica
do $$
declare h date := (select hoje from ids);
begin
  assert (select count(*) from contas where descricao = 'Aluguel' and observacao = 'Conta fixa') = 1, 'aluguel lançado uma vez';
  assert (select valor from contas where descricao = 'Aluguel' and observacao = 'Conta fixa') = 1200, 'valor';
  assert (select proximo from contas_fixas where descricao = 'Aluguel') =
         (select make_date(extract(year from m)::int, extract(month from m)::int,
                           least(extract(day from h)::int, extract(day from (m + interval '1 month - 1 day'))::int))
          from (select (date_trunc('month', h) + interval '1 month')::date m) s), 'próximo mês';
end $$;
-- fixa que ficou meses sem abrir o app: lança todos os meses atrasados
reset role;
update contas_fixas set proximo = proximo - interval '3 months' where descricao = 'Aluguel';
set role authenticated;
select gerar_contas_fixas();
do $$ begin
  assert (select count(*) from contas where descricao = 'Aluguel' and observacao = 'Conta fixa') = 4, 'três meses atrasados';
end $$;
select pg_temp.deve_falhar(format($q$select salvar_conta_fixa(null, '%s', 'pagar', 'X', null, 0, 5)$q$, l1), 'maior que zero') from ids;
select pg_temp.deve_falhar(format($q$select salvar_conta_fixa(null, '%s', 'pagar', 'X', null, 10, 40)$q$, l1), 'entre 1 e 31') from ids;
select pg_temp.deve_falhar($q$insert into contas_fixas (loja_id, descricao, valor, dia, proximo) select id, 'x', 1, 1, current_date from lojas limit 1$q$, 'permission denied');

-- ===== preço de atacado =====
insert into tabelas_preco (nome, desconto) values ('Lanchonetes', 10);
create temp table tab as select id from tabelas_preco;
insert into tabela_preco_itens (tabela_id, produto_id, preco) select (select id from tabelas_preco), arroz, 5.50 from ids;
insert into clientes (nome, tabela_id) values ('Lanchonete do Zé', (select id from tabelas_preco));
create temp table v as
select finalizar_venda(l1, format('[{"produto_id":"%s","quantidade":2},{"produto_id":"%s","quantidade":1}]', arroz, sabao)::jsonb,
                       '[{"forma":"pix"}]'::jsonb, 0, (select id from clientes where nome = 'Lanchonete do Zé')) id from ids;
do $$
declare
  sabao_preco numeric := (select preco_venda from produtos where codigo_barras = '9001');
begin
  assert (select preco_unitario from venda_itens where venda_id = (select id from v) and descricao like 'Arroz%') = 5.50, 'preço próprio da tabela';
  assert (select preco_unitario from venda_itens where venda_id = (select id from v) and descricao like 'Sabão%') = round(sabao_preco * 0.9, 2), 'desconto geral da tabela';
  assert (select total from vendas where id = (select id from v)) = 11 + round(sabao_preco * 0.9, 2), 'total com atacado';
end $$;
-- sem cliente continua o preço normal
create temp table v2 as
select finalizar_venda(l1, format('[{"produto_id":"%s","quantidade":1}]', arroz)::jsonb, '[{"forma":"pix"}]'::jsonb) id from ids;
do $$ begin
  assert (select preco_unitario from venda_itens where venda_id = (select id from v2)) = (select preco_venda from produtos where codigo_barras = '7891'), 'preço normal';
  assert (select tabela_id from vw_fiado_saldos where nome = 'Lanchonete do Zé') is not null, 'tabela na lista de clientes';
end $$;

-- ===== avaliação =====
create temp table a as
with x as (insert into avaliacoes (loja_id, venda_id) select l1, (select id from v) from ids returning id) select id from x;
select pg_temp.deve_falhar(format($q$insert into avaliacoes (loja_id, nota) values ('%s', 5)$q$, l1), 'permission denied') from ids;
grant select on a to anon;
reset role;
set role anon;
do $$ begin
  assert (avaliacao_publica((select id from a))->>'respondida')::boolean = false, 'ainda não respondida';
  assert avaliacao_publica((select id from a))->>'loja' = 'Loja principal', 'nome da loja';
end $$;
select avaliar((select id from a), 5, '  Atendimento ótimo!  ');
select pg_temp.deve_falhar(format($q$select avaliar('%s', 1)$q$, (select id from a)), 'já respondido');
select pg_temp.deve_falhar(format($q$select avaliar('%s', 9)$q$, (select id from a)), '1 a 5');
select pg_temp.deve_falhar($q$select avaliar(gen_random_uuid(), 3)$q$, 'não vale mais');
select pg_temp.deve_falhar($q$select count(*) from avaliacoes$q$, 'permission denied');
select pg_temp.deve_falhar($q$select gerar_contas_fixas()$q$, 'permission denied');
reset role;
do $$ begin
  assert (select nota from avaliacoes) = 5 and (select comentario from avaliacoes) = 'Atendimento ótimo!', 'resposta gravada';
end $$;

-- outro usuário não vê nada
set role authenticated;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$ begin
  assert (select count(*) from contas_fixas) = 0 and (select count(*) from tabelas_preco) = 0 and (select count(*) from avaliacoes) = 0, 'isolado';
end $$;
select pg_temp.deve_falhar(format($q$insert into tabela_preco_itens (tabela_id, produto_id, preco) values ('%s', '%s', 1)$q$,
  (select id from tab), (select arroz from ids)), 'row-level security');
reset role;
set role bi_leitura;
do $$ begin assert (select count(*) from bi.avaliacoes where nota = 5) = 1, 'bi.avaliacoes'; end $$;
reset role;

\echo TESTES DA 009 PASSARAM
