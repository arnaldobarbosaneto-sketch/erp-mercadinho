import { Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { confirmar } from '@/features/erp/confirmar';
import { useState } from 'react';
import { toast } from 'sonner';
import { Check, Clock, Pin, Plus, Printer, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAcesso } from '@/features/erp/acesso';
import { lerValor, rodar } from '@/features/erp/acoes';
import { chamar, fazer, gravar, horas, mesAtual, mudarMes, nomeMes, tabela } from '@/features/erp/avancado';
import { Assinatura, Folha as FolhaA4 } from '@/features/erp/documentos';
import { dataBR, dataHora, dinheiro, hoje, numero } from '@/features/erp/format';
import { useLoja } from '@/features/erp/loja';
import { Empty, Field, Loading, Modal, PageHeading } from '@/features/erp/shared';
import { pontoRoute } from './pessoal.rota';


type Pessoa = { usuario_id: string; nome: string; ativo: boolean; salario: number; jornada_min: number; comissao_pct: number; nascimento: string | null; telefone: string | null };
type Espelho = { pessoa: string; trabalhado: number; previsto: number; banco_horas: number; atrasos: number; faltas: number;
  dias: { dia: string; batidas: { tipo: string; hora: string; corrigido: boolean }[]; trabalhado: number; previsto: number; saldo: number; atraso: number; falta: boolean; ausencia: string | null }[] };
const sel = 'h-10 w-full rounded-md border bg-background px-3 text-sm';
const semana = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const nomeBatida: Record<string, string> = { entrada: 'Entrada', saida_intervalo: 'Saída para o intervalo', volta_intervalo: 'Volta do intervalo', saida: 'Saída' };
const nomeAusencia: Record<string, string> = { falta: 'Falta', folga: 'Folga', atestado: 'Atestado', ferias: 'Férias' };
const equipeQuery = { queryKey: ['erp', 'equipe-lista'], queryFn: () => tabela<Pessoa>('equipe', (x) => x.order('nome')) };
const atualizar = (qc: ReturnType<typeof useQueryClient>) => qc.invalidateQueries({ queryKey: ['erp'] });

const abas = ['Hoje', 'Pessoas', 'Escala', 'Ponto', 'Folgas e faltas', 'Vales', 'Folha', 'Desempenho'] as const;
export function Pessoal() {
  const [aba, setAba] = useState<(typeof abas)[number]>('Hoje');
  const equipe = useQuery(equipeQuery);
  if (equipe.isPending) return <Loading />;
  const pessoas = (equipe.data ?? []).filter((p) => p.ativo);
  return (
    <>
      <PageHeading title="Pessoal" description="Ponto, escala, folgas, vales, folha com comissão e o desempenho de quem trabalha no caixa." />
      {!pessoas.length ? (
        <Empty title="Ninguém na equipe ainda" description="Convide quem trabalha no caixa em Equipe.">
          <Button asChild>
            <Link to="/equipe">Ir para Equipe</Link>
          </Button>
        </Empty>
      ) : (
        <>
          <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
            {abas.map((a) => (
              <Button key={a} size="sm" className="shrink-0" variant={a === aba ? 'default' : 'outline'} onClick={() => setAba(a)}>
                {a}
              </Button>
            ))}
          </div>
          {aba === 'Hoje' && <Hoje />}
          {aba === 'Pessoas' && <Pessoas pessoas={pessoas} />}
          {aba === 'Escala' && <Escala pessoas={pessoas} />}
          {aba === 'Ponto' && <PontoDono pessoas={pessoas} />}
          {aba === 'Folgas e faltas' && <Ausencias pessoas={pessoas} />}
          {aba === 'Vales' && <Vales pessoas={pessoas} />}
          {aba === 'Folha' && <Folha />}
          {aba === 'Desempenho' && <Desempenho />}
        </>
      )}
    </>
  );
}

function Hoje() {
  const q = useQuery({ queryKey: ['erp', 'equipe-hoje'], queryFn: () => chamar<{ nome: string; entrada: string | null; saida: string | null; ausencia: string | null; ultimo: string | null; chegou: string | null }[]>('equipe_hoje') });
  if (q.isPending) return <Loading />;
  return (
    <div className="grid max-w-xl gap-2">
      {(q.data ?? []).map((p) => (
        <div key={p.nome} className="list-row">
          <Clock className="size-5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{p.nome}</span>
            <span className="block text-xs text-muted-foreground">{p.entrada ? `Escala ${p.entrada.slice(0, 5)}–${p.saida?.slice(0, 5)}` : 'Sem escala hoje'}</span>
          </span>
          <span className="text-sm">
            {p.ausencia
              ? nomeAusencia[p.ausencia]
              : p.ultimo === 'saida'
                ? 'Já saiu'
                : p.ultimo === 'saida_intervalo'
                  ? 'No intervalo'
                  : p.chegou
                    ? `Chegou ${p.chegou}`
                    : p.entrada
                      ? 'Não chegou'
                      : '—'}
          </span>
        </div>
      ))}
    </div>
  );
}

function Pessoas({ pessoas }: { pessoas: Pessoa[] }) {
  const qc = useQueryClient();
  const salvar = async (id: string, campos: Record<string, unknown>) => {
    const r = await rodar(() => gravar('equipe', 'update', campos, { usuario_id: id }));
    if (r.ok) await atualizar(qc);
  };
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {pessoas.map((p) => (
        <section key={p.usuario_id} className="metric-card grid gap-3">
          <h2 className="font-semibold">{p.nome}</h2>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Salário (R$)">
              <Input inputMode="decimal" defaultValue={String(p.salario).replace('.', ',')} onBlur={(e) => salvar(p.usuario_id, { salario: numero(e.target.value || '0') })} />
            </Field>
            <Field label="Comissão (% das vendas)">
              <Input inputMode="decimal" defaultValue={String(p.comissao_pct).replace('.', ',')} onBlur={(e) => salvar(p.usuario_id, { comissao_pct: numero(e.target.value || '0') })} />
            </Field>
            <Field label="Jornada por dia (horas)">
              <Input inputMode="decimal" defaultValue={String(p.jornada_min / 60).replace('.', ',')} onBlur={(e) => salvar(p.usuario_id, { jornada_min: Math.round(numero(e.target.value || '0') * 60) })} />
            </Field>
            <Field label="Nascimento">
              <Input type="date" defaultValue={p.nascimento ?? ''} onBlur={(e) => salvar(p.usuario_id, { nascimento: e.target.value || null })} />
            </Field>
            <Field label="WhatsApp">
              <Input inputMode="tel" defaultValue={p.telefone ?? ''} onBlur={(e) => salvar(p.usuario_id, { telefone: e.target.value.trim() || null })} />
            </Field>
          </div>
        </section>
      ))}
    </div>
  );
}

