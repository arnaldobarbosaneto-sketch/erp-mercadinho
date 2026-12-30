import type { CartItem } from './model';
export const dinheiro = (value: number | null | undefined) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value ?? 0);
/** "1.234,56", sem o R$: colunas do cupom */
export const valorPuro = (value: number) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
export const quantidade = (value: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 }).format(value);
// "1.234,56" -> 1234.56; "0,350" -> 0.35; "12.5" -> 12.5; vazio -> 0; lixo -> NaN
export function numero(value: string): number {
  const normalized = value.trim().replace(/\s/g, '').replace(/R\$/g, '');
  if (!normalized) return 0;
  return Number(normalized.includes(',') ? normalized.replace(/\./g, '').replace(',', '.') : normalized);
}
export const dataHora = (value: string) =>
  new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Fortaleza' }).format(new Date(value));
// '2026-12-11' -> '11/12/2026'
export const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
export const hora = (value: string) =>
  new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Fortaleza' }).format(new Date(value));
export function hoje(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
export function periodo(mode: string, date = new Date()): { inicio: string; fim: string } {
  const fim = hoje(date);
  const start = new Date(`${fim}T12:00:00Z`);
  if (mode === '7 dias') start.setUTCDate(start.getUTCDate() - 6);
  if (mode === 'Este mês') start.setUTCDate(1);
  return { inicio: hoje(start), fim };
}
/** Com o que comparar no Painel: mesmo dia da semana passada, os 7 dias antes ou os mesmos dias do mês passado. */
export function periodoAnterior(mode: string, date = new Date()): { inicio: string; fim: string } | null {
  const d = (n: number) => {
    const x = new Date(`${hoje(date)}T12:00:00Z`);
    x.setUTCDate(x.getUTCDate() - n);
    return hoje(x);
  };
  if (mode === 'Hoje') return { inicio: d(7), fim: d(7) };
  if (mode === '7 dias') return { inicio: d(13), fim: d(7) };
  if (mode !== 'Este mês') return null;
  const dia = Number(hoje(date).slice(8));
  const fim = new Date(`${hoje(date).slice(0, 8)}01T12:00:00Z`);
  fim.setUTCDate(0); // último dia do mês passado
  fim.setUTCDate(Math.min(dia, fim.getUTCDate()));
  return { inicio: `${hoje(fim).slice(0, 8)}01`, fim: hoje(fim) };
}
// arredonda em centavos como o banco (round do numeric), sem o erro de ponto flutuante de 0,285 * 100 = 28,4999...
export const centavos = (v: number) => Math.round(Number((v * 100).toFixed(6))) / 100;
export function itensRPC(items: CartItem[]) {
  return items.map((item) => ({ produto_id: item.produto.id, quantidade: item.quantidade }));
}
export function margem(custo: number, venda: number) {
  return venda > 0 ? ((venda - custo) / venda) * 100 : 0;
}
export function cartKey(userId: string) {
  return `erp-mercadinho:carrinho:${userId}`;
}
export function lerCarrinho(raw: string | null): CartItem[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CartItem =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.quantidade === 'number' &&
        item.quantidade > 0 &&
        item.produto &&
        typeof item.produto.id === 'string' &&
        typeof item.produto.preco_venda === 'number',
    );
  } catch {
    return [];
  }
}

/** "2026-11" quando hoje é dezembro: o mês que o contador fecha. */
export function mesAnterior(dia = hoje()) {
  const d = new Date(`${dia.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
}

/** "2*7891234567890" ou "0,350*tomate": quantidade antes do *, produto depois. Sem *, a quantidade é null. */
export function separarQuantidade(busca: string): { qtd: number | null; texto: string } {
  const m = busca.match(/^\s*(\d+(?:[.,]\d+)?)\s*\*(.*)$/);
  return m ? { qtd: Number(m[1].replace(',', '.')), texto: m[2].trim() } : { qtd: null, texto: busca.trim() };
}

/** Soma um percentual e arredonda em centavos: compra + % de custo, custo + % de lucro. */
export const comPercentual = (valor: number, pct: number) => Math.round((valor * (1 + pct / 100) + 1e-9) * 100) / 100;

/** Nome para chamar o cliente: "Maria Silva" vira "Maria", "Dona Maria Silva" vira "Dona Maria". */
export const primeiroNome = (nome: string) =>
  nome.trim().match(/^(?:(?:dona|seu|senhora?|sra?|srta|dra?|d|profa?|professora?|tio|tia)\.?\s+)?\S+/i)?.[0] ?? '';
