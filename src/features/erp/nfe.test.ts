import { describe, expect, it } from 'vitest';
import { lerNFe } from './nfe';

const xml = `<?xml version="1.0"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe123" versao="4.00">
<ide><nNF>4521</nNF><dhEmi>2026-12-10T09:30:00-03:00</dhEmi></ide>
<emit><CNPJ>12345678000190</CNPJ><xNome>ATACADAO NATAL LTDA</xNome><xFant>Atacadão Natal</xFant></emit>
<det nItem="1"><prod><cProd>A1</cProd><cEAN>7896006711117</cEAN><xProd>ARROZ CAMIL 1KG</xProd><NCM>10063021</NCM><CEST>1709500</CEST><uCom>FD</uCom><qCom>2.0000</qCom><vUnCom>45.00</vUnCom><vProd>90.00</vProd></prod></det>
<det nItem="2"><prod><cProd>B7</cProd><cEAN>SEM GTIN</cEAN><xProd>QUEIJO COALHO &amp; CIA</xProd><uCom>KG</uCom><qCom>5.500</qCom><vProd>166.50</vProd></prod></det>
<total><ICMSTot><vNF>256.50</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`;

describe('XML da NF-e', () => {
  it('lê fornecedor, número, data e itens', () => {
    expect(lerNFe(xml)).toEqual({
      cnpj: '12345678000190',
      fornecedor: 'Atacadão Natal',
      numero: '4521',
      data: '2026-12-10',
      total: 256.5,
      itens: [
        { codigo: '7896006711117', descricao: 'ARROZ CAMIL 1KG', quantidade: 2, unidade: 'FD', custo: 45, ncm: '10063021', cest: '1709500' },
        { codigo: 'B7', descricao: 'QUEIJO COALHO & CIA', quantidade: 5.5, unidade: 'KG', custo: 30.27, ncm: '', cest: '' },
      ],
    });
  });
  it('recusa o que não é nota', () => expect(() => lerNFe('<html></html>')).toThrow('não é o XML'));
});
