import { createRoute, Link } from '@tanstack/react-router';
import { Satisfacao } from '@/features/erp/avaliacao';
import { corDoTema } from '@/features/erp/aparencia';
import { appRoute } from './root';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { avisosProntosQuery, contasQuery, painelQuery } from '@/features/erp/queries';
import { marcarAvisado } from '@/features/erp/api';
import { rodar } from '@/features/erp/acoes';
import { linkWhatsApp, textoAviso, textoResumoSemana } from '@/features/erp/whatsapp';
import { MessageCircle } from 'lucide-react';
import { dinheiro, hoje, periodo, quantidade } from '@/features/erp/format';
import { useLoja } from '@/features/erp/loja';
import { formaLabel } from '@/features/erp/model';
import { Empty, Field, Loading, PageHeading } from '@/features/erp/shared';

export const painelRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'painel',
  component: Painel,
});

const modos = ['Hoje', '7 dias', 'Este mês', 'Personalizado'] as const;
type Modo = (typeof modos)[number];

function AvisosProntos({ loja }: { loja: string }) {
  const qc = useQueryClient();
  const { data } = useQuery(avisosProntosQuery());
  if (!data?.length) return null;
  return (
    <div className="mb-5 rounded-lg border p-4 text-sm">
      <strong>Chegou o que os clientes pediram</strong>
      {data.map((a) => (
        <div key={a.id} className="mt-2 flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1">
            {a.cliente}: {a.produto}
          </span>
          <Button asChild size="sm" variant="outline">
            <a href={linkWhatsApp(a.telefone, textoAviso(a.cliente, a.produto, loja))} target="_blank" rel="noreferrer">
              Avisar no WhatsApp
            </a>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              if ((await rodar(() => marcarAvisado({ data: a.id }))).ok) await qc.invalidateQueries({ queryKey: ['erp'] });
            }}
          >
            Já avisei
          </Button>
        </div>
      ))}
    </div>
  );
}

const diaCurto = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

