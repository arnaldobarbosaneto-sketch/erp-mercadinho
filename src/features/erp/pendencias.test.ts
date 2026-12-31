import { describe, expect, it } from 'vitest';
import type { ContaPlataforma, Interessado } from './api';
import { pendencias } from './pendencias';

const agora = Date.parse('2026-12-30T15:00:00Z');
const conta = (dono_id: string, c: Partial<ContaPlataforma>) =>
  ({ dono_id, lojas: [dono_id], status: 'ativa', situacao: 'ok', criada_em: '2026-10-01T12:00:00Z', ultima_venda: '2026-12-30T12:00:00Z', vence_em: '2027-01-10', ...c }) as ContaPlataforma;

describe('pendências do painel do sistema', () => {
  it('loja em dia e vendendo não aparece', () => {
    expect(pendencias({ contas: [conta('Ana', {}), conta('Fechada', { status: 'cancelada', situacao: 'bloqueada', ultima_venda: null })] }, agora)).toEqual([]);
  });
  it('separa atraso, quem ainda não pagou, loja parada e quem nunca vendeu', () => {
    const t = pendencias(
      {
        contas: [
          conta('A', { situacao: 'atrasada' }),
          conta('B', { status: 'teste', situacao: 'avisar' }),
          conta('C', { ultima_venda: '2026-12-20T12:00:00Z' }),
          conta('D', { ultima_venda: null, criada_em: '2026-12-25T12:00:00Z' }),
          conta('E', { status: 'cortesia', situacao: 'bloqueada' }), // cortesia não é cobrada
          conta('F', { ultima_venda: null, criada_em: '2026-12-30T12:00:00Z' }), // criou hoje: ainda não cobra
        ],
      },
      agora,
    ).map((p) => p.titulo);
    expect(t).toEqual(['A: mensalidade atrasada', 'B: vence logo e ainda não pagou', 'C: parou de vender', 'D: ainda não vendeu']);
  });
  it('contato do site vem antes e mostra a espera', () => {
    const i = { nome: 'Zé', loja: 'Padaria', cidade: 'Natal', criado_em: '2026-12-23T12:00:00Z', atendido: false } as Interessado;
    expect(pendencias({ contas: [], interessados: [i, { ...i, atendido: true }], erros: 2 }, agora)).toEqual([
      { titulo: 'Zé quer conhecer o sistema', detalhe: 'Padaria, Natal, espera há 7 dias', aba: 'contatos' },
      { titulo: '2 erros abertos nas lojas', detalhe: 'Veja o que aconteceu e marque como resolvido', aba: 'pedidos' },
    ]);
  });
});
