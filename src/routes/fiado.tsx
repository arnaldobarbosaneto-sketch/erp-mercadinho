import { createRoute, Link, useNavigate } from '@tanstack/react-router';
import { appRoute } from './root';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ChevronRight, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { clientesQuery } from '@/features/erp/queries';
import { dinheiro } from '@/features/erp/format';
import { ClienteForm } from '@/features/erp/cliente-form';
import { Empty, Loading, Modal, PageHeading, SearchField } from '@/features/erp/shared';

export const fiadoRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'fiado',
  component: Fiado,
});

function Fiado() {
  const navigate = useNavigate();
  const { data, isPending, error } = useQuery(clientesQuery());
  const [busca, setBusca] = useState('');
  const [novo, setNovo] = useState(false);

  const termo = busca.trim().toLowerCase();
  const lista = (data ?? []).filter((c) => !termo || (c.nome ?? '').toLowerCase().includes(termo));
  const aReceber = (data ?? []).reduce((s, c) => s + Math.max(c.saldo ?? 0, 0), 0);

  return (
    <>
      <PageHeading title="Fiado" description="Quem está devendo e quanto.">
        <Button className="h-12" onClick={() => setNovo(true)}>
          <UserPlus />
          Novo cliente
        </Button>
      </PageHeading>
      <div className="metric-card mb-5">
        <p className="text-sm text-muted-foreground">Total a receber</p>
        <p className="metric-value">{dinheiro(aReceber)}</p>
      </div>
      <SearchField value={busca} onChange={setBusca} placeholder="Buscar cliente por nome" />

      {isPending ? (
        <Loading />
      ) : error ? (
        <Empty title="Não foi possível carregar os clientes" description={error.message} />
      ) : lista.length === 0 ? (
        <Empty title={termo ? 'Nenhum cliente encontrado' : 'Nenhum cliente cadastrado'} />
      ) : (
        <div className="mt-2">
          {lista.map((c) => (
            <Link key={c.cliente_id} to="/fiado/$id" params={{ id: c.cliente_id! }} className="list-row">
              <span className="min-w-0 flex-1">
                <span className={`block truncate font-medium ${c.ativo ? '' : 'text-muted-foreground line-through'}`}>{c.nome}</span>
                <span className="block text-xs text-muted-foreground">{c.telefone || 'Sem telefone'}</span>
              </span>
              <span className={`font-medium ${(c.saldo ?? 0) > 0 ? 'text-destructive' : 'text-muted-foreground'}`}>{dinheiro(c.saldo)}</span>
              <ChevronRight className="size-4 text-muted-foreground" />
            </Link>
          ))}
        </div>
      )}

      <Modal open={novo} onClose={() => setNovo(false)} title="Novo cliente">
        <ClienteForm
          onSalvo={(id) => {
            setNovo(false);
            void navigate({ to: '/fiado/$id', params: { id } });
          }}
        />
      </Modal>
    </>
  );
}
