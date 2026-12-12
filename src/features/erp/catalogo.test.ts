import { describe, expect, it } from 'vitest';
import { montarNome } from './catalogo';

describe('nome vindo do catálogo', () => {
  it('junta nome, marca e tamanho sem repetir', () => {
    expect(montarNome({ product_name_pt: 'Café Torrado e Moído', brands: 'Santa Clara,Grupo 3corações', quantity: '250 g' })).toBe(
      'Café Torrado e Moído Santa Clara 250 g',
    );
    expect(montarNome({ product_name: 'Leite Integral Piracanjuba 1L', brands: 'Piracanjuba', quantity: '1L' })).toBe('Leite Integral Piracanjuba 1L');
  });
  it('prefere o nome em português e ignora produto sem nome', () => {
    expect(montarNome({ product_name_pt: 'Biscoito', product_name: 'Cookie' })).toBe('Biscoito');
    expect(montarNome({ brands: 'X' })).toBeNull();
    expect(montarNome(undefined)).toBeNull();
  });
});
