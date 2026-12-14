// Lê o XML da NF-e que o fornecedor manda por e-mail: fornecedor, número, data e itens da nota.
export type ItemNota = { codigo: string; descricao: string; quantidade: number; unidade: string; custo: number; ncm: string; cest: string };
export type Nota = { cnpj: string; fornecedor: string; numero: string; data: string; total: number; itens: ItemNota[] };

const tag = (xml: string, nome: string) => xml.match(new RegExp(`<(?:\\w+:)?${nome}>([^<]*)</(?:\\w+:)?${nome}>`))?.[1]?.trim() ?? '';
const bloco = (xml: string, nome: string) => xml.match(new RegExp(`<(?:\\w+:)?${nome}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${nome}>`))?.[1] ?? '';
const texto = (t: string) => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");

export function lerNFe(xml: string): Nota {
  const inf = bloco(xml, 'infNFe');
  if (!inf) throw new Error('Este arquivo não é o XML de uma NF-e');
  const emit = bloco(inf, 'emit');
  const itens = [...inf.matchAll(/<(?:\w+:)?det\b[^>]*>([\s\S]*?)<\/(?:\w+:)?det>/g)].map(([, det]) => {
    const prod = bloco(det, 'prod');
    const quantidade = Number(tag(prod, 'qCom'));
    const ean = tag(prod, 'cEAN');
    return {
      codigo: /^\d{8,14}$/.test(ean) ? ean : tag(prod, 'cProd'),
      descricao: texto(tag(prod, 'xProd')),
      quantidade,
      unidade: tag(prod, 'uCom'),
      ncm: /^\d{8}$/.test(tag(prod, 'NCM')) ? tag(prod, 'NCM') : '',
      cest: /^\d{7}$/.test(tag(prod, 'CEST')) ? tag(prod, 'CEST') : '',
      custo: quantidade > 0 ? Math.round((Number(tag(prod, 'vProd')) / quantidade) * 100) / 100 : 0,
    };
  });
  return {
    cnpj: tag(emit, 'CNPJ') || tag(emit, 'CPF'),
    fornecedor: texto(tag(emit, 'xFant') || tag(emit, 'xNome')),
    numero: tag(bloco(inf, 'ide'), 'nNF'),
    data: (tag(bloco(inf, 'ide'), 'dhEmi') || tag(bloco(inf, 'ide'), 'dEmi')).slice(0, 10),
    total: Number(tag(bloco(inf, 'ICMSTot'), 'vNF')) || 0,
    itens,
  };
}
