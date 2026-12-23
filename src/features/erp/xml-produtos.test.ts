import { describe, expect, it } from 'vitest';
import { produtosDosXmls } from './xml-produtos';
import { lerPlanilha } from './planilha';

// notas no formato real (como a do sistema antigo da loja), com dados inventados
const det = (n: number, p: string, imposto = '<ICMSSN500><orig>0</orig><CSOSN>500</CSOSN></ICMSSN500>') =>
  `<det nItem="${n}"><prod>${p}</prod><imposto><ICMS>${imposto}</ICMS></imposto></det>`;
const nota = (mod: string, cnpj: string, quando: string, dets: string, tpAmb = '1') =>
  `<nfeProc><NFe><infNFe versao="4.00" Id="NFe1"><ide><mod>${mod}</mod><dhEmi>${quando}</dhEmi><tpAmb>${tpAmb}</tpAmb></ide><emit><CNPJ>${cnpj}</CNPJ></emit>${dets}<total/></infNFe></NFe></nfeProc>`;
const prod = (cEAN: string, nome: string, un: string, v: string, extra = '') =>
  `<cProd>1</cProd><cEAN>${cEAN}</cEAN><xProd>${nome}</xProd><NCM>22021000</NCM><CEST>1701000</CEST><CFOP>5405</CFOP><uCom>${un}</uCom><vUnCom>${v}</vUnCom>${extra}`;
const LOJA = '10220359000128';

describe('produtos a partir dos XMLs das notas', () => {
  it('junta vendas (preço mais recente) e compras (custo por unidade) e vira planilha de produtos', () => {
    const r = produtosDosXmls(
      [
        nota('65', LOJA, '2026-12-01T08:00:00-03:00', det(1, prod('7891991002561', 'GUARANA ANTARTICA 1LT', 'UN', '4.5000000000'))),
        nota('65', LOJA, '2026-12-19T07:18:31-03:00', det(1, prod('7891991002561', 'GUARANA ANTARTICA 1LT', 'UN', '4.7500000000')) + det(2, prod('SEM GTIN', 'QUEIJO COALHO KG', 'KG', '39.9000000000', ''), '<ICMSSN102><orig>0</orig><CSOSN>101</CSOSN></ICMSSN102>')),
        // compra do fornecedor: a unidade dá o custo; a caixa (outro código, CX) fica de fora
        nota('55', '11222333000181', '2026-12-10T09:00:00-03:00', det(1, prod('7891991002561', 'GUARANA ANTARCTICA 1L', 'UN', '3.1000', '<uTrib>UN</uTrib><vUnTrib>3.1000</vUnTrib>')) + det(2, prod('17891991002568', 'GUARANA CX 12', 'CX', '37.20', '<uTrib>CX</uTrib><vUnTrib>37.20</vUnTrib>'))),
        nota('65', LOJA, '2026-12-20T10:00:00-03:00', det(1, prod('7896006716112', 'NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO', 'UN', '9')), '2'),
        '<procEventoNFe><evento/></procEventoNFe>',
      ],
      LOJA,
    );
    expect([r.produtos, r.comCusto, r.notas, r.ignoradas]).toEqual([2, 1, 3, 2]);
    const l = lerPlanilha(r.texto, 'produtos');
    expect(l.erros).toEqual([]);
    expect(l.linhas).toEqual([
      expect.objectContaining({ nome: 'GUARANA ANTARTICA 1LT', codigo_barras: '7891991002561', unidade: 'UN', preco_venda: 4.75, preco_custo: 3.1, ncm: '22021000', cest: '1701000', csosn: '500' }),
      // sem código de barras entra pelo nome; CSOSN 101 não é aceito no cadastro e fica em branco
      expect.objectContaining({ nome: 'QUEIJO COALHO KG', unidade: 'KG', preco_venda: 39.9 }),
    ]);
    expect(l.linhas[1].codigo_barras ?? '').toBe('');
    expect(l.linhas[1].csosn ?? '').toBe('');
  });
});
