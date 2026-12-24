import { createRoute } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { lerValor, rodar } from '@/features/erp/acoes';
import { chamar, gravar, mesAtual, mudarMes, nomeMes, tabela } from '@/features/erp/avancado';
import { dinheiro, hoje, numero } from '@/features/erp/format';
import { categoriasPagar } from '@/features/erp/model';
import { lojasQuery } from '@/features/erp/queries';
import { Empty, Field, Loading, Modal, PageHeading } from '@/features/erp/shared';
import { appRoute } from './root';

export const orcamentoRoute = createRoute({ getParentRoute: () => appRoute, path: 'orcamento', component: Orcamento });

type Orc = { categoria: string; orcado: number; realizado: number; pct: number | null };
type Meta = { id: string; loja: string; pessoa: string | null; meta: number; vendido: number; falta: number; por_dia: number | null; projecao: number | null; pct: number };
type Dre = Record<string, number> & { mes?: string; loja?: string };
const abas = ['Orçamento', 'Metas', 'Resultado 12 meses', 'Resultado por loja'] as const;

function Orcamento() {
  const [aba, setAba] = useState<(typeof abas)[number]>('Orçamento');
  const [mes, setMes] = useState(mesAtual());
  return (
    <>
      <PageHeading title="Orçamento e metas" description="Quanto pode gastar em cada coisa, quanto quer vender e como cada mês e cada loja fecharam." />
      <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
        {abas.map((a) => (
          <Button key={a} size="sm" className="shrink-0" variant={a === aba ? 'default' : 'outline'} onClick={() => setAba(a)}>
            {a}
          </Button>
        ))}
      </div>
      <div className="mb-4 flex items-center gap-2">
        <Button size="sm" variant="outline" className="min-w-11 md:min-w-0" onClick={() => setMes(mudarMes(mes, -1))} aria-label="Mês anterior">
          ‹
        </Button>
        <span className="min-w-40 text-center font-medium capitalize">{nomeMes(mes)}</span>
        <Button size="sm" variant="outline" className="min-w-11 md:min-w-0" onClick={() => setMes(mudarMes(mes, 1))} aria-label="Próximo mês">
          ›
        </Button>
      </div>
      {aba === 'Orçamento' && <Orcamentos mes={mes} />}
      {aba === 'Metas' && <Metas mes={mes} />}
      {aba === 'Resultado 12 meses' && <DreMeses mes={mes} />}
      {aba === 'Resultado por loja' && <DreLojas mes={mes} />}
    </>
  );
}

function Orcamentos({ mes }: { mes: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['erp', 'orcamento', mes], queryFn: () => chamar<Orc[]>('orcamento_realizado', { p_mes: mes }) });
  const [nova, setNova] = useState('');
  if (q.isPending) return <Loading />;
  const linhas = q.data ?? [];
  const salvar = async (categoria: string, txt: string) => {
    const v = numero(txt || '0');
    if (!Number.isFinite(v)) return;
    const r = await rodar(() => gravar('orcamentos', 'upsert', { mes, categoria, valor: v }));
    if (r.ok) await qc.invalidateQueries({ queryKey: ['erp'] });
  };
  const faltam = categoriasPagar.filter((c) => c !== 'Mercadoria' && !linhas.some((l) => l.categoria === c));
  const tot = linhas.reduce((t, l) => ({ o: t.o + Number(l.orcado), r: t.r + Number(l.realizado) }), { o: 0, r: 0 });
  return (
    <div className="grid max-w-2xl gap-3">
      <p className="text-sm text-muted-foreground">
        Orçado {dinheiro(tot.o)} · gasto {dinheiro(tot.r)} (contas a pagar pelo vencimento). Digite o valor e saia do campo para salvar.
      </p>
      {linhas.map((l) => {
        const pct = l.pct == null ? null : Number(l.pct);
        return (
          <div key={l.categoria} className="metric-card grid gap-2">
            <div className="flex items-center gap-2">
              <span className="flex-1 font-medium">{l.categoria}</span>
              <Input className="w-28" inputMode="decimal" aria-label={`Orçamento de ${l.categoria}`} defaultValue={Number(l.orcado) ? String(l.orcado).replace('.', ',') : ''}
                placeholder="orçado" onBlur={(e) => salvar(l.categoria, e.target.value)} />
            </div>
            <div className="h-2 overflow-hidden rounded bg-muted">
              <div className={`h-full ${pct != null && pct > 100 ? 'bg-destructive' : pct != null && pct > 80 ? 'bg-warning' : 'bg-success'}`} style={{ width: `${Math.min(pct ?? 0, 100)}%` }} />
            </div>
            <span className="text-xs text-muted-foreground">
              Gastou {dinheiro(Number(l.realizado))}
              {pct != null && ` · ${String(pct).replace('.', ',')}% do orçado`}
              {pct != null && pct > 100 && ' · passou!'}
            </span>
          </div>
        );
      })}
      <div className="flex gap-2">
        <select className="h-10 flex-1 rounded-md border bg-background px-3 text-sm" value={nova} onChange={(e) => setNova(e.target.value)} aria-label="Categoria">
          <option value="">Orçar outra categoria…</option>
          {faltam.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <Button variant="outline" disabled={!nova} onClick={() => salvar(nova, '0').then(() => setNova(''))}>
          <Plus />
          Pôr
        </Button>
      </div>
      {mes === mesAtual() && linhas.length > 0 && (
        <Button
          variant="ghost"
          onClick={async () => {
            const r = await rodar(() => gravar('orcamentos', 'upsert', linhas.filter((l) => Number(l.orcado) > 0).map((l) => ({ mes: mudarMes(mes, 1), categoria: l.categoria, valor: l.orcado }))));
            if (r.ok) alert('Orçamento copiado para o próximo mês');
          }}
        >
          Copiar este orçamento para o próximo mês
        </Button>
      )}
    </div>
  );
}

