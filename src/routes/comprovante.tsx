import { createRoute } from '@tanstack/react-router';
import { appRoute } from './root';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { NOME_LOJA } from '@/config';
import { comprovanteQuery } from '@/features/erp/queries';
import { dataHora, dinheiro, quantidade } from '@/features/erp/format';
import { formaLabel } from '@/features/erp/model';
import { Empty, Loading } from '@/features/erp/shared';

export const comprovanteRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'comprovante/$id',
  component: Comprovante,
});

function Comprovante() {
  const { id } = comprovanteRoute.useParams();
  const { data, isPending, error } = useQuery(comprovanteQuery(id));
  if (isPending) return <Loading />;
  if (error) return <Empty title="Comprovante não encontrado" description={error.message} />;
  const { venda, itens } = data;
  const linha = (rotulo: string, valor: string) => (
    <div className="receipt-line">
      <span>{rotulo}</span>
      <span>{valor}</span>
    </div>
  );

  return (
    <>
      <div className="no-print mb-4 flex justify-center">
        <Button className="h-12" onClick={() => window.print()}>
          <Printer />
          Imprimir
        </Button>
      </div>
      <div className="receipt">
        <p className="text-center text-sm font-bold">{NOME_LOJA}</p>
        <p className="text-center">{dataHora(venda.criado_em)}</p>
        {venda.cancelada_em && <p className="my-2 text-center text-base font-bold">*** CANCELADA ***</p>}
        <div className="receipt-divider" />
        {itens.map((i) => (
          <div key={i.id} className="mb-2">
            <p>{i.descricao}</p>
            {linha(`${quantidade(i.quantidade)} x ${dinheiro(i.preco_unitario)}`, dinheiro(i.total))}
          </div>
        ))}
        <div className="receipt-divider" />
        {linha('Subtotal', dinheiro(venda.subtotal))}
        {venda.desconto > 0 && linha('Desconto', `- ${dinheiro(venda.desconto)}`)}
        <div className="receipt-line text-sm font-bold">
          <span>TOTAL</span>
          <span>{dinheiro(venda.total)}</span>
        </div>
        {linha('Pagamento', formaLabel(venda.forma_pagamento))}
        {venda.forma_pagamento === 'dinheiro' && venda.valor_recebido != null && (
          <>
            {linha('Recebido', dinheiro(venda.valor_recebido))}
            {linha('Troco', dinheiro(venda.troco))}
          </>
        )}
        {venda.clientes?.nome && linha('Cliente', venda.clientes.nome)}
        <div className="receipt-divider" />
        <p className="text-center font-bold">NÃO É DOCUMENTO FISCAL</p>
      </div>
    </>
  );
}
