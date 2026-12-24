import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chaveEmGrupos, cpfValido, emitenteDaLoja, itemDaNota, lerNFCe, notasParaContador, semNcm, xmlsDasInutilizacoes } from './fiscal';
import type { Loja } from './model';

// XML gerado pelo emissor do programa do Windows (desktop/nfce), autorizado em homologação
const xml = readFileSync(new URL('./__fixtures__/nfce.xml', import.meta.url), 'utf8');

describe('NFC-e', () => {
  it('lê o XML para o DANFE', () => {
    const n = lerNFCe(xml);
    expect(n.chave).toMatch(/^24261212345678000195650010000000421\d{9}$/);
    expect(n.numero).toBe(42);
    expect(n.homologacao).toBe(true);
    expect(n.contingencia).toBe(false);
    expect(n.emitente.razao).toBe('Mercadinho Santa Luzia & Cia LTDA');
    expect(n.emitente.endereco).toBe('Rua das Flores, 10 - Centro, Natal/RN');
    // em homologação o 1º item sai com o texto obrigatório da SEFAZ
    expect(n.itens.map((i) => i.nome)).toEqual(['NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL', 'Queijo coalho']);
    expect(n.itens[1]).toMatchObject({ quantidade: 0.4567, unidade: 'KG', total: 18.27 });
    expect([n.subtotal, n.desconto, n.total, n.troco]).toEqual([31.25, 1.25, 30, 10]);
    expect(n.pagamentos).toEqual([
      { forma: 'Pix', valor: 10 },
      { forma: 'Dinheiro', valor: 30 },
    ]);
    expect(n.cpf).toBe('12345678909');
    expect(n.protocolo).toBe('324260000012345');
    expect(n.qrCode).toBe(`http://hom.nfce.set.rn.gov.br/consultarNFCe.aspx?p=${n.chave}|3|2`);
    expect(chaveEmGrupos(n.chave).split(' ')).toHaveLength(11);
  });

  it('lê o total aproximado de tributos (Lei 12.741) quando a nota tem', () => {
    expect(lerNFCe(xml).tributos).toBe(0);
    const comTrib = xml.replace(/(<vNF>[\d.]+<\/vNF>)/, '$1<vTotTrib>9.87</vTotTrib>');
    expect(lerNFCe(comTrib).tributos).toBe(9.87);
  });

  it('CPF, NCM e dados da loja', () => {
    expect(cpfValido('123.456.789-09')).toBe(true);
    expect(cpfValido('123.456.789-00')).toBe(false);
    expect(cpfValido('111.111.111-11')).toBe(false);
    expect(semNcm([{ nome: 'Pão', ncm: null }, { nome: 'Arroz', ncm: '10063021' }, { nome: 'Gelo', ncm: '2201' }])).toEqual(['Pão', 'Gelo']);
    const loja = { nome: 'Santa Luzia', cnpj: '12.345.678/0001-95', ie: '20.000.000-1', razao_social: 'Mercadinho', logradouro: 'Rua A', numero_endereco: '1', bairro: 'Centro', municipio: 'Natal', cod_municipio: '2408102', uf: 'RN', cep: '59.000-000', fone: null, crt: 1 } as unknown as Loja;
    const { emitente, falta } = emitenteDaLoja(loja);
    expect(falta).toEqual([]);
    expect(emitente).toMatchObject({ cnpj: '12345678000195', ie: '200000001', endereco: { cep: '59000000', codMunicipio: '2408102' } });
    expect(emitenteDaLoja({ ...loja, cnpj: null, cod_municipio: '24' }).falta).toEqual(['CNPJ', 'código IBGE da cidade']);
    const p = { id: 'abcdef12-0000', nome: 'Queijo', codigo_barras: null, unidade: 'KG', ncm: '04069090', cest: null, cfop: '5405', csosn: '500', origem: 0 };
    expect(itemDaNota(p, 0.5, 20)).toMatchObject({ produto_id: 'abcdef12-0000', codigo: 'abcdef12', unidade: 'KG', cfop: '5405', csosn: '500', quantidade: 0.5, total: 20 });
  });
});

describe('notasParaContador', () => {
  it('leva só as notas de produção que a SEFAZ respondeu', () => {
    const r = notasParaContador([
      { chave: 'A', ambiente: 1, status: 'autorizada', xml: '<a/>', dono_id: 'd' },
      { chave: 'B', ambiente: 2, status: 'autorizada', xml: '<b/>' }, // teste
      { chave: 'C', ambiente: 1, status: 'cancelada', xml: '<c/>', evento_xml: '<ev/>' },
      { chave: 'F', ambiente: 1, status: 'cancelada', xml: '<f/>' }, // cancelada antes da 022: evento só no Windows
      { chave: 'D', ambiente: 1, status: 'contingencia', xml: '<d/>' },
      { chave: 'E', ambiente: 1, status: 'rejeitada', xml: '<e/>' },
    ]);
    expect(r.arquivos.map((a) => a.nome)).toEqual(['notas/A-nfce.xml', 'notas/C-nfce.xml', 'notas/C-cancelamento.xml', 'notas/F-nfce.xml']);
    expect(r.resumo.map((n) => n.chave)).toEqual(['A', 'C', 'F']);
    expect(r.resumo[1]).toEqual({ chave: 'C', ambiente: 1, status: 'cancelada' }); // sem XML nem dono no resumo
    expect([r.cancelamentosSemXml, r.esperando]).toEqual([1, 1]);
  });
  it('inutilização com XML vira arquivo', () => {
    expect(xmlsDasInutilizacoes([{ serie: 2, inicio: 1, fim: 1, xml: '<i/>' }, { serie: 2, inicio: 5, fim: 6, xml: null }])).toEqual([
      { nome: 'inutilizacoes/serie2_1-1.xml', conteudo: '<i/>' },
    ]);
  });
});
