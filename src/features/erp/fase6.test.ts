import { describe, expect, it } from 'vitest';
import { dv11Banco, lerBoleto } from './boleto';
import { lerOfx } from './ofx';

// monta um boleto bancário válido: banco 237, fator 1000 (22/02/2025), R$ 1.234,56
const semDv = '2379' + '1000' + '0000123456' + '1234567890123456789012345';
const barras = semDv.slice(0, 4) + dv11Banco(semDv) + semDv.slice(4);
const dv10 = (s: string) => {
  let t = 0;
  [...s].reverse().forEach((d, i) => {
    const n = Number(d) * (i % 2 === 0 ? 2 : 1);
    t += n > 9 ? n - 9 : n;
  });
  return String((10 - (t % 10)) % 10);
};
const livre = barras.slice(19);
const c1 = barras.slice(0, 4) + livre.slice(0, 5);
const c2 = livre.slice(5, 15);
const c3 = livre.slice(15, 25);
const linha = c1 + dv10(c1) + c2 + dv10(c2) + c3 + dv10(c3) + barras[4] + barras.slice(5, 19);

describe('boleto', () => {
  it('lê o código de barras', () => expect(lerBoleto(barras)).toMatchObject({ valor: 1234.56, vencimento: '2025-02-22', tipo: 'banco' }));
  it('lê a linha digitável com pontos e espaços', () => {
    const formatada = `${linha.slice(0, 5)}.${linha.slice(5, 10)} ${linha.slice(10, 15)}.${linha.slice(15, 21)} ${linha.slice(21, 32)} ${linha[32]} ${linha.slice(33)}`;
    expect(lerBoleto(formatada)).toMatchObject({ valor: 1234.56, vencimento: '2025-02-22', codigo: barras });
  });
  it('fator depois da virada', () => {
    const s = '2379' + '1658' + '0000005000' + '1234567890123456789012345';
    expect(lerBoleto(s.slice(0, 4) + dv11Banco(s) + s.slice(4))).toMatchObject({ valor: 50, vencimento: '2026-12-12' });
  });
  it('recusa número digitado errado', () => {
    expect(() => lerBoleto(linha.slice(0, 3) + ((Number(linha[3]) + 1) % 10) + linha.slice(4))).toThrow('errado');
    expect(() => lerBoleto('123')).toThrow('47 ou 48');
  });
  it('lê conta de luz (48 dígitos)', () => {
    const barras48 = '8362' + '00000000123' + '00480001234567890123456789012';
    const b = barras48.slice(0, 11) + '0' + barras48.slice(11, 22) + '0' + barras48.slice(22, 33) + '0' + barras48.slice(33) + '0';
    expect(lerBoleto(b)).toMatchObject({ valor: 1.23, tipo: 'convenio', vencimento: null });
  });
});

