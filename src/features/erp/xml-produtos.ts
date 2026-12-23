// Produtos tirados dos XMLs de notas: serve para trazer o cadastro de qualquer sistema antigo.
// NFC-e (modelo 65) e NF-e emitidas pela loja dão nome, código de barras, NCM, CEST, CSOSN, unidade e preço de venda;
// NF-e de fornecedor (compras) dão o custo. O resultado é o texto da planilha de produtos, que passa pela mesma prévia.

const tag = (xml: string, nome: string) => new RegExp(`<${nome}>([^<]*)</${nome}>`).exec(xml)?.[1]?.trim() ?? '';
const bloco = (xml: string, nome: string) => new RegExp(`<${nome}[ >][\\s\\S]*?</${nome}>`).exec(xml)?.[0] ?? '';
const desfazer = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const so = (s: string) => s.replace(/\D/g, '');
const codigo = (s: string) => (/^\d{8,14}$/.test(s) ? s.replace(/^0+(?=\d{8})/, '') : ''); // "SEM GTIN" e vazio ficam de fora
const chave = (cod: string, nome: string) => cod || nome.toLowerCase().replace(/\s+/g, ' ');
const real = (n: number) => n.toFixed(2).replace('.', ',');
const UNIDADES_PRODUTO = ['UN', 'UND', 'UNID', 'KG', 'L', 'LT'];

type Item = { nome: string; codigo: string; unidade: string; preco: number; custo: number | null; ncm: string; cest: string; csosn: string; quando: string };

export function produtosDosXmls(textos: string[], cnpjLoja: string | null) {
  const raizLoja = so(cnpjLoja ?? '').slice(0, 8);
  const vendas = new Map<string, Item>();
  const custos = new Map<string, { custo: number; quando: string }>();
  let notas = 0;
  let ignoradas = 0;
  for (const xml of textos) {
    const inf = bloco(xml, 'infNFe');
    const ide = bloco(inf, 'ide');
    if (!inf || !inf.includes('<det ') || tag(ide, 'tpAmb') === '2') {
      ignoradas++; // evento, cancelamento, nota de teste ou arquivo que não é nota
      continue;
    }
    notas++;
    const quando = tag(ide, 'dhEmi') || tag(ide, 'dEmi');
    const emitente = so(tag(bloco(inf, 'emit'), 'CNPJ'));
    const daLoja = tag(ide, 'mod') === '65' || (!!raizLoja && emitente.startsWith(raizLoja));
    for (const [det] of inf.matchAll(/<det nItem="\d+">[\s\S]*?<\/det>/g)) {
      const p = bloco(det, 'prod');
      const nome = desfazer(tag(p, 'xProd'));
      const cod = codigo(tag(p, 'cEAN')) || codigo(tag(p, 'cEANTrib'));
      if (!nome) continue;
      if (daLoja) {
        const k = chave(cod, nome);
        const antes = vendas.get(k);
        if (antes && antes.quando > quando) continue; // fica o preço da venda mais recente
        vendas.set(k, {
          nome,
          codigo: cod,
          unidade: tag(p, 'uCom').toUpperCase() === 'KG' ? 'KG' : 'UN',
          preco: Number(tag(p, 'vUnCom')),
          custo: null,
          // só o que o cadastro aceita; o resto fica em branco para completar depois
          ncm: /^\d{8}$/.test(so(tag(p, 'NCM'))) && so(tag(p, 'NCM')) !== '00000000' ? so(tag(p, 'NCM')) : '',
          cest: /^\d{7}$/.test(so(tag(p, 'CEST'))) ? so(tag(p, 'CEST')) : '',
          csosn: ['102', '103', '300', '400', '500'].includes(tag(det, 'CSOSN')) ? tag(det, 'CSOSN') : '',
          quando,
        });
      } else {
        // compra: só vale o custo por unidade (caixa e fardo vêm com outro preço e, às vezes, outro código)
        const unTrib = tag(p, 'uTrib').toUpperCase();
        const custo = Number(tag(p, 'vUnTrib') || tag(p, 'vUnCom'));
        if (!cod || !UNIDADES_PRODUTO.includes(unTrib) || !(custo > 0)) continue;
        const antes = custos.get(cod);
        if (!antes || antes.quando < quando) custos.set(cod, { custo, quando });
      }
    }
  }
  const itens = [...vendas.values()].filter((i) => i.preco > 0).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  for (const i of itens) i.custo = i.codigo ? (custos.get(i.codigo)?.custo ?? null) : null;
  const linhas = itens.map((i) => [i.nome, i.codigo, i.unidade, real(i.preco), i.custo ? real(i.custo) : '', i.ncm, i.cest, i.csosn].join('\t'));
  return {
    texto: ['nome\tcodigo de barras\tunidade\tpreco\tcusto\tncm\tcest\tcsosn', ...linhas].join('\n'),
    produtos: itens.length,
    comCusto: itens.filter((i) => i.custo).length,
    notas,
    ignoradas,
  };
}
