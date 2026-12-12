// Barras do EAN-13 (95 módulos: 1 = barra) para imprimir na etiqueta de gôndola.
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = L.map((c) => [...c].map((b) => (b === '1' ? '0' : '1')).reverse().join(''));
const R = L.map((c) => [...c].map((b) => (b === '1' ? '0' : '1')).join(''));
const PARIDADE = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

export function eanValido(codigo: string | null | undefined): codigo is string {
  if (!codigo || !/^\d{13}$/.test(codigo)) return false;
  const soma = [...codigo.slice(0, 12)].reduce((t, d, i) => t + Number(d) * (i % 2 ? 3 : 1), 0);
  return (10 - (soma % 10)) % 10 === Number(codigo[12]);
}

export function barrasEan13(codigo: string) {
  if (!eanValido(codigo)) throw new Error('EAN-13 inválido');
  const d = [...codigo].map(Number);
  const esquerda = d.slice(1, 7).map((n, i) => (PARIDADE[d[0]][i] === 'L' ? L[n] : G[n])).join('');
  const direita = d.slice(7).map((n) => R[n]).join('');
  return `101${esquerda}01010${direita}101`;
}
