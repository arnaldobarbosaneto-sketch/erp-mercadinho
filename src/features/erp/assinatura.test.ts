import { describe, expect, it } from 'vitest';
import { resumoPlataforma, situacaoHoje } from './assinatura';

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
      { status: 'ativa', situacao: 'ok', preco: 79.9 },
      { status: 'ativa', situacao: 'atrasada', preco: 149.9 },
      { status: 'ativa', situacao: 'bloqueada', preco: 79.9 },
      { status: 'teste', situacao: 'avisar', preco: 79.9 },
      { status: 'cortesia', situacao: 'ok', preco: null },
    ]);
    expect(r).toEqual({ contas: 5, pagantes: 2, teste: 1, atrasadas: 2, mensal: 229.8 });
  });
});
