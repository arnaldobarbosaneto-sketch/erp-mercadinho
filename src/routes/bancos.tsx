import { createRoute } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeftRight, Landmark, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { lerValor, rodar } from '@/features/erp/acoes';
import { cenario, chamar, fazer, gravar, mesAtual, nomeMes, tabela } from '@/features/erp/avancado';
import { dataBR, dinheiro, hoje, numero } from '@/features/erp/format';
import { useLoja } from '@/features/erp/loja';
import { lojasQuery } from '@/features/erp/queries';
import { Empty, Field, Loading, Modal, PageHeading, Submit } from '@/features/erp/shared';
import { appRoute } from './root';

export const bancosRoute = createRoute({ getParentRoute: () => appRoute, path: 'bancos', component: Bancos });

type Banco = { id: string; nome: string; tipo: string; ativo: boolean; saldo: number; saldo_inicial: number };
type Recebivel = { id: string; forma: string; venda_em: string; previsto: string; bruto: number; taxa: number; liquido: number };
const abas = ['Saldos', 'Cartão', 'Empréstimos', 'Impostos', 'Indicadores', 'Ajustes'] as const;
const selectCls = 'h-10 w-full rounded-md border bg-background px-3 text-sm';

const bancosQuery = { queryKey: ['erp', 'bancos'], queryFn: () => chamar<Banco[]>('saldos_bancos') };
const configQuery = { queryKey: ['erp', 'financeiro-config'], queryFn: async () => (await tabela<Record<string, unknown>>('financeiro_config'))[0] ?? {} };

function Bancos() {
  const [aba, setAba] = useState<(typeof abas)[number]>('Saldos');
  return (
    <>
      <PageHeading title="Bancos e cartões" description="Saldo de cada conta, agenda do cartão, empréstimos, impostos e a saúde do dinheiro da loja." />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {abas.map((a) => (
          <Button key={a} size="sm" className="shrink-0" variant={a === aba ? 'default' : 'outline'} onClick={() => setAba(a)}>
            {a}
          </Button>
        ))}
      </div>
      {aba === 'Saldos' && <Saldos />}
      {aba === 'Cartão' && <Cartao />}
      {aba === 'Empréstimos' && <Emprestimos />}
      {aba === 'Impostos' && <Impostos />}
      {aba === 'Indicadores' && <Indicadores />}
      {aba === 'Ajustes' && <Ajustes />}
    </>
  );
}

const atualizar = (qc: ReturnType<typeof useQueryClient>) => qc.invalidateQueries({ queryKey: ['erp'] });

function EscolherBanco({ valor, onChange, bancos, vazio }: { valor: string; onChange: (v: string) => void; bancos: Banco[]; vazio?: string }) {
  return (
    <select className={selectCls} value={valor} onChange={(e) => onChange(e.target.value)} aria-label="Conta">
      {vazio !== undefined && <option value="">{vazio}</option>}
      {bancos.filter((b) => b.ativo).map((b) => (
        <option key={b.id} value={b.id}>
          {b.nome}
        </option>
      ))}
    </select>
  );
}

// ===== SALDOS =====
function Saldos() {
  const qc = useQueryClient();
  const { data, isPending } = useQuery(bancosQuery);
  const [modal, setModal] = useState<'novo' | 'mov' | 'transf' | null>(null);
  const [extrato, setExtrato] = useState<Banco | null>(null);
  if (isPending) return <Loading />;
  const bancos = data ?? [];
  const total = bancos.filter((b) => b.ativo).reduce((t, b) => t + Number(b.saldo), 0);
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Button onClick={() => setModal('novo')}>
          <Plus />
          Nova conta
        </Button>
        {bancos.length > 0 && (
          <>
            <Button variant="outline" onClick={() => setModal('mov')}>
              Lançar entrada ou saída
            </Button>
            <Button variant="outline" onClick={() => setModal('transf')} disabled={bancos.length < 2}>
              <ArrowLeftRight />
              Transferir
            </Button>
          </>
        )}
      </div>
      {bancos.length === 0 ? (
        <Empty title="Cadastre seus bancos, o cofre e a maquininha" description="Assim o sistema mostra quanto tem em cada lugar, recebe o cartão no banco certo e prevê o dinheiro das próximas semanas." />
      ) : (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            Total nas contas ativas: <b className="text-foreground">{dinheiro(total)}</b>
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {bancos.map((b) => (
              <button key={b.id} type="button" className={`metric-card text-left ${b.ativo ? '' : 'opacity-60'}`} onClick={() => setExtrato(b)}>
                <span className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Landmark className="size-4" />
                  {b.nome} · {b.tipo}
                </span>
                <span className={`mt-2 block text-2xl font-semibold ${Number(b.saldo) < 0 ? 'text-destructive' : ''}`}>{dinheiro(Number(b.saldo))}</span>
                <span className="text-xs text-muted-foreground">Toque para ver o extrato</span>
              </button>
            ))}
          </div>
        </>
      )}
      <NovoBanco open={modal === 'novo'} onClose={() => setModal(null)} onFeito={() => atualizar(qc)} />
      <Movimento open={modal === 'mov'} bancos={bancos} onClose={() => setModal(null)} onFeito={() => atualizar(qc)} />
      <Transferir open={modal === 'transf'} bancos={bancos} onClose={() => setModal(null)} onFeito={() => atualizar(qc)} />
      {extrato && <Extrato banco={extrato} onClose={() => setExtrato(null)} />}
    </>
  );
}