function Escala({ pessoas }: { pessoas: Pessoa[] }) {
  const qc = useQueryClient();
  const [quem, setQuem] = useState(pessoas[0].usuario_id);
  const q = useQuery({ queryKey: ['erp', 'escala', quem], queryFn: () => tabela<{ dia_semana: number; entrada: string; saida: string }>('escala', (x) => x.eq('usuario_id', quem)) });
  if (q.isPending) return <Loading />;
  const porDia = new Map((q.data ?? []).map((e) => [e.dia_semana, e]));
  async function salvar(dia: number, entrada: string, saida: string) {
    const r = await rodar(() =>
      entrada && saida
        ? gravar('escala', 'upsert', { usuario_id: quem, dia_semana: dia, entrada, saida })
        : gravar('escala', 'delete', null, { usuario_id: quem, dia_semana: dia }),
    );
    if (r.ok) await atualizar(qc);
  }
  return (
    <div className="grid max-w-xl gap-3">
      <select className={sel} value={quem} onChange={(e) => setQuem(e.target.value)} aria-label="Pessoa">
        {pessoas.map((p) => (
          <option key={p.usuario_id} value={p.usuario_id}>
            {p.nome}
          </option>
        ))}
      </select>
      <p className="text-sm text-muted-foreground">Deixe em branco o dia de folga. Turno com mais de 6h desconta 1h de intervalo.</p>
      {semana.map((nome, d) => {
        const e = porDia.get(d);
        return (
          <form
            key={`${quem}-${d}-${e?.entrada}-${e?.saida}`}
            className="grid grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2"
            onSubmit={(ev) => {
              ev.preventDefault();
              const f = new FormData(ev.currentTarget);
              void salvar(d, String(f.get('entrada')), String(f.get('saida')));
            }}
          >
            <span className="text-sm">{nome}</span>
            <Input type="time" name="entrada" defaultValue={e?.entrada?.slice(0, 5) ?? ''} aria-label={`Entrada ${nome}`} />
            <Input type="time" name="saida" defaultValue={e?.saida?.slice(0, 5) ?? ''} aria-label={`Saída ${nome}`} />
            <Button size="sm" variant="outline" type="submit">
              Salvar
            </Button>
          </form>
        );
      })}
    </div>
  );
}

const diasDoEspelho = (e: Espelho) => e.dias.filter((d) => d.batidas.length || d.previsto || d.ausencia);
const batidasDoDia = (d: Espelho['dias'][number]) =>
  d.batidas.map((b) => `${b.hora}${b.corrigido ? '*' : ''}`).join(' · ') || (d.ausencia ? nomeAusencia[d.ausencia] : d.falta ? 'Faltou' : '—');

