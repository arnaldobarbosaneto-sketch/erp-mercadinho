import { createRoute } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { FileUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getExtrato, getTabela, importarExtrato, lancarDoExtrato, marcarExtrato } from '@/features/erp/api';
import { rodar } from '@/features/erp/acoes';
import { dataBR, dinheiro } from '@/features/erp/format';
import { useLoja } from '@/features/erp/loja';
import { categoriasPagar, categoriasReceber, type Conta } from '@/features/erp/model';
import { lerOfx } from '@/features/erp/ofx';
import { Empty, Field, Loading, Modal, PageHeading, Submit } from '@/features/erp/shared';
import { appRoute } from './root';

export const extratoRoute = createRoute({ getParentRoute: () => appRoute, path: 'extrato', component: Extrato });

type Mov = Awaited<ReturnType<typeof getExtrato>>[number];
const dias = (a: string, b: string) => Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 86_400_000;

function Extrato() {
  const qc = useQueryClient();
  const extrato = useQuery({ queryKey: ['erp', 'extrato'], queryFn: getExtrato });
  const contas = useQuery({ queryKey: ['erp', 'contas-todas'], queryFn: () => getTabela('contas') as Promise<Conta[]> });
  const [ver, setVer] = useState<'pendentes' | 'conferidos'>('pendentes');
  const [lancando, setLancando] = useState<Mov | null>(null);

  async function importar(arquivo: File) {
    let linhas;
    try {
      linhas = lerOfx(await arquivo.text());
    } catch (e) {
      return void toast.error(e instanceof Error ? e.message : 'Não deu para ler o extrato');
    }
    const r = await rodar(() => importarExtrato({ data: linhas }));
    if (!r.ok) return;
    toast.success(`${r.data?.length ?? 0} lançamento(s) novo(s) de ${linhas.length} no arquivo`);
    await qc.invalidateQueries({ queryKey: ['erp', 'extrato'] });
  }
  async function marcar(id: string, campos: { conta_id?: string | null; ignorado?: boolean }) {
    if ((await rodar(() => marcarExtrato({ data: { id, ...campos } }))).ok) await qc.invalidateQueries({ queryKey: ['erp', 'extrato'] });
  }

  if (extrato.isPending || contas.isPending) return <Loading />;
  const ligadas = new Set((extrato.data ?? []).map((m) => m.conta_id).filter(Boolean));
  const porId = new Map((contas.data ?? []).map((c) => [c.id, c]));
  // conta paga no mesmo valor, até 3 dias de diferença e ainda não conferida
  const par = (m: Mov) =>
    (contas.data ?? []).find(
      (c) => c.pago_em && !ligadas.has(c.id) && c.tipo === (m.valor < 0 ? 'pagar' : 'receber') && Number(c.valor_pago) === Math.abs(m.valor) && dias(c.pago_em, m.data) <= 3,
    );
  const pendentes = (extrato.data ?? []).filter((m) => !m.conta_id && !m.ignorado);
  const lista = ver === 'pendentes' ? pendentes : (extrato.data ?? []).filter((m) => m.conta_id || m.ignorado);

  return (
    <>
      <PageHeading title="Extrato do banco" description="Importe o .ofx do app do banco e confira com as contas lançadas aqui." />
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border bg-card px-4 py-3 text-sm font-medium text-primary">
        <FileUp className="size-4" />
        Importar extrato (.ofx)
        <input
          type="file"
          accept=".ofx,.OFX,application/x-ofx"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void importar(f);
          }}
        />
      </label>
      <p className="mt-2 text-xs text-muted-foreground">No app do banco, procure "exportar extrato" e escolha OFX (Money). Importar o mesmo período de novo não duplica.</p>
      <div className="my-4 flex gap-2">
        <Button size="sm" variant={ver === 'pendentes' ? 'default' : 'outline'} onClick={() => setVer('pendentes')}>
          A conferir ({pendentes.length})
        </Button>
        <Button size="sm" variant={ver === 'conferidos' ? 'default' : 'outline'} onClick={() => setVer('conferidos')}>
          Conferidos
        </Button>
      </div>
      {lista.length === 0 ? (
        <Empty title={ver === 'pendentes' ? 'Nada a conferir' : 'Nada conferido ainda'} />
      ) : (
        lista.map((m) => {
          const p = !m.conta_id && !m.ignorado ? par(m) : undefined;
          const conta = m.conta_id ? porId.get(m.conta_id) : undefined;
          return (
            <div key={m.id} className="list-row flex-wrap gap-y-2 text-sm">
              <span className="min-w-0 flex-1">
                {m.descricao || 'Sem descrição'}
                <span className="block text-xs text-muted-foreground">
                  {dataBR(m.data)}
                  {conta && ` · ${conta.descricao}`}
                  {m.ignorado && ' · sem conta (ok)'}
                </span>
              </span>
              <b className={m.valor < 0 ? 'text-destructive' : 'text-success'}>{dinheiro(m.valor)}</b>
              <span className="flex w-full flex-wrap justify-end gap-2">
                {ver === 'conferidos' ? (
                  <Button size="sm" variant="ghost" onClick={() => marcar(m.id, { conta_id: null, ignorado: false })}>
                    Desfazer
                  </Button>
                ) : (
                  <>
                    {p && (
                      <Button size="sm" onClick={() => marcar(m.id, { conta_id: p.id })}>
                        É "{p.descricao}"
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => setLancando(m)}>
                      Lançar {m.valor < 0 ? 'despesa' : 'receita'}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => marcar(m.id, { ignorado: true })}>
                      {m.valor < 0 ? 'Já está no sistema' : 'É venda (maquininha/Pix)'}
                    </Button>
                  </>
                )}
              </span>
            </div>
          );
        })
      )}
      <Modal open={lancando !== null} onClose={() => setLancando(null)} title={lancando && lancando.valor < 0 ? 'Lançar despesa paga' : 'Lançar receita recebida'}>
        {lancando && <LancarForm mov={lancando} onFeito={() => setLancando(null)} />}
      </Modal>
    </>
  );
}

function LancarForm({ mov, onFeito }: { mov: Mov; onFeito: () => void }) {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const tipo = mov.valor < 0 ? 'pagar' : 'receber';
  const categorias = tipo === 'pagar' ? categoriasPagar : categoriasReceber;
  const [descricao, setDescricao] = useState(mov.descricao ?? '');
  const [categoria, setCategoria] = useState(categorias[categorias.length - 1]);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="grid gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        const r = await rodar(() =>
          lancarDoExtrato({ data: { id: mov.id, lojaId: loja.id, descricao: descricao.trim(), categoria, valor: Math.abs(mov.valor), dia: mov.data, tipo } }),
        );
        setBusy(false);
        if (!r.ok) return;
        await qc.invalidateQueries({ queryKey: ['erp'] });
        onFeito();
      }}
    >
      <p className="text-sm">
        {dataBR(mov.data)} · <b>{dinheiro(Math.abs(mov.valor))}</b> · já {tipo === 'pagar' ? 'paga' : 'recebida'} por transferência
      </p>
      <Field label="Descrição *">
        <Input required value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      </Field>
      <Field label="Categoria">
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          {categorias.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </Field>
      <Submit busy={busy}>Lançar e conferir</Submit>
    </form>
  );
}