function Formulario({ busy, onSubmit, children, botao }: { busy: boolean; onSubmit: () => Promise<void>; children: ReactNode; botao: string }) {
  return (
    <form
      className="grid gap-4"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void onSubmit();
      }}
    >
      {children}
      <Submit busy={busy}>{botao}</Submit>
    </form>
  );
}

function NovoBanco({ open, onClose, onFeito }: { open: boolean; onClose: () => void; onFeito: () => void }) {
  const [nome, setNome] = useState('');
  const [tipo, setTipo] = useState('banco');
  const [saldo, setSaldo] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title="Nova conta" description="O saldo de hoje; daqui para frente o sistema soma e subtrai sozinho.">
      <Formulario
        busy={busy}
        botao="Salvar"
        onSubmit={async () => {
          const v = lerValor(saldo || '0', 'Saldo');
          if (v === null || !nome.trim()) return;
          setBusy(true);
          const r = await rodar(() => gravar('bancos', 'insert', { nome: nome.trim(), tipo, saldo_inicial: v }));
          setBusy(false);
          if (!r.ok) return;
          setNome('');
          setSaldo('');
          onFeito();
          onClose();
        }}
      >
        <Field label="Nome">
          <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Banco do Brasil, Cofre, Maquininha…" required />
        </Field>
        <Field label="Tipo">
          <select className={selectCls} value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="banco">Banco</option>
            <option value="cofre">Cofre</option>
            <option value="maquininha">Conta da maquininha</option>
            <option value="outro">Outro</option>
          </select>
        </Field>
        <Field label="Saldo hoje (R$)">
          <Input inputMode="decimal" value={saldo} onChange={(e) => setSaldo(e.target.value)} placeholder="0,00" />
        </Field>
      </Formulario>
    </Modal>
  );
}

function Movimento({ open, bancos, onClose, onFeito }: { open: boolean; bancos: Banco[]; onClose: () => void; onFeito: () => void }) {
  const [banco, setBanco] = useState('');
  const [entra, setEntra] = useState(false);
  const [valor, setValor] = useState('');
  const [desc, setDesc] = useState('');
  const [data, setData] = useState(hoje());
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title="Entrada ou saída" description="Tarifa do banco, rendimento, depósito, retirada… (contas a pagar se pagam no Financeiro).">
      <Formulario
        busy={busy}
        botao="Lançar"
        onSubmit={async () => {
          const v = lerValor(valor, 'Valor');
          if (v === null || !desc.trim()) return;
          setBusy(true);
          const r = await rodar(() =>
            gravar('banco_movimentos', 'insert', { banco_id: banco || bancos[0].id, valor: entra ? v : -v, descricao: desc.trim(), data }),
          );
          setBusy(false);
          if (!r.ok) return;
          setValor('');
          setDesc('');
          onFeito();
          onClose();
        }}
      >
        <EscolherBanco valor={banco} onChange={setBanco} bancos={bancos} />
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant={entra ? 'outline' : 'default'} onClick={() => setEntra(false)}>
            Saiu
          </Button>
          <Button type="button" variant={entra ? 'default' : 'outline'} onClick={() => setEntra(true)}>
            Entrou
          </Button>
        </div>
        <Field label="Valor (R$)">
          <Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} required />
        </Field>
        <Field label="Descrição">
          <Input value={desc} onChange={(e) => setDesc(e.target.value)} required />
        </Field>
        <Field label="Data">
          <Input type="date" value={data} onChange={(e) => setData(e.target.value)} />
        </Field>
      </Formulario>
    </Modal>
  );
}

