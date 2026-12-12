import { createRoute } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { reajustar } from '@/features/erp/api';
import { rodar } from '@/features/erp/acoes';
import { dinheiro, numero } from '@/features/erp/format';
import { novoPreco, precoSugerido } from '@/features/erp/precos';
import { produtosQuery } from '@/features/erp/queries';
import { Field, Loading, PageHeading, SearchField } from '@/features/erp/shared';
import { appRoute } from './root';

export const precosRoute = createRoute({ getParentRoute: () => appRoute, path: 'precos', component: Precos });

function Precos() {
  const qc = useQueryClient();
  const { data, isPending } = useQuery(produtosQuery());
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('');
  const [modo, setModo] = useState<'percentual' | 'margem'>('percentual');
  const [valor, setValor] = useState('');
  const [final99, setFinal99] = useState(true);
  const [fora, setFora] = useState<Set<string>>(new Set()); // desmarcados à mão
  const [busy, setBusy] = useState(false);

  const categorias = useMemo(() => [...new Set((data ?? []).map((p) => p.categoria).filter(Boolean))].sort() as string[], [data]);
  const termo = busca.trim().toLowerCase();
  const lista = (data ?? []).filter(
    (p) => p.ativo && (!categoria || p.categoria === categoria) && (!termo || p.nome.toLowerCase().includes(termo) || (p.codigo_barras ?? '').includes(termo)),
  );
  const v = numero(valor || 'x');
  const valido = Number.isFinite(v) && v >= -90 && v <= 1000 && !(modo === 'margem' && v < 0);
  const escolhidos = lista.filter((p) => !fora.has(p.id) && valido && novoPreco(p, modo, v, final99) !== null);

  async function aplicar() {
    if (busy || !escolhidos.length) return;
    setBusy(true);
    const r = await rodar(() => reajustar({ data: { ids: escolhidos.map((p) => p.id), modo, valor: v, final99 } }));
    setBusy(false);
    if (!r.ok) return;
    toast.success(`${r.data} preço(s) atualizado(s)`);
    setValor('');
    await qc.invalidateQueries({ queryKey: ['erp'] });
  }

  if (isPending) return <Loading />;
  return (
    <>
      <PageHeading title="Preços" description="Reajuste vários produtos de uma vez e calcule o preço certo." />
      <Calculadora />
      <section className="metric-card mt-6 grid gap-4">
        <h2 className="font-semibold">Reajuste em massa</h2>
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant={modo === 'percentual' ? 'default' : 'outline'} onClick={() => setModo('percentual')}>
            % sobre o preço atual
          </Button>
          <Button type="button" variant={modo === 'margem' ? 'default' : 'outline'} onClick={() => setModo('margem')}>
            % sobre o custo
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={modo === 'percentual' ? 'Aumento (%) — negativo baixa' : 'Margem sobre o custo (%)'}>
            <Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder={modo === 'percentual' ? '8' : '35'} />
          </Field>
          <Field label="Categoria">
            <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              <option value="">Todas</option>
              {categorias.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
        </div>
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          Terminar em ,49 ou ,99
          <Switch checked={final99} onCheckedChange={setFinal99} />
        </label>
        <SearchField value={busca} onChange={setBusca} placeholder="Filtrar por nome ou código" />
        <div className="max-h-[50dvh] overflow-y-auto rounded-lg border">
          {lista.map((p) => {
            const n = valido ? novoPreco(p, modo, v, final99) : null;
            return (
              <label key={p.id} className="flex items-center gap-3 border-b px-3 py-2 text-sm last:border-0">
                <input type="checkbox" checked={!fora.has(p.id)} onChange={(e) => setFora((f) => { const s = new Set(f); if (e.target.checked) s.delete(p.id); else s.add(p.id); return s; })} />
                <span className="min-w-0 flex-1 truncate">{p.nome}</span>
                <span className="text-muted-foreground">{dinheiro(p.preco_venda)}</span>
                <span className={`w-24 text-right font-medium ${n !== null && n < p.preco_custo ? 'text-destructive' : ''}`}>
                  {n === null ? (valido && modo === 'margem' ? 'sem custo' : '') : `→ ${dinheiro(n)}`}
                </span>
              </label>
            );
          })}
        </div>
        <Button className="h-12" disabled={busy || !escolhidos.length} onClick={aplicar}>
          {escolhidos.length ? `Atualizar ${escolhidos.length} preço(s)` : 'Informe o percentual'}
        </Button>
      </section>
    </>
  );
}

function Calculadora() {
  const [c, setC] = useState({ custo: '', impostos: '4', taxa: '2', margem: '20' });
  const n = (k: keyof typeof c) => numero(c[k] || '0');
  const preco = numero(c.custo || 'x') > 0 ? precoSugerido(n('custo'), n('impostos'), n('taxa'), n('margem')) : null;
  return (
    <section className="metric-card grid gap-3">
      <h2 className="font-semibold">Calculadora de preço</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            ['custo', 'Custo (R$)'],
            ['impostos', 'Impostos (%)'],
            ['taxa', 'Taxa cartão (%)'],
            ['margem', 'Quero sobrar (%)'],
          ] as const
        ).map(([k, rotulo]) => (
          <Field key={k} label={rotulo}>
            <Input inputMode="decimal" value={c[k]} onChange={(e) => setC((x) => ({ ...x, [k]: e.target.value }))} />
          </Field>
        ))}
      </div>
      <p className="text-sm">
        {preco === null ? (
          numero(c.custo || 'x') > 0 ? (
            <span className="text-destructive">Impostos + taxa + margem passam de 100%.</span>
          ) : (
            <span className="text-muted-foreground">Digite o custo do produto.</span>
          )
        ) : (
          <>
            Venda por <b className="text-xl">{dinheiro(preco)}</b>
            <span className="block text-xs text-muted-foreground">
              Sobram {dinheiro(preco * (n('margem') / 100))} por unidade (markup de {(((preco / n('custo')) - 1) * 100).toFixed(0)}% sobre o custo).
            </span>
          </>
        )}
      </p>
    </section>
  );
}
