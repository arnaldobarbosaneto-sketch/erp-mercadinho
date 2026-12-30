-- 024: Análises > Vendas por fornecedor procurava a última compra de cada produto na tabela inteira.
-- Com 6 meses de vendas levava 10 s, e o Supabase corta em 8 s.
create index if not exists entrada_itens_produto_id_idx on public.entrada_itens (produto_id);
