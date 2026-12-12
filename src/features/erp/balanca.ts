// Etiqueta da balança (EAN-13): 2 + código do produto (4, 5 ou 6 dígitos) + preço em centavos ou peso em gramas + dígito verificador.
// Ex. com 4 dígitos e preço: 2 1234 0001250 D = produto 1234, R$ 12,50.
export type ConfigBalanca = { balanca_digitos: number; balanca_valor: string };
export type Etiqueta = { codigo: string; valor: number; tipo: 'preco' | 'peso' };

export function eanValido(c: string) {
  if (!/^\d{13}$/.test(c)) return false;
  const soma = [...c.slice(0, 12)].reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0);
  return (10 - (soma % 10)) % 10 === Number(c[12]);
}

export const semZeros = (codigo: string) => codigo.trim().replace(/^0+(?=\d)/, '');

export function lerEtiqueta(codigo: string, cfg: ConfigBalanca): Etiqueta | null {
  const c = codigo.trim();
  if (c[0] !== '2' || !eanValido(c)) return null;
  const bruto = Number(c.slice(1 + cfg.balanca_digitos, 12));
  if (!bruto) return null;
  const tipo = cfg.balanca_valor === 'peso' ? 'peso' : 'preco';
  return { codigo: semZeros(c.slice(1, 1 + cfg.balanca_digitos)), valor: tipo === 'peso' ? bruto / 1000 : bruto / 100, tipo };
}
