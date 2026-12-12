// Catálogo aberto de produtos: Open Food Facts (alimentos, higiene, limpeza e outros; mais de 3 milhões de códigos).
// Dados sob licença ODbL (https://world.openfoodfacts.org). Servem só para sugerir o nome no cadastro:
// podem ter erros, por isso o dono sempre confere antes de salvar.

type ProdutoOFF = { product_name_pt?: string; product_name?: string; brands?: string; quantity?: string };

// Catálogo brasileiro gerado todo mês pelo GitHub Actions (scripts/catalogo.py): código, nome, marca e quantidade.
export const CATALOGO_URL = 'https://raw.githubusercontent.com/arnaldobarbosaneto-sketch/erp-mercadinho/main/catalogo/br.tsv.gz';
export type ItemCatalogo = { codigo: string; nome: string; marca: string; qtd: string; busca: string };

const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function lerCatalogo(texto: string): ItemCatalogo[] {
  return texto.split('\n').flatMap((l) => {
    const [codigo, nome, marca = '', qtd = ''] = l.split('\t');
    return codigo && nome ? [{ codigo, nome, marca, qtd, busca: norm(`${nome} ${marca} ${qtd}`) }] : [];
  });
}

// código com 8+ dígitos procura o código exato; texto procura todas as palavras no nome, marca e quantidade
export function procurarNoCatalogo(itens: ItemCatalogo[], termo: string, max = 8): ItemCatalogo[] {
  const t = termo.trim();
  if (/^\d{8,14}$/.test(t)) return itens.filter((i) => i.codigo === t).slice(0, max);
  const palavras = norm(t).split(/\s+/).filter((p) => p.length > 1);
  if (palavras.length === 0) return [];
  const achados: ItemCatalogo[] = [];
  for (const i of itens) {
    if (palavras.every((p) => i.busca.includes(p)) && achados.push(i) >= 500) break;
  }
  // primeiro o que começa com a palavra digitada, depois código brasileiro (789/790), depois o nome mais curto
  const nota = (i: ItemCatalogo) => (i.busca.startsWith(palavras[0]) ? 0 : 2) + (/^(789|790)/.test(i.codigo) ? 0 : 1);
  return achados.sort((a, b) => nota(a) - nota(b) || a.nome.length - b.nome.length).slice(0, max);
}

export const nomeDoItem = (i: ItemCatalogo) => montarNome({ product_name: i.nome, brands: i.marca, quantity: i.qtd }) ?? i.nome;

let carga: Promise<ItemCatalogo[]> | null = null;

// baixa uma vez por sessão (uns poucos MB compactados); se falhar, a próxima tentativa baixa de novo
export function carregarCatalogo(): Promise<ItemCatalogo[]> {
  carga ??= (async () => {
    const r = await fetch(CATALOGO_URL, { signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error('Catálogo indisponível');
    const bytes = new Uint8Array(await r.arrayBuffer());
    const gz = bytes[0] === 0x1f && bytes[1] === 0x8b;
    const texto = gz
      ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
      : new TextDecoder().decode(bytes);
    return lerCatalogo(texto);
  })().catch((e: unknown) => {
    carga = null;
    throw e;
  });
  return carga;
}

export async function buscarNomeNoCatalogo(codigo: string): Promise<string | null> {
  const c = codigo.replace(/\D/g, '');
  if (c.length < 8) return null;
  const local = await carregarCatalogo().then(
    (itens) => itens.find((i) => i.codigo === c),
    () => undefined,
  );
  if (local) return nomeDoItem(local);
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
