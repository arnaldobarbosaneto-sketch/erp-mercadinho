// Mesma conta do reajustar_precos no banco, para mostrar a prévia antes de gravar.
export function novoPreco(p: { preco_venda: number; preco_custo: number }, modo: 'percentual' | 'margem', valor: number, final99: boolean) {
  if (modo === 'margem' && !(p.preco_custo > 0)) return null;
  const base = modo === 'percentual' ? p.preco_venda : p.preco_custo;
  const bruto = Math.round(base * (1 + valor / 100) * 100) / 100;
  if (!final99 || bruto < 1) return bruto;
  const inteiro = Math.floor(bruto);
  const centavos = Math.round((bruto - inteiro) * 100);
  const final = centavos >= 99 ? inteiro + 0.99 : centavos >= 49 ? inteiro + 0.49 : inteiro - 0.01;
  return Math.max(Math.round(final * 100) / 100, p.preco_custo);
}

// preço para sobrar a margem desejada DEPOIS de impostos e taxa (tudo em % do preço de venda)
export function precoSugerido(custo: number, impostos: number, taxa: number, margem: number) {
  const resto = 1 - (impostos + taxa + margem) / 100;
  return resto > 0 ? Math.ceil((custo / resto) * 100) / 100 : null;
}
