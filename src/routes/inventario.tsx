import { createRoute } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Camera, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { operar } from '@/features/erp/api';
import { rodar } from '@/features/erp/acoes';
import { numero, quantidade } from '@/features/erp/format';
import { useLoja } from '@/features/erp/loja';
import { embalagensQuery, estoqueQuery } from '@/features/erp/queries';
import { Scanner } from '@/features/erp/scanner';
import { Empty, Loading, PageHeading, SearchField } from '@/features/erp/shared';
import { appRoute } from './root';

export const inventarioRoute = createRoute({ getParentRoute: () => appRoute, path: 'inventario', component: Inventario });

// contagem guardada no aparelho: dá para contar aos poucos e terminar depois
const chave = (lojaId: string) => `erp:inventario:${lojaId}`;

function Inventario() {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const estoque = useQuery(estoqueQuery(loja.id));
  const embalagens = useQuery(embalagensQuery());
  const [contagem, setContagem] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem(chave(loja.id)) ?? '{}');
    } catch {
      return {};
    }
  });
  const [busca, setBusca] = useState('');
  const [scanner, setScanner] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(chave(loja.id), JSON.stringify(contagem));
    } catch {
      // sem localStorage a contagem só não sobrevive ao recarregar
    }
  }, [loja.id, contagem]);

  const itens = (estoque.data ?? []).filter((p) => p.ativo);
  const somar = (id: string, q: number) =>
    setContagem((c) => ({ ...c, [id]: String(Math.round((numero(c[id] || '0') + q) * 1000) / 1000).replace('.', ',') }));

  function bipou(codigo: string) {
    const c = codigo.trim();
    setBusca('');
    const p = itens.find((x) => x.codigo_barras === c);
    if (p) return somar(p.produto_id, 1);
    const e = embalagens.data?.find((x) => x.codigo_barras === c);
    if (e) return somar(e.produto_id, Number(e.fator));
    toast.error(`Código ${c} não cadastrado`);
  }

  const termo = busca.trim().toLowerCase();
  const achados = termo ? itens.filter((p) => p.nome.toLowerCase().includes(termo) || (p.codigo_barras ?? '').includes(termo)).slice(0, 8) : [];
  const contados = itens.filter((p) => contagem[p.produto_id] !== undefined);
  const diferenca = (p: (typeof itens)[number]) => Math.round((numero(contagem[p.produto_id] || '0') - p.quantidade) * 1000) / 1000;
  const mudados = contados.filter((p) => diferenca(p) !== 0);

  async function aplicar() {
    if (busy || !mudados.length) return;
    setBusy(true);
    for (const p of mudados) {
      const r = await rodar(() =>
        operar({ data: { action: 'ajustar', lojaId: loja.id, produtoId: p.produto_id, contada: numero(contagem[p.produto_id] || '0'), motivo: 'Inventário' } }),
      );
      if (!r.ok) break;
      setContagem((c) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== p.produto_id)));
    }
    setBusy(false);
    await qc.invalidateQueries({ queryKey: ['erp'] });
    toast.success('Estoque acertado pela contagem');
  }

  if (estoque.isPending) return <Loading />;
  return (
    <>
      <PageHeading title="Inventário" description={`Conte o que tem na prateleira de ${loja.nome}. Cada bipe soma 1 (ou a caixa inteira).`} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (achados.length === 1) return (somar(achados[0].produto_id, 1), setBusca(''));
          if (/^\d{8,14}$/.test(busca.trim())) bipou(busca);
        }}
      >
        <SearchField value={busca} onChange={setBusca} placeholder="Bipe ou busque o produto" autoFocus>
          <Button type="button" variant="outline" size="icon" className="size-12 shrink-0" aria-label="Ler código pela câmera" onClick={() => setScanner(true)}>
            <Camera />
          </Button>
        </SearchField>
      </form>
      {achados.length > 0 && (
        <div className="mt-2 rounded-lg border bg-card">
          {achados.map((p) => (
            <button
              key={p.produto_id}
              type="button"
              className="flex w-full border-b px-4 py-3 text-left last:border-0 hover:bg-muted"
              onClick={() => (setContagem((c) => ({ ...c, [p.produto_id]: c[p.produto_id] ?? '' })), setBusca(''))}
            >
              {p.nome}
            </button>
          ))}
        </div>
      )}

      {contados.length === 0 ? (
        <Empty title="Nada contado ainda" description="Bipe os produtos ou escolha na busca e digite quanto tem." />
      ) : (
        <section className="mt-4">
          {contados.map((p) => {
            const d = diferenca(p);
            return (
              <div key={p.produto_id} className="list-row">
                <span className="min-w-0 flex-1">
                  {p.nome}
                  <span className="block text-xs text-muted-foreground">
                    sistema {quantidade(p.quantidade)}
                    {d !== 0 && <b className={d < 0 ? ' text-destructive' : ' text-success'}> · {d > 0 ? '+' : ''}{quantidade(d)}</b>}
                  </span>
                </span>
                <Input
                  className="w-24"
                  inputMode="decimal"
                  aria-label={`Contado de ${p.nome}`}
                  value={contagem[p.produto_id]}
                  onChange={(e) => setContagem((c) => ({ ...c, [p.produto_id]: e.target.value }))}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Tirar da contagem"
                  onClick={() => setContagem((c) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== p.produto_id)))}
                >
                  <Trash2 />
                </Button>
              </div>
            );
          })}
          <Button className="mt-4 h-12 w-full" disabled={busy || !mudados.length} onClick={aplicar}>
            {mudados.length ? `Acertar ${mudados.length} produto(s) no estoque` : 'Tudo confere'}
          </Button>
        </section>
      )}
      <Scanner
        open={scanner}
        onClose={() => setScanner(false)}
        onRead={(c) => {
          setScanner(false);
          bipou(c);
        }}
      />
    </>
  );
}
