import { queryOptions } from '@tanstack/react-query';
import { getPainel, getProdutos, getClientes, getCaixa, getCliente, getComprovante } from './api';
export const painelQuery = (inicio: string, fim: string) =>
  queryOptions({ queryKey: ['erp', 'painel', inicio, fim], queryFn: () => getPainel({ data: { inicio, fim } }) });
export const produtosQuery = () => queryOptions({ queryKey: ['erp', 'produtos'], queryFn: () => getProdutos() });
export const clientesQuery = () => queryOptions({ queryKey: ['erp', 'clientes'], queryFn: () => getClientes() });
export const caixaQuery = () => queryOptions({ queryKey: ['erp', 'caixa'], queryFn: () => getCaixa() });
export const clienteQuery = (id: string) => queryOptions({ queryKey: ['erp', 'cliente', id], queryFn: () => getCliente({ data: id }) });
export const comprovanteQuery = (id: string) =>
  queryOptions({ queryKey: ['erp', 'comprovante', id], queryFn: () => getComprovante({ data: id }) });
