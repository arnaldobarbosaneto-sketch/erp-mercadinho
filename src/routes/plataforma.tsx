import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { MessageCircle, Plus } from 'lucide-react';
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
  plataformaErroResolvido,
  plataformaErros,
  plataformaExcluirConta,
  plataformaInteressados,
  type ConfigPlataforma,
  type ContaPlataforma,
  type Plano,
} from '@/features/erp/api';
import { resumoPlataforma, useAssinatura } from '@/features/erp/assinatura';
import { dataBR, dataHora, dinheiro, numero } from '@/features/erp/format';
import { ehSegmento, segmentos } from '@/features/erp/segmentos';
import { Empty, Field, Loading, Modal, PageHeading, Submit } from '@/features/erp/shared';
import { linkWhatsApp } from '@/features/erp/whatsapp';


const selectCls = 'h-10 w-full rounded-md border bg-background px-3 text-sm';
const nomeSituacao = { ok: 'Em dia', avisar: 'Vence logo', atrasada: 'Atrasada', bloqueada: 'Só consulta' } as const;
const corSituacao = { ok: 'status-open', avisar: 'bg-warning-soft', atrasada: 'bg-warning-soft', bloqueada: 'bg-destructive text-white' } as const;
const nomeStatus = { teste: 'teste', ativa: 'pagante', cortesia: 'cortesia', cancelada: 'cancelada' } as const;

// dentro da loja: só para quem administra o sistema
export function Plataforma() {
  const { a } = useAssinatura();
  if (!a) return <Loading />;
  if (!a.admin) return <Empty title="Área do dono do sistema" description="Esta tela é só para quem administra o sistema." />;
  return <PainelSistema />;
}

export function PainelSistema() {
  const contas = useQuery({ queryKey: ['erp', 'plataforma', 'contas'], queryFn: plataformaContas });
  const [busca, setBusca] = useState('');
  const [ajustar, setAjustar] = useState<ContaPlataforma | null>(null);
  const [registrar, setRegistrar] = useState<ContaPlataforma | null>(null);
  const qc = useQueryClient();

  async function confirmar(id: number, ok: boolean) {
    const r = await rodar(() => plataformaConfirmar({ data: { id, ok } }));
    if (!r.ok) return;
    toast.success(ok ? 'Pagamento confirmado: vencimento atualizado' : 'Aviso de pagamento recusado');
    await qc.invalidateQueries({ queryKey: ['erp', 'plataforma'] });
  }

  const lista = contas.data ?? [];
  const r = resumoPlataforma(lista);
  const avisos = lista.filter((c) => c.informado);
  const termo = busca.trim().toLowerCase();
  const filtradas = termo ? lista.filter((c) => [c.nome, c.email, ...(c.lojas ?? [])].some((t) => t?.toLowerCase().includes(termo))) : lista;

  return (
    <>
      <PageHeading title="Painel do sistema" description="Quem usa, quem pagou e as regras da mensalidade." />
      {contas.isPending ? (
        <Loading />
      ) : contas.error ? (
        <Empty title="Não foi possível carregar as contas" description={contas.error.message} />
      ) : (
        <>
          <div className="kpis xl:!grid-cols-6">
            <Metric titulo="Contas" valor={String(r.contas)} />
            <Metric titulo="Vendendo na semana" valor={String(r.vendendo)} />
            <Metric titulo="Pagantes" valor={String(r.pagantes)} />
            <Metric titulo="Em teste" valor={String(r.teste)} />
            <Metric titulo="Atrasadas" valor={String(r.atrasadas)} />
            <Metric titulo="Mensalidades por mês" valor={dinheiro(r.mensal)} />
          </div>

          {avisos.length > 0 && (
            <section className="section-band">
              <h2 className="section-title mb-2">Avisaram que pagaram</h2>
              <p className="mb-2 text-sm text-muted-foreground">Confira no app do banco se o Pix caiu antes de confirmar.</p>
              {avisos.map((c) => (
                <div key={c.dono_id} className="list-row flex-wrap">
                  <span className="min-w-0 flex-1">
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
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="section-title">Contas</h2>
              <Input className="max-w-xs" placeholder="Buscar loja, nome ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar conta" />
            </div>
            {filtradas.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma conta.</p>}
            {filtradas.map((c) => (
              <div key={c.dono_id} className="list-row flex-wrap">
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
                  <span className="block text-xs text-muted-foreground">vence {dataBR(c.vence_em)}</span>
                </span>
                <span className={`badge ${corSituacao[c.situacao]}`}>{c.status === 'cortesia' ? 'Cortesia' : nomeSituacao[c.situacao]}</span>
                <span className="flex gap-1">
                  {c.whatsapp && (
                    <Button asChild size="sm" variant="ghost" aria-label="WhatsApp">
                      <a href={linkWhatsApp(c.whatsapp, `Olá, ${c.nome ?? ''}! Aqui é do sistema da sua loja.`)} target="_blank" rel="noreferrer">
                        <MessageCircle />
                      </a>
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => setRegistrar(c)}>
                    Pagou
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setAjustar(c)}>
                    Ajustar
                  </Button>
                </span>
              </div>
            ))}
          </section>
        </>
      )}
      <Erros />
      <Interessados />
      <Configuracoes />
      {registrar && <RegistrarPagamento conta={registrar} onClose={() => setRegistrar(null)} />}
      {ajustar && <AjustarConta conta={ajustar} onClose={() => setAjustar(null)} />}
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
            <option value="teste">Teste grátis</option>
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
  const { data } = useQuery({ queryKey: ['erp', 'plataforma', 'erros'], queryFn: plataformaErros, retry: false });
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
  const { data } = useQuery({ queryKey: ['erp', 'plataforma', 'interessados'], queryFn: plataformaInteressados, retry: false });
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

  const num = (k: 'dias_teste' | 'dias_aviso' | 'dias_carencia') => (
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
        <Field label="WhatsApp do site (com DDD)">
          <Input inputMode="tel" value={c.whatsapp} onChange={(e) => setC({ ...c, whatsapp: e.target.value })} placeholder="84 99999-0000" />
        </Field>
        <Field label="Dias de teste grátis (conta nova)">{num('dias_teste')}</Field>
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
