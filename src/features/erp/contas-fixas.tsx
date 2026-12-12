import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Repeat } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { excluirContaFixa, getContasFixas, salvarContaFixa } from './api';
import { lerValor, rodar } from './acoes';
import { dataBR, dinheiro } from './format';
import { useLoja } from './loja';
import { categoriasPagar, categoriasReceber } from './model';
import { Empty, Field, Loading, Modal, Submit } from './shared';
import { texto } from './produto-form';

type Fixa = Awaited<ReturnType<typeof getContasFixas>>[number];

// Aluguel, luz, internet, salários: lançadas sozinhas todo mês (o app lança ao abrir).
export function ContasFixas() {
  const { data, isPending } = useQuery({ queryKey: ['erp', 'contas-fixas'], queryFn: getContasFixas });
  const { lojas } = useLoja();
  const [editando, setEditando] = useState<Fixa | 'nova' | null>(null);
  if (isPending) return <Loading />;
  const lista = data ?? [];
  const porMes = lista.filter((f) => f.ativo && f.tipo === 'pagar').reduce((t, f) => t + Number(f.valor), 0);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Lançadas sozinhas em Contas no começo de cada mês. {porMes > 0 && <b className="text-foreground">{dinheiro(porMes)} por mês a pagar.</b>}
        </p>
        <Button onClick={() => setEditando('nova')}>
          <Plus />
          Nova conta fixa
        </Button>
      </div>
      {lista.length === 0 ? (
        <Empty title="Nenhuma conta fixa" description="Cadastre aluguel, energia, internet e salários uma vez e pare de lançar todo mês." />
      ) : (
        lista.map((f) => (
          <button key={f.id} type="button" className="list-row w-full text-left" onClick={() => setEditando(f)}>
            <span className="product-avatar">
              <Repeat className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className={`block font-medium ${f.ativo ? '' : 'text-muted-foreground line-through'}`}>{f.descricao}</span>
              <span className="block text-xs text-muted-foreground">
                todo dia {f.dia} · {f.categoria}
                {lojas.length > 1 && ` · ${lojas.find((l) => l.id === f.loja_id)?.nome ?? ''}`}
                {f.ativo ? ` · próxima ${dataBR(f.proximo)}` : ' · pausada'}
              </span>
            </span>
            <b className={f.tipo === 'pagar' ? 'text-destructive' : 'text-success'}>{dinheiro(Number(f.valor))}</b>
          </button>
        ))
      )}
      <Modal open={editando !== null} onClose={() => setEditando(null)} title={editando === 'nova' ? 'Nova conta fixa' : 'Conta fixa'}>
        {editando !== null && <FixaForm fixa={editando === 'nova' ? null : editando} onFeito={() => setEditando(null)} />}
      </Modal>
    </>
  );
}

function FixaForm({ fixa, onFeito }: { fixa: Fixa | null; onFeito: () => void }) {
  const qc = useQueryClient();
  const { loja, ativas } = useLoja();
  const [tipo, setTipo] = useState<'pagar' | 'receber'>((fixa?.tipo as 'pagar' | 'receber') ?? 'pagar');
  const [descricao, setDescricao] = useState(fixa?.descricao ?? '');
  const [categoria, setCategoria] = useState(fixa?.categoria ?? 'Outras');
  const [valor, setValor] = useState(fixa ? texto(Number(fixa.valor)) : '');
  const [dia, setDia] = useState(String(fixa?.dia ?? 10));
  const [lojaId, setLojaId] = useState(fixa?.loja_id ?? loja.id);
  const [ativo, setAtivo] = useState(fixa?.ativo ?? true);
  const [busy, setBusy] = useState(false);
  const categorias = tipo === 'pagar' ? categoriasPagar.filter((c) => c !== 'Mercadoria') : categoriasReceber;

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const v = lerValor(valor, 'Valor');
    if (v === null || busy) return;
    setBusy(true);
    const r = await rodar(() =>
      salvarContaFixa({ data: { id: fixa?.id ?? null, lojaId, tipo, descricao: descricao.trim(), categoria, valor: v, dia: Number(dia), ativo } }),
    );
    setBusy(false);
    if (!r.ok) return;
    await qc.invalidateQueries({ queryKey: ['erp'] });
    onFeito();
  }

  return (
    <form className="grid gap-4" onSubmit={salvar}>
      <div className="grid grid-cols-2 gap-2">
        {(['pagar', 'receber'] as const).map((t) => (
          <Button key={t} type="button" variant={tipo === t ? 'default' : 'outline'} onClick={() => (setTipo(t), setCategoria(t === 'pagar' ? 'Outras' : 'Outras receitas'))}>
            {t === 'pagar' ? 'A pagar' : 'A receber'}
          </Button>
        ))}
      </div>
      <Field label="Descrição *">
        <Input required value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: Aluguel do ponto" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Valor *">
          <Input required inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
        </Field>
        <Field label="Vence todo dia">
          <select value={dia} onChange={(e) => setDia(e.target.value)}>
            {Array.from({ length: 31 }, (_, i) => String(i + 1)).map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Categoria">
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          {categorias.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </Field>
      {ativas.length > 1 && (
        <Field label="Loja">
          <select value={lojaId} onChange={(e) => setLojaId(e.target.value)}>
            {ativas.map((l) => (
              <option key={l.id} value={l.id}>
                {l.nome}
              </option>
            ))}
          </select>
        </Field>
      )}
      <p className="text-xs text-muted-foreground">Dia 31 em mês mais curto vira o último dia do mês. Valor que muda todo mês (como a luz): ajuste na conta lançada.</p>
      {fixa && (
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          Lançar todo mês
          <Switch checked={ativo} onCheckedChange={setAtivo} />
        </label>
      )}
      <Submit busy={busy}>Salvar</Submit>
      {fixa && (
        <Button
          type="button"
          variant="ghost"
          className="h-auto whitespace-normal py-2 text-destructive"
          onClick={async () => {
            if (!(await rodar(() => excluirContaFixa({ data: fixa.id }))).ok) return;
            await qc.invalidateQueries({ queryKey: ['erp'] });
            onFeito();
          }}
        >
          Apagar conta fixa (as já lançadas continuam)
        </Button>
      )}
    </form>
  );
}
