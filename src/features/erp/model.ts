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
export type CartItem = { produto: Produto; quantidade: number };
export type Forma = 'dinheiro' | 'pix' | 'debito' | 'credito' | 'fiado';
export const formas: { value: Forma; label: string }[] = [
  { value: 'dinheiro', label: 'Dinheiro' },
  { value: 'pix', label: 'Pix' },
  { value: 'debito', label: 'Débito' },
  { value: 'credito', label: 'Crédito' },
  { value: 'fiado', label: 'Fiado' },
];
export const formaLabel = (value: string) => formas.find((f) => f.value === value)?.label ?? value;
export type Painel = {
  faturamento: number;
  qtd_vendas: number;
  ticket_medio: number;
  descontos: number;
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
  dinheiro_esperado: number;
};

export const tiposMovimento: Record<string, string> = {
  saldo_inicial: 'Saldo inicial',
  venda: 'Venda',
  cancelamento: 'Venda cancelada',
  entrada: 'Entrada (compra)',
  ajuste: 'Ajuste / inventário',
  transferencia: 'Transferência',
  devolucao: 'Devolução',
};
