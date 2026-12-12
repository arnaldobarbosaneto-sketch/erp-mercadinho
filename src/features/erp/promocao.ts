import { centavos, hoje } from './format';
import type { CartItem, Produto, Promocao } from './model';

type ProdutoPreco = Pick<Produto, 'id' | 'preco_venda' | 'unidade'>;
export type PrecoItem = { total: number; normal: number; promocao: Promocao | null };

const valeHoje = (p: Promocao, dia: string) => p.ativo && p.inicio <= dia && (p.fim === null || p.fim >= dia);

// Mesma regra de _total_item no banco: vale a promoção que deixa o item mais barato hoje; empate fica com o preço normal.
export function precoItem(produto: ProdutoPreco, qtd: number, promocoes: Promocao[], dia = hoje()): PrecoItem {
  const normal = centavos(produto.preco_venda * qtd);
  let melhor: PrecoItem = { total: normal, normal, promocao: null };
  for (const p of promocoes) {
    if (p.produto_id !== produto.id || !valeHoje(p, dia)) continue;
    let total: number | null = null;
    if (p.tipo === 'preco' && p.preco !== null && qtd >= p.a_partir_de) total = centavos(p.preco * qtd);
    if (p.tipo === 'leve_pague' && p.leve && p.pague !== null && produto.unidade === 'UN') {
      total = centavos(normal - Math.floor(qtd / p.leve) * (p.leve - p.pague) * produto.preco_venda);
    }
    if (total === null) continue;
    if (total < melhor.total || (total === melhor.total && melhor.promocao && p.id < melhor.promocao.id)) {
      melhor = { total, normal, promocao: p };
    }
  }
  return melhor;
}

export function totalCarrinho(items: CartItem[], promocoes: Promocao[] = [], dia = hoje()) {
  return centavos(items.reduce((soma, i) => soma + precoItem(i.produto, i.quantidade, promocoes, dia).total, 0));
}

// Etiqueta com preço: a quantidade é preço ÷ preço por kg, com 6 casas para o total voltar exatamente ao da etiqueta.
// Tenta o preço normal e os promocionais e fica com o que reproduz o valor impresso.
export function quantidadePelaEtiqueta(produto: ProdutoPreco, valor: number, promocoes: Promocao[], dia = hoje()) {
  const precos = [
    produto.preco_venda,
    ...promocoes.filter((p) => p.produto_id === produto.id && p.tipo === 'preco' && p.preco && valeHoje(p, dia)).map((p) => p.preco as number),
  ];
  const qtds = precos.filter((p) => p > 0).map((p) => Math.round((valor / p) * 1e6) / 1e6);
  return qtds.find((q) => precoItem(produto, q, promocoes, dia).total === valor) ?? qtds[0] ?? 0;
}

export function descricaoPromocao(p: Pick<Promocao, 'tipo' | 'preco' | 'a_partir_de' | 'leve' | 'pague'>, unidade: string) {
  if (p.tipo === 'leve_pague') return `Leve ${p.leve} pague ${p.pague}`;
  const preco = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(p.preco ?? 0);
  const un = unidade === 'KG' ? 'kg' : 'un';
  return p.a_partir_de > 1 ? `${preco}/${un} a partir de ${p.a_partir_de} ${un}` : `${preco}/${un}`;
}

// Preço de atacado do cliente (igual ao _preco_cliente do banco): preço próprio da tabela,
// senão o desconto geral dela, senão o normal. As promoções continuam valendo por cima.
export type TabelaCliente = { desconto: number; precos: Map<string, number> } | null;
export function comTabela<P extends ProdutoPreco>(produto: P, tabela: TabelaCliente): P {
  if (!tabela) return produto;
  const proprio = tabela.precos.get(produto.id);
  const preco = proprio ?? (tabela.desconto > 0 ? centavos(produto.preco_venda * (1 - tabela.desconto / 100)) : produto.preco_venda);
  return { ...produto, preco_venda: preco };
}
