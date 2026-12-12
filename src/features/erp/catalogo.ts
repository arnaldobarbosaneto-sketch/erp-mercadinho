// Catálogo aberto de produtos: Open Food Facts (alimentos, higiene, limpeza e outros; mais de 3 milhões de códigos).
// Dados sob licença ODbL (https://world.openfoodfacts.org). Servem só para sugerir o nome no cadastro:
// podem ter erros, por isso o dono sempre confere antes de salvar.

type ProdutoOFF = { product_name_pt?: string; product_name?: string; brands?: string; quantity?: string };

export async function buscarNomeNoCatalogo(codigo: string): Promise<string | null> {
  const c = codigo.replace(/\D/g, '');
  if (c.length < 8) return null;
  try {
    const r = await fetch(
      `https://world.openfoodfacts.org/api/v3/product/${c}?product_type=all&fields=product_name_pt,product_name,brands,quantity&app_name=ERPMercadinho`,
      { signal: AbortSignal.timeout(8000) },
    );
    if (!r.ok) return null;
    return montarNome((await r.json())?.product);
  } catch {
    return null; // sem internet ou catálogo fora do ar: o cadastro segue manual
  }
}

// "Café Torrado" + "Santa Clara" + "250 g" -> "Café Torrado Santa Clara 250 g" (sem repetir o que o nome já tem)
export function montarNome(p: ProdutoOFF | undefined): string | null {
  const base = (p?.product_name_pt || p?.product_name || '').trim().replace(/\s+/g, ' ');
  if (!p || !base) return null;
  const marca = (p.brands ?? '').split(',')[0].trim();
  const qtd = (p.quantity ?? '').trim();
  const tem = (parte: string) => base.toLowerCase().includes(parte.toLowerCase());
  return [base, marca && !tem(marca) ? marca : '', qtd && !tem(qtd) ? qtd : ''].filter(Boolean).join(' ');
}
