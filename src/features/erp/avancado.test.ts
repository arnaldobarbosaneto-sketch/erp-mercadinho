import { describe, expect, it } from 'vitest';
import { celula, cenario, comAtraso, horas, mudarMes, preencher, vcard } from './avancado';

const sp = (s: string) => s.replace(/ /g, ' ');
describe('telas avançadas', () => {
  it('formata as células das análises', () => {
    expect(sp(celula(12.5, 'dinheiro'))).toBe('R$ 12,50');
    expect(celula(7.5, 'pct')).toBe('7,5%');
    expect(celula('2026-12-01', 'data')).toBe('01/12/2026');
    expect(celula(null, 'dinheiro')).toBe('—');
    expect(celula(3, 'auto', { _f: 'int' })).toBe('3');
  });
  it('preenche os modelos de mensagem', () => {
    expect(sp(preencher('Oi {nome}, deve {valor} no {loja}. {nada}', { nome: 'Maria José Silva', valor: 10, loja: 'Mercadinho' }))).toBe(
      'Oi Maria, deve R$ 10,00 no Mercadinho. {nada}',
    );
  });
  it('gera contatos e horas', () => {
    expect(vcard([{ nome: 'Zé; do bar', telefone: '(84) 99999-0000' }, { nome: 'Sem', telefone: null }])).toBe(
      'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Zé\\; do bar\r\nN:Zé\\; do bar;;;;\r\nTEL;TYPE=CELL:+5584999990000\r\nEND:VCARD',
    );
    expect(horas(500)).toBe('8h20');
    expect(horas(-35)).toBe('−0h35');
    expect(mudarMes('2026-12-01', 1)).toBe('2027-01-01');
    expect(mudarMes('2026-01-01', -1)).toBe('2025-12-01');
  });
  it('calcula multa e juros como o banco', () => {
    expect(comAtraso(90, 10, 2, 1)).toBe(90 + 1.8 + 0.3);
    expect(comAtraso(90, 0, 2, 1)).toBe(90);
  });
  it('simula cenários', () => {
    const c = cenario({ receita: 1000, cmv: 600, despesas: 200 }, 10, 0);
    expect(c.lucro).toBeCloseTo(1100 - 660 - 200);
    expect(c.diferenca).toBeCloseTo(40);
    expect(cenario({ receita: 1000, cmv: 600, despesas: 200 }, 0, 10).diferenca).toBeCloseTo(-60);
  });
});

import { exemplosPlanilha, lerPlanilha, type Tipo } from './planilha';
describe('importação ampliada', () => {
  it('cada planilha modelo é lida sem erro', () => {
    for (const tipo of Object.keys(exemplosPlanilha) as Tipo[]) {
      const r = lerPlanilha(exemplosPlanilha[tipo], tipo);
      expect(r.erros, tipo).toEqual([]);
      expect(r.linhas.length, tipo).toBeGreaterThan(0);
    }
  });
  it('reconhece colunas de relatório do sistema antigo e cobra as obrigatórias', () => {
    const r = lerPlanilha('Descrição do Produto\tCód. de Barras\tPr. Venda\tPr. Custo\tEstoque Atual\nCafé 500g\t789\t18,90\t12,10\t5', 'produtos');
    expect(r.erros).toEqual([]);
    expect(r.linhas[0]).toMatchObject({ nome: 'Café 500g', codigo_barras: '789', preco_venda: 18.9, preco_custo: 12.1, estoque: 5 });
    expect(lerPlanilha('produto\tqtd\nCafé\t3', 'estoque').erros).toEqual([]);
    expect(lerPlanilha('qtd\n3', 'estoque').erros[0]).toContain('código de barras ou nome');
    expect(lerPlanilha('Data\tValor Total\n01/11/2026\t1.523,40', 'vendas_antigas').linhas[0]).toMatchObject({ dia: '01/11/2026', total: 1523.4 });
  });
  it('NCM e CEST ficam como texto (o banco completa o zero que o Excel tira)', () => {
    const r = lerPlanilha('Código\tNCM\tCEST\tICMS\n789\t4069090\t1702600\t500', 'fiscais');
    expect(r.erros).toEqual([]);
    expect(r.linhas[0]).toEqual({ linha: 2, codigo_barras: '789', ncm: '4069090', cest: '1702600', csosn: '500' });
    expect(lerPlanilha('codigo\tnome\n789\tArroz', 'fiscais').erros[0]).toContain('ncm');
    expect(lerPlanilha('nome\tpreco\tncm\nArroz\t6,49\t1006.30.21', 'produtos').linhas[0]).toMatchObject({ ncm: '1006.30.21' });
  });
});

import { chaveBytes } from './avancado';
describe('notificações', () => {
  it('converte a chave pública do push', () => {
    const bytes = Uint8Array.from({ length: 65 }, (_, i) => (i * 37) % 256);
    const b64url = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect([...chaveBytes(b64url)]).toEqual([...bytes]);
  });
});