function TabelaEspelho({ e }: { e: Espelho }) {
  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
        {[
          ['Trabalhou', horas(e.trabalhado)],
          ['Previsto', horas(e.previsto)],
          ['Banco de horas', horas(e.banco_horas)],
          ['Atrasos', String(e.atrasos)],
          ['Faltas', String(e.faltas)],
        ].map(([r, v]) => (
          <div key={r} className="metric-card">
            <span className="text-xs text-muted-foreground">{r}</span>
            <b className="block text-lg">{v}</b>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card text-sm">
        {diasDoEspelho(e).map((d) => (
          <div key={d.dia} className={`flex flex-wrap items-center gap-x-3 border-b px-3 py-2 last:border-0 ${d.falta ? 'bg-destructive/5' : ''}`}>
            <b className="w-20">{dataBR(d.dia).slice(0, 5)}</b>
            <span className="flex-1">
              {batidasDoDia(d)}
            </span>
            <span className="w-16 text-right tabular-nums">{horas(d.trabalhado)}</span>
            <span className={`w-16 text-right tabular-nums ${d.saldo < 0 ? 'text-destructive' : 'text-success'}`}>{d.saldo ? horas(d.saldo) : ''}</span>
            {d.atraso > 0 && <span className="text-xs text-warning">atraso {d.atraso} min</span>}
          </div>
        ))}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">* batida acertada pelo dono</p>
    </>
  );
}

function PontoDono({ pessoas }: { pessoas: Pessoa[] }) {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const [quem, setQuem] = useState(pessoas[0].usuario_id);
  const [mes, setMes] = useState(mesAtual());
  const [corrigir, setCorrigir] = useState(false);
  const q = useQuery({ queryKey: ['erp', 'espelho', quem, mes], queryFn: () => chamar<Espelho>('espelho_ponto', { p_usuario: quem, p_mes: mes }) });
  const [f, setF] = useState({ dia: hoje(), hora: '08:00', tipo: 'entrada', motivo: '' });
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <select className={`${sel} max-w-xs`} value={quem} onChange={(e) => setQuem(e.target.value)} aria-label="Pessoa">
          {pessoas.map((p) => (
            <option key={p.usuario_id} value={p.usuario_id}>
              {p.nome}
            </option>
          ))}
        </select>
        <Button variant="outline" size="sm" className="min-w-11 md:min-w-0" onClick={() => setMes(mudarMes(mes, -1))} aria-label="Mês anterior">
          ‹
        </Button>
        <span className="self-center capitalize">{nomeMes(mes)}</span>
        <Button variant="outline" size="sm" className="min-w-11 md:min-w-0" onClick={() => setMes(mudarMes(mes, 1))} aria-label="Próximo mês">
          ›
        </Button>
        <Button size="sm" onClick={() => setCorrigir(true)}>
          Acertar ponto
        </Button>
        <Button size="sm" variant="outline" onClick={() => window.print()}>
          <Printer />
          Imprimir
        </Button>
      </div>
      {q.isPending ? <Loading /> : q.data && <TabelaEspelho e={q.data} />}
      {q.data && (
        <FolhaA4 titulo={`Espelho de ponto, ${nomeMes(mes)}`} loja={loja}>
          <p>
            Funcionário: <b>{pessoas.find((p) => p.usuario_id === quem)?.nome}</b>
          </p>
          <table>
            <thead>
              <tr>
                <th>Dia</th>
                <th>Batidas</th>
                <th className="num">Trabalhou</th>
                <th className="num">Previsto</th>
                <th className="num">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {diasDoEspelho(q.data).map((d) => (
                <tr key={d.dia}>
                  <td>{dataBR(d.dia).slice(0, 5)}</td>
                  <td>
                    {batidasDoDia(d)}
                    {d.atraso > 0 && ` (atraso de ${d.atraso} min)`}
                  </td>
                  <td className="num">{horas(d.trabalhado)}</td>
                  <td className="num">{horas(d.previsto)}</td>
                  <td className="num">{horas(d.saldo)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>
                  Total do mês: {q.data.atrasos} atraso(s), {q.data.faltas} falta(s)
                </td>
                <td className="num">{horas(q.data.trabalhado)}</td>
                <td className="num">{horas(q.data.previsto)}</td>
                <td className="num">{horas(q.data.banco_horas)}</td>
              </tr>
            </tfoot>
          </table>
          <p>* batida acertada pelo dono</p>
          <div className="assinaturas">
            <Assinatura nome={pessoas.find((p) => p.usuario_id === quem)?.nome ?? ''} papel="Funcionário" />
            <Assinatura nome={loja.nome} papel="Empregador" />
          </div>
        </FolhaA4>
      )}
      <Modal open={corrigir} onClose={() => setCorrigir(false)} title="Acertar ponto" description="Para batida esquecida ou errada. Fica marcado e no histórico.">
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-2">
            <Input type="date" value={f.dia} max={hoje()} onChange={(e) => setF({ ...f, dia: e.target.value })} aria-label="Dia" />
            <Input type="time" value={f.hora} onChange={(e) => setF({ ...f, hora: e.target.value })} aria-label="Hora" />
          </div>
          <select className={sel} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} aria-label="Batida">
            {Object.entries(nomeBatida).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <Input value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} placeholder="Motivo (ex.: esqueceu de bater)" />
          <Button
            onClick={async () => {
              const r = await rodar(() => fazer('corrigir_ponto', { p_usuario: quem, p_quando: new Date(`${f.dia}T${f.hora}:00-03:00`).toISOString(), p_tipo: f.tipo, p_motivo: f.motivo }));
              if (!r.ok) return;
              setCorrigir(false);
              await atualizar(qc);
            }}
          >
            Lançar
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function Ausencias({ pessoas }: { pessoas: Pessoa[] }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['erp', 'ausencias'], queryFn: () => tabela<{ id: string; usuario_id: string; tipo: string; inicio: string; fim: string; observacao: string | null }>('ausencias', (x) => x.order('inicio', { ascending: false }).limit(200)) });
  const [f, setF] = useState({ usuario_id: pessoas[0].usuario_id, tipo: 'folga', inicio: hoje(), fim: hoje(), observacao: '' });
  const nome = (id: string) => pessoas.find((p) => p.usuario_id === id)?.nome ?? '—';
  return (
    <div className="grid max-w-xl gap-3">
      <section className="metric-card grid gap-2">
        <div className="grid grid-cols-2 gap-2">
          <select className={sel} value={f.usuario_id} onChange={(e) => setF({ ...f, usuario_id: e.target.value })} aria-label="Pessoa">
            {pessoas.map((p) => (
              <option key={p.usuario_id} value={p.usuario_id}>
                {p.nome}
              </option>
            ))}
          </select>
          <select className={sel} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} aria-label="Tipo">
            {Object.entries(nomeAusencia).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <Input type="date" value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value, fim: e.target.value > f.fim ? e.target.value : f.fim })} aria-label="De" />
          <Input type="date" value={f.fim} min={f.inicio} onChange={(e) => setF({ ...f, fim: e.target.value })} aria-label="Até" />
        </div>
        <Input value={f.observacao} onChange={(e) => setF({ ...f, observacao: e.target.value })} placeholder="Observação" />
        <Button onClick={async () => (await rodar(() => gravar('ausencias', 'insert', { ...f, observacao: f.observacao || null }))).ok && atualizar(qc)}>Lançar</Button>
        <p className="text-xs text-muted-foreground">Falta desconta 1/30 do salário na folha. Folga, férias e atestado não contam como falta.</p>
      </section>
      {(q.data ?? []).map((a) => (
        <div key={a.id} className="list-row text-sm">
          <span className="flex-1">
            <b>{nome(a.usuario_id)}</b> · {nomeAusencia[a.tipo]} · {dataBR(a.inicio)}
            {a.fim !== a.inicio && ` a ${dataBR(a.fim)}`}
            {a.observacao && ` · ${a.observacao}`}
          </span>
          <Button size="icon" variant="ghost" aria-label="Apagar" onClick={async () => (await rodar(() => gravar('ausencias', 'delete', null, { id: a.id }))).ok && atualizar(qc)}>
            <Trash2 />
          </Button>
        </div>
      ))}
    </div>
  );
}

function Vales({ pessoas }: { pessoas: Pessoa[] }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['erp', 'vales'], queryFn: () => tabela<{ id: string; usuario_id: string; data: string; valor: number; descricao: string }>('vales', (x) => x.order('data', { ascending: false }).limit(200)) });
  const [f, setF] = useState({ usuario_id: pessoas[0].usuario_id, valor: '', descricao: 'Vale', data: hoje() });
  const nome = (id: string) => pessoas.find((p) => p.usuario_id === id)?.nome ?? '—';
  return (
    <div className="grid max-w-xl gap-3">
      <section className="metric-card grid gap-2">
        <div className="grid grid-cols-2 gap-2">
          <select className={sel} value={f.usuario_id} onChange={(e) => setF({ ...f, usuario_id: e.target.value })} aria-label="Pessoa">
            {pessoas.map((p) => (
              <option key={p.usuario_id} value={p.usuario_id}>
                {p.nome}
              </option>
            ))}
          </select>
          <Input inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} placeholder="Valor" aria-label="Valor" />
          <Input value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} aria-label="Descrição" />
          <Input type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} aria-label="Data" />
        </div>
        <Button
          onClick={async () => {
            const v = lerValor(f.valor, 'Valor');
            if (v === null) return;
            const r = await rodar(() => gravar('vales', 'insert', { ...f, valor: v }));
            if (r.ok) {
              setF({ ...f, valor: '' });
              await atualizar(qc);
            }
          }}
        >
          Lançar vale
        </Button>
        <p className="text-xs text-muted-foreground">O vale é descontado na folha do mês.</p>
      </section>
      {(q.data ?? []).map((v) => (
        <div key={v.id} className="list-row text-sm">
          <span className="flex-1">
            <b>{nome(v.usuario_id)}</b> · {v.descricao} · {dataBR(v.data)}
          </span>
          <span>{dinheiro(Number(v.valor))}</span>
          <Button size="icon" variant="ghost" aria-label="Apagar" onClick={async () => (await rodar(() => gravar('vales', 'delete', null, { id: v.id }))).ok && atualizar(qc)}>
            <Trash2 />
          </Button>
        </div>
      ))}
    </div>
  );
}

