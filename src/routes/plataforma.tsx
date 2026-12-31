import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { Fragment, lazy, Suspense, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Banknote, CalendarPlus, ChevronRight, Download, HandCoins, KeyRound, Mail, MessageCircle, MonitorPlay, Plus, SlidersHorizontal, Store } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { rodar } from '@/features/erp/acoes';
import {
  plataformaAjustar,
  plataformaConfig,
  plataformaConfirmar,
  plataformaContas,
  plataformaRegistrar,
  plataformaSalvarConfig,
  plataformaAtender,
  plataformaChamadoResolvido,
  plataformaErroResolvido,
  plataformaExcluirConta,
  plataformaLoja,
  plataformaRecebimentos,
  plataformaUso,
  responderChamado,
  type Chamado,
  type ConfigPlataforma,
  type ContaPlataforma,
  type Plano,
} from '@/features/erp/api';
import { baixar, csv } from '@/features/erp/arquivos';
import { resumoPlataforma, textoMensalidade } from '@/features/erp/assinatura';
import { EscreverMensagem, Mensagens } from '@/features/erp/chamados';
import { dataBR, dataHora, dinheiro, hoje, numero } from '@/features/erp/format';
import { ehSegmento, segmentos } from '@/features/erp/segmentos';
import { Empty, Field, Loading, Modal, PageHeading, Submit } from '@/features/erp/shared';
import { linkWhatsApp } from '@/features/erp/whatsapp';
import { AvisosNoAparelho } from '@/features/erp/notificacoes';
import { chamadosQuery, errosQuery, interessadosQuery, pendencias, type Aba } from '@/features/erp/pendencias';
import { PERGUNTAS, PERGUNTAS_DO_SISTEMA } from '@/features/erp/perguntas';
import { semCodigo, sessaoRemota } from '@/features/erp/remoto';
import { VerTela } from '@/features/erp/tela-remota';
import { supabase } from '@/lib/supabase';
import { traduzir, voltar } from './auth';

const selectCls = 'h-10 w-full rounded-md border bg-background px-3 text-sm';
const nomeSituacao = { ok: 'Em dia', avisar: 'Vence logo', atrasada: 'Atrasada', bloqueada: 'Só consulta' } as const;
const corSituacao = { ok: 'status-open', avisar: 'bg-warning-soft', atrasada: 'bg-warning-soft', bloqueada: 'bg-destructive text-white' } as const;
const nomeStatus = { teste: 'ainda não pagou', ativa: 'pagante', cortesia: 'cortesia', cancelada: 'cancelada' } as const;

const GraficoDia = lazy(() => import('@/features/erp/grafico-dia'));
const inteiro = (v: number) => String(v);
const titulos: Record<Aba, [string, string]> = {
  inicio: ['Início', 'O que precisa de você e como as lojas estão usando.'],
  pedidos: ['Pedidos de ajuda', 'O que os clientes pediram por dentro do sistema e os erros que aconteceram nas lojas.'],
  lojas: ['Lojas', 'Toque numa loja para ver a situação e resolver.'],
  contatos: ['Contatos', 'Quem pediu contato pelo formulário do site.'],
  config: ['Ajustes', 'Mensalidade, planos e avisos neste aparelho.'],
};
const META_LOJAS = 8;
type Tela = { sessao: string; loja: string };
type Aberta = { conta: ContaPlataforma; tela: 'ficha' | 'pagou' | 'ajustar' };

export function PainelSistema({ aba, userId }: { aba: Aba; userId: string }) {
  // a conta que administra não é cliente: fica fora da lista e dos números
  const contas = useQuery({ queryKey: ['erp', 'plataforma', 'contas'], queryFn: plataformaContas, select: (l) => l.filter((c) => c.dono_id !== userId) });
  const [aberta, setAberta] = useState<Aberta | null>(null);
  const [tela, setTela] = useState<Tela | null>(null);
  const fechar = () => setAberta(null);
  const lista = contas.data ?? [];
  const abrir = (dono: string) => {
    const conta = lista.find((c) => c.dono_id === dono);
    if (conta) setAberta({ conta, tela: 'ficha' });
  };

  return (
    <>
      <PageHeading title={titulos[aba][0]} description={titulos[aba][1]} />
      {aba === 'config' ? (
        <>
          <Button asChild variant="outline" className="mb-4">
            <Link to="/nova-senha">Meu usuário e senha</Link>
          </Button>
          <AvisosNoAparelho />
          <Configuracoes />
        </>
      ) : aba === 'contatos' ? (
        <Interessados />
      ) : contas.isPending ? (
        <Loading />
      ) : contas.error ? (
        <Empty title="Não foi possível carregar as contas" description={contas.error.message} />
      ) : aba === 'pedidos' ? (
        <>
          <Pedidos abrir={abrir} verTela={setTela} />
          <Erros />
        </>
      ) : aba === 'lojas' ? (
        <Contas lista={lista} abrir={abrir} />
      ) : (
        <Inicio lista={lista} abrir={abrir} verTela={setTela} />
      )}
      {aberta?.tela === 'ficha' && <Ficha conta={aberta.conta} onClose={fechar} ir={(tela) => setAberta({ ...aberta, tela })} />}
      {tela && <VerTela {...tela} onClose={() => setTela(null)} />}
      {aberta?.tela === 'pagou' && <RegistrarPagamento conta={aberta.conta} onClose={fechar} />}
      {aberta?.tela === 'ajustar' && <AjustarConta conta={aberta.conta} onClose={fechar} />}
    </>
  );
}

