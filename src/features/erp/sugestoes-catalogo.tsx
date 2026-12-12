import { useEffect, useState } from 'react';
import { carregarCatalogo, nomeDoItem, procurarNoCatalogo, type ItemCatalogo } from './catalogo';

// Produtos do catálogo brasileiro (Open Food Facts) que batem com a busca; tocar em um começa o cadastro com ele.
export function SugestoesCatalogo({ termo, acao, onEscolher }: { termo: string; acao: string; onEscolher: (i: ItemCatalogo) => void }) {
  const [itens, setItens] = useState<ItemCatalogo[] | 'erro' | null>(null);
  const ativo = termo.trim().length >= 3;
  useEffect(() => {
    if (ativo && itens === null) carregarCatalogo().then(setItens, () => setItens('erro'));
  }, [ativo, itens]);
  if (!ativo) return null;
  if (itens === null) return <p className="text-xs text-muted-foreground">Procurando no catálogo de produtos brasileiros…</p>;
  if (itens === 'erro') return <p className="text-xs text-destructive">Não deu para abrir o catálogo agora. Confira a internet e tente de novo.</p>;
  const achados = procurarNoCatalogo(itens, termo, 6);
  if (achados.length === 0) return <p className="text-xs text-muted-foreground">Nada no catálogo com esse nome.</p>;
  return (
    <div className="grid min-w-0 gap-2">
      <p className="text-xs text-muted-foreground">No catálogo (dados do Open Food Facts, licença ODbL):</p>
      {achados.map((c) => (
        <button
          key={c.codigo}
          type="button"
          className="flex min-w-0 items-center justify-between gap-3 rounded-lg border bg-card p-3 text-left text-sm hover:bg-muted"
          onClick={() => onEscolher(c)}
        >
          <span className="min-w-0">
            <span className="block truncate">{nomeDoItem(c)}</span>
            <span className="block text-xs text-muted-foreground">{c.codigo}</span>
          </span>
          <span className="shrink-0 text-xs font-medium text-primary">{acao}</span>
        </button>
      ))}
    </div>
  );
}
