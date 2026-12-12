import { createRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { getRelatorio } from '@/features/erp/api';
import { baixar, csv } from '@/features/erp/arquivos';
import { dataBR, dinheiro, hoje, quantidade } from '@/features/erp/format';
import { useLoja } from '@/features/erp/loja';
import { clientesQuery } from '@/features/erp/queries';
import { Empty, Loading, PageHeading } from '@/features/erp/shared';
import { appRoute } from './root';

export const relatoriosRoute = createRoute({ getParentRoute: () => appRoute, path: 'relatorios', component: Relatorios });

const abas = [
  ['abc', 'Curva ABC'],
  ['parados', 'Parados'],
  ['categoria', 'Lucro por categoria'],
  ['loja', 'Lucro por loja'],
  ['prejuizo', 'No prejuízo'],
  ['fiado', 'Fiado'],
  ['equilibrio', 'Ponto de equilíbrio'],
  ['previsao', 'Previsão'],
] as const;
type Aba = (typeof abas)[number][0];

const menosDias = (n: number) => {
  const d = new Date(`${hoje()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};
const pct = (n: number | null | undefined) => (n == null ? '—' : `${String(n).replace('.', ',')}%`);

type Linha = Record<string, string | number | null>;

function Relatorios() {
  const { loja } = useLoja();
  const [aba, setAba] = useState<Aba>('abc');
  const [dias, setDias] = useState(30);
  const [todas, setTodas] = useState(false);
  const lojaId = todas || aba === 'loja' ? null : loja.id;
  const usaPeriodo = ['abc', 'categoria', 'loja', 'prejuizo', 'parados'].includes(aba);
  const consulta = useQuery({
    queryKey: ['erp', 'relatorio', aba, lojaId, dias],
    queryFn: () => getRelatorio<Linha[] | Linha>({ data: { tipo: aba, lojaId, inicio: usaPeriodo ? menosDias(dias - 1) : undefined, fim: usaPeriodo ? hoje() : undefined } }),
    enabled: aba !== 'fiado',
  });

  return (
    <>
      <PageHeading title="Relatórios" description="Para decidir o que comprar, o que tirar da prateleira e quanto precisa vender." />
      <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
        {abas.map(([id, rotulo]) => (
          <Button key={id} size="sm" className="shrink-0" variant={id === aba ? 'default' : 'outline'} onClick={() => setAba(id)}>
            {rotulo}
          </Button>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        {usaPeriodo && (
          <span className="flex items-center gap-2">
            {aba === 'parados' ? 'Sem vender há' : 'Últimos'}
            {[30, 60, 90].map((d) => (
              <Button key={d} size="sm" variant={d === dias ? 'default' : 'outline'} onClick={() => setDias(d)}>
                {d} dias
              </Button>
            ))}
          </span>
        )}
        {aba !== 'loja' && aba !== 'fiado' && (
          <label className="flex items-center gap-2">
            <Switch checked={todas} onCheckedChange={setTodas} /> Todas as lojas
          </label>
        )}
      </div>
      {aba === 'fiado' ? (
        <Fiado />
      ) : consulta.isPending ? (
        <Loading />
      ) : consulta.error ? (
        <Empty title="Não foi possível gerar" description={consulta.error.message} />
      ) : aba === 'equilibrio' ? (
        <Equilibrio e={consulta.data as Linha} />
      ) : aba === 'previsao' ? (
        <Previsao linhas={consulta.data as Linha[]} />
      ) : (
        <Tabela aba={aba} linhas={consulta.data as Linha[]} />
      )}
    </>
  );
}

const colunas: Record<string, [string, string, (v: Linha) => ReactNode][]> = {
  abc: [
    ['classe', 'Classe', (l) => <b className={l.classe === 'A' ? 'text-success' : l.classe === 'C' ? 'text-muted-foreground' : ''}>{l.classe}</b>],
    ['nome', 'Produto', (l) => l.nome],
    ['quantidade', 'Qtd', (l) => quantidade(Number(l.quantidade))],
    ['receita', 'Vendeu', (l) => dinheiro(Number(l.receita))],
    ['lucro', 'Lucro', (l) => dinheiro(Number(l.lucro))],
  ],
  parados: [
    ['nome', 'Produto', (l) => l.nome],
    ['quantidade', 'Estoque', (l) => quantidade(Number(l.quantidade))],
    ['valor_parado', 'Dinheiro parado', (l) => dinheiro(Number(l.valor_parado))],
    ['ultima_venda', 'Última venda', (l) => (l.ultima_venda ? dataBR(String(l.ultima_venda).slice(0, 10)) : 'nunca')],
  ],
  categoria: [
    ['nome', 'Categoria', (l) => l.nome],
    ['receita', 'Vendeu', (l) => dinheiro(Number(l.receita))],
    ['lucro', 'Lucro', (l) => dinheiro(Number(l.lucro))],
    ['margem', 'Margem', (l) => pct(l.margem as number)],
  ],
  prejuizo: [
    ['nome', 'Produto', (l) => l.nome],
    ['preco_custo', 'Custo', (l) => dinheiro(Number(l.preco_custo))],
    ['preco_venda', 'Preço', (l) => <span className={Number(l.preco_venda) < Number(l.preco_custo) ? 'text-destructive' : ''}>{dinheiro(Number(l.preco_venda))}</span>],
    ['prejuizo', 'Perdeu no período', (l) => dinheiro(Number(l.prejuizo))],
  ],
};
colunas.loja = colunas.categoria.map((c) => (c[0] === 'nome' ? ['nome', 'Loja', c[2]] : c));

const vazio: Record<string, string> = {
  abc: 'Nenhuma venda no período.',
  parados: 'Tudo o que tem estoque vendeu no período. 👏',
  categoria: 'Nenhuma venda no período.',
  loja: 'Nenhuma venda no período.',
  prejuizo: 'Nenhum produto vendido abaixo do custo.',
};

function Tabela({ aba, linhas }: { aba: string; linhas: Linha[] }) {
  const cols = colunas[aba];
  if (!linhas.length) return <Empty title={vazio[aba]} />;
  const totalParado = aba === 'parados' ? linhas.reduce((t, l) => t + Number(l.valor_parado), 0) : 0;
  return (
    <>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {aba === 'abc' && `A = ${linhas.filter((l) => l.classe === 'A').length} produtos que fazem 80% das vendas: nunca podem faltar.`}
          {aba === 'parados' && `${dinheiro(totalParado)} parados na prateleira. Faça promoção ou não compre de novo.`}
          {aba === 'prejuizo' && 'Preço abaixo do custo ou vendido com promoção/desconto que não paga o custo.'}
        </p>
        <Button size="sm" variant="outline" onClick={() => baixar(`relatorio-${aba}-${hoje()}.csv`, csv(linhas, cols.map((c) => c[0])))}>
          <Download />
          Excel
        </Button>
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              {cols.map(([k, rotulo]) => (
                <th key={k} className="px-3 py-2 font-medium">
                  {rotulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l, i) => (
              <tr key={i} className="border-b last:border-0">
                {cols.map(([k, , f]) => (
                  <td key={k} className="px-3 py-2">
                    {f(l)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Fiado() {
  const { data, isPending } = useQuery(clientesQuery());
  if (isPending) return <Loading />;
  const devendo = (data ?? []).filter((c) => (c.saldo ?? 0) > 0);
  const dias = (c: (typeof devendo)[number]) => {
    const ref = c.ultimo_pagamento ?? c.ultima_compra;
    return ref ? Math.floor((Date.now() - new Date(ref).getTime()) / 86_400_000) : 0;
  };
  const faixas = [
    ['Até 30 dias', 0, 30],
    ['31 a 60 dias', 31, 60],
    ['61 a 90 dias', 61, 90],
    ['Mais de 90 dias', 91, Infinity],
  ] as const;
  const linhas = devendo.map((c) => ({ id: c.cliente_id ?? '', nome: c.nome ?? '', telefone: c.telefone, saldo: c.saldo ?? 0, dias_sem_pagar: dias(c) })).sort((a, b) => b.dias_sem_pagar - a.dias_sem_pagar);
  if (!linhas.length) return <Empty title="Ninguém devendo" />;
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {faixas.map(([rotulo, de, ate]) => {
          const g = linhas.filter((l) => l.dias_sem_pagar >= de && l.dias_sem_pagar <= ate);
          return (
            <div key={rotulo} className="metric-card">
              <p className="text-xs text-muted-foreground">{rotulo} sem pagar</p>
              <p className={`text-lg font-semibold ${de > 60 && g.length ? 'text-destructive' : ''}`}>{dinheiro(g.reduce((t, l) => t + l.saldo, 0))}</p>
              <p className="text-xs text-muted-foreground">{g.length} cliente(s)</p>
            </div>
          );
        })}
      </div>
      <div className="mb-2 flex justify-end">
        <Button size="sm" variant="outline" onClick={() => baixar(`fiado-${hoje()}.csv`, csv(linhas, ['nome', 'telefone', 'saldo', 'dias_sem_pagar']))}>
          <Download />
          Excel
        </Button>
      </div>
      {linhas.map((l) => (
        <div key={l.id} className="list-row text-sm">
          <span className="flex-1">{l.nome}</span>
          <span className={l.dias_sem_pagar > 60 ? 'text-destructive' : 'text-muted-foreground'}>{l.dias_sem_pagar} dias</span>
          <b className="w-24 text-right">{dinheiro(l.saldo)}</b>
        </div>
      ))}
    </>
  );
}

function Equilibrio({ e }: { e: Linha }) {
  const ponto = e.ponto_equilibrio as number | null;
  const vendido = Number(e.vendido_no_mes);
  const ritmo = (vendido / Number(e.dia_do_mes)) * Number(e.dias_no_mes);
  return (
    <div className="metric-card max-w-xl text-sm">
      <p>
        Despesas fixas por mês (média dos 3 últimos): <b>{dinheiro(Number(e.despesas_fixas))}</b>
      </p>
      <p className="mt-1">
        De cada R$ 100 vendidos, sobram <b>{pct(e.margem as number)}</b> depois do custo da mercadoria e das taxas.
      </p>
      {ponto == null ? (
        <p className="mt-4 text-muted-foreground">Ainda falta histórico de vendas para calcular.</p>
      ) : (
        <>
          <p className="mt-4 text-base">
            Precisa vender <b className="text-xl">{dinheiro(ponto)}</b> por mês para empatar
            <span className="block text-sm text-muted-foreground">≈ {dinheiro(ponto / Number(e.dias_no_mes))} por dia</span>
          </p>
          <div className="mt-4 h-3 overflow-hidden rounded-full bg-muted">
            <div className={`h-full ${vendido >= ponto ? 'bg-success' : 'bg-primary'}`} style={{ width: `${Math.min(100, (vendido / ponto) * 100)}%` }} />
          </div>
          <p className="mt-2">
            Este mês: {dinheiro(vendido)} até o dia {String(e.dia_do_mes)}.{' '}
            {vendido >= ponto ? (
              <b className="text-success">Já passou do ponto: daqui pra frente é lucro.</b>
            ) : ritmo >= ponto ? (
              <span className="text-success">No ritmo atual passa do ponto ({dinheiro(ritmo)} no mês).</span>
            ) : (
              <span className="text-destructive">No ritmo atual fecha o mês em {dinheiro(ritmo)}: abaixo do ponto.</span>
            )}
          </p>
        </>
      )}
    </div>
  );
}

function Previsao({ linhas }: { linhas: Linha[] }) {
  let acumulado = 0;
  const dias = linhas.map((l) => {
    const saldo = Number(l.vendas) + Number(l.receber) - Number(l.pagar);
    acumulado += saldo;
    return { dia: String(l.dia), vendas: Number(l.vendas), receber: Number(l.receber), pagar: Number(l.pagar), saldo, acumulado };
  });
  const semana = dias.slice(0, 7).reduce((t, d) => t + d.vendas, 0);
  const pior = dias.reduce((m, d) => (d.acumulado < m.acumulado ? d : m), dias[0]);
  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="metric-card">
          <p className="text-xs text-muted-foreground">Vendas previstas em 7 dias</p>
          <p className="text-lg font-semibold">{dinheiro(semana)}</p>
        </div>
        <div className="metric-card">
          <p className="text-xs text-muted-foreground">Contas a pagar em 30 dias</p>
          <p className="text-lg font-semibold">{dinheiro(dias.reduce((t, d) => t + d.pagar, 0))}</p>
        </div>
        <div className="metric-card">
          <p className="text-xs text-muted-foreground">Dia mais apertado</p>
          <p className={`text-lg font-semibold ${pior.acumulado < 0 ? 'text-destructive' : ''}`}>
            {dataBR(pior.dia)}: {dinheiro(pior.acumulado)}
          </p>
        </div>
      </div>
      <p className="mb-2 text-xs text-muted-foreground">
        Vendas pela média do mesmo dia da semana nas últimas 8 semanas (sem fiado). "Acumulado" soma a partir de hoje, sem contar o que já tem em caixa ou no banco.
      </p>
      <div className="mb-2 flex justify-end">
        <Button size="sm" variant="outline" onClick={() => baixar(`previsao-${hoje()}.csv`, csv(dias))}>
          <Download />
          Excel
        </Button>
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              {['Dia', 'Vendas', 'A receber', 'A pagar', 'Acumulado'].map((t) => (
                <th key={t} className="px-3 py-2 font-medium">
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {dias.map((d) => (
              <tr key={d.dia} className="border-b last:border-0">
                <td className="px-3 py-2">{dataBR(d.dia)}</td>
                <td className="px-3 py-2">{dinheiro(d.vendas)}</td>
                <td className="px-3 py-2">{d.receber ? dinheiro(d.receber) : ''}</td>
                <td className="px-3 py-2 text-destructive">{d.pagar ? dinheiro(d.pagar) : ''}</td>
                <td className={`px-3 py-2 font-medium ${d.acumulado < 0 ? 'text-destructive' : ''}`}>{dinheiro(d.acumulado)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
