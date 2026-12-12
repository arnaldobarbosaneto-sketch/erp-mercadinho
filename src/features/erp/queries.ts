import { queryOptions } from '@tanstack/react-query';
import {
  getCaixa,
  getCliente,
  getClientes,
  getComprovante,
  getContas,
  getDre,
  getFluxo,
  getEntrada,
  getEntradas,
  getEstoque,
  getFornecedores,
  getLojas,
  getMovimentos,
  getPainel,
  getProdutos,
  getPromocoes,
  getAvisosProntos,
  getCadastrosCliente,
  getFicha,
  getKit,
  getTabelasPreco,
  getCustos,
  getEmbalagens,
  getSugestao,
  getVencendo,
  getVendas,
} from './api';

export const lojasQuery = () => queryOptions({ queryKey: ['erp', 'lojas'], queryFn: getLojas, staleTime: Infinity });
export const painelQuery = (inicio: string, fim: string, lojaId: string | null) =>
  queryOptions({ queryKey: ['erp', 'painel', inicio, fim, lojaId], queryFn: () => getPainel({ data: { inicio, fim, lojaId } }) });
export const produtosQuery = () => queryOptions({ queryKey: ['erp', 'produtos'], queryFn: () => getProdutos() });
export const estoqueQuery = (lojaId: string) => queryOptions({ queryKey: ['erp', 'estoque', lojaId], queryFn: () => getEstoque({ data: lojaId }) });
export const movimentosQuery = (produtoId: string, lojaId: string) =>
  queryOptions({ queryKey: ['erp', 'movimentos', produtoId, lojaId], queryFn: () => getMovimentos({ data: { produtoId, lojaId } }) });
export const clientesQuery = () => queryOptions({ queryKey: ['erp', 'clientes'], queryFn: () => getClientes() });
export const caixaQuery = (lojaId: string) => queryOptions({ queryKey: ['erp', 'caixa', lojaId], queryFn: () => getCaixa({ data: lojaId }) });
export const clienteQuery = (id: string) => queryOptions({ queryKey: ['erp', 'cliente', id], queryFn: () => getCliente({ data: id }) });
export const comprovanteQuery = (id: string) =>
  queryOptions({ queryKey: ['erp', 'comprovante', id], queryFn: () => getComprovante({ data: id }) });
export const fornecedoresQuery = () => queryOptions({ queryKey: ['erp', 'fornecedores'], queryFn: () => getFornecedores() });
export const entradasQuery = (lojaId: string) => queryOptions({ queryKey: ['erp', 'entradas', lojaId], queryFn: () => getEntradas({ data: lojaId }) });
export const entradaQuery = (id: string) => queryOptions({ queryKey: ['erp', 'entrada', id], queryFn: () => getEntrada({ data: id }) });
export const contasQuery = (lojaId: string | null) => queryOptions({ queryKey: ['erp', 'contas', lojaId], queryFn: () => getContas({ data: lojaId }) });
export const fluxoQuery = (inicio: string, fim: string, lojaId: string | null) =>
  queryOptions({ queryKey: ['erp', 'fluxo', inicio, fim, lojaId], queryFn: () => getFluxo({ data: { inicio, fim, lojaId } }) });
export const fichaQuery = (id: string) => queryOptions({ queryKey: ['erp', 'ficha', id], queryFn: () => getFicha({ data: id }) });
export const cadastrosClienteQuery = (id: string) =>
  queryOptions({ queryKey: ['erp', 'cadastros-cliente', id], queryFn: () => getCadastrosCliente({ data: id }) });
export const avisosProntosQuery = () => queryOptions({ queryKey: ['erp', 'avisos-prontos'], queryFn: () => getAvisosProntos() });
export const kitQuery = (id: string) => queryOptions({ queryKey: ['erp', 'kit', id], queryFn: () => getKit({ data: id }) });
export const tabelasPrecoQuery = () => queryOptions({ queryKey: ['erp', 'tabelas-preco'], queryFn: () => getTabelasPreco() });
export const embalagensQuery = () => queryOptions({ queryKey: ['erp', 'embalagens'], queryFn: () => getEmbalagens() });
export const custosQuery = (id: string) => queryOptions({ queryKey: ['erp', 'custos', id], queryFn: () => getCustos({ data: id }) });
export const sugestaoQuery = (lojaId: string, dias: number) =>
  queryOptions({ queryKey: ['erp', 'sugestao', lojaId, dias], queryFn: () => getSugestao({ data: { lojaId, dias } }) });
export const vencendoQuery = (lojaId: string) => queryOptions({ queryKey: ['erp', 'vencendo', lojaId], queryFn: () => getVencendo({ data: lojaId }) });
export const promocoesQuery = () => queryOptions({ queryKey: ['erp', 'promocoes'], queryFn: () => getPromocoes() });
export const vendasQuery = (lojaId: string, dia: string) =>
  queryOptions({ queryKey: ['erp', 'vendas', lojaId, dia], queryFn: () => getVendas({ data: { lojaId, dia } }) });
export const dreQuery = (inicio: string, fim: string, lojaId: string | null) =>
  queryOptions({ queryKey: ['erp', 'dre', inicio, fim, lojaId], queryFn: () => getDre({ data: { inicio, fim, lojaId } }) });
