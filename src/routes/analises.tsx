import { createRoute, Link, useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { confirmar } from '@/features/erp/confirmar';
import { toast } from 'sonner';
import { useState } from 'react';
import { z } from 'zod';
import { AlertTriangle, ChevronRight, Download, Info, MessageCircle, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { rodar } from '@/features/erp/acoes';
import { baixar, csv } from '@/features/erp/arquivos';
import { celula, chamar, fazer, type Analise } from '@/features/erp/avancado';
import { hoje } from '@/features/erp/format';
import { useLoja } from '@/features/erp/loja';
import { Empty, Loading, PageHeading } from '@/features/erp/shared';
import { linkWhatsApp } from '@/features/erp/whatsapp';
import { appRoute } from './root';

export const analisesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'analises',
  validateSearch: z.object({ tipo: z.string().optional() }),
  component: Analises,
});
export const alertasRoute = createRoute({ getParentRoute: () => appRoute, path: 'alertas', component: Alertas });

export const grupos: [string, [string, string][]][] = [
  ['Vendas', [['por_hora', 'Vendas por hora'], ['por_dia_semana', 'Por dia da semana'], ['ticket_dia', 'Ticket e itens por dia'], ['formas_dia', 'Formas de pagamento por dia'],
    ['comparar_periodo', 'Comparar com o período anterior'], ['comparar_ano', 'Comparar com o ano passado'], ['comparar_lojas', 'Comparar lojas'],
    ['faturamento_12m', 'Faturamento de 12 meses'], ['descontos', 'Descontos dados'], ['cancelamentos', 'Cancelamentos'], ['devolucoes', 'Devoluções e trocas']]],
  ['Clientes', [['top_clientes', 'Melhores clientes'], ['curva_clientes', 'Curva ABC de clientes'], ['clientes_novos', 'Novos × antigos'],
    ['clientes_risco', 'Clientes sumindo'], ['risco_fiado', 'Risco no fiado'], ['fiado_mes', 'Fiado mês a mês'], ['avaliacoes_mes', 'Avaliações mês a mês']]],
  ['Produtos e estoque', [['margem_produto', 'Margem por produto'], ['categorias', 'Categorias'], ['giro', 'Giro de estoque'], ['cobertura', 'Dá para quantos dias'],
    ['estoque_valor', 'Quanto vale o estoque'], ['perdas', 'Perdas'], ['vendas_fornecedor', 'Vendas por fornecedor'], ['compras_fornecedor', 'Compras por fornecedor'],
    ['cesta', 'Comprados juntos']]],
  ['Financeiro', [['despesas_mes', 'Despesas mês a mês'], ['contas_atrasadas', 'Contas atrasadas com juros'], ['devo_fornecedor', 'Quanto devo a cada fornecedor'],
    ['fluxo_90', 'Dinheiro nos próximos 90 dias']]],
  ['Previsões e sugestões', [['previsao_semana', 'Previsão da semana'], ['projecao_mes', 'Como o mês vai fechar'], ['sazonalidade', 'Meses fortes e fracos'],
    ['horas_fracas', 'Horas fracas e de pico'], ['em_alta', 'Produtos em alta'], ['em_queda', 'Produtos em queda'], ['ruptura', 'Vendendo e sem estoque'],
    ['quando_pedir', 'Quando pedir cada produto'], ['estoque_ideal', 'Estoque ideal'], ['vencer_sem_vender', 'Vai vencer sem vender'], ['preco_sugerido', 'Preço sugerido'],
    ['margem_baixa', 'Margem abaixo da desejada'], ['elasticidade', 'Efeito das mudanças de preço']]],
  ['Equipe', [['suspeitas', 'Sinais para conferir']]],
];
const nomes = Object.fromEntries(grupos.flatMap(([, itens]) => itens));
const periodos = [7, 30, 90, 365];
const menos = (n: number) => {
  const d = new Date(`${hoje()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

function Analises() {
  const { tipo } = analisesRoute.useSearch();
  const navigate = useNavigate();
  const { loja } = useLoja();
  const [resumo, setResumo] = useState(false);

  async function mandarResumo() {
    setResumo(true);
    try {
      const texto = await chamar<string>('resumo_inteligente', { p_loja_id: loja.id });
      window.open(linkWhatsApp(null, texto), '_blank', 'noopener');
    } finally {
      setResumo(false);
    }
  }

  if (tipo && nomes[tipo]) return <Resultado tipo={tipo} />;
  return (
    <>
      <PageHeading title="Análises" description="Relatórios, previsões e sugestões feitos com as suas vendas, compras e contas.">
        <Button variant="outline" className="h-12" disabled={resumo} onClick={mandarResumo}>
          <MessageCircle />
          Resumo do dia no WhatsApp
        </Button>
      </PageHeading>
      {grupos.map(([grupo, itens]) => (
        <section key={grupo} className="mb-5">
          <h2 className="mb-2 font-semibold">{grupo}</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {itens.map(([id, rotulo]) => (
              <button key={id} type="button" className="list-row text-left" onClick={() => void navigate({ to: '/analises', search: { tipo: id } })}>
                {grupo === 'Previsões e sugestões' && <Sparkles className="size-4 shrink-0 text-primary" />}
                <span className="flex-1">{rotulo}</span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function Resultado({ tipo }: { tipo: string }) {
  const { loja } = useLoja();
  const qc = useQueryClient();
  const [dias, setDias] = useState(30);
  const [todas, setTodas] = useState(false);
  const lojaId = todas ? null : loja.id;
  const r = useQuery({
    queryKey: ['erp', 'analise', tipo, lojaId, dias],
    queryFn: () => chamar<Analise>('analise', { p_tipo: tipo, p_loja_id: lojaId, p_inicio: menos(dias - 1), p_fim: hoje() }),
  });

  return (
    <>
      <Link to="/analises" search={{}} className="mb-3 inline-block text-sm text-muted-foreground">
        ← Análises
      </Link>
      <PageHeading title={nomes[tipo]} description={r.data?.resumo ?? ''} />
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <span className="flex flex-wrap items-center gap-2">
          Últimos
          {periodos.map((d) => (
            <Button key={d} size="sm" variant={d === dias ? 'default' : 'outline'} onClick={() => setDias(d)}>
              {d === 365 ? '1 ano' : `${d} dias`}
            </Button>
          ))}
        </span>
        <label className="flex items-center gap-2">
          <Switch checked={todas} onCheckedChange={setTodas} /> Todas as lojas
        </label>
        {tipo === 'estoque_ideal' && (
          <Button
            size="sm"
            onClick={async () => {
              if (!(await confirmar(`Pôr o mínimo sugerido em todos os produtos de ${loja.nome}?`))) return;
              const x = await rodar(() => fazer('aplicar_minimos', { p_loja_id: loja.id }));
              if (x.ok) {
                toast.success(`${x.data} produto(s) atualizados`);
                await qc.invalidateQueries({ queryKey: ['erp'] });
              }
            }}
          >
            Aplicar mínimos em {loja.nome}
          </Button>
        )}
      </div>
      {r.isPending ? <Loading /> : r.error ? <Empty title="Não foi possível gerar" description={r.error.message} /> : <TabelaAnalise tipo={tipo} a={r.data} />}
    </>
  );
}

export function TabelaAnalise({ tipo, a }: { tipo: string; a: Analise }) {
  if (!a.linhas.length) return <Empty title="Nada para mostrar neste período" />;
  return (
    <>
      <div className="mb-2 flex justify-end">
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            baixar(
              `analise-${tipo}-${hoje()}.csv`,
              csv(a.linhas.map((l) => Object.fromEntries(a.colunas.map(([k, rotulo, f]) => [rotulo || k, f === 'texto' || f === 'data' || f === 'auto' ? celula(l[k], f, l) : (l[k] as number | null)])))),
            )
          }
        >
          <Download />
          Excel
        </Button>
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              {a.colunas.map(([k, rotulo, f]) => (
                <th key={k} className={`px-3 py-2 font-medium ${f !== 'texto' && f !== 'data' ? 'text-right' : ''}`}>
                  {rotulo}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {a.linhas.map((l, i) => (
              <tr key={i} className="border-b last:border-0">
                {a.colunas.map(([k, , f]) => (
                  <td key={k} className={`px-3 py-2 ${f !== 'texto' && f !== 'data' ? 'text-right tabular-nums' : ''} ${f === 'pct' && Number(l[k]) < 0 ? 'text-destructive' : ''}`}>
                    {celula(l[k], f, l)}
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

type Alerta = { nivel: 'alto' | 'medio' | 'info'; area: string; titulo: string; detalhe?: string; rota: string };
export const alertasQuery = (lojaId: string | null) => ({ queryKey: ['erp', 'alertas', lojaId], queryFn: () => chamar<Alerta[]>('alertas', { p_loja_id: lojaId }), staleTime: 5 * 60_000 });

export function ListaAlertas({ alertas, max }: { alertas: Alerta[]; max?: number }) {
  return (
    <div className="grid gap-2">
      {alertas.slice(0, max).map((a, i) => {
        const [to, q] = a.rota.split('?tipo=');
        return (
          <Link key={i} to={to} search={q ? { tipo: q } : {}} className="list-row">
            {a.nivel === 'info' ? (
              <Info className="size-5 shrink-0 text-muted-foreground" />
            ) : (
              <AlertTriangle className={`size-5 shrink-0 ${a.nivel === 'alto' ? 'text-destructive' : 'text-warning'}`} />
            )}
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{a.titulo}</span>
              <span className="block text-xs text-muted-foreground">
                {a.area}
                {a.detalhe && ` · ${a.detalhe}`}
              </span>
            </span>
            <ChevronRight className="size-4 text-muted-foreground" />
          </Link>
        );
      })}
    </div>
  );
}

function Alertas() {
  const { loja } = useLoja();
  const [todas, setTodas] = useState(true);
  const q = useQuery(alertasQuery(todas ? null : loja.id));
  return (
    <>
      <PageHeading title="Alertas" description="O que precisa da sua atenção agora: contas, estoque, validade, fiado, metas, caixa e equipe." />
      <label className="mb-4 flex items-center gap-2 text-sm">
        <Switch checked={todas} onCheckedChange={setTodas} /> Todas as lojas
      </label>
      {q.isPending ? <Loading /> : !q.data?.length ? <Empty title="Tudo em ordem" description="Nenhum alerta agora." /> : <ListaAlertas alertas={q.data} />}
    </>
  );
}
