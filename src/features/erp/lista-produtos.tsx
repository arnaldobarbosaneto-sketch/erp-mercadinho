import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { lerValor } from './acoes';
import { centavos, dinheiro } from './format';
import { produtosQuery } from './queries';
import { SearchField, Submit } from './shared';
import { texto } from './produto-form';

export type ItemLista = { produto_id: string; quantidade: number };

// Lista de produtos com quantidade (itens de um kit, rancho do mês de um cliente).
export function ListaProdutos({
  iniciais,
  semProduto,
  botao,
  onSalvar,
}: {
  iniciais: ItemLista[];
  semProduto?: string; // o próprio kit não entra na lista
  botao: string;
  onSalvar: (itens: ItemLista[]) => Promise<void>;
}) {
  const produtos = useQuery(produtosQuery());
  const [itens, setItens] = useState(iniciais.map((i) => ({ produto_id: i.produto_id, qtd: texto(i.quantidade) })));
  const [busca, setBusca] = useState('');
  const [busy, setBusy] = useState(false);
  const porId = new Map((produtos.data ?? []).map((p) => [p.id, p]));
  const termo = busca.trim().toLowerCase();
  const achados = termo
    ? (produtos.data ?? [])
        .filter((p) => p.ativo && p.id !== semProduto && !itens.some((i) => i.produto_id === p.id))
        .filter((p) => p.nome.toLowerCase().includes(termo) || p.codigo_barras === busca.trim())
        .slice(0, 6)
    : [];
  const somar = (campo: 'preco_venda' | 'preco_custo') =>
    centavos(itens.reduce((s, i) => s + (porId.get(i.produto_id)?.[campo] ?? 0) * (Number(i.qtd.replace(',', '.')) || 0), 0));

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const lista: ItemLista[] = [];
    for (const i of itens) {
      const q = lerValor(i.qtd, `Quantidade de ${porId.get(i.produto_id)?.nome ?? 'item'}`);
      if (q === null) return;
      if (q > 0) lista.push({ produto_id: i.produto_id, quantidade: q });
    }
    setBusy(true);
    await onSalvar(lista);
    setBusy(false);
  }

  return (
    <form className="grid gap-3" onSubmit={salvar}>
      {itens.map((i, n) => {
        const p = porId.get(i.produto_id);
        return (
          <div key={i.produto_id} className="grid grid-cols-[minmax(0,1fr)_5.5rem_auto] items-center gap-2">
            <span className="truncate text-sm">{p?.nome ?? '…'}</span>
            <Input
              aria-label={`Quantidade de ${p?.nome ?? 'item'}`}
              inputMode="decimal"
              value={i.qtd}
              onChange={(e) => setItens((l) => l.map((x, j) => (j === n ? { ...x, qtd: e.target.value } : x)))}
            />
            <Button type="button" variant="ghost" size="icon" aria-label="Tirar da lista" onClick={() => setItens((l) => l.filter((_, j) => j !== n))}>
              <Trash2 />
            </Button>
          </div>
        );
      })}
      <SearchField value={busca} onChange={setBusca} placeholder="Acrescentar produto" />
      {achados.map((p) => (
        <button
          key={p.id}
          type="button"
          className="flex items-center justify-between rounded-lg border p-3 text-left text-sm hover:bg-muted"
          onClick={() => {
            setItens((l) => [...l, { produto_id: p.id, qtd: '1' }]);
            setBusca('');
          }}
        >
          <span className="truncate">{p.nome}</span>
          <span className="text-muted-foreground">{dinheiro(p.preco_venda)}</span>
        </button>
      ))}
      {itens.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Soma dos preços: <strong className="text-foreground">{dinheiro(somar('preco_venda'))}</strong> · soma dos custos: {dinheiro(somar('preco_custo'))}
        </p>
      )}
      <Submit busy={busy}>{botao}</Submit>
    </form>
  );
}
