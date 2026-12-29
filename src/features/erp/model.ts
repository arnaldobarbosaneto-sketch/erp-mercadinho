import type { Database } from '@/lib/database.types';
export type Produto = Database['public']['Tables']['produtos']['Row'];
export type Cliente = Database['public']['Tables']['clientes']['Row'];
export type Venda = Database['public']['Tables']['vendas']['Row'];
export type Caixa = Database['public']['Tables']['caixas']['Row'];
export type Fiado = Database['public']['Views']['vw_fiado_saldos']['Row'];
export type Loja = Database['public']['Tables']['lojas']['Row'];
export type ItemEstoque = Database['public']['Views']['vw_estoque']['Row'];
export type Movimento = Database['public']['Tables']['estoque_movimentos']['Row'];
export type Fornecedor = Database['public']['Tables']['fornecedores']['Row'];
export type Entrada = Database['public']['Tables']['entradas']['Row'];
export type Conta = Database['public']['Tables']['contas']['Row'];
export type Promocao = Database['public']['Tables']['promocoes']['Row'];
export type Fluxo = {
  entradas: number;
  saidas: number;
  por_origem: Record<string, number>;
  por_dia: { dia: string; entradas: number; saidas: number }[];
  a_pagar: number;
  a_receber: number;
  vencidas_pagar: { qtd: number; total: number };
  vencidas_receber: { qtd: number; total: number };
  fiado_a_receber: number;
};
export type Dre = {
  receita_bruta: number;
  descontos: number;
  devolucoes: number;
  receita_liquida: number;
  cmv: number;
  lucro_bruto: number;
  despesas: number;
  despesas_por_categoria: { categoria: string; total: number }[];
  outras_receitas: number;
  resultado: number;
  taxas: number;
  perdas: number;
  retiradas: number;
  sobra: number;
};
export const formasConta = [
  { value: 'dinheiro', label: 'Dinheiro' },
  { value: 'pix', label: 'Pix' },
  { value: 'boleto', label: 'Boleto' },
  { value: 'transferencia', label: 'Transferência' },
  { value: 'debito', label: 'Débito' },
  { value: 'credito', label: 'Crédito' },
] as const;
export type FormaConta = (typeof formasConta)[number]['value'];
export const categoriasPagar = ['Mercadoria', 'Aluguel', 'Energia', 'Água', 'Internet e telefone', 'Salários', 'Impostos', 'Manutenção', 'Embalagens', 'Retirada do dono', 'Outras'];
// sugestões para a categoria do produto; as que a loja já usa entram na mesma lista
export const categoriasProduto = ['Achocolatados', 'Bebidas e refrigerantes', 'Cereais', 'Cigarros', 'Conservas', 'Descartáveis', 'Doces e balas', 'Frios', 'Higiene', 'Hortifrúti', 'Laticínios', 'Limpeza', 'Massas', 'Mercearia', 'Padaria'];
export const categoriasReceber = ['Outras receitas', 'Aluguel recebido', 'Serviços'];
export type CartItem = { produto: Produto; quantidade: number };
export type Ficha = {
  qtd_compras: number;
  total_gasto: number;
  ticket_medio: number;
  ultima_compra: string | null;
  top_produtos: { nome: string; vezes: number }[];
  maior_mes_fiado: number;
  limite_sugerido: number | null;
};
export type Forma = 'dinheiro' | 'pix' | 'debito' | 'credito' | 'fiado';
export const formas: { value: Forma; label: string }[] = [
  { value: 'dinheiro', label: 'Dinheiro' },
  { value: 'pix', label: 'Pix' },
  { value: 'debito', label: 'Débito' },
  { value: 'credito', label: 'Crédito' },
  { value: 'fiado', label: 'Fiado' },
];
// códigos da tabela de bandeiras da nota fiscal (tBand)
export const bandeiras = [
  { codigo: '01', nome: 'Visa' },
  { codigo: '02', nome: 'Mastercard' },
  { codigo: '06', nome: 'Elo' },
  { codigo: '07', nome: 'Hipercard' },
  { codigo: '03', nome: 'American Express' },
  { codigo: '05', nome: 'Diners' },
  { codigo: '99', nome: 'Outra' },
];
export const formaLabel = (value: string) =>
  [...formas, ...formasConta, { value: 'misto', label: 'Dividido' }, { value: 'troca', label: 'Troca' }].find((f) => f.value === value)?.label ?? value;
export type Painel = {
  faturamento: number;
  qtd_vendas: number;
  ticket_medio: number;
  descontos: number;
  devolucoes: number;
  lucro_bruto: number;
  fiado_a_receber: number;
  clientes_devendo: number;
  por_forma: { forma: string; total: number; qtd: number }[];
  por_dia: { dia: string; total: number; qtd: number }[];
  top_produtos: { nome: string; quantidade: number; receita: number }[];
  por_loja: { loja: string; total: number; qtd: number }[];
  abaixo_minimo: { id: string; nome: string; loja: string; estoque: number; estoque_minimo: number }[];
  vencendo: { nome: string; loja: string; validade: string; quantidade: number }[];
};
export type Resumo = {
  caixa_id: string;
  aberto_em: string;
  valor_abertura: number;
  qtd_vendas: number;
  total_vendas: number;
  por_forma: Record<string, number>;
  suprimentos: number;
  sangrias: number;
  fiado_recebido: number;
  fiado_por_forma?: Record<string, number>;
  devolucoes: number;
  dinheiro_esperado: number;
};

// o que de fato entrou no caixa em cada forma: vendas pagas na hora + fiado recebido
// (venda no fiado e troca não são dinheiro entrando)
export function entradasPorForma(r: Pick<Resumo, 'por_forma' | 'fiado_por_forma'>) {
  const total: Record<string, number> = {};
  for (const [f, v] of [...Object.entries(r.por_forma), ...Object.entries(r.fiado_por_forma ?? {})]) {
    if (f === 'fiado' || f === 'troca') continue;
    total[f] = Math.round(((total[f] ?? 0) + Number(v)) * 100) / 100;
  }
  return total;
}

export const tiposMovimento: Record<string, string> = {
  saldo_inicial: 'Saldo inicial',
  venda: 'Venda',
  cancelamento: 'Venda cancelada',
  entrada: 'Entrada (compra)',
  ajuste: 'Ajuste / inventário',
  transferencia: 'Transferência',
  devolucao: 'Devolução',
};

/** Quanto do limite o cliente já usou, em %; null para quem não deve ou não tem limite. */
export function usoDoLimite(c: { saldo: number | null; limite_fiado: number | null }) {
  const deve = Number(c.saldo ?? 0);
  if (deve <= 0 || c.limite_fiado == null) return null;
  const limite = Number(c.limite_fiado);
  if (deve >= limite) return deve > limite ? Math.max(101, Math.round((deve / (limite || 1)) * 100)) : 100;
  return Math.min(99, Math.round((deve / limite) * 100));
}
