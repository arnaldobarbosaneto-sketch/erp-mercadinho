import { describe, expect, it } from 'vitest';
import { pixCopiaECola } from './pix';
import { lerPlanilha } from './planilha';

describe('Pix copia e cola', () => {
  it('bate com o exemplo do manual do Banco Central', () => {
    expect(pixCopiaECola({ chave: '123e4567-e12b-12d1-a456-426655440000', nome: 'Fulano de Tal', cidade: 'BRASILIA' })).toBe(
      '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D',
    );
  });
  it('põe o valor e tira acento do nome e da cidade', () => {
    const p = pixCopiaECola({ chave: 'loja@exemplo.com', nome: 'Mercadinho São José', cidade: 'Natal', valor: 12.5 });
    expect(p).toContain('540512.50');
    expect(p).toContain('5919Mercadinho Sao Jose');
    expect(p).toContain('6005Natal');
    expect(p).toMatch(/6304[0-9A-F]{4}$/);
  });
});

describe('planilha', () => {
  it('lê células coladas do Excel', () => {
    const r = lerPlanilha('Produto\tCódigo de barras\tPreço\tEstoque\nArroz 1kg\t7891\t6,49\t24\nQueijo\t\t39,90\t2,5\n', 'produtos');
    expect(r.erros).toEqual([]);
    expect(r.linhas).toEqual([
      { linha: 2, nome: 'Arroz 1kg', codigo_barras: '7891', preco_venda: 6.49, estoque: 24 },
      { linha: 3, nome: 'Queijo', preco_venda: 39.9, estoque: 2.5 },
    ]);
  });
  it('lê CSV com ponto e vírgula e aspas', () => {
    const r = lerPlanilha('nome;telefone;deve\n"Silva; José";84 9999-0000;"1.234,50"\n', 'clientes');
    expect(r.linhas).toEqual([{ linha: 2, nome: 'Silva; José', telefone: '84 9999-0000', saldo: 1234.5 }]);
  });
  it('avisa coluna que falta e número estranho', () => {
    const r = lerPlanilha('produto,valor\nArroz,abc\n', 'produtos');
    expect(r.erros).toEqual(['Linha 2: "abc" não é um número']);
    expect(lerPlanilha('codigo\n123', 'produtos').erros).toContain('Falta a coluna "nome" na primeira linha.');
  });
});