function Transferir({ open, bancos, onClose, onFeito }: { open: boolean; bancos: Banco[]; onClose: () => void; onFeito: () => void }) {
  const [de, setDe] = useState('');
  const [para, setPara] = useState('');
  const [valor, setValor] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title="Transferir" description="Ex.: levar o dinheiro do cofre para o banco.">
      <Formulario
        busy={busy}
        botao="Transferir"
        onSubmit={async () => {
          const v = lerValor(valor, 'Valor');
          if (v === null) return;
          setBusy(true);
          const r = await rodar(() => fazer('transferir_entre_bancos', { p_de: de || bancos[0].id, p_para: para || bancos[1].id, p_valor: v }));
          setBusy(false);
          if (!r.ok) return;
          setValor('');
          onFeito();
          onClose();
        }}
      >
        <Field label="De">
          <EscolherBanco valor={de || bancos[0]?.id || ''} onChange={setDe} bancos={bancos} />
        </Field>
        <Field label="Para">
          <EscolherBanco valor={para || bancos[1]?.id || ''} onChange={setPara} bancos={bancos} />
        </Field>
        <Field label="Valor (R$)">
          <Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} required />
        </Field>
      </Formulario>
    </Modal>
  );
}

function Extrato({ banco, onClose }: { banco: Banco; onClose: () => void }) {
  const qc = useQueryClient();
  const [inicio, setInicio] = useState(mesAtual());
  const [fim, setFim] = useState(hoje());
  const q = useQuery({
    queryKey: ['erp', 'extrato-banco', banco.id, inicio, fim],
    queryFn: () => chamar<{ saldo_inicial: number; linhas: { data: string; descricao: string; valor: number; saldo: number }[] }>('extrato_banco', { p_banco: banco.id, p_inicio: inicio, p_fim: fim }),
  });
  return (
    <Modal open onClose={onClose} title={banco.nome} description={`Saldo agora: ${dinheiro(Number(banco.saldo))}`}>
      <div className="grid grid-cols-2 gap-2">
        <Input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} aria-label="De" />
        <Input type="date" value={fim} onChange={(e) => setFim(e.target.value)} aria-label="Até" />
      </div>
      {q.isPending ? (
        <Loading />
      ) : (
        <div className="grid text-sm">
          <p className="py-2 text-muted-foreground">Saldo anterior: {dinheiro(Number(q.data?.saldo_inicial ?? 0))}</p>
          {(q.data?.linhas ?? []).map((l, i) => (
            <div key={i} className="flex gap-2 border-b py-2">
              <span className="w-12 shrink-0 text-muted-foreground">{dataBR(l.data).slice(0, 5)}</span>
              <span className="min-w-0 flex-1">{l.descricao}</span>
              <span className={Number(l.valor) < 0 ? 'text-destructive' : 'text-success'}>{dinheiro(Number(l.valor))}</span>
              <span className="w-24 text-right tabular-nums">{dinheiro(Number(l.saldo))}</span>
            </div>
          ))}
        </div>
      )}
      <Button
        variant="ghost"
        onClick={async () => {
          const r = await rodar(() => gravar('bancos', 'update', { ativo: !banco.ativo }, { id: banco.id }));
          if (r.ok) {
            await atualizar(qc);
            onClose();
          }
        }}
      >
        {banco.ativo ? 'Desativar esta conta' : 'Reativar esta conta'}
      </Button>
    </Modal>
  );
}

