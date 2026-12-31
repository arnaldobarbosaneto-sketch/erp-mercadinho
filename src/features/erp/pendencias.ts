import type { Chamado, ContaPlataforma, Interessado } from './api';
import { plataformaChamados, plataformaErros, plataformaInteressados } from './api';
import { dataBR } from './format';
import { semCodigo, sessaoRemota } from './remoto';

export const ABAS = ['inicio', 'pedidos', 'lojas', 'contatos', 'config'] as const;
export type Aba = (typeof ABAS)[number];

// retry false: antes da migração de cada uma, a seção só não aparece
export const chamadosQuery = { queryKey: ['erp', 'plataforma', 'chamados'], queryFn: plataformaChamados, retry: false, refetchInterval: 20_000 } as const;
export const errosQuery = { queryKey: ['erp', 'plataforma', 'erros'], queryFn: plataformaErros, retry: false, refetchInterval: 5 * 60_000 } as const;
export const interessadosQuery = { queryKey: ['erp', 'plataforma', 'interessados'], queryFn: plataformaInteressados, retry: false, refetchInterval: 5 * 60_000 } as const;

export type Pendencia = { titulo: string; detalhe: string; aba?: Aba; dono?: string; tela?: { sessao: string; loja: string } };

/** O que espera uma atitude de quem administra o sistema, do mais urgente para o menos. */
export function pendencias(
  { contas, chamados = [], interessados = [], erros = 0 }: { contas: ContaPlataforma[]; chamados?: Chamado[]; interessados?: Interessado[]; erros?: number },
  agora = Date.now(),
): Pendencia[] {
  const dias = (quando: string) => Math.floor((agora - Date.parse(quando)) / 86_400_000);
  const nome = (c: ContaPlataforma) => c.lojas?.[0] ?? c.nome ?? c.email ?? 'Conta sem loja';
  const lista: Pendencia[] = [
    ...chamados
      .filter((c) => c.status === 'aberto')
      .map((c) => {
        const sessao = sessaoRemota(c.mensagens, agora);
        const loja = c.loja ?? c.quem;
        if (sessao) return { titulo: `${loja} pediu acesso remoto`, detalhe: 'Toque para entrar', aba: 'pedidos' as const, tela: { sessao, loja } };
        return { titulo: `${loja} pediu ajuda`, detalhe: semCodigo(c.mensagens.at(-1)?.texto ?? ''), aba: 'pedidos' as const };
      })
      .sort((a, b) => Number('tela' in b) - Number('tela' in a)),
    ...interessados.filter((i) => !i.atendido).map((i) => ({ titulo: `${i.nome} quer conhecer o sistema`, detalhe: `${[i.loja, i.cidade].filter(Boolean).join(', ') || 'Pedido pelo site'}, ${espera(dias(i.criado_em))}`, aba: 'contatos' as const })),
  ];
  if (erros > 0) lista.push({ titulo: erros === 1 ? '1 erro aberto nas lojas' : `${erros} erros abertos nas lojas`, detalhe: 'Veja o que aconteceu e marque como resolvido', aba: 'pedidos' });
  for (const c of contas) {
    const cobra = c.status === 'teste' || c.status === 'ativa';
    const add = (titulo: string, detalhe: string) => lista.push({ titulo: `${nome(c)}: ${titulo}`, detalhe, dono: c.dono_id });
    if (cobra && (c.situacao === 'atrasada' || c.situacao === 'bloqueada')) add(c.status === 'teste' ? 'ainda não pagou' : 'mensalidade atrasada', c.status === 'teste' ? `Conta criada em ${dataBR(c.criada_em.slice(0, 10))}` : `Venceu em ${dataBR(c.vence_em)}`);
    else if (cobra && c.situacao === 'avisar') add(c.status === 'teste' ? 'vence logo e ainda não pagou' : 'vence logo', `Vence em ${dataBR(c.vence_em)}`);
    else if (c.status === 'cancelada') continue;
    else if (c.ultima_venda && dias(c.ultima_venda) >= 7) add('parou de vender', `Última venda há ${dias(c.ultima_venda)} dias`);
    else if (!c.ultima_venda && dias(c.criada_em) >= 2 && dias(c.criada_em) <= 30) add('ainda não vendeu', `Conta criada há ${dias(c.criada_em)} dias`);
  }
  return lista;
}
const espera = (d: number) => (d <= 0 ? 'chegou hoje' : d === 1 ? 'espera desde ontem' : `espera há ${d} dias`);
