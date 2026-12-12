import { createRoute, Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { centavos, dinheiro, hoje, hora } from '@/features/erp/format';
import { useLoja } from '@/features/erp/loja';
import { formaLabel } from '@/features/erp/model';
import { vendasQuery } from '@/features/erp/queries';
import { Empty, Loading, PageHeading } from '@/features/erp/shared';
import { appRoute } from './root';

export const vendasRoute = createRoute({ getParentRoute: () => appRoute, path: 'vendas', component: Vendas });

function Vendas() {
  const { loja } = useLoja();
  const [dia, setDia] = useState(hoje());
  const { data, isPending, error } = useQuery(vendasQuery(loja.id, dia));
  const validas = (data ?? []).filter((v) => !v.cancelada_em);
  const total = centavos(validas.reduce((s, v) => s + v.total, 0));

  return (
    <>
      <PageHeading title="Vendas" description={`${loja.nome}: toque numa venda para ver o comprovante, mandar no WhatsApp ou devolver itens.`}>
        <Input type="date" className="h-12 w-auto" aria-label="Dia" value={dia} max={hoje()} onChange={(e) => e.target.value && setDia(e.target.value)} />
      </PageHeading>
      {isPending ? (
        <Loading />
      ) : error ? (
        <Empty title="Não foi possível carregar as vendas" description={error.message} />
      ) : data.length === 0 ? (
        <Empty title="Nenhuma venda neste dia" />
      ) : (
        <>
          <p className="mb-2 text-sm text-muted-foreground">
            {validas.length} {validas.length === 1 ? 'venda' : 'vendas'} · {dinheiro(total)}
          </p>
          {data.map((v) => {
            const devolvido = centavos(v.devolucoes.reduce((s, d) => s + d.valor, 0));
            return (
              <Link key={v.id} to="/comprovante/$id" params={{ id: v.id }} className="list-row">
                <span className="w-12 shrink-0 text-sm text-muted-foreground">{hora(v.criado_em)}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block font-medium ${v.cancelada_em ? 'text-muted-foreground line-through' : ''}`}>{dinheiro(v.total)}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {formaLabel(v.forma_pagamento)}
                    {v.clientes?.nome && ` · ${v.clientes.nome}`}
                    {v.cancelada_em && ' · cancelada'}
                    {devolvido > 0 && ` · devolvido ${dinheiro(devolvido)}`}
                  </span>
                </span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            );
          })}
        </>
      )}
    </>
  );
}