function Inicio({ lista, abrir, verTela }: { lista: ContaPlataforma[]; abrir: (dono: string) => void; verTela: (t: Tela) => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const chamados = useQuery(chamadosQuery).data;
  const interessados = useQuery(interessadosQuery).data;
  const erros = useQuery(errosQuery).data?.length;
  const r = resumoPlataforma(lista);
  const avisos = lista.filter((c) => c.informado);
  const fila = pendencias({ contas: lista, chamados, interessados, erros });

  async function confirmar(id: number, ok: boolean) {
    const res = await rodar(() => plataformaConfirmar({ data: { id, ok } }));
    if (!res.ok) return;
    toast.success(ok ? 'Pagamento confirmado: vencimento atualizado' : 'Aviso de pagamento recusado');
    await qc.invalidateQueries({ queryKey: ['erp', 'plataforma'] });
  }

  return (
    <>
      <div className="kpis xl:!grid-cols-6">
        <Metric titulo="Contas" valor={String(r.contas)} />
        <Metric titulo="Vendendo na semana" valor={String(r.vendendo)} />
        <Metric titulo="Pagantes" valor={`${r.pagantes} de ${META_LOJAS}`} />
        <Metric titulo="Ainda não pagaram" valor={String(r.teste)} />
        <Metric titulo="Atrasadas" valor={String(r.atrasadas)} />
        <Metric titulo="Mensalidades por mês" valor={dinheiro(r.mensal)} />
      </div>

      {avisos.length > 0 && (
        <section className="section-band">
          <h2 className="section-title mb-2">Avisaram que pagaram</h2>
          <p className="mb-2 text-sm text-muted-foreground">Confira no app do banco se o Pix caiu antes de confirmar.</p>
          {avisos.map((c) => (
            <div key={c.dono_id} className="list-row flex-wrap">
              <span className="min-w-0 flex-1 basis-56">
                <b className="block truncate">{c.lojas?.[0] ?? c.nome ?? c.email}</b>
                <span className="block text-xs text-muted-foreground">
                  {c.informado!.meses === 1 ? '1 mês' : `${c.informado!.meses} meses`} · avisado em {dataHora(c.informado!.em)}
                </span>
              </span>
              <b>{dinheiro(c.informado!.valor)}</b>
              <Button size="sm" onClick={() => void confirmar(c.informado!.id, true)}>
                Confirmar
              </Button>
              <Button size="sm" variant="outline" onClick={() => void confirmar(c.informado!.id, false)}>
                Recusar
              </Button>
            </div>
          ))}
        </section>
      )}

      <section className="section-band">
        <h2 className="section-title mb-2">Precisa de você {fila.length > 0 && <span className="badge bg-warning-soft">{fila.length}</span>}</h2>
        {fila.length === 0 && <p className="pb-3 text-sm text-muted-foreground">Nada esperando. Tudo em dia.</p>}
        {fila.map((p, i) => (
          <button key={i} type="button" className="list-row w-full text-left" onClick={() => (p.tela ? verTela(p.tela) : p.dono ? abrir(p.dono) : void navigate({ to: '/plataforma', search: { aba: p.aba } }))}>
            <span className="min-w-0 flex-1">
              <b className="block truncate">{p.titulo}</b>
              <span className="block truncate text-xs text-muted-foreground">{p.detalhe}</span>
            </span>
            {p.tela ? <MonitorPlay className="size-5 shrink-0 text-primary" /> : <ChevronRight className="size-4 shrink-0 text-muted-foreground" />}
          </button>
        ))}
      </section>
      <LojasAgora lista={lista} abrir={abrir} />
      <Recebimentos />
      <Uso titulo="Vendas registradas por dia, em todas as lojas" />
    </>
  );
}

const diasSem = (c: ContaPlataforma) => (c.ultima_venda ? Math.round((Date.parse(hoje()) - Date.parse(hoje(new Date(c.ultima_venda)))) / 86_400_000) : null);

// uma linha por loja: vendeu hoje? está em dia? e o contato a um toque
function LojasAgora({ lista, abrir }: { lista: ContaPlataforma[]; abrir: (dono: string) => void }) {
  if (!lista.length) return null;
  const linhas = lista.filter((c) => c.status !== 'cancelada').map((c) => ({ c, dias: diasSem(c), cobrar: textoMensalidade(c) }));
  linhas.sort((a, b) => Number(!!b.cobrar) - Number(!!a.cobrar) || (b.dias ?? 999) - (a.dias ?? 999));
  return (
    <section className="section-band">
      <h2 className="section-title mb-2">Lojas agora</h2>
      {linhas.map(({ c, dias, cobrar }) => (
        <div key={c.dono_id} className="list-row flex-wrap">
          <button type="button" className="min-w-0 flex-1 basis-56 text-left" onClick={() => abrir(c.dono_id)}>
            <b className="block truncate">{c.lojas?.[0] ?? c.nome ?? c.email}</b>
            <span className="block text-xs text-muted-foreground">
              {dias === null ? 'Ainda não vendeu' : dias <= 0 ? 'Vendeu hoje' : dias === 1 ? 'Última venda ontem' : `Sem vender há ${dias} dias`}
              {c.status === 'cortesia' ? '' : ` · ${c.vence_em < hoje() ? 'venceu' : 'vence'} ${dataBR(c.vence_em)}`}
            </span>
          </button>
          <span className={`badge ${corSituacao[c.situacao]}`}>{c.status === 'cortesia' ? 'Cortesia' : nomeSituacao[c.situacao]}</span>
          {c.whatsapp && (
            <Button asChild size="sm" variant={cobrar ? 'default' : 'outline'}>
              <a href={linkWhatsApp(c.whatsapp, cobrar ?? `Olá, ${c.nome ?? ''}! Aqui é da Ecila Sistemas.`)} target="_blank" rel="noreferrer">
                {cobrar ? <HandCoins /> : <MessageCircle />}
                {cobrar ? 'Cobrar' : 'WhatsApp'}
              </a>
            </Button>
          )}
        </div>
      ))}
    </section>
  );
}

// o que entrou de mensalidade, mês a mês: serve para o controle e para declarar
function Recebimentos() {
  const { data } = useQuery({ queryKey: ['erp', 'plataforma', 'recebimentos'], queryFn: plataformaRecebimentos, retry: false });
  const [mes, setMes] = useState(hoje().slice(0, 7));
  if (!data) return null; // shortcut: sem a migração 029 a seção só não aparece
  const meses = [...new Set([hoje().slice(0, 7), ...data.map((r) => r.dia.slice(0, 7))])].sort().reverse();
  const doMes = data.filter((r) => r.dia.startsWith(mes));
  return (
    <section className="section-band">
      <h2 className="section-title mb-2">Mensalidades recebidas</h2>
      <div className="flex flex-wrap items-center gap-3 pb-2">
        <select className={`${selectCls} !w-auto`} aria-label="Mês" value={mes} onChange={(e) => setMes(e.target.value)}>
          {meses.map((m) => (
            <option key={m} value={m}>
              {`${m.slice(5)}/${m.slice(0, 4)}`}
            </option>
          ))}
        </select>
        <span className="flex-1 text-sm">
          Total: <b>{dinheiro(doMes.reduce((s, r) => s + r.valor, 0))}</b>
        </span>
        {doMes.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => baixar(`mensalidades-${mes}.csv`, csv(doMes.map((r) => ({ Dia: dataBR(r.dia), Loja: r.loja, Meses: r.meses, Origem: r.origem, Valor: r.valor }))))}
          >
            <Download />
            Baixar planilha
          </Button>
        )}
      </div>
      {doMes.length === 0 && <p className="pb-3 text-sm text-muted-foreground">Nada recebido neste mês.</p>}
      {doMes.map((r) => (
        <div key={r.id} className="list-row">
          <span className="min-w-0 flex-1">
            <b className="block truncate">{r.loja}</b>
            <span className="block text-xs text-muted-foreground">
              {dataBR(r.dia)} · {r.meses === 1 ? '1 mês' : `${r.meses} meses`} · {r.origem}
            </span>
          </span>
          <b>{dinheiro(r.valor)}</b>
        </div>
      ))}
    </section>
  );
}

