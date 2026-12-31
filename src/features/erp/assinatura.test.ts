import { describe, expect, it } from 'vitest';
import { resumoPlataforma, situacaoHoje, textoMensalidade } from './assinatura';

describe('assinatura', () => {
  const a = { status: 'ativa' as const, aviso_em: '2027-01-05', vence_em: '2027-01-10', bloqueio_em: '2027-01-20' };
  it('situação muda com a data de hoje, mesmo com a resposta guardada', () => {
    expect(situacaoHoje(a, '2027-01-04')).toBe('ok');
    expect(situacaoHoje(a, '2027-01-05')).toBe('avisar');
    expect(situacaoHoje(a, '2027-01-10')).toBe('avisar');
    expect(situacaoHoje(a, '2027-01-11')).toBe('atrasada');
    expect(situacaoHoje(a, '2027-01-20')).toBe('atrasada');
    expect(situacaoHoje(a, '2027-01-21')).toBe('bloqueada');
    expect(situacaoHoje({ ...a, status: 'cortesia' }, '2030-01-01')).toBe('ok');
    expect(situacaoHoje({ ...a, status: 'cancelada' }, '2027-01-01')).toBe('bloqueada');
  });
  it('resumo do painel conta pagantes e mensalidade de quem não está travado', () => {
    const r = resumoPlataforma([
      { status: 'ativa', situacao: 'ok', preco: 79.9, ultima_venda: '2026-12-29T12:00:00Z' },
      { status: 'ativa', situacao: 'atrasada', preco: 149.9, ultima_venda: '2026-12-01T12:00:00Z' },
      { status: 'ativa', situacao: 'bloqueada', preco: 79.9, ultima_venda: null },
      { status: 'teste', situacao: 'avisar', preco: 79.9, ultima_venda: null },
      { status: 'cortesia', situacao: 'ok', preco: null, ultima_venda: null },
    ], Date.parse('2026-12-30T12:00:00Z'));
    expect(r).toEqual({ contas: 5, vendendo: 1, pagantes: 2, teste: 1, atrasadas: 2, mensal: 229.8 });
  });
});

describe('mensagem de cobrança da mensalidade', () => {
  const c = { nome: 'Zé Silva', lojas: ['Pão Quente'], status: 'ativa', situacao: 'atrasada', vence_em: '2027-01-05', mensal: 35, preco: 35 } as const;
  it('muda conforme a situação e some quando não há o que cobrar', () => {
    const t = (x: object) => textoMensalidade({ ...c, ...x } as unknown as Parameters<typeof textoMensalidade>[0]);
    expect(t({})).toMatch(/^Olá, Zé! .*Pão Quente \(R\$\s35,00\) venceu em 05\/01\/2027/);
    expect(t({ situacao: 'avisar' })).toContain('vence em 05/01/2027');
    expect(t({ status: 'teste', situacao: 'bloqueada' })).toContain('primeiro pagamento');
    expect(t({ situacao: 'ok' })).toBeNull();
    expect(t({ status: 'cortesia' })).toBeNull();
  });
});
