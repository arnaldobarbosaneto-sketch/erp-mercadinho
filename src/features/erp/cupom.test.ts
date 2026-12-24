import { describe, expect, it } from 'vitest';
import { textoComprovante } from './whatsapp';
import { textoSuporte } from './ajuda';

const venda = { criado_em: '2026-12-24T10:00:00-03:00', subtotal: 10, desconto: 0, total: 10, troco: 0, lojas: { nome: 'Mercadinho Santa Luzia' } };
const itens = [{ descricao: 'Arroz 1kg', quantidade: 2, preco_unitario: 5, total: 10 }];

describe('cupom pelo WhatsApp', () => {
  it('sem nota avisa que não é documento fiscal', () => {
    expect(textoComprovante(venda, itens, [{ forma: 'pix', valor: 10 }])).toContain('Não é documento fiscal.');
  });
  it('com nota leva o número e o link de consulta do QR Code', () => {
    const t = textoComprovante(venda, itens, [{ forma: 'pix', valor: 10 }], { numero: 3, url: 'http://nfce.set.rn.gov.br/consultarNFCe.aspx?p=X' });
    expect(t).toContain('Nota fiscal (NFC-e) nº 3\nConsulte: http://nfce.set.rn.gov.br/consultarNFCe.aspx?p=X');
    expect(t).not.toContain('Não é documento fiscal');
  });
});

describe('mensagem para o suporte', () => {
  it('já diz a loja, a tela e o plano', () => {
    expect(textoSuporte('Loja Centro', 'Vender', 'PDV')).toMatch(/Loja: Loja Centro\nTela: Vender\nPlano: PDV/);
  });
});
