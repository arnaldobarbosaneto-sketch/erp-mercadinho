-- ERP Mercadinho — migração 019: NCM, CEST e ICMS (CSOSN) na importação de planilha.
-- Rode DEPOIS da 018. Pode rodar de novo sem problema.
-- 1) A importação de produtos aceita as colunas ncm, cest e csosn.
-- 2) Importação nova "dados fiscais": completa o NCM dos produtos que já existem (pelo código de barras ou nome).

-- só os números; o Excel tira o zero da frente (NCM 04069090 vira 4069090), então completa um zero
create or replace function public._codigo_fiscal(p_valor text, p_tamanho int, p_nome text, p_linha text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare d text := regexp_replace(coalesce(p_valor, ''), '\D', '', 'g');
begin
  if d = '' then return null; end if;
  if length(d) = p_tamanho - 1 then d := '0' || d; end if;
  if length(d) <> p_tamanho then raise exception 'Linha %: o % tem % números (veio "%")', p_linha, p_nome, p_tamanho, p_valor; end if;
  return d;
end $$;

create or replace function public._csosn(p_valor text, p_linha text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare d text := regexp_replace(coalesce(p_valor, ''), '\D', '', 'g');
begin
  if d = '' then return null; end if;
  if d not in ('102', '103', '300', '400', '500') then
    raise exception 'Linha %: ICMS (CSOSN) deve ser 102, 103, 300, 400 ou 500 (veio "%")', p_linha, p_valor;
  end if;
  return d;
end $$;
revoke execute on function public._codigo_fiscal(text, int, text, text), public._csosn(text, text) from public, anon, authenticated;

-- a mesma da 005, agora com os dados fiscais (o dono continua exigido pela capa criada na 010)
create or replace function public.importar_produtos__dono(p_loja_id uuid, p_linhas jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := _exigir_login();
  v_loja uuid := _exigir_loja(v_uid, p_loja_id);
  r record;
  v_id uuid;
  v_novo boolean;
  v_atual numeric;
  v_criados int := 0;
  v_atualizados int := 0;
begin
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then
    raise exception 'A planilha está vazia';
  end if;
  for r in
    select coalesce((e->>'linha')::int, n::int) as linha, nullif(trim(e->>'nome'), '') as nome,
           nullif(trim(e->>'codigo_barras'), '') as codigo, nullif(trim(e->>'categoria'), '') as categoria,
           upper(coalesce(nullif(trim(e->>'unidade'), ''), 'UN')) as unidade,
           round((e->>'preco_venda')::numeric, 2) as venda, round((e->>'preco_custo')::numeric, 2) as custo,
           (e->>'estoque')::numeric as estoque,
           _codigo_fiscal(e->>'ncm', 8, 'NCM', coalesce(e->>'linha', n::text)) as ncm,
           _codigo_fiscal(e->>'cest', 7, 'CEST', coalesce(e->>'linha', n::text)) as cest,
           _csosn(e->>'csosn', coalesce(e->>'linha', n::text)) as csosn
    from jsonb_array_elements(p_linhas) with ordinality as t(e, n)
  loop
    if r.nome is null then raise exception 'Linha %: falta o nome do produto', r.linha; end if;
    if r.venda is null or r.venda < 0 then raise exception 'Linha %: preço de venda inválido', r.linha; end if;
    if r.custo < 0 then raise exception 'Linha %: custo inválido', r.linha; end if;
    if r.unidade not in ('UN', 'KG') then raise exception 'Linha %: unidade deve ser UN ou KG', r.linha; end if;
    if r.estoque is not null and r.unidade = 'UN' and r.estoque <> trunc(r.estoque) then
      raise exception 'Linha %: estoque de produto por unidade não aceita fração', r.linha;
    end if;

    v_id := null;
    if r.codigo is not null then select id into v_id from produtos where user_id = v_uid and codigo_barras = r.codigo; end if;
    v_novo := v_id is null;
    if v_novo then
      insert into produtos (user_id, codigo_barras, nome, categoria, unidade, preco_venda, preco_custo, ncm, cest, csosn, cfop)
      values (v_uid, r.codigo, r.nome, r.categoria, r.unidade, r.venda, coalesce(r.custo, 0), r.ncm, r.cest,
              coalesce(r.csosn, '102'), case when r.csosn = '500' then '5405' else '5102' end)
      returning id into v_id;
      v_criados := v_criados + 1;
    else
      -- coluna fiscal em branco não apaga o que já estava cadastrado
      update produtos set nome = r.nome, categoria = coalesce(r.categoria, categoria), unidade = r.unidade,
                          preco_venda = r.venda, preco_custo = coalesce(r.custo, preco_custo),
                          ncm = coalesce(r.ncm, ncm), cest = coalesce(r.cest, cest), csosn = coalesce(r.csosn, csosn),
                          cfop = case when r.csosn is null then cfop when r.csosn = '500' then '5405' else '5102' end
      where id = v_id;
      v_atualizados := v_atualizados + 1;
    end if;

    if r.estoque is not null then
      v_atual := coalesce((select quantidade from estoques where produto_id = v_id and loja_id = v_loja), 0);
      perform _mover_estoque(v_uid, v_id, v_loja, r.estoque - v_atual, case when v_novo then 'saldo_inicial' else 'ajuste' end,
                             null, null, null, 'Importado da planilha');
    end if;
  end loop;
  return jsonb_build_object('criados', v_criados, 'atualizados', v_atualizados);
end $$;

-- dados fiscais dos produtos que já existem (código de barras ou nome, como a importação de custos)
create or replace function public.importar_fiscais(p_linhas jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  u uuid := _exigir_login();
  e jsonb;
  v_ncm text;
  v_cest text;
  v_csosn text;
  a int := 0;
begin
  perform _exigir_dono();
  for e in select * from _linhas(p_linhas) loop
    v_ncm := _codigo_fiscal(e->>'ncm', 8, 'NCM', e->>'linha');
    v_cest := _codigo_fiscal(e->>'cest', 7, 'CEST', e->>'linha');
    v_csosn := _csosn(e->>'csosn', e->>'linha');
    if v_ncm is null and v_cest is null and v_csosn is null then raise exception 'Linha %: falta o NCM', e->>'linha'; end if;
    update produtos set ncm = coalesce(v_ncm, ncm), cest = coalesce(v_cest, cest), csosn = coalesce(v_csosn, csosn),
                        cfop = case when v_csosn is null then cfop when v_csosn = '500' then '5405' else '5102' end
    where id = _produto_da_linha(u, e);
    a := a + 1;
  end loop;
  return jsonb_build_object('criados', 0, 'atualizados', a);
end $$;
revoke execute on function public.importar_fiscais(jsonb) from public, anon;
grant execute on function public.importar_fiscais(jsonb) to authenticated;
