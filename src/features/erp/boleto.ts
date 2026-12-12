// Lê a linha digitável (47 ou 48 dígitos) ou o código de barras (44) de um boleto: valor e vencimento.
export type Boleto = { valor: number; vencimento: string | null; codigo: string; tipo: 'banco' | 'convenio' };

const dv10 = (s: string) => {
  let soma = 0;
  [...s].reverse().forEach((d, i) => {
    const n = Number(d) * (i % 2 === 0 ? 2 : 1);
    soma += n > 9 ? n - 9 : n;
  });
  return String((10 - (soma % 10)) % 10);
};
// DV geral do boleto bancário (módulo 11, pesos 2 a 9; resto 0, 1 ou 10 vira 1)
export function dv11Banco(semDv: string) {
  let soma = 0;
  [...semDv].reverse().forEach((d, i) => (soma += Number(d) * ((i % 8) + 2)));
  const r = 11 - (soma % 11);
  return String(r === 0 || r === 10 || r === 11 ? 1 : r);
}

// fator de vencimento: dias desde 07/10/1997; em 22/02/2025 voltou a 1000 (regra da Febraban)
function vencimentoPeloFator(fator: number) {
  if (fator === 0) return null;
  const base = Date.UTC(2025, 1, 22) + (fator - 1000) * 86_400_000;
  return new Date(base).toISOString().slice(0, 10);
}

export function lerBoleto(entrada: string): Boleto {
  const d = entrada.replace(/\D/g, '');
  let barras: string;
  if (d.length === 44) barras = d;
  else if (d.length === 47) {
    for (const [ini, fim] of [[0, 9], [10, 20], [21, 31]])
      if (dv10(d.slice(ini, fim)) !== d[fim]) throw new Error('Linha digitável com algum número errado');
    barras = d.slice(0, 4) + d[32] + d.slice(33, 47) + d.slice(4, 9) + d.slice(10, 20) + d.slice(21, 31);
  } else if (d.length === 48 && d[0] === '8') barras = d.slice(0, 11) + d.slice(12, 23) + d.slice(24, 35) + d.slice(36, 47);
  else throw new Error('Digite os 47 ou 48 números da linha digitável');

  if (barras[0] === '8') {
    // conta de luz, água, telefone e tributos: valor nas posições 5 a 15; vencimento nem sempre vem
    return { valor: Number(barras.slice(4, 15)) / 100, vencimento: null, codigo: barras, tipo: 'convenio' };
  }
  if (dv11Banco(barras.slice(0, 4) + barras.slice(5)) !== barras[4]) throw new Error('Código do boleto não confere');
  return { valor: Number(barras.slice(9, 19)) / 100, vencimento: vencimentoPeloFator(Number(barras.slice(5, 9))), codigo: barras, tipo: 'banco' };
}
