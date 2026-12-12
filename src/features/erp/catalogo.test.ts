import { describe, expect, it } from 'vitest';
import { lerCatalogo, montarNome, nomeDoItem, procurarNoCatalogo } from './catalogo';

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

describe('catálogo brasileiro', () => {
  const itens = lerCatalogo('7891000100103\tLeite em Pó Ninho\tNestlé\t400 g\n7896004000015\tArroz Tipo 1\tTio João\t1 kg\n7896004000022\tArroz Integral\tTio João\t1 kg\n\n');
  it('lê o arquivo do GitHub Actions', () => {
    expect(itens).toHaveLength(3);
    expect(nomeDoItem(itens[0])).toBe('Leite em Pó Ninho Nestlé 400 g');
  });
  it('procura pelo código exato ou por todas as palavras, sem acento', () => {
    expect(procurarNoCatalogo(itens, '7896004000015').map((i) => i.nome)).toEqual(['Arroz Tipo 1']);
    expect(procurarNoCatalogo(itens, 'arroz joao').map((i) => i.nome)).toEqual(['Arroz Tipo 1', 'Arroz Integral']);
    const mistura = lerCatalogo('00003131\tMacarrão de Arroz\tX\t\n0602883177482\tArroz Branco Orgânico\tY\t\n7896006711117\tArroz Branco Camil\tCamil\t1 kg\n');
    expect(procurarNoCatalogo(mistura, 'arroz').map((i) => i.codigo)).toEqual(['7896006711117', '0602883177482', '00003131']);
    expect(procurarNoCatalogo(itens, 'leite po').map((i) => i.codigo)).toEqual(['7891000100103']);
    expect(procurarNoCatalogo(itens, 'arroz', 1)).toHaveLength(1);
    expect(procurarNoCatalogo(itens, 'a')).toEqual([]);
  });
});
