import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { dinheiro } from './format';
import type { Produto, Promocao } from './model';
import { precoItem } from './promocao';

// Produtos em blocos grandes para tocar (PDV em modo grade). Teclas rápidas vêm primeiro.
const cores = ['#1D4ED8', '#15803D', '#0F766E', '#C2410C', '#B91C1C', '#6D28D9', '#334155', '#A16207', '#BE185D'];
const corDe = (texto: string) => cores[[...texto].reduce((t, c) => t + c.charCodeAt(0), 0) % cores.length];
const POR_PAGINA = 48;

export function GradeProdutos({ produtos, promocoes, onEscolher, filtrar }: { produtos: Produto[]; promocoes: Promocao[]; onEscolher: (p: Produto) => void; filtrar: boolean }) {
  const [categoria, setCategoria] = useState('');
  const [limite, setLimite] = useState(POR_PAGINA);
  const categorias = filtrar ? ([...new Set(produtos.map((p) => p.categoria).filter(Boolean))].sort() as string[]) : [];
  const lista = produtos
    .filter((p) => !categoria || p.categoria === categoria)
    .sort((a, b) => Number(b.atalho) - Number(a.atalho) || (filtrar ? a.nome.localeCompare(b.nome, 'pt-BR') : 0));

  return (
    <div className="mt-3">
      {categorias.length > 1 && (
        <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
          {['', ...categorias].map((c) => (
            <Button key={c || 'tudo'} size="sm" className="shrink-0" variant={c === categoria ? 'default' : 'outline'} onClick={() => (setCategoria(c), setLimite(POR_PAGINA))}>
              {c || 'Tudo'}
            </Button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
        {lista.slice(0, limite).map((p) => {
          const pr = precoItem(p, 1, promocoes);
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onEscolher(p)}
              className="flex min-h-[76px] items-start gap-2.5 rounded-[var(--radius)] border bg-card p-2.5 text-left transition-colors hover:border-primary/50 hover:bg-accent active:bg-accent"
            >
              {p.foto_url ? (
                <img src={p.foto_url} alt="" loading="lazy" className="size-11 shrink-0 rounded object-cover" />
              ) : (
                <span className="flex size-11 shrink-0 items-center justify-center rounded text-sm font-semibold text-white" style={{ backgroundColor: corDe(p.nome) }}>
                  {p.nome.trim().slice(0, 2).toUpperCase()}
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col gap-1 self-stretch">
                <span className="line-clamp-2 text-[13px] leading-snug font-medium">{p.nome}</span>
                <span className={`mt-auto text-sm font-semibold ${pr.promocao ? 'text-success' : ''}`}>
                  {dinheiro(pr.total)}
                  {p.unidade === 'KG' && <span className="text-xs font-normal">/kg</span>}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {lista.length > limite && (
        <Button variant="ghost" className="mt-2 w-full" onClick={() => setLimite((l) => l + POR_PAGINA)}>
          Mostrar mais ({lista.length - limite})
        </Button>
      )}
    </div>
  );
}