function Painel() {
  const { loja, ativas } = useLoja();
  const [todas, setTodas] = useState(false);
  const [modo, setModo] = useState<Modo>('Hoje');
  const [inicioCustom, setInicioCustom] = useState(hoje());
  const [fimCustom, setFimCustom] = useState(hoje());
  const { inicio, fim } = modo === 'Personalizado' ? { inicio: inicioCustom, fim: fimCustom } : periodo(modo);
  const { data, isPending, error } = useQuery(painelQuery(inicio, fim, todas ? null : loja.id));
  const contas = useQuery(contasQuery(todas ? null : loja.id));
  const h = hoje();
  const daqui7 = periodo('Hoje', new Date(Date.now() + 7 * 86400000)).fim;
  const aPagar = (contas.data ?? []).filter((c) => c.tipo === 'pagar' && !c.pago_em);
  const vencidas = aPagar.filter((c) => c.vencimento < h);
  const proximas = aPagar.filter((c) => c.vencimento >= h && c.vencimento <= daqui7);
  const soma = (l: { valor: number }[]) => l.reduce((s, c) => s + c.valor, 0);

  return (
    <>
      <PageHeading title="Painel" description="Como está o movimento da loja.">
        <ResumoSemana lojaId={todas ? null : loja.id} nome={todas ? 'todas as lojas' : loja.nome} />
      </PageHeading>
      {(vencidas.length > 0 || proximas.length > 0) && (
        <Link to="/financeiro" className="mb-4 block rounded-[var(--radius)] border border-warning/40 bg-warning-soft px-4 py-3 text-sm">
          <strong>Contas a pagar: </strong>
          {vencidas.length > 0 && <span className="text-destructive">{vencidas.length} vencida(s), {dinheiro(soma(vencidas))}. </span>}
          {proximas.length > 0 && <span>{proximas.length} vencem nos próximos 7 dias, {dinheiro(soma(proximas))}.</span>}
        </Link>
      )}
      <AvisosProntos loja={loja.nome} />
      <Satisfacao />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {ativas.length > 1 && (
          <div className="mr-2 flex gap-1">
            <Button variant={todas ? 'outline' : 'default'} onClick={() => setTodas(false)}>
              {loja.nome}
            </Button>
            <Button variant={todas ? 'default' : 'outline'} onClick={() => setTodas(true)}>
              Todas as lojas
            </Button>
          </div>
        )}
        <div className="flex flex-wrap gap-1">
          {modos.map((m) => (
            <Button key={m} variant={m === modo ? 'default' : 'outline'} onClick={() => setModo(m)}>
              {m}
            </Button>
          ))}
        </div>
      </div>
      {modo === 'Personalizado' && (
        <div className="mb-5 grid max-w-md grid-cols-2 gap-3">
          <Field label="De">
            <Input type="date" value={inicioCustom} max={fimCustom} onChange={(e) => setInicioCustom(e.target.value)} />
          </Field>
          <Field label="Até">
            <Input type="date" value={fimCustom} min={inicioCustom} onChange={(e) => setFimCustom(e.target.value)} />
          </Field>
        </div>
      )}

      {isPending ? (
        <Loading />
      ) : error ? (
        <Empty title="Não foi possível carregar o painel" description={error.message} />
      ) : (
        <>
          <div className="kpis">
            <Metric titulo="Faturamento" valor={dinheiro(data.faturamento)} detalhe={data.devolucoes > 0 ? `${dinheiro(data.devolucoes)} em devoluções` : undefined} />
            <Metric titulo="Nº de vendas" valor={String(data.qtd_vendas)} />
            <Metric titulo="Ticket médio" valor={dinheiro(data.ticket_medio)} />
            <Metric titulo="Lucro bruto" valor={dinheiro(data.lucro_bruto)} />
            <Metric
              titulo="Fiado a receber"
              valor={dinheiro(data.fiado_a_receber)}
              detalhe={`${data.clientes_devendo} ${data.clientes_devendo === 1 ? 'cliente deve' : 'clientes devem'}`}
            />
          </div>

          <section className="section-band">
            <h2 className="section-title mb-4">Faturamento por dia</h2>
            {data.por_dia.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma venda no período.</p>
            ) : (
              <div className="chart-frame">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.por_dia.map((d) => ({ ...d, rotulo: diaCurto(d.dia) }))}>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis dataKey="rotulo" tickLine={false} axisLine={false} fontSize={12} />
                    <YAxis tickLine={false} axisLine={false} fontSize={12} width={70} tickFormatter={(v: number) => dinheiro(v)} />
                    <Tooltip formatter={(v: number) => dinheiro(v)} labelFormatter={(l) => `Dia ${l}`} />
                    <Bar dataKey="total" name="Faturamento" fill={corDoTema()} radius={[2, 2, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <div className="grid gap-x-4 lg:grid-cols-2">
            <section className="section-band">
              <h2 className="section-title mb-2">Por forma de pagamento</h2>
              {data.por_forma.length === 0 && <p className="text-sm text-muted-foreground">Sem vendas.</p>}
              {data.por_forma.map((f) => (
                <div key={f.forma} className="list-row">
                  <span className="flex-1">{formaLabel(f.forma)}</span>
                  <span className="text-sm text-muted-foreground">{f.qtd} vendas</span>
                  <span className="w-28 text-right font-medium">{dinheiro(f.total)}</span>
                </div>
              ))}
            </section>
            <section className="section-band">
              <h2 className="section-title mb-2">Produtos mais vendidos</h2>
              {data.top_produtos.length === 0 && <p className="text-sm text-muted-foreground">Sem vendas.</p>}
              {data.top_produtos.map((p, i) => (
                <div key={`${p.nome}-${i}`} className="list-row">
                  <span className="w-6 text-sm text-muted-foreground">{i + 1}º</span>
                  <span className="min-w-0 flex-1 truncate">{p.nome}</span>
                  <span className="text-sm text-muted-foreground">{quantidade(p.quantidade)}</span>
                  <span className="w-28 text-right font-medium">{dinheiro(p.receita)}</span>
                </div>
              ))}
            </section>
          </div>

          {todas && data.por_loja.length > 0 && (
            <section className="section-band">
              <h2 className="section-title mb-2">Por loja</h2>
              {data.por_loja.map((l) => (
                <div key={l.loja} className="list-row">
                  <span className="flex-1">{l.loja}</span>
                  <span className="text-sm text-muted-foreground">{l.qtd} vendas</span>
                  <span className="w-28 text-right font-medium">{dinheiro(l.total)}</span>
                </div>
              ))}
            </section>
          )}

          <div className="grid gap-x-4 lg:grid-cols-2">
            <section className="section-band">
              <h2 className="section-title mb-2">Estoque baixo</h2>
              {data.abaixo_minimo.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum produto abaixo do mínimo.</p>
              ) : (
                data.abaixo_minimo.map((p) => (
                  <div key={`${p.id}-${p.loja}`} className="list-row">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{p.nome}</span>
                      {todas && <span className="block text-xs text-muted-foreground">{p.loja}</span>}
                    </span>
                    <span className="text-right text-sm">
                      <span className="block font-medium text-destructive">{quantidade(p.estoque)}</span>
                      <span className="block text-xs text-muted-foreground">mín. {quantidade(p.estoque_minimo)}</span>
                    </span>
                  </div>
                ))
              )}
            </section>
            <section className="section-band">
              <h2 className="section-title mb-2">Vencendo (próximos 30 dias)</h2>
              {data.vencendo.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nada vencendo pelas notas de entrada.</p>
              ) : (
                data.vencendo.map((v, i) => (
                  <div key={`${v.nome}-${v.validade}-${i}`} className="list-row">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{v.nome}</span>
                      <span className="block text-xs text-muted-foreground">
                        {quantidade(v.quantidade)} na entrada{todas ? ` · ${v.loja}` : ''}
                      </span>
                    </span>
                    <span className={`text-sm font-medium ${v.validade < hoje() ? 'text-destructive' : 'text-warning'}`}>
                      {v.validade < hoje() ? 'venceu ' : ''}
                      {v.validade.slice(8, 10)}/{v.validade.slice(5, 7)}
                    </span>
                  </div>
                ))
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}

function Metric({ titulo, valor, detalhe }: { titulo: string; valor: string; detalhe?: string }) {
  return (
    <div className="metric-card">
      <p className="text-[13px] text-muted-foreground">{titulo}</p>
      <p className="metric-value mt-1">{valor}</p>
      {detalhe && <p className="mt-1 text-xs text-muted-foreground">{detalhe}</p>}
    </div>
  );
}

// últimos 7 dias contra os 7 anteriores, pronto para mandar no WhatsApp (para o sócio ou para você mesmo)
function ResumoSemana({ lojaId, nome }: { lojaId: string | null; nome: string }) {
  const dia = (n: number) => periodo('Hoje', new Date(Date.now() - n * 86_400_000)).fim;
  const semana = useQuery(painelQuery(dia(6), dia(0), lojaId));
  const anterior = useQuery(painelQuery(dia(13), dia(7), lojaId));
  if (!semana.data) return null;
  return (
    <Button asChild variant="outline">
      <a href={linkWhatsApp(null, textoResumoSemana(nome, semana.data, anterior.data))} target="_blank" rel="noreferrer">
        <MessageCircle />
        Resumo da semana
      </a>
    </Button>
  );
}