function Metas({ mes }: { mes: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['erp', 'metas', mes], queryFn: () => chamar<Meta[]>('acompanhar_metas', { p_mes: mes }) });
  const lojas = useQuery(lojasQuery());
  const equipe = useQuery({ queryKey: ['erp', 'equipe-lista'], queryFn: () => tabela<{ usuario_id: string; nome: string; ativo: boolean }>('equipe', (x) => x.order('nome')) });
  const [nova, setNova] = useState(false);
  const [alvo, setAlvo] = useState('');
  const [valor, setValor] = useState('');
  if (q.isPending) return <Loading />;
  const metas = q.data ?? [];
  return (
    <div className="grid max-w-2xl gap-3">
      <Button className="justify-self-start" onClick={() => setNova(true)}>
        <Plus />
        Nova meta
      </Button>
      {!metas.length && <Empty title="Sem metas neste mês" description="Ponha uma meta de venda para a loja, para todas as lojas ou para cada pessoa do caixa." />}
      {metas.map((m) => (
        <div key={m.id} className="metric-card grid gap-2">
          <div className="flex items-center gap-2">
            <span className="flex-1 font-medium">{m.pessoa ?? m.loja}</span>
            <span className="text-sm text-muted-foreground">meta {dinheiro(Number(m.meta))}</span>
            <Button size="icon" variant="ghost" aria-label="Apagar meta" onClick={async () => (await rodar(() => gravar('metas', 'delete', null, { id: m.id }))).ok && qc.invalidateQueries({ queryKey: ['erp'] })}>
              <Trash2 />
            </Button>
          </div>
          <div className="h-3 overflow-hidden rounded bg-muted">
            <div className={`h-full ${Number(m.pct) >= 100 ? 'bg-success' : 'bg-primary'}`} style={{ width: `${Math.min(Number(m.pct), 100)}%` }} />
          </div>
          <div className="grid grid-cols-2 gap-1 text-sm sm:grid-cols-4">
            <span>Vendeu {dinheiro(Number(m.vendido))}</span>
            <span>Falta {dinheiro(Number(m.falta))}</span>
            <span>{m.por_dia != null ? `${dinheiro(Number(m.por_dia))} por dia` : 'Mês encerrado'}</span>
            <span className={m.projecao != null && Number(m.projecao) < Number(m.meta) ? 'text-destructive' : 'text-success'}>
              {m.projecao != null && `No ritmo: ${dinheiro(Number(m.projecao))}`}
            </span>
          </div>
        </div>
      ))}
      <Modal open={nova} onClose={() => setNova(false)} title="Nova meta" description={`Meta de venda para ${nomeMes(mes)}`}>
        <div className="grid gap-3">
          <Field label="De quem">
            <select className="h-10 rounded-md border bg-background px-3 text-sm" value={alvo} onChange={(e) => setAlvo(e.target.value)}>
              <option value="">Todas as lojas</option>
              {(lojas.data ?? []).filter((l) => l.ativo).map((l) => (
                <option key={l.id} value={`loja:${l.id}`}>
                  Loja {l.nome}
                </option>
              ))}
              {(equipe.data ?? []).filter((e) => e.ativo).map((e) => (
                <option key={e.usuario_id} value={`pessoa:${e.usuario_id}`}>
                  {e.nome} (caixa)
                </option>
              ))}
            </select>
          </Field>
          <Field label="Vender (R$)">
            <Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
          </Field>
          <Button
            onClick={async () => {
              const v = lerValor(valor, 'Meta');
              if (v === null) return;
              const [tipo, id] = alvo.split(':');
              const r = await rodar(() => gravar('metas', 'insert', { mes, valor: v, loja_id: tipo === 'loja' ? id : null, usuario_id: tipo === 'pessoa' ? id : null }));
              if (!r.ok) return;
              setNova(false);
              setValor('');
              await qc.invalidateQueries({ queryKey: ['erp'] });
            }}
          >
            Salvar
          </Button>
        </div>
      </Modal>
    </div>
  );
}

