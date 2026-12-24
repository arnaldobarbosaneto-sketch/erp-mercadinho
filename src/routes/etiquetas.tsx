import { createRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Printer, Tag, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { dataBR, dinheiro } from '@/features/erp/format';
import { barrasEan13, eanValido } from '@/features/erp/ean';
import type { Produto } from '@/features/erp/model';
import { precoItem } from '@/features/erp/promocao';
import { produtosQuery, promocoesQuery } from '@/features/erp/queries';
import { Empty, Loading, PageHeading, SearchField } from '@/features/erp/shared';
import { appRoute } from './root';

export const etiquetasRoute = createRoute({ getParentRoute: () => appRoute, path: 'etiquetas', component: Etiquetas });

export function Barras({ codigo, className = '' }: { codigo: string; className?: string }) {
  const bits = barrasEan13(codigo);
  return (
    <svg viewBox={`0 0 ${bits.length + 14} 40`} className={className} preserveAspectRatio="none" aria-label={`Código de barras ${codigo}`}>
      <rect width="100%" height="100%" fill="#fff" />
      {[...bits].map((b, i) => (b === '1' ? <rect key={i} x={i + 7} y={0} width={1} height={40} fill="#000" /> : null))}
    </svg>
  );
}

function Etiquetas() {
  const produtos = useQuery(produtosQuery());
  const promocoes = useQuery(promocoesQuery());
  const [ids, setIds] = useState<string[]>([]);
  const [busca, setBusca] = useState('');
  if (produtos.isPending || promocoes.isPending) return <Loading />;

  const ativos = (produtos.data ?? []).filter((p) => p.ativo);
  const preco = (p: Produto) => precoItem(p, 1, promocoes.data ?? []);
  const emPromocao = ativos.filter((p) => preco(p).promocao).map((p) => p.id);
  const termo = busca.trim().toLowerCase();
  const achados = termo ? ativos.filter((p) => !ids.includes(p.id) && (p.nome.toLowerCase().includes(termo) || (p.codigo_barras ?? '').includes(termo))).slice(0, 8) : [];
  const escolhidos = ids.map((id) => ativos.find((p) => p.id === id)).filter((p): p is Produto => !!p);

  return (
    <>
      {/* folha A4 só nesta tela (o comprovante continua em 58 mm) */}
      <style>{'@media print{@page{size:A4;margin:8mm}}'}</style>
      <div className="no-print">
        <PageHeading title="Etiquetas de gôndola" description="Escolha os produtos e imprima em folha A4 (3 por linha). Recorte e coloque na prateleira.">
          <Button className="h-12" disabled={!escolhidos.length} onClick={() => window.print()}>
            <Printer />
            Imprimir {escolhidos.length || ''}
          </Button>
        </PageHeading>
        <div className="mb-3 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={!emPromocao.length} onClick={() => setIds((x) => [...new Set([...x, ...emPromocao])])}>
            <Tag /> Os em promoção ({emPromocao.length})
          </Button>
          {ids.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setIds([])}>
              Limpar
            </Button>
          )}
        </div>
        <SearchField value={busca} onChange={setBusca} placeholder="Adicionar produto" />
        {achados.length > 0 && (
          <div className="mt-2 rounded-lg border bg-card">
            {achados.map((p) => (
              <button key={p.id} type="button" className="flex w-full border-b px-4 py-3 text-left last:border-0 hover:bg-muted" onClick={() => (setIds((x) => [...x, p.id]), setBusca(''))}>
                {p.nome}
              </button>
            ))}
          </div>
        )}
      </div>
      {escolhidos.length === 0 ? (
        <div className="no-print">
          <Empty title="Nenhuma etiqueta" description="Busque os produtos ou use os em promoção." />
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 print:grid-cols-3 print:gap-1">
          {escolhidos.map((p) => {
            const pr = preco(p);
            const fim = pr.promocao?.fim;
            return (
              <div key={p.id} className="relative flex break-inside-avoid flex-col rounded border-2 border-black bg-white p-2 text-black">
                <button type="button" aria-label={`Tirar ${p.nome}`} className="no-print absolute top-0 right-0 p-2" onClick={() => setIds((x) => x.filter((i) => i !== p.id))}>
                  <X className="size-4" />
                </button>
                <span className="line-clamp-2 min-h-[2.5em] pr-4 text-sm leading-tight font-semibold uppercase">{p.nome}</span>
                {pr.promocao && <span className="text-xs line-through">de {dinheiro(p.preco_venda)}</span>}
                <span className={`leading-none font-bold whitespace-nowrap ${dinheiro(pr.total).length > 8 || p.unidade === 'KG' ? 'text-xl' : 'text-3xl'}`}>
                  {dinheiro(pr.total)}
                  <span className="text-sm font-medium">{p.unidade === 'KG' ? '/kg' : ''}</span>
                </span>
                {pr.promocao && <span className="mt-0.5 text-[10px] font-semibold">OFERTA{fim ? ` ATÉ ${dataBR(fim)}` : ''}</span>}
                {eanValido(p.codigo_barras) ? <Barras codigo={p.codigo_barras} className="mt-1 h-8 w-full" /> : null}
                <span className="text-[10px]">{p.codigo_barras}</span>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