describe('OFX', () => {
  const sgml = `OFXHEADER:100\nDATA:OFXSGML\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261210120000[-3:BRT]<TRNAMT>-150.75<FITID>abc1<MEMO>PIX ENVIADO ATACADAO
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261211<TRNAMT>320,40<NAME>REDE<MEMO>VENDAS DEBITO</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  it('lê SGML com e sem fechamento', () => {
    expect(lerOfx(sgml)).toEqual([
      { fitid: 'abc1', data: '2026-12-10', valor: -150.75, descricao: 'PIX ENVIADO ATACADAO' },
      { fitid: '2026-12-11|320.4|REDE · VENDAS DEBITO', data: '2026-12-11', valor: 320.4, descricao: 'REDE · VENDAS DEBITO' },
    ]);
  });
  it('recusa arquivo sem lançamentos', () => expect(() => lerOfx('<html/>')).toThrow('.ofx'));
});

import { crc32, csv, zip } from './arquivos';
describe('arquivos', () => {
  it('csv para o Excel brasileiro', () => {
    expect(csv([{ nome: 'Arroz; tipo 1', preco: 6.49, obs: null }])).toBe('﻿nome;preco;obs\r\n"Arroz; tipo 1";6,49;');
  });
  it('crc32 padrão', () => expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926));
  it('zip com dois arquivos', async () => {
    const b = new Uint8Array(await zip([{ nome: 'a.csv', conteudo: 'oi' }, { nome: 'ç.txt', conteudo: 'olá' }]).arrayBuffer());
    expect(b.length).toBe(2 * 30 + 5 + 2 + 6 + 4 + 2 * 46 + 5 + 6 + 22);
    expect([...b.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
  });
});

import { entradasPorForma } from './model';
describe('caixa', () => {
  it('soma vendas na hora e fiado recebido por forma; venda no fiado e troca não entram', () => {
    expect(
      entradasPorForma({ por_forma: { dinheiro: 41, pix: 121.33, fiado: 20, troca: 5 }, fiado_por_forma: { dinheiro: 7, pix: 1, credito: 30.1 } }),
    ).toEqual({ dinheiro: 48, pix: 122.33, credito: 30.1 });
    expect(entradasPorForma({ por_forma: { dinheiro: 10 } })).toEqual({ dinheiro: 10 });
  });
});

import { comTabela, totalCarrinho } from './promocao';
describe('preço de atacado', () => {
  const arroz = { id: 'a', preco_venda: 6.49, unidade: 'UN' } as const;
  const sabao = { id: 's', preco_venda: 2.35, unidade: 'UN' } as const;
  const tabela = { desconto: 10, precos: new Map([['a', 5.5]]) };
  it('preço próprio, desconto geral e sem tabela', () => {
    expect(comTabela(arroz, tabela).preco_venda).toBe(5.5);
    expect(comTabela(sabao, tabela).preco_venda).toBe(2.12); // 2,115 arredonda para cima, como o banco
    expect(comTabela(sabao, null)).toBe(sabao);
  });
  it('promoção mais barata ainda ganha', () => {
    const promo = { id: 'p', produto_id: 'a', tipo: 'preco', preco: 4.99, a_partir_de: 1, leve: null, pague: null, inicio: '2000-01-01', fim: null, ativo: true };
    expect(totalCarrinho([{ produto: comTabela(arroz, tabela), quantidade: 2 }] as never, [promo] as never)).toBe(9.98);
  });
});

import { ehErroDeRede } from './fila';
describe('fila sem internet', () => {
  it('reconhece falha de rede e não confunde com erro do banco', () => {
    expect(ehErroDeRede('TypeError: Failed to fetch')).toBe(true);
    expect(ehErroDeRede('Load failed')).toBe(true);
    expect(ehErroDeRede('NetworkError when attempting to fetch resource.')).toBe(true);
    expect(ehErroDeRede('Limite de fiado excedido: deve R$ 10, limite R$ 5')).toBe(false);
    expect(ehErroDeRede('Abra o caixa antes de vender')).toBe(false);
  });
});

import { resumoAuditoria as resumo } from './auditoria';
describe('histórico da equipe', () => {
  it('escreve o detalhe para gente', () => {
    const resumoAuditoria = (d: Record<string, unknown>) => resumo(d).replace(/\u00a0/g, ' ');
    expect(resumoAuditoria({ esperado: 100, contado: 95, diferenca: -5 })).toBe('esperado R$ 100,00, contado R$ 95,00 (falta R$ 5,00)');
    expect(resumoAuditoria({ produto: 'Arroz', de: 5, para: 6.5 })).toBe('Arroz · R$ 5,00 → R$ 6,50');
    expect(resumoAuditoria({ venda_id: 'x', desconto: 2, subtotal: 20 })).toBe('R$ 2,00 de R$ 20,00');
    expect(resumoAuditoria({ cliente: 'Zé', deve: 40, compra: 20, limite: 50 })).toBe('Zé · devia R$ 40,00 + R$ 20,00, limite R$ 50,00');
  });
});
