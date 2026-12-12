import { createRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { dinheiro, quantidade } from '@/features/erp/format';
import { useLoja } from '@/features/erp/loja';
import { sugestaoQuery } from '@/features/erp/queries';
import { Empty, Loading, PageHeading } from '@/features/erp/shared';
import { linkWhatsApp, textoPedido } from '@/features/erp/whatsapp';
import type { Sugestao } from '@/features/erp/api';
import { appRoute } from './root';

export const sugestaoRoute = createRoute({ getParentRoute: () => appRoute, path: 'sugestao', component: SugestaoCompra });

function SugestaoCompra() {
  const { loja } = useLoja();
  const [dias, setDias] = useState(7);
  const { data, isPending, error } = useQuery(sugestaoQuery(loja.id, dias));
  const grupos = new Map<string, Sugestao[]>();
  for (const s of data ?? []) grupos.set(s.fornecedor ?? 'Sem fornecedor', [...(grupos.get(s.fornecedor ?? 'Sem fornecedor') ?? []), s]);

  return (
    <>
      <PageHeading title="O que comprar" description="Pelo que vendeu nos últimos 30 dias e pelo estoque mínimo, separado pelo último fornecedor." />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        Estoque para
        {[7, 15, 30].map((d) => (
          <Button key={d} size="sm" variant={d === dias ? 'default' : 'outline'} onClick={() => setDias(d)}>
            {d} dias
          </Button>
        ))}
      </div>
      {isPending ? (
        <Loading />
      ) : error ? (
        <Empty title="Não foi possível calcular" description={error.message} />
      ) : !data.length ? (
        <Empty title="Nada para comprar agora" description="O estoque dá para o período escolhido." />
      ) : (
        [...grupos].map(([fornecedor, itens]) => (
          <section key={fornecedor} className="mb-6 rounded-lg border bg-card p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="font-semibold">{fornecedor}</h2>
              {itens[0].telefone && (
                <Button asChild size="sm" variant="outline">
                  <a href={linkWhatsApp(itens[0].telefone, textoPedido(loja.nome, itens))} target="_blank" rel="noreferrer">
                    <MessageCircle />
                    Pedir no WhatsApp
                  </a>
                </Button>
              )}
            </div>
            {itens.map((s) => (
              <div key={s.produto_id} className="flex justify-between gap-3 border-t py-2 text-sm">
                <span className="min-w-0 flex-1">
                  {s.nome}
                  <span className="block text-xs text-muted-foreground">
                    tem {quantidade(s.estoque)} · vende {quantidade(s.por_dia)}/dia{s.minimo > 0 && ` · mínimo ${quantidade(s.minimo)}`}
                  </span>
                </span>
                <span className="text-right">
                  <b>
                    {quantidade(s.comprar)} {s.unidade === 'KG' ? 'kg' : 'un'}
                  </b>
                  <span className="block text-xs text-muted-foreground">≈ {dinheiro(s.comprar * s.custo)}</span>
                </span>
              </div>
            ))}
            <p className="mt-2 text-right text-sm font-medium">Total ≈ {dinheiro(itens.reduce((t, s) => t + s.comprar * s.custo, 0))}</p>
          </section>
        ))
      )}
    </>
  );
}