// só a quantidade de vendas: o valor que a loja vende é dela
function Uso({ titulo, dono }: { titulo: string; dono?: string }) {
  const { data } = useQuery({ queryKey: ['erp', 'plataforma', 'uso', dono], queryFn: () => plataformaUso(dono), retry: false });
  if (!data) return null; // shortcut: sem a migração 026 o gráfico só não aparece
  const dados = data.map((d) => ({ rotulo: `${d.dia.slice(8, 10)}/${d.dia.slice(5, 7)}`, total: d.vendas }));
  const grafico = (
    <div className={dono ? 'h-36' : 'chart-frame'}>
      <Suspense>
        <GraficoDia dados={dados} cor="var(--primary)" nome="Vendas" formato={inteiro} />
      </Suspense>
    </div>
  );
  if (dono)
    return (
      <div>
        <p className="mb-1 text-sm font-medium">{titulo}</p>
        {grafico}
      </div>
    );
  return (
    <section className="section-band">
      <h2 className="section-title mb-2">{titulo}</h2>
      {grafico}
    </section>
  );
}

function Contas({ lista, abrir }: { lista: ContaPlataforma[]; abrir: (dono: string) => void }) {
  const [busca, setBusca] = useState('');
  const termo = busca.trim().toLowerCase();
  const filtradas = termo ? lista.filter((c) => [c.nome, c.email, ...(c.lojas ?? [])].some((t) => t?.toLowerCase().includes(termo))) : lista;
  return (
    <section className="section-band">
      <div className="mb-3">
        <Input className="max-w-sm" placeholder="Buscar loja, nome ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar conta" />
      </div>
      {filtradas.length === 0 && <p className="pb-3 text-sm text-muted-foreground">Nenhuma conta.</p>}
      {filtradas.map((c) => (
        <button key={c.dono_id} type="button" className="list-row w-full flex-wrap text-left" onClick={() => abrir(c.dono_id)}>
          <span className="min-w-0 flex-1 basis-56">
            <b className="block truncate">{c.lojas?.join(', ') || 'Sem loja ainda'}</b>
            <span className="block truncate text-xs text-muted-foreground">
              {[c.nome, c.email, c.segmento && ehSegmento(c.segmento) ? segmentos[c.segmento].nome : null].filter(Boolean).join(' · ')}
            </span>
            <span className="block text-xs text-muted-foreground">
              Desde {dataBR(c.criada_em.slice(0, 10))} · {c.vendas_30d} vendas em 30 dias
              {c.ultima_venda ? ` · última ${dataHora(c.ultima_venda)}` : ''}
              {c.obs ? ` · ${c.obs}` : ''}
            </span>
          </span>
          <span className="text-sm">
            {c.plano ?? '-'} · {nomeStatus[c.status]}
            {c.status !== 'cortesia' && <span className="block text-xs text-muted-foreground">vence {dataBR(c.vence_em)}</span>}
          </span>
          <span className={`badge ${corSituacao[c.situacao]}`}>{c.status === 'cortesia' ? 'Cortesia' : nomeSituacao[c.situacao]}</span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
        </button>
      ))}
    </section>
  );
}