const linhasDre: [string, string, boolean?][] = [
  ['receita_bruta', 'Vendas'],
  ['descontos', '− Descontos'],
  ['devolucoes', '− Devoluções'],
  ['cmv', '− Custo das mercadorias'],
  ['lucro_bruto', 'Lucro bruto', true],
  ['taxas', '− Taxas da maquininha'],
  ['perdas', '− Perdas'],
  ['despesas', '− Despesas'],
  ['outras_receitas', '+ Outras receitas'],
  ['resultado', 'Resultado', true],
  ['retiradas', '− Retiradas do dono'],
  ['sobra', 'Sobrou', true],
];

function TabelaDre({ colunas, titulo }: { colunas: Dre[]; titulo: (d: Dre) => string }) {
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-muted-foreground">
            <th className="sticky left-0 bg-card px-3 py-2 text-left font-medium" />
            {colunas.map((d, i) => (
              <th key={i} className="px-3 py-2 text-right font-medium capitalize whitespace-nowrap">
                {titulo(d)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhasDre.map(([k, r, forte]) => (
            <tr key={k} className={`border-b last:border-0 ${forte ? 'font-semibold' : ''}`}>
              <td className="sticky left-0 bg-card px-3 py-1.5 whitespace-nowrap">{r}</td>
              {colunas.map((d, i) => (
                <td key={i} className={`px-3 py-1.5 text-right tabular-nums ${forte && Number(d[k]) < 0 ? 'text-destructive' : ''}`}>
                  {dinheiro(Number(d[k] ?? 0))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DreMeses({ mes }: { mes: string }) {
  const q = useQuery({ queryKey: ['erp', 'dre-meses', mes], queryFn: () => chamar<Dre[]>('dre_meses', { p_ultimo: mes, p_meses: 12 }) });
  if (q.isPending) return <Loading />;
  return <TabelaDre colunas={q.data ?? []} titulo={(d) => new Date(`${String(d.mes).slice(0, 7)}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' })} />;
}

function DreLojas({ mes }: { mes: string }) {
  const fim = mudarMes(mes, 1);
  const ultimo = new Date(Date.parse(`${fim}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const q = useQuery({ queryKey: ['erp', 'dre-lojas', mes], queryFn: () => chamar<Dre[]>('dre_lojas', { p_inicio: mes, p_fim: ultimo < hoje() ? ultimo : hoje() }) });
  if (q.isPending) return <Loading />;
  return (
    <>
      <p className="mb-2 text-sm text-muted-foreground">Despesas contam na loja em que a conta foi lançada. Para dividir uma conta (aluguel do depósito, contador), use “Ratear entre lojas” no Financeiro.</p>
      <TabelaDre colunas={q.data ?? []} titulo={(d) => String(d.loja)} />
    </>
  );
}