// ===== CARTÃO =====
function Cartao() {
  const qc = useQueryClient();
  const bancos = useQuery(bancosQuery);
  const q = useQuery({
    queryKey: ['erp', 'recebiveis'],
    queryFn: () => tabela<Recebivel>('recebiveis', (x) => x.is('recebido_em', null).order('previsto').limit(2000)),
  });
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [banco, setBanco] = useState('');
  if (q.isPending || bancos.isPending) return <Loading />;
  const lista = q.data ?? [];
  if (!lista.length) return <Empty title="Nada a receber do cartão" description="Vendas no débito e no crédito aparecem aqui com a data em que o dinheiro cai e o valor sem a taxa." />;
  const dias = [...new Set(lista.map((r) => r.previsto))];
  const sel = lista.filter((r) => marcados.has(r.id));
  const hojeTxt = hoje();
  const alternar = (ids: string[], ligar: boolean) =>
    setMarcados((m) => {
      const n = new Set(m);
      ids.forEach((id) => (ligar ? n.add(id) : n.delete(id)));
      return n;
    });
  const bancoId = banco || bancos.data?.find((b) => b.ativo)?.id || '';

  async function receber() {
    if (!bancoId) return alert('Cadastre o banco em Saldos primeiro');
    const r = await rodar(() => fazer('receber_recebiveis', { p_ids: [...marcados], p_banco: bancoId }));
    if (r.ok) {
      setMarcados(new Set());
      await atualizar(qc);
    }
  }
  async function antecipar() {
    if (!bancoId) return alert('Cadastre o banco em Saldos primeiro');
    const s = await chamar<{ liquido: number; custo: number; recebe: number; taxa_mes: number }>('simular_antecipacao', { p_ids: [...marcados] });
    if (!confirm(`Antecipar ${dinheiro(Number(s.liquido))} custa ${dinheiro(Number(s.custo))} (${s.taxa_mes}% ao mês). Você recebe hoje ${dinheiro(Number(s.recebe))}. Confirmar?`)) return;
    const r = await rodar(() => fazer('antecipar_recebiveis', { p_ids: [...marcados], p_banco: bancoId }));
    if (r.ok) {
      setMarcados(new Set());
      await atualizar(qc);
    }
  }

  return (
    <>
      <p className="mb-3 text-sm text-muted-foreground">
        A receber: <b className="text-foreground">{dinheiro(lista.reduce((t, r) => t + Number(r.liquido), 0))}</b> já sem as taxas. Marque o que caiu no extrato do banco.
      </p>
      <div className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2">
        <span className="text-sm">
          {sel.length} marcado(s) · {dinheiro(sel.reduce((t, r) => t + Number(r.liquido), 0))}
        </span>
        <div className="w-44">
          <EscolherBanco valor={bancoId} onChange={setBanco} bancos={bancos.data ?? []} />
        </div>
        <Button size="sm" disabled={!sel.length} onClick={receber}>
          Caiu no banco
        </Button>
        <Button size="sm" variant="outline" disabled={!sel.some((r) => r.previsto > hojeTxt)} onClick={antecipar}>
          Simular antecipação
        </Button>
      </div>
      {dias.map((d) => {
        const doDia = lista.filter((r) => r.previsto === d);
        const todos = doDia.every((r) => marcados.has(r.id));
        return (
          <section key={d} className="metric-card mb-2">
            <label className="flex items-center gap-2 font-medium">
              <input type="checkbox" checked={todos} onChange={(e) => alternar(doDia.map((r) => r.id), e.target.checked)} />
              <span className={d < hojeTxt ? 'text-destructive' : ''}>
                {dataBR(d)} {d < hojeTxt && '(atrasado)'}
              </span>
              <span className="ml-auto">{dinheiro(doDia.reduce((t, r) => t + Number(r.liquido), 0))}</span>
            </label>
            <div className="mt-1 grid gap-1 pl-6 text-sm text-muted-foreground">
              {doDia.map((r) => (
                <label key={r.id} className="flex items-center gap-2">
                  <input type="checkbox" checked={marcados.has(r.id)} onChange={(e) => alternar([r.id], e.target.checked)} />
                  {r.forma === 'debito' ? 'Débito' : 'Crédito'} de {dataBR(r.venda_em).slice(0, 5)} · {dinheiro(Number(r.bruto))} − taxa {dinheiro(Number(r.taxa))}
                  <span className="ml-auto text-foreground">{dinheiro(Number(r.liquido))}</span>
                </label>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

// ===== EMPRÉSTIMOS =====
type Parcela = { n: number; parcela: number; juros: number; amortizacao: number; saldo: number };
function Emprestimos() {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const bancos = useQuery(bancosQuery);
  const [f, setF] = useState({ descricao: '', valor: '', taxa: '', parcelas: '12', sistema: 'price', primeiro: hoje(), banco: '' });
  const [tab, setTab] = useState<Parcela[] | null>(null);
  const [busy, setBusy] = useState(false);
  const mudar = (k: keyof typeof f, v: string) => {
    setF((x) => ({ ...x, [k]: v }));
    setTab(null);
  };
  const args = () => ({ p_valor: numero(f.valor), p_taxa_mes: numero(f.taxa || '0'), p_parcelas: Number(f.parcelas), p_sistema: f.sistema });
  return (
    <div className="grid max-w-2xl gap-4">
      <p className="text-sm text-muted-foreground">Simule antes de assinar. Ao lançar, cada parcela vira uma conta a pagar (categoria Empréstimos).</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Valor (R$)">
          <Input inputMode="decimal" value={f.valor} onChange={(e) => mudar('valor', e.target.value)} />
        </Field>
        <Field label="Juros ao mês (%)">
          <Input inputMode="decimal" value={f.taxa} onChange={(e) => mudar('taxa', e.target.value)} placeholder="2,5" />
        </Field>
        <Field label="Parcelas">
          <Input inputMode="numeric" value={f.parcelas} onChange={(e) => mudar('parcelas', e.target.value)} />
        </Field>
        <Field label="Sistema">
          <select className={selectCls} value={f.sistema} onChange={(e) => mudar('sistema', e.target.value)}>
            <option value="price">Price (parcelas iguais)</option>
            <option value="sac">SAC (parcelas que diminuem)</option>
          </select>
        </Field>
      </div>
      <Button
        variant="outline"
        onClick={async () => {
          const r = await rodar(() => fazer('tabela_emprestimo', args()));
          if (r.ok) setTab(r.data as Parcela[]);
        }}
      >
        Simular
      </Button>
      {tab && (
        <>
          <div className="grid grid-cols-3 gap-2 text-center text-sm">
            <div className="metric-card">
              1ª parcela
              <b className="block text-lg">{dinheiro(tab[0].parcela)}</b>
            </div>
            <div className="metric-card">
              Juros no total
              <b className="block text-lg">{dinheiro(tab.reduce((t, p) => t + p.juros, 0))}</b>
            </div>
            <div className="metric-card">
              Paga no total
              <b className="block text-lg">{dinheiro(tab.reduce((t, p) => t + p.parcela, 0))}</b>
            </div>
          </div>
          <div className="max-h-72 overflow-y-auto rounded-lg border bg-card text-sm">
            {tab.map((p) => (
              <div key={p.n} className="flex gap-2 border-b px-3 py-1.5 tabular-nums">
                <span className="w-8">{p.n}ª</span>
                <span className="flex-1">{dinheiro(p.parcela)}</span>
                <span className="w-28 text-muted-foreground">juros {dinheiro(p.juros)}</span>
                <span className="w-28 text-right text-muted-foreground">deve {dinheiro(p.saldo)}</span>
              </div>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Nome do empréstimo">
              <Input value={f.descricao} onChange={(e) => setF((x) => ({ ...x, descricao: e.target.value }))} placeholder="Capital de giro BB" />
            </Field>
            <Field label="1ª parcela vence">
              <Input type="date" value={f.primeiro} onChange={(e) => setF((x) => ({ ...x, primeiro: e.target.value }))} />
            </Field>
            <Field label="Dinheiro entrou em">
              <EscolherBanco valor={f.banco} onChange={(v) => setF((x) => ({ ...x, banco: v }))} bancos={bancos.data ?? []} vazio="Não registrar" />
            </Field>
          </div>
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const r = await rodar(() =>
                fazer('criar_emprestimo', { p_loja_id: loja.id, p_descricao: f.descricao, ...args(), p_primeiro: f.primeiro, p_banco: f.banco || null }),
              );
              setBusy(false);
              if (r.ok) {
                alert(`${r.data} parcelas lançadas em Contas a pagar`);
                setTab(null);
                await atualizar(qc);
              }
            }}
          >
            Lançar o empréstimo
          </Button>
        </>
      )}
    </div>
  );
}

// ===== IMPOSTOS =====
type Imposto = { regime: string; faturamento_mes: number; rbt12: number; faturamento_ano: number; aliquota: number | null; valor: number; vencimento: string; limite_mei: number; aviso: string | null };
function Impostos() {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const [mes, setMes] = useState(mesAtual());
  const cfg = useQuery(configQuery);
  const q = useQuery({ queryKey: ['erp', 'impostos', mes], queryFn: () => chamar<Imposto>('impostos', { p_mes: mes }) });
  const [das, setDas] = useState<string | null>(null);
  async function salvar(campos: Record<string, unknown>) {
    const r = await rodar(() => gravar('financeiro_config', 'upsert', campos));
    if (r.ok) await atualizar(qc);
  }
  if (q.isPending || cfg.isPending) return <Loading />;
  const i = q.data!;
  return (
    <div className="grid max-w-xl gap-4">
      <Field label="Regime da empresa">
        <select className={selectCls} value={i.regime} onChange={(e) => salvar({ regime: e.target.value })}>
          <option value="simples">Simples Nacional (comércio)</option>
          <option value="mei">MEI</option>
          <option value="nenhum">Não calcular</option>
        </select>
      </Field>
      {i.regime === 'mei' && (
        <Field label="Valor do DAS do MEI (R$)">
          <div className="flex gap-2">
            <Input inputMode="decimal" value={das ?? String(cfg.data?.das_mei ?? '')} onChange={(e) => setDas(e.target.value)} />
            <Button variant="outline" onClick={() => das !== null && salvar({ das_mei: numero(das) })}>
              Salvar
            </Button>
          </div>
        </Field>
      )}
      <Field label="Mês">
        <Input type="month" value={mes.slice(0, 7)} onChange={(e) => e.target.value && setMes(`${e.target.value}-01`)} />
      </Field>
      {i.aviso && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{i.aviso}</p>}
      <section className="metric-card grid gap-1 text-sm">
        <Linha r="Vendeu no mês" v={dinheiro(Number(i.faturamento_mes))} />
        {i.regime === 'simples' && <Linha r="Faturamento dos 12 meses anteriores" v={dinheiro(Number(i.rbt12))} />}
        {i.regime === 'simples' && <Linha r="Alíquota efetiva" v={`${String(i.aliquota).replace('.', ',')}%`} />}
        {i.regime === 'mei' && <Linha r={`Vendido no ano (limite ${dinheiro(Number(i.limite_mei))})`} v={dinheiro(Number(i.faturamento_ano))} />}
        <Linha r="DAS estimado" v={<b>{dinheiro(Number(i.valor))}</b>} />
        <Linha r="Vence" v={dataBR(i.vencimento)} />
      </section>
      <p className="text-xs text-muted-foreground">
        Estimativa pelo Anexo I do Simples (comércio), sem ICMS-ST, sem receitas de outros anexos e sem mudanças de faixa no meio do ano. Confira com o seu contador.
      </p>
      <Button
        disabled={Number(i.valor) <= 0}
        onClick={async () => {
          const r = await rodar(() => fazer('lancar_imposto', { p_mes: mes, p_loja_id: loja.id }));
          if (r.ok) {
            alert('DAS lançado em Contas a pagar');
            await atualizar(qc);
          }
        }}
      >
        Lançar o DAS em Contas a pagar
      </Button>
    </div>
  );
}
const Linha = ({ r, v }: { r: string; v: ReactNode }) => (
  <div className="flex justify-between gap-2 border-b py-1.5 last:border-0">
    <span className="text-muted-foreground">{r}</span>
    <span>{v}</span>
  </div>
);

// ===== INDICADORES =====
type Giro = { estoque: number; a_receber: number; a_pagar: number; bancos: number; capital_giro: number; pme: number | null; pmr: number | null; pmp: number | null; ciclo: number | null };
type Dia = { dia: string; pagar: number; receber: number; cartao: number; contas: number };
function Indicadores() {
  const g = useQuery({ queryKey: ['erp', 'giro'], queryFn: () => chamar<Giro>('indicadores_giro') });
  const [mes, setMes] = useState(mesAtual());
  const cal = useQuery({ queryKey: ['erp', 'calendario', mes], queryFn: () => chamar<Dia[]>('calendario_financeiro', { p_mes: mes }) });
  const dre = useQuery({
    queryKey: ['erp', 'dre-base'],
    queryFn: () => chamar<Record<string, number>>('dre', { p_inicio: mesAtual(), p_fim: hoje() }),
  });
  const [vendas, setVendas] = useState(10);
  const [custo, setCusto] = useState(0);
  if (g.isPending) return <Loading />;
  const x = g.data!;
  const dias = (n: number | null) => (n == null ? '—' : `${n} dias`);
  const c = dre.data
    ? cenario({ receita: Number(dre.data.receita_liquida), cmv: Number(dre.data.cmv), despesas: Number(dre.data.despesas) + Number(dre.data.taxas) + Number(dre.data.perdas) }, vendas, custo)
    : null;
  return (
    <div className="grid gap-5">
      <section>
        <h2 className="mb-2 font-semibold">Capital de giro</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            ['Estoque a custo', x.estoque],
            ['A receber', x.a_receber],
            ['Nos bancos', x.bancos],
            ['A pagar', -x.a_pagar],
            ['Capital de giro', x.capital_giro],
          ].map(([r, v]) => (
            <div key={r as string} className="metric-card">
              <span className="text-xs text-muted-foreground">{r}</span>
              <b className={`block text-lg ${Number(v) < 0 ? 'text-destructive' : ''}`}>{dinheiro(Number(v))}</b>
            </div>
          ))}
        </div>
      </section>
      <section className="metric-card grid gap-1 text-sm">
        <h2 className="font-semibold">Prazos médios (últimos 90 dias)</h2>
        <Linha r="Mercadoria parada no estoque (PME)" v={dias(x.pme)} />
        <Linha r="Para receber dos clientes e do cartão (PMR)" v={dias(x.pmr)} />
        <Linha r="Para pagar os fornecedores (PMP)" v={dias(x.pmp)} />
        <Linha r="Ciclo do dinheiro (PME + PMR − PMP)" v={<b>{dias(x.ciclo)}</b>} />
        <p className="pt-1 text-xs text-muted-foreground">Quanto menor o ciclo, menos dinheiro a loja precisa ter parado para girar.</p>
      </section>
      {c && (
        <section className="metric-card grid gap-3 text-sm">
          <h2 className="font-semibold">E se… (sobre o mês até hoje)</h2>
          <label className="grid gap-1">
            Vender {vendas > 0 ? '+' : ''}
            {vendas}%
            <input type="range" min={-30} max={50} value={vendas} onChange={(e) => setVendas(Number(e.target.value))} />
          </label>
          <label className="grid gap-1">
            Custo das mercadorias {custo > 0 ? '+' : ''}
            {custo}%
            <input type="range" min={-20} max={30} value={custo} onChange={(e) => setCusto(Number(e.target.value))} />
          </label>
          <Linha r="Lucro previsto" v={<b>{dinheiro(c.lucro)}</b>} />
          <Linha r="Diferença" v={<span className={c.diferenca < 0 ? 'text-destructive' : 'text-success'}>{dinheiro(c.diferenca)}</span>} />
        </section>
      )}
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">Calendário de {nomeMes(mes)}</h2>
          <Input type="month" className="w-40" value={mes.slice(0, 7)} onChange={(e) => e.target.value && setMes(`${e.target.value}-01`)} />
        </div>
        {!cal.data?.length ? (
          <Empty title="Nada marcado neste mês" />
        ) : (
          <div className="grid gap-1 text-sm">
            {cal.data.map((d) => (
              <div key={d.dia} className="flex gap-3 rounded-lg border bg-card px-3 py-2">
                <b className="w-12">{dataBR(d.dia).slice(0, 5)}</b>
                <span className="flex-1 text-destructive">{Number(d.pagar) > 0 && `paga ${dinheiro(Number(d.pagar))}`}</span>
                <span className="flex-1 text-success">{Number(d.receber) + Number(d.cartao) > 0 && `recebe ${dinheiro(Number(d.receber) + Number(d.cartao))}`}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

// ===== AJUSTES =====
function Ajustes() {
  const qc = useQueryClient();
  const cfg = useQuery(configQuery);
  const lojas = useQuery(lojasQuery());
  const margens = useQuery({ queryKey: ['erp', 'margens'], queryFn: () => tabela<{ categoria: string; margem: number }>('margens_alvo', (q) => q.order('categoria')) });
  const [ate, setAte] = useState('');
  const [cat, setCat] = useState('');
  const [mg, setMg] = useState('');
  if (cfg.isPending || lojas.isPending) return <Loading />;
  const c = cfg.data ?? {};
  async function salvar(campos: Record<string, unknown>) {
    const r = await rodar(() => gravar('financeiro_config', 'upsert', campos));
    if (r.ok) await atualizar(qc);
  }
  const Num = ({ k, r, def }: { k: string; r: string; def: number }) => (
    <Field label={r}>
      <Input inputMode="decimal" defaultValue={String(c[k] ?? def).replace('.', ',')} onBlur={(e) => salvar({ [k]: numero(e.target.value) })} />
    </Field>
  );
  return (
    <div className="grid max-w-xl gap-5">
      <section className="metric-card grid gap-3">
        <h2 className="font-semibold">Juros e taxas</h2>
        <div className="grid grid-cols-2 gap-3">
          <Num k="multa_atraso" r="Multa por atraso (%)" def={2} />
          <Num k="juros_mes" r="Juros por atraso (% ao mês)" def={1} />
          <Num k="antecipacao_mes" r="Antecipação do cartão (% ao mês)" def={2.5} />
          <Num k="margem_alvo" r="Margem desejada padrão (%)" def={30} />
        </div>
      </section>
      <section className="metric-card grid gap-3">
        <h2 className="font-semibold">Quando o cartão cai (dias)</h2>
        {(lojas.data ?? []).map((l) => {
          const lj = l as typeof l & { prazo_debito?: number; prazo_credito?: number };
          const salvarLoja = async (campos: Record<string, unknown>) => {
            const r = await rodar(() => gravar('lojas', 'update', campos, { id: l.id }));
            if (r.ok) await atualizar(qc);
          };
          return (
            <div key={l.id} className="grid grid-cols-[1fr_6rem_6rem] items-end gap-2 text-sm">
              <span className="pb-2">{l.nome}</span>
              <Field label="Débito">
                <Input inputMode="numeric" defaultValue={lj.prazo_debito ?? 1} onBlur={(e) => salvarLoja({ prazo_debito: Number(e.target.value) })} />
              </Field>
              <Field label="Crédito">
                <Input inputMode="numeric" defaultValue={lj.prazo_credito ?? 30} onBlur={(e) => salvarLoja({ prazo_credito: Number(e.target.value) })} />
              </Field>
            </div>
          );
        })}
        <p className="text-xs text-muted-foreground">As taxas da maquininha ficam em Lojas. Vale para as próximas vendas.</p>
      </section>
      <section className="metric-card grid gap-3">
        <h2 className="font-semibold">Margem desejada por categoria</h2>
        {(margens.data ?? []).map((m) => (
          <div key={m.categoria} className="flex items-center gap-2 text-sm">
            <span className="flex-1">{m.categoria}</span>
            <span>{String(m.margem).replace('.', ',')}%</span>
            <Button size="sm" variant="ghost" onClick={async () => (await rodar(() => gravar('margens_alvo', 'delete', null, { categoria: m.categoria }))).ok && atualizar(qc)}>
              Tirar
            </Button>
          </div>
        ))}
        <div className="flex gap-2">
          <Input value={cat} onChange={(e) => setCat(e.target.value)} placeholder="Categoria (ex.: Bebidas)" />
          <Input className="w-24" inputMode="decimal" value={mg} onChange={(e) => setMg(e.target.value)} placeholder="%" />
          <Button
            variant="outline"
            onClick={async () => {
              if (!cat.trim() || !mg) return;
              const r = await rodar(() => gravar('margens_alvo', 'upsert', { categoria: cat.trim(), margem: numero(mg) }));
              if (r.ok) {
                setCat('');
                setMg('');
                await atualizar(qc);
              }
            }}
          >
            Pôr
          </Button>
        </div>
      </section>
      <section className="metric-card grid gap-3">
        <h2 className="font-semibold">Fechar o mês</h2>
        <p className="text-sm text-muted-foreground">
          {c.fechado_ate ? `Fechado até ${dataBR(String(c.fechado_ate))}: nada pago até essa data pode ser mudado.` : 'Nada fechado. Depois de conferir com o contador, feche para ninguém mudar o passado.'}
        </p>
        <div className="flex gap-2">
          <Input type="date" value={ate} max={hoje()} onChange={(e) => setAte(e.target.value)} />
          <Button disabled={!ate} onClick={async () => (await rodar(() => fazer('fechar_financeiro', { p_ate: ate }))).ok && atualizar(qc)}>
            Fechar até esta data
          </Button>
        </div>
        {Boolean(c.fechado_ate) && (
          <Button variant="ghost" onClick={async () => confirm('Reabrir o financeiro?') && (await rodar(() => fazer('fechar_financeiro', { p_ate: null }))).ok && atualizar(qc)}>
            Reabrir
          </Button>
        )}
      </section>
    </div>
  );
}