// tudo de uma loja num lugar só: como ela está e os botões que resolvem o que o cliente costuma pedir
function Ficha({ conta: c, onClose, ir }: { conta: ContaPlataforma; onClose: () => void; ir: (tela: Aberta['tela']) => void }) {
  const qc = useQueryClient();
  const f = useQuery({ queryKey: ['erp', 'plataforma', 'loja', c.dono_id], queryFn: () => plataformaLoja(c.dono_id), retry: false });
  const [busy, setBusy] = useState(false);

  async function mandarEmail(email: string, tipo: 'senha' | 'confirmacao') {
    setBusy(true);
    const { error } =
      tipo === 'senha'
        ? await supabase.auth.resetPasswordForEmail(email, { redirectTo: voltar() })
        : await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: voltar() } });
    setBusy(false);
    if (error) return void toast.error(traduzir(error.message));
    toast.success(tipo === 'senha' ? `Link para criar outra senha enviado para ${email}` : `E-mail de confirmação enviado para ${email}`);
  }
  async function maisDias() {
    const d = new Date(`${c.vence_em > hoje() ? c.vence_em : hoje()}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 7);
    setBusy(true);
    const r = await rodar(() => plataformaAjustar({ data: { dono: c.dono_id, campos: { vence_em: hoje(d) } } }));
    setBusy(false);
    if (!r.ok) return;
    toast.success(`Agora vence em ${dataBR(hoje(d))}`);
    await qc.invalidateQueries({ queryKey: ['erp', 'plataforma'] });
    onClose();
  }

  const d = f.data;
  const linhas: [string, string][] = [
    ['Plano', `${c.plano ?? '-'} · ${nomeStatus[c.status]}${c.status === 'cortesia' ? '' : ` · vence ${dataBR(c.vence_em)}`}`],
    ['Última venda', c.ultima_venda ? dataHora(c.ultima_venda) : 'Ainda não vendeu'],
  ];
  if (d)
    linhas.push(
      ['Último login do dono', d.ultimo_acesso ? dataHora(d.ultimo_acesso) : 'Nunca entrou'],
      ['Produtos cadastrados', String(d.produtos)],
      ['Caixas abertos', d.caixas.map((x) => `${x.loja}, desde ${dataHora(x.desde)}`).join('; ') || 'Nenhum'],
      [
        'Notas em 30 dias',
        d.notas.autorizadas + d.notas.rejeitadas + d.notas.esperando === 0
          ? 'Nenhuma'
          : `Autorizadas ${d.notas.autorizadas}, rejeitadas ${d.notas.rejeitadas}, esperando internet ${d.notas.esperando}`,
      ],
    );
  if (d?.notas.ultimo_motivo) linhas.push(['Última rejeição', d.notas.ultimo_motivo]);

  return (
    <Modal open onClose={onClose} title={c.lojas?.join(', ') || 'Sem loja ainda'} description={[c.nome, c.email].filter(Boolean).join(' · ')}>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <div className="flex flex-wrap gap-2">
          {c.whatsapp && (
            <Button asChild variant="outline">
              <a href={linkWhatsApp(c.whatsapp, `Olá, ${c.nome ?? ''}! Aqui é da Ecila Sistemas.`)} target="_blank" rel="noreferrer">
                <MessageCircle />
                WhatsApp
              </a>
            </Button>
          )}
          {c.email && (
            <Button variant="outline" disabled={busy} onClick={() => void mandarEmail(c.email!, 'senha')}>
              <KeyRound />
              Mandar nova senha
            </Button>
          )}
          {c.email && d && !d.email_confirmado && (
            <Button variant="outline" disabled={busy} onClick={() => void mandarEmail(c.email!, 'confirmacao')}>
              <Mail />
              Reenviar confirmação
            </Button>
          )}
          {(c.status === 'teste' || c.status === 'ativa') && (
            <Button variant="outline" disabled={busy} onClick={() => void maisDias()}>
              <CalendarPlus />
              Dar mais 7 dias
            </Button>
          )}
          {c.whatsapp && textoMensalidade(c) && (
            <Button asChild>
              <a href={linkWhatsApp(c.whatsapp, textoMensalidade(c)!)} target="_blank" rel="noreferrer">
                <HandCoins />
                Cobrar
              </a>
            </Button>
          )}
          <Button variant="outline" onClick={() => ir('pagou')}>
            <Banknote />
            Registrar pagamento
          </Button>
          <Button variant="outline" onClick={() => ir('ajustar')}>
            <SlidersHorizontal />
            Mudar plano ou prazo
          </Button>
        </div>
        <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          {linhas.map(([k, v]) => (
            <Fragment key={k}>
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="min-w-0 break-words">{v}</dd>
            </Fragment>
          ))}
        </dl>
        {!!d?.equipe.length && (
          <div className="text-sm">
            <p className="mb-1 font-medium">Equipe</p>
            {d.equipe.map((e) => (
              <div key={e.email} className="flex items-center gap-2 py-1">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">
                    {e.nome}
                    {e.ativo ? '' : ' (desligado)'}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {e.email} · {e.ultimo_acesso ? `último login ${dataHora(e.ultimo_acesso)}` : 'nunca entrou'}
                  </span>
                </span>
                {e.ativo && (
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => void mandarEmail(e.email, 'senha')}>
                    Nova senha
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
        <Uso titulo="Vendas por dia" dono={c.dono_id} />
      </div>
    </Modal>
  );
}

const nomePedido = { aberto: 'Esperando você', respondido: 'Respondido', resolvido: 'Resolvido' } as const;

function Pedidos({ abrir, verTela }: { abrir: (dono: string) => void; verTela: (t: Tela) => void }) {
  const qc = useQueryClient();
  const { data, error } = useQuery(chamadosQuery);
  const atualizar = () => qc.invalidateQueries({ queryKey: chamadosQuery.queryKey });
  if (error) return <p className="mb-3 text-sm text-muted-foreground">Não foi possível carregar os pedidos: {error.message}</p>;
  if (!data) return <Loading />;
  const [abertos, resto] = [data.filter((c) => c.status === 'aberto'), data.filter((c) => c.status !== 'aberto')];
  async function marcar(c: Chamado, resolvido: boolean) {
    await rodar(() => plataformaChamadoResolvido(c.id, resolvido));
    await atualizar();
  }
  const pedido = (c: Chamado) => (
    <details key={c.id} className="border-b py-2 last:border-b-0" open={c.status === 'aberto' && abertos.length === 1}>
      <summary className="flex cursor-pointer flex-wrap items-center gap-2 py-1">
        <span className="min-w-0 flex-1 basis-56">
          <b className="block truncate">{c.loja ?? c.quem}</b>
          <span className="block truncate text-sm">{semCodigo(c.mensagens.at(-1)?.texto ?? '')}</span>
          <span className="block text-xs text-muted-foreground">
            {c.quem} · tela {c.tela} · {dataHora(c.mudou_em)}
          </span>
        </span>
        <span className={`badge ${c.status === 'aberto' ? 'bg-warning-soft' : c.status === 'resolvido' ? 'status-open' : ''}`}>{nomePedido[c.status]}</span>
      </summary>
      <div className="grid max-w-2xl gap-3 pt-2 pb-2">
        <Mensagens lista={c.mensagens} suporte />
        <EscreverMensagem
          rotulo="Escreva a resposta"
          botao="Responder"
          enviar={async (t) => {
            const r = await rodar(() => responderChamado(c.id, t));
            if (r.ok) toast.success('Resposta enviada. O cliente recebe o aviso no sistema.');
            await atualizar();
            return r.ok;
          }}
        >
          {(escrever) => (
            <select
              className={selectCls}
              aria-label="Resposta pronta"
              value=""
              onChange={(e) => {
                const r = [...PERGUNTAS_DO_SISTEMA, ...PERGUNTAS].find(([q]) => q === e.target.value)?.[1];
                if (r) escrever(r);
              }}
            >
              <option value="">Usar uma resposta pronta</option>
              {[...PERGUNTAS_DO_SISTEMA, ...PERGUNTAS].map(([q]) => (
                <option key={q}>{q}</option>
              ))}
            </select>
          )}
        </EscreverMensagem>
        <div className="flex flex-wrap gap-2">
          {c.status === 'aberto' && sessaoRemota(c.mensagens) && (
            <Button size="sm" onClick={() => verTela({ sessao: sessaoRemota(c.mensagens)!, loja: c.loja ?? c.quem })}>
              <MonitorPlay />
              Entrar no computador
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => abrir(c.dono_id)}>
            <Store />
            Ver a loja e resolver
          </Button>
          <Button size="sm" variant="outline" onClick={() => void marcar(c, c.status !== 'resolvido')}>
            {c.status === 'resolvido' ? 'Reabrir' : 'Marcar como resolvido'}
          </Button>
        </div>
      </div>
    </details>
  );
  return (
    <>
      <section className="section-band">
        <h2 className="section-title mb-2">Esperando resposta {abertos.length > 0 && <span className="badge bg-warning-soft">{abertos.length}</span>}</h2>
        {abertos.length === 0 && <p className="pb-3 text-sm text-muted-foreground">Nenhum pedido esperando. O cliente pede pelo botão Ajuda, no alto da tela dele.</p>}
        {abertos.map(pedido)}
      </section>
      {resto.length > 0 && (
        <section className="section-band">
          <h2 className="section-title mb-2">Já respondidos</h2>
          {resto.map(pedido)}
        </section>
      )}
    </>
  );
}

function Metric({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div className="metric-card">
      <p className="text-[13px] text-muted-foreground">{titulo}</p>
      <p className="metric-value mt-1">{valor}</p>
    </div>
  );
}

function RegistrarPagamento({ conta, onClose }: { conta: ContaPlataforma; onClose: () => void }) {
  const qc = useQueryClient();
  const [meses, setMeses] = useState('1');
  const [valor, setValor] = useState((conta.mensal ?? conta.preco) ? (conta.mensal ?? conta.preco)!.toFixed(2).replace('.', ',') : '');
  const [busy, setBusy] = useState(false);
  async function salvar(e: FormEvent) {
    e.preventDefault();
    const v = numero(valor);
    if (!(v > 0)) return toast.error('Informe o valor recebido');
    setBusy(true);
    const r = await rodar(() => plataformaRegistrar({ data: { dono: conta.dono_id, valor: v, meses: Number(meses) } }));
    setBusy(false);
    if (!r.ok) return;
    toast.success('Pagamento registrado: vencimento atualizado');
    await qc.invalidateQueries({ queryKey: ['erp', 'plataforma'] });
    onClose();
  }
  return (
    <Modal open onClose={onClose} title="Registrar pagamento" description={`Recebido de ${conta.lojas?.[0] ?? conta.email} por fora (dinheiro, transferência). Os meses contam a partir do vencimento, ou de hoje se já venceu.`}>
      <form onSubmit={salvar} className="grid gap-4">
        <Field label="Meses">
          <select className={selectCls} value={meses} onChange={(e) => setMeses(e.target.value)}>
            {[1, 2, 3, 6, 12].map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Valor recebido (R$)">
          <Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
        </Field>
        <Submit busy={busy}>Registrar</Submit>
      </form>
    </Modal>
  );
}

function AjustarConta({ conta, onClose }: { conta: ContaPlataforma; onClose: () => void }) {
  const qc = useQueryClient();
  const config = useQuery({ queryKey: ['erp', 'plataforma', 'config'], queryFn: plataformaConfig });
  const [planoId, setPlanoId] = useState(String(conta.plano_id ?? ''));
  const [status, setStatus] = useState<string>(conta.status);
  const [vence, setVence] = useState(conta.vence_em);
  const [obs, setObs] = useState(conta.obs ?? '');
  const [busy, setBusy] = useState(false);
  async function salvar(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await rodar(() =>
      plataformaAjustar({ data: { dono: conta.dono_id, campos: { ...(planoId ? { plano_id: Number(planoId) } : {}), status, vence_em: vence, obs } } }),
    );
    setBusy(false);
    if (!r.ok) return;
    toast.success('Conta atualizada');
    await qc.invalidateQueries({ queryKey: ['erp', 'plataforma'] });
    onClose();
  }
  return (
    <Modal open onClose={onClose} title="Ajustar conta" description={conta.lojas?.join(', ') || conta.email || undefined}>
      <form onSubmit={salvar} className="grid gap-4">
        <Field label="Plano">
          <select className={selectCls} value={planoId} onChange={(e) => setPlanoId(e.target.value)}>
            {(config.data?.planos ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome} ({dinheiro(p.preco)})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Situação">
          <select className={selectCls} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="teste">Ainda não pagou</option>
            <option value="ativa">Pagante</option>
            <option value="cortesia">Cortesia (não paga)</option>
            <option value="cancelada">Cancelada (só consulta)</option>
          </select>
        </Field>
        <Field label="Vence em">
          <Input type="date" value={vence} onChange={(e) => setVence(e.target.value)} required />
        </Field>
        <Field label="Anotação">
          <Input value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: paga todo dia 10" />
        </Field>
        <Submit busy={busy}>Salvar</Submit>
      </form>
      {conta.email && <ExcluirConta conta={conta} onFeito={onClose} />}
    </Modal>
  );
}

// pedido de exclusão (LGPD): digitar o e-mail evita apagar a conta errada
function ExcluirConta({ conta, onFeito }: { conta: ContaPlataforma; onFeito: () => void }) {
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  async function excluir() {
    setBusy(true);
    const r = await rodar(() => plataformaExcluirConta(conta.dono_id, email));
    setBusy(false);
    if (!r.ok) return;
    toast.success('Conta e dados excluídos');
    await qc.invalidateQueries({ queryKey: ['erp', 'plataforma'] });
    onFeito();
  }
  return (
    <details className="border-t pt-3 text-sm">
      <summary className="cursor-pointer text-destructive">Excluir a conta e todos os dados</summary>
      <div className="mt-3 grid gap-3">
        <p>Apaga lojas, vendas, clientes, notas fiscais e os logins da equipe. Não tem volta. Antes, confirme que o cliente baixou o backup e os XMLs das notas em Exportar.</p>
        <Field label={`Digite ${conta.email} para confirmar`}>
          <Input value={email} autoComplete="off" onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Button variant="destructive" className="h-11" disabled={busy || email.trim().toLowerCase() !== conta.email!.toLowerCase()} onClick={excluir}>
          Excluir para sempre
        </Button>
      </div>
    </details>
  );
}

// o que quebrou nos aparelhos das lojas (o aviso também chega no celular)
function Erros() {
  const qc = useQueryClient();
  const { data } = useQuery(errosQuery);
  if (!data) return null; // shortcut: sem a migração 023 a seção só não aparece
  async function resolver(id: number) {
    const r = await rodar(() => plataformaErroResolvido(id));
    if (r.ok) await qc.invalidateQueries({ queryKey: ['erp', 'plataforma', 'erros'] });
  }
  return (
    <section className="section-band">
      <h2 className="section-title mb-2">Erros nas lojas {data.length > 0 && <span className="badge bg-warning-soft">{data.length}</span>}</h2>
      {data.length === 0 && <p className="text-sm text-muted-foreground">Nenhum erro em aberto.</p>}
      {data.map((e) => (
        <div key={e.id} className="list-row flex-wrap">
          <span className="min-w-0 flex-1 basis-56">
            <b className="block break-words">{e.mensagem}</b>
            <span className="block text-xs text-muted-foreground">
              {[e.loja ?? e.quem, e.tela, `${e.vezes}x`, dataHora(e.ultimo_em)].filter(Boolean).join(' · ')}
            </span>
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              navigator.clipboard.writeText([e.mensagem, e.loja, e.tela, dataHora(e.ultimo_em), e.aparelho, e.detalhe].filter(Boolean).join('\n')).then(
                () => toast.success('Copiado. Cole na conversa com o Claude.'),
                () => toast.error('Não deu para copiar'),
              )
            }
          >
            Copiar
          </Button>
          <Button size="sm" variant="outline" onClick={() => void resolver(e.id)}>
            Resolvido
          </Button>
        </div>
      ))}
    </section>
  );
}

// quem pediu contato pelo formulário do site
function Interessados() {
  const qc = useQueryClient();
  const { data } = useQuery(interessadosQuery);
  if (!data) return null; // shortcut: sem a migração 021 a seção só não aparece
  const abertos = data.filter((i) => !i.atendido).length;
  async function marcar(id: number, atendido: boolean) {
    const r = await rodar(() => plataformaAtender({ data: { id, atendido } }));
    if (r.ok) await qc.invalidateQueries({ queryKey: ['erp', 'plataforma', 'interessados'] });
  }
  return (
    <section className="section-band">
      <h2 className="section-title mb-2">Pedidos de contato do site {abertos > 0 && <span className="badge bg-warning-soft">{abertos} novo(s)</span>}</h2>
      {data.length === 0 && <p className="text-sm text-muted-foreground">Ninguém pediu contato ainda. O formulário fica no fim de cada página do site.</p>}
      {data.map((i) => (
        <div key={i.id} className={`list-row flex-wrap ${i.atendido ? 'opacity-60' : ''}`}>
          <span className="min-w-0 flex-1 basis-56">
            <b className="block truncate">
              {i.nome}
              {i.loja ? ` · ${i.loja}` : ''}
            </b>
            <span className="block text-xs text-muted-foreground">
              {[i.cidade, i.ramo && ehSegmento(i.ramo) ? segmentos[i.ramo].nome : null, dataHora(i.criado_em)].filter(Boolean).join(' · ')}
            </span>
            {i.mensagem && <span className="block text-sm">{i.mensagem}</span>}
          </span>
          <Button asChild size="sm" variant="outline">
            <a href={linkWhatsApp(i.telefone, `Olá, ${i.nome}! Aqui é da Ecila Sistemas, recebi seu contato pelo site.`)} target="_blank" rel="noreferrer">
              <MessageCircle />
              WhatsApp
            </a>
          </Button>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={i.atendido} onChange={(e) => void marcar(i.id, e.target.checked)} />
            Atendido
          </label>
        </div>
      ))}
    </section>
  );
}

function Configuracoes() {
  const { data, isPending } = useQuery({ queryKey: ['erp', 'plataforma', 'config'], queryFn: plataformaConfig });
  if (isPending) return null;
  if (!data) return null;
  return <FormConfig key={JSON.stringify(data)} inicial={data} />;
}

type PlanoForm = { id?: number; nome: string; preco: string; nfce: boolean; ativo: boolean };

function FormConfig({ inicial }: { inicial: ConfigPlataforma }) {
  const qc = useQueryClient();
  const [c, setC] = useState({ ...inicial, pix_chave: inicial.pix_chave ?? '', pix_nome: inicial.pix_nome ?? '', whatsapp: inicial.whatsapp ?? '' });
  const [planos, setPlanos] = useState<PlanoForm[]>(
    inicial.planos.map((p: Plano) => ({ id: p.id, nome: p.nome, preco: p.preco.toFixed(2).replace('.', ','), nfce: !!p.nfce, ativo: p.ativo })),
  );
  const [busy, setBusy] = useState(false);
  const mudarPlano = (i: number, campos: Partial<PlanoForm>) => setPlanos((ps) => ps.map((p, j) => (j === i ? { ...p, ...campos } : p)));

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const lista = planos.filter((p) => p.nome.trim());
    if (lista.some((p) => !(numero(p.preco) >= 0))) return toast.error('Confira o preço dos planos');
    setBusy(true);
    const r = await rodar(() =>
      plataformaSalvarConfig({
        data: {
          ...c,
          planos: lista.map((p, i) => ({ id: p.id, nome: p.nome.trim(), preco: numero(p.preco), nfce: p.nfce, ativo: p.ativo, ordem: i + 1 })),
        },
      }),
    );
    setBusy(false);
    if (!r.ok) return;
    toast.success('Configurações salvas');
    await qc.invalidateQueries({ queryKey: ['erp'] });
  }

  const num = (k: 'dias_aviso' | 'dias_carencia') => (
    <Input type="number" min={0} value={c[k]} onChange={(e) => setC({ ...c, [k]: Number(e.target.value) })} />
  );

  return (
    <form onSubmit={salvar} className="section-band grid gap-4">
      <h2 className="section-title">Mensalidade</h2>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Chave Pix para receber">
          <Input value={c.pix_chave} onChange={(e) => setC({ ...c, pix_chave: e.target.value })} placeholder="CPF, e-mail, celular ou aleatória" />
        </Field>
        <Field label="Nome no Pix">
          <Input value={c.pix_nome} onChange={(e) => setC({ ...c, pix_nome: e.target.value })} />
        </Field>
        <Field label="Cidade no Pix">
          <Input value={c.pix_cidade} onChange={(e) => setC({ ...c, pix_cidade: e.target.value })} />
        </Field>
        {c.infinite_tag !== undefined && (
          <Field label="InfiniteTag (vazio: volta o Pix acima)">
            <Input value={c.infinite_tag ?? ''} onChange={(e) => setC({ ...c, infinite_tag: e.target.value })} placeholder="Seu nome na InfinitePay, sem $" />
          </Field>
        )}
        <Field label="WhatsApp do site (com DDD)">
          <Input inputMode="tel" value={c.whatsapp} onChange={(e) => setC({ ...c, whatsapp: e.target.value })} placeholder="84 99999-0000" />
        </Field>
        <Field label="Avisar quantos dias antes de vencer">{num('dias_aviso')}</Field>
        <Field label="Prazo depois de vencer (dias)">{num('dias_carencia')}</Field>
      </div>
      <div className="grid gap-2">
        <h3 className="font-semibold">Planos</h3>
        {planos.map((p, i) => (
          <div key={p.id ?? `novo-${i}`} className="grid grid-cols-2 items-end gap-2 md:grid-cols-[1fr_8rem_8rem_auto]">
            <Field label="Nome">
              <Input value={p.nome} onChange={(e) => mudarPlano(i, { nome: e.target.value })} />
            </Field>
            <Field label="Preço/mês por loja (R$)">
              <Input inputMode="decimal" value={p.preco} onChange={(e) => mudarPlano(i, { preco: e.target.value })} />
            </Field>
            <label className="flex h-10 items-center gap-2 text-sm">
              <input type="checkbox" checked={p.nfce} onChange={(e) => mudarPlano(i, { nfce: e.target.checked })} />
              Nota fiscal
            </label>
            <label className="flex h-10 items-center gap-2 text-sm">
              <input type="checkbox" checked={p.ativo} onChange={(e) => mudarPlano(i, { ativo: e.target.checked })} />
              À venda
            </label>
          </div>
        ))}
        <Button type="button" variant="outline" className="justify-self-start" onClick={() => setPlanos([...planos, { nome: '', preco: '', nfce: false, ativo: true }])}>
          <Plus />
          Novo plano
        </Button>
      </div>
      <div className="max-w-xs">
        <Submit busy={busy}>Salvar configurações</Submit>
      </div>
    </form>
  );
}
