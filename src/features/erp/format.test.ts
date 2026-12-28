import { describe, expect, it } from 'vitest';
import { centavos, itensRPC, lerCarrinho, margem, numero, periodo, separarQuantidade, comPercentual } from './format';
import { totalCarrinho } from './promocao';
import type { CartItem, Produto } from './model';

const produto = (id: string, preco: number, unidade = 'UN') => ({ id, preco_venda: preco, unidade }) as Produto;

describe('numero', () => {
  it('lê valores do jeito brasileiro', () => {
    expect(numero('12,50')).toBe(12.5);
    expect(numero('0,350')).toBe(0.35);
    expect(numero('1.234,56')).toBe(1234.56);
    expect(numero('R$ 7,00')).toBe(7);
    expect(numero('12.5')).toBe(12.5);
    expect(numero('')).toBe(0);
    expect(numero('abc')).toBeNaN();
  });
});

describe('carrinho', () => {
  const itens: CartItem[] = [
    { produto: produto('arroz', 5), quantidade: 3 },
    { produto: produto('queijo', 39.9, 'KG'), quantidade: 0.355 }, // 14,1645 -> 14,16
  ];

  it('soma arredondando cada linha em centavos, como o banco', () => {
    expect(totalCarrinho(itens)).toBe(29.16);
  });

  it('manda só id e quantidade para o banco', () => {
    expect(itensRPC(itens)).toEqual([
      { produto_id: 'arroz', quantidade: 3 },
      { produto_id: 'queijo', quantidade: 0.355 },
    ]);
  });

  it('ignora carrinho salvo corrompido', () => {
    expect(lerCarrinho('{lixo')).toEqual([]);
    expect(lerCarrinho('[{"quantidade":0,"produto":{"id":"x","preco_venda":1}}]')).toEqual([]);
    expect(lerCarrinho(JSON.stringify(itens))).toHaveLength(2);
  });
});

describe('outros', () => {
  it('margem sobre o preço de venda', () => {
    expect(margem(3.5, 5)).toBeCloseTo(30);
    expect(margem(1, 0)).toBe(0);
  });

  it('períodos no fuso de Natal', () => {
    const d = new Date('2026-12-12T02:00:00Z'); // ainda é dia 11 em Natal
    expect(periodo('Hoje', d)).toEqual({ inicio: '2026-12-11', fim: '2026-12-11' });
    expect(periodo('7 dias', d)).toEqual({ inicio: '2026-12-05', fim: '2026-12-11' });
    expect(periodo('Este mês', d)).toEqual({ inicio: '2026-12-01', fim: '2026-12-11' });
  });
});

describe('separarQuantidade', () => {
  it('lê a quantidade antes do *', () => {
    expect(separarQuantidade('2*7893500020134')).toEqual({ qtd: 2, texto: '7893500020134' });
    expect(separarQuantidade(' 3 * arroz tio ')).toEqual({ qtd: 3, texto: 'arroz tio' });
    expect(separarQuantidade('0,350*tomate')).toEqual({ qtd: 0.35, texto: 'tomate' });
    expect(separarQuantidade('2*')).toEqual({ qtd: 2, texto: '' });
  });
  it('sem * é só a busca', () => {
    expect(separarQuantidade('7893500020134')).toEqual({ qtd: null, texto: '7893500020134' });
    expect(separarQuantidade('*arroz')).toEqual({ qtd: null, texto: '*arroz' });
  });
});

it('comPercentual soma o percentual em centavos', () => {
  expect(comPercentual(10, 12)).toBe(11.2);
  expect(comPercentual(11.2, 30)).toBe(14.56);
  expect(comPercentual(1.005, 0)).toBe(1.01);
  expect(comPercentual(10, -10)).toBe(9);
});