type LinhaFolha = { usuario_id: string; nome: string; salario: number; comissao_pct: number; vendido: number; comissao: number; vales: number; faltas: number; desconto_faltas: number; total: number };
function Folha() {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const [mes, setMes] = useState(mesAtual());
  const [recibo, setRecibo] = useState<LinhaFolha | null>(null);
  const q = useQuery({ queryKey: ['erp', 'folha', mes], queryFn: () => chamar<LinhaFolha[]>('folha', { p_mes: mes }) });
  if (q.isPending) return <Loading />;
  const linhas = q.data ?? [];
  return (
    <div className="grid gap-3">
      <div className="no-print flex items-center gap-2">
        <Button variant="outline" size="sm" className="min-w-11 md:min-w-0" onClick={() => setMes(mudarMes(mes, -1))} aria-label="Mês anterior">
          ‹
        </Button>
        <span className="capitalize">{nomeMes(mes)}</span>
        <Button variant="outline" size="sm" className="min-w-11 md:min-w-0" onClick={() => setMes(mudarMes(mes, 1))} aria-label="Próximo mês">
          ›
        </Button>
        <Button
          size="sm"
          className="ml-auto"
          onClick={async () => {
            const r = await rodar(() => fazer('gerar_folha', { p_mes: mes, p_loja_id: loja.id }));
            if (!r.ok) return;
            toast.success(Number(r.data) ? `${r.data} pagamento(s) lançado(s) em Contas a pagar` : 'A folha deste mês já foi lançada');
            await atualizar(qc);
          }}
        >
          Lançar em Contas a pagar
        </Button>
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card text-sm">
        <table className="w-full">
          <thead>
            <tr className="border-b text-right text-muted-foreground">
              <th className="px-3 py-2 text-left font-medium">Pessoa</th>
              <th className="px-3 py-2 font-medium">Salário</th>
              <th className="px-3 py-2 font-medium">Comissão</th>
              <th className="px-3 py-2 font-medium">Vales</th>
              <th className="px-3 py-2 font-medium">Faltas</th>
              <th className="px-3 py-2 font-medium">A pagar</th>
              <th className="no-print" />
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.usuario_id} className="border-b text-right tabular-nums last:border-0">
                <td className="px-3 py-2 text-left">{l.nome}</td>
                <td className="px-3 py-2">{dinheiro(Number(l.salario))}</td>
                <td className="px-3 py-2" title={`${l.comissao_pct}% de ${dinheiro(Number(l.vendido))}`}>
                  {dinheiro(Number(l.comissao))}
                </td>
                <td className="px-3 py-2">−{dinheiro(Number(l.vales))}</td>
                <td className="px-3 py-2">{l.faltas ? `${l.faltas} (−${dinheiro(Number(l.desconto_faltas))})` : '—'}</td>
                <td className="px-3 py-2 font-semibold">{dinheiro(Number(l.total))}</td>
                <td className="no-print px-2">
                  <Button size="sm" variant="ghost" onClick={() => setRecibo(l)}>
                    Recibo
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Cálculo simples para a loja: não inclui INSS, FGTS, 13º e férias. Para isso, use o seu contador.</p>
      {recibo && (
        <Modal open onClose={() => setRecibo(null)} title="Recibo de pagamento">
          <div className="grid gap-2 text-sm">
            <p>
              Recebi de <b>{loja.nome}</b> a quantia de <b>{dinheiro(Number(recibo.total))}</b> referente a {nomeMes(mes)}:
            </p>
            <p>
              Salário {dinheiro(Number(recibo.salario))} + comissão {dinheiro(Number(recibo.comissao))} − vales {dinheiro(Number(recibo.vales))}
              {Number(recibo.desconto_faltas) > 0 && ` − faltas ${dinheiro(Number(recibo.desconto_faltas))}`}.
            </p>
            <FolhaA4 titulo="Recibo de pagamento" loja={loja}>
              <p>
                Recebi de <b>{loja.nome}</b> a quantia de <b>{dinheiro(Number(recibo.total))}</b>, referente ao salário de {nomeMes(mes)}, conforme abaixo.
              </p>
              <table>
                <tbody>
                  {[
                    ['Salário', recibo.salario],
                    ['Comissão', recibo.comissao],
                    ['Vales', -recibo.vales],
                    ['Faltas', -recibo.desconto_faltas],
                  ].map(([nome, valor]) => (
                    <tr key={nome}>
                      <td>{nome}</td>
                      <td className="num">{dinheiro(Number(valor))}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Valor recebido</td>
                    <td className="num">{dinheiro(Number(recibo.total))}</td>
                  </tr>
                </tfoot>
              </table>
              <p>
                {loja.municipio && `${loja.municipio}/${loja.uf}, `}
                {dataBR(hoje())}
              </p>
              <div className="assinaturas">
                <Assinatura nome={recibo.nome} papel="Assinatura de quem recebeu" />
              </div>
            </FolhaA4>
            <Button onClick={() => window.print()}>
              <Printer />
              Imprimir
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

type Desemp = { nome: string; vendas: number; total: number; ticket: number | null; itens_por_venda: number | null; descontos: number; cancelamentos: number; quebra_caixa: number; minutos_entre_vendas: number | null; horas_caixa: number | null };
function Desempenho() {
  const [dias, setDias] = useState(30);
  const ini = new Date(Date.parse(`${hoje()}T12:00:00Z`) - (dias - 1) * 86_400_000).toISOString().slice(0, 10);
  const q = useQuery({ queryKey: ['erp', 'desempenho', dias], queryFn: () => chamar<Desemp[]>('desempenho_equipe', { p_inicio: ini, p_fim: hoje() }) });
  return (
    <div className="grid gap-3">
      <div className="flex gap-2">
        {[7, 30, 90].map((d) => (
          <Button key={d} size="sm" variant={d === dias ? 'default' : 'outline'} onClick={() => setDias(d)}>
            {d} dias
          </Button>
        ))}
      </div>
      {q.isPending ? (
        <Loading />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card text-sm">
          <table className="w-full">
            <thead>
              <tr className="border-b text-right text-muted-foreground">
                {['Pessoa', 'Vendeu', 'Vendas', 'Ticket', 'Itens/venda', 'Por hora de caixa', 'Min. entre vendas', 'Descontos', 'Cancelou', 'Sobra/falta'].map((c, i) => (
                  <th key={c} className={`px-3 py-2 font-medium whitespace-nowrap ${i === 0 ? 'text-left' : ''}`}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(q.data ?? []).map((d, i) => (
                <tr key={d.nome} className="border-b text-right tabular-nums last:border-0">
                  <td className="px-3 py-2 text-left">
                    {i + 1}º {d.nome}
                  </td>
                  <td className="px-3 py-2">{dinheiro(Number(d.total))}</td>
                  <td className="px-3 py-2">{d.vendas}</td>
                  <td className="px-3 py-2">{dinheiro(Number(d.ticket))}</td>
                  <td className="px-3 py-2">{d.itens_por_venda ?? '—'}</td>
                  <td className="px-3 py-2">{d.horas_caixa ? dinheiro(Number(d.total) / Number(d.horas_caixa)) : '—'}</td>
                  <td className="px-3 py-2">{d.minutos_entre_vendas ?? '—'}</td>
                  <td className="px-3 py-2">{dinheiro(Number(d.descontos))}</td>
                  <td className="px-3 py-2">{d.cancelamentos}</td>
                  <td className={`px-3 py-2 ${Number(d.quebra_caixa) < 0 ? 'text-destructive' : ''}`}>{dinheiro(Number(d.quebra_caixa))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ===== PONTO DE QUEM TRABALHA NO CAIXA =====
export function MeuPonto() {
  const { user } = pontoRoute.useRouteContext();
  const acesso = useAcesso();
  const { loja } = useLoja();
  const qc = useQueryClient();
  const [mes, setMes] = useState(mesAtual());
  const q = useQuery({ queryKey: ['erp', 'espelho', user.id, mes], queryFn: () => chamar<Espelho>('espelho_ponto', { p_usuario: user.id, p_mes: mes }), enabled: acesso.papel === 'caixa' });
  const [busy, setBusy] = useState(false);
  if (acesso.papel !== 'caixa')
    return (
      <Empty title="O ponto é de quem trabalha no caixa" description="Veja o ponto da equipe em Pessoal.">
        <Button asChild>
          <Link to="/pessoal">Ir para Pessoal</Link>
        </Button>
      </Empty>
    );
  const hojeDia = q.data?.dias.find((d) => d.dia === hoje());
  const ultimo = hojeDia?.batidas.at(-1)?.tipo;
  const proximo = ultimo === 'entrada' ? 'saida_intervalo' : ultimo === 'saida_intervalo' ? 'volta_intervalo' : ultimo === 'volta_intervalo' ? 'saida' : ultimo === 'saida' ? null : 'entrada';
  async function bater(tipo?: string) {
    setBusy(true);
    const r = await rodar(() => fazer('bater_ponto', { p_loja_id: loja.id, p_tipo: tipo ?? null }));
    if (!r.ok) return void setBusy(false);
    toast.success(`${nomeBatida[String(r.data)]} às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`);
    await atualizar(qc);
    setBusy(false);
  }
  return (
    <>
      <PageHeading title="Meu ponto" description={`${acesso.nome} · ${loja.nome}`} />
      <section className="metric-card mb-4 grid max-w-md gap-3 text-center">
        <p className="text-sm text-muted-foreground">{hojeDia?.batidas.map((b) => `${nomeBatida[b.tipo]} ${b.hora}`).join(' · ') || 'Nenhuma batida hoje'}</p>
        {proximo ? (
          <Button className="h-16 text-lg" disabled={busy || q.isPending} onClick={() => bater()}>
            <Clock />
            Bater {nomeBatida[proximo].toLowerCase()}
          </Button>
        ) : (
          <p className="font-medium text-success">Dia encerrado. Bom descanso!</p>
        )}
        {ultimo === 'entrada' && (
          <Button variant="outline" disabled={busy} onClick={() => bater('saida')}>
            Sair sem intervalo
          </Button>
        )}
      </section>
      <div className="mb-2 flex items-center gap-2">
        <Button variant="outline" size="sm" className="min-w-11 md:min-w-0" onClick={() => setMes(mudarMes(mes, -1))} aria-label="Mês anterior">
          ‹
        </Button>
        <span className="capitalize">{nomeMes(mes)}</span>
        <Button variant="outline" size="sm" className="min-w-11 md:min-w-0" onClick={() => setMes(mudarMes(mes, 1))} aria-label="Próximo mês">
          ›
        </Button>
      </div>
      {q.data && <TabelaEspelho e={q.data} />}
    </>
  );
}

// ===== MURAL: COMUNICADOS, TAREFAS E OCORRÊNCIAS =====
type Comunicado = { id: string; titulo: string; texto: string; fixado: boolean; criado_em: string; lido: boolean; leram: string[] | null; equipe: number | null };
type Tarefa = { id: string; titulo: string; detalhe: string | null; responsavel_id: string | null; prazo: string | null; feita_em: string | null; feita_por: string | null };
type Ocorrencia = { id: string; quem: string; tipo: string; texto: string; criado_em: string };
const nomeOcorrencia: Record<string, string> = { ocorrencia: 'Ocorrência', turno: 'Recado de turno', quebra: 'Quebra/avaria', manutencao: 'Manutenção', cliente: 'Cliente' };

export function Mural() {
  const acesso = useAcesso();
  const dono = acesso.papel === 'dono';
  const { loja } = useLoja();
  const qc = useQueryClient();
  const mural = useQuery({ queryKey: ['erp', 'mural'], queryFn: () => chamar<Comunicado[]>('mural') });
  const tarefas = useQuery({ queryKey: ['erp', 'tarefas'], queryFn: () => tabela<Tarefa>('tarefas', (x) => x.order('feita_em', { nullsFirst: true }).order('prazo', { nullsFirst: false }).limit(200)) });
  const ocorr = useQuery({ queryKey: ['erp', 'ocorrencias'], queryFn: () => tabela<Ocorrencia>('ocorrencias', (x) => x.order('criado_em', { ascending: false }).limit(50)) });
  const equipe = useQuery({ ...equipeQuery, enabled: dono });
  const [aviso, setAviso] = useState(false);
  const [tarefa, setTarefa] = useState({ titulo: '', responsavel_id: '', prazo: hoje() });
  const [oc, setOc] = useState({ tipo: 'turno', texto: '' });
  const hojeTxt = hoje();
  const nomePessoa = (id: string | null) => (id ? (equipe.data?.find((p) => p.usuario_id === id)?.nome ?? 'Dono') : 'Todos');

  return (
    <>
      <PageHeading title="Mural" description="Recados do dono, tarefas do dia e o livro de ocorrências da loja.">
        {dono && (
          <Button className="h-12" onClick={() => setAviso(true)}>
            <Plus />
            Novo comunicado
          </Button>
        )}
      </PageHeading>
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="grid content-start gap-2">
          <h2 className="font-semibold">Comunicados</h2>
          {mural.isPending ? <Loading /> : !mural.data?.length && <p className="text-sm text-muted-foreground">Nenhum comunicado.</p>}
          {(mural.data ?? []).map((c) => (
            <article key={c.id} className={`metric-card grid gap-1 ${c.lido || dono ? '' : 'border-primary'}`}>
              <h3 className="flex items-center gap-1 font-medium">
                {c.fixado && <Pin className="size-4 text-primary" />}
                {c.titulo}
              </h3>
              {c.texto && <p className="text-sm whitespace-pre-line">{c.texto}</p>}
              <span className="text-xs text-muted-foreground">{dataHora(c.criado_em)}</span>
              {dono ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="flex-1">
                    Leram {c.leram?.length ?? 0} de {c.equipe}
                    {c.leram?.length ? `: ${c.leram.join(', ')}` : ''}
                  </span>
                  <Button size="sm" variant="ghost" onClick={async () => (await rodar(() => gravar('comunicados', 'update', { fixado: !c.fixado }, { id: c.id }))).ok && atualizar(qc)}>
                    {c.fixado ? 'Desafixar' : 'Fixar'}
                  </Button>
                  <Button size="icon" variant="ghost" aria-label="Apagar" onClick={async () => (await confirmar('Apagar o comunicado?', 'Apagar')) && (await rodar(() => gravar('comunicados', 'delete', null, { id: c.id }))).ok && atualizar(qc)}>
                    <Trash2 />
                  </Button>
                </div>
              ) : c.lido ? (
                <span className="text-xs text-success">Lido</span>
              ) : (
                <Button size="sm" onClick={async () => (await rodar(() => fazer('marcar_lido', { p_comunicado: c.id }))).ok && atualizar(qc)}>
                  <Check />
                  Li
                </Button>
              )}
            </article>
          ))}
        </section>

        <section className="grid content-start gap-2">
          <h2 className="font-semibold">Tarefas</h2>
          {dono && (
            <form
              className="metric-card grid gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!tarefa.titulo.trim()) return;
                const r = await rodar(() => gravar('tarefas', 'insert', { titulo: tarefa.titulo.trim(), responsavel_id: tarefa.responsavel_id || null, prazo: tarefa.prazo || null, loja_id: loja.id }));
                if (r.ok) {
                  setTarefa({ ...tarefa, titulo: '' });
                  await atualizar(qc);
                }
              }}
            >
              <Input value={tarefa.titulo} onChange={(e) => setTarefa({ ...tarefa, titulo: e.target.value })} placeholder="Nova tarefa" aria-label="Nova tarefa" />
              <div className="grid grid-cols-2 gap-2">
                <select className={sel} value={tarefa.responsavel_id} onChange={(e) => setTarefa({ ...tarefa, responsavel_id: e.target.value })} aria-label="Para quem">
                  <option value="">Qualquer um</option>
                  {(equipe.data ?? []).filter((p) => p.ativo).map((p) => (
                    <option key={p.usuario_id} value={p.usuario_id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
                <Input type="date" value={tarefa.prazo} onChange={(e) => setTarefa({ ...tarefa, prazo: e.target.value })} aria-label="Prazo" />
              </div>
              <Button type="submit" size="sm">
                Pôr tarefa
              </Button>
            </form>
          )}
          {(tarefas.data ?? []).map((t) => (
            <label key={t.id} className={`list-row text-sm ${t.feita_em ? 'opacity-60' : ''}`}>
              <input type="checkbox" checked={!!t.feita_em} onChange={async (e) => (await rodar(() => fazer('concluir_tarefa', { p_id: t.id, p_feita: e.target.checked }))).ok && atualizar(qc)} />
              <span className="min-w-0 flex-1">
                <span className={`block ${t.feita_em ? 'line-through' : ''}`}>{t.titulo}</span>
                <span className={`block text-xs ${!t.feita_em && t.prazo && t.prazo < hojeTxt ? 'text-destructive' : 'text-muted-foreground'}`}>
                  {dono && `${nomePessoa(t.responsavel_id)} · `}
                  {t.feita_em ? `Feita por ${t.feita_por}` : t.prazo ? `Prazo ${dataBR(t.prazo)}${t.prazo < hojeTxt ? ' (atrasada)' : ''}` : 'Sem prazo'}
                </span>
              </span>
              {dono && (
                <Button size="icon" variant="ghost" aria-label="Apagar" onClick={async (e) => { e.preventDefault(); if ((await rodar(() => gravar('tarefas', 'delete', null, { id: t.id }))).ok) await atualizar(qc); }}>
                  <Trash2 />
                </Button>
              )}
            </label>
          ))}
        </section>

        <section className="grid content-start gap-2">
          <h2 className="font-semibold">Livro de ocorrências</h2>
          <form
            className="metric-card grid gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const r = await rodar(() => fazer('registrar_ocorrencia', { p_loja_id: loja.id, p_tipo: oc.tipo, p_texto: oc.texto }));
              if (r.ok) {
                setOc({ ...oc, texto: '' });
                await atualizar(qc);
              }
            }}
          >
            <select className={sel} value={oc.tipo} onChange={(e) => setOc({ ...oc, tipo: e.target.value })} aria-label="Tipo">
              {Object.entries(nomeOcorrencia).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <Textarea value={oc.texto} onChange={(e) => setOc({ ...oc, texto: e.target.value })} placeholder="O que aconteceu? (ex.: freezer 2 pingando; faltou troco de R$ 5)" aria-label="Ocorrência" />
            <Button type="submit" size="sm">
              Registrar
            </Button>
          </form>
          {(ocorr.data ?? []).map((o) => (
            <div key={o.id} className="border-b py-2 text-sm">
              <span className="block text-xs text-muted-foreground">
                {nomeOcorrencia[o.tipo]} · {o.quem} · {dataHora(o.criado_em)}
              </span>
              <span className="block whitespace-pre-line">{o.texto}</span>
            </div>
          ))}
        </section>
      </div>
      <NovoComunicado open={aviso} onClose={() => setAviso(false)} onFeito={() => atualizar(qc)} />
    </>
  );
}

function NovoComunicado({ open, onClose, onFeito }: { open: boolean; onClose: () => void; onFeito: () => void }) {
  const [titulo, setTitulo] = useState('');
  const [texto, setTexto] = useState('');
  const [fixado, setFixado] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title="Novo comunicado" description="Aparece para toda a equipe, que marca como lido.">
      <div className="grid gap-3">
        <Input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Título" aria-label="Título" />
        <Textarea rows={5} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Recado" aria-label="Recado" />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={fixado} onChange={(e) => setFixado(e.target.checked)} /> Fixar no topo
        </label>
        <Button
          onClick={async () => {
            if (!titulo.trim()) return;
            const r = await rodar(() => gravar('comunicados', 'insert', { titulo: titulo.trim(), texto, fixado }));
            if (!r.ok) return;
            setTitulo('');
            setTexto('');
            onFeito();
            onClose();
          }}
        >
          Publicar
        </Button>
      </div>
    </Modal>
  );
}
