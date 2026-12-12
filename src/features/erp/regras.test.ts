import { describe, expect, it } from 'vitest';
import { centavos } from './format';
import type { Promocao } from './model';
import { precoItem, quantidadePelaEtiqueta, totalCarrinho } from './promocao';
import { eanValido, lerEtiqueta } from './balanca';
import { linkWhatsApp } from './whatsapp';

const DIA = '2026-12-11';
const arroz = { id: 'arroz', preco_venda: 5, unidade: 'UN' };
const queijo = { id: 'queijo', preco_venda: 40, unidade: 'KG' };
const mortadela = { id: 'mortadela', preco_venda: 39.9, unidade: 'KG' };
let n = 0;
const promo = (p: Partial<Promocao>): Promocao => ({
  id: `p${++n}`, user_id: 'u', produto_id: 'arroz', tipo: 'preco', preco: null, a_partir_de: 1, leve: null, pague: null,
  inicio: '2026-01-01', fim: null, ativo: true, criado_em: '', ...p,
});
const leve3 = promo({ tipo: 'leve_pague', leve: 3, pague: 2 });
const atacado = promo({ produto_id: 'queijo', preco: 36, a_partir_de: 1 });
const ignoradas = [
  promo({ preco: 1, inicio: '2026-12-01', fim: '2026-12-10' }), // acabou
  promo({ preco: 1, inicio: '2026-12-12' }), // não começou
  promo({ preco: 1, ativo: false }), // desligada
];

describe('promoções (mesmos casos de db/teste/teste_004.sql)', () => {
  const todas = [leve3, atacado, ...ignoradas];
  it('leve 3 pague 2', () => {
    expect(precoItem(arroz, 7, todas, DIA)).toMatchObject({ total: 25, normal: 35, promocao: leve3 });
    expect(precoItem(arroz, 2, todas, DIA)).toMatchObject({ total: 10, promocao: null });
  });
  it('atacado só a partir da quantidade', () => {
    expect(precoItem(queijo, 0.999, todas, DIA).total).toBe(39.96);
    expect(precoItem(queijo, 1, todas, DIA).total).toBe(36);
  });
  it('vale a mais barata', () => {
    const com = [...todas, promo({ preco: 4.5 })];
    expect(precoItem(arroz, 2, com, DIA).total).toBe(9);
    expect(precoItem(arroz, 3, com, DIA).total).toBe(10);
    expect(precoItem(arroz, 4, com, DIA).total).toBe(15);
  });
  it('empate fica com o preço normal', () => {
    expect(precoItem(arroz, 1, [promo({ preco: 5 })], DIA).promocao).toBeNull();
  });
  it('leve e pague não vale para kg', () => {
    expect(precoItem(queijo, 3, [promo({ produto_id: 'queijo', tipo: 'leve_pague', leve: 3, pague: 2 })], DIA).total).toBe(120);
  });
  it('total do carrinho', () => {
    expect(totalCarrinho([{ produto: arroz as never, quantidade: 7 }, { produto: queijo as never, quantidade: 0.5 }], todas, DIA)).toBe(45);
  });
});

describe('centavos', () => {
  it('arredonda como o banco', () => {
    expect(centavos(0.285)).toBe(0.29);
    expect(centavos(39.9 * 0.309273)).toBe(12.34);
    expect(centavos(1.005)).toBe(1.01);
  });
});

describe('etiqueta da balança', () => {
  const comDigito = (doze: string) => {
    const soma = [...doze].reduce((s, d, i) => s + Number(d) * (i % 2 ? 3 : 1), 0);
    return doze + ((10 - (soma % 10)) % 10);
  };
  it('confere o dígito verificador', () => {
    expect(eanValido('7891000100103')).toBe(true);
    expect(eanValido('7891000100104')).toBe(false);
  });
  it('código de 4 dígitos com preço', () => {
    expect(lerEtiqueta(comDigito('212340001250'), { balanca_digitos: 4, balanca_valor: 'preco' })).toEqual({ codigo: '1234', valor: 12.5, tipo: 'preco' });
  });
  it('código de 6 dígitos com peso', () => {
    expect(lerEtiqueta(comDigito('200000100760'), { balanca_digitos: 6, balanca_valor: 'peso' })).toEqual({ codigo: '1', valor: 0.76, tipo: 'peso' });
  });
  it('recusa o que não é etiqueta', () => {
    const cfg = { balanca_digitos: 5, balanca_valor: 'preco' };
    expect(lerEtiqueta('7891000100103', cfg)).toBeNull();
    expect(lerEtiqueta('212340001251', cfg)).toBeNull();
    expect(lerEtiqueta(comDigito('212345000000'), cfg)).toBeNull();
  });
  it('quantidade pela etiqueta de preço reproduz o total', () => {
    const q1 = quantidadePelaEtiqueta(mortadela, 12.34, [], DIA);
    expect(q1).toBe(0.309273);
    expect(precoItem(mortadela, q1, [], DIA).total).toBe(12.34);
    const q2 = quantidadePelaEtiqueta(queijo, 44.44, [atacado], DIA);
    expect(q2).toBe(1.234444);
    expect(precoItem(queijo, q2, [atacado], DIA).total).toBe(44.44);
  });
});

describe('WhatsApp', () => {
  it('monta o número com 55', () => {
    expect(linkWhatsApp('(84) 99999-0000', 'oi')).toBe('https://wa.me/5584999990000?text=oi');
    expect(linkWhatsApp('+55 84 99999-0000', 'oi')).toBe('https://wa.me/5584999990000?text=oi');
    expect(linkWhatsApp('084 3222-1111', 'a b')).toBe('https://wa.me/558432221111?text=a%20b');
    expect(linkWhatsApp(null, 'oi')).toBe('https://wa.me/?text=oi');
    expect(linkWhatsApp('9999-0000', 'oi')).toBe('https://wa.me/?text=oi');
  });
});
