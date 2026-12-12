import { createRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Factory, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { fornecedoresQuery } from '@/features/erp/queries';
import { FornecedorForm } from '@/features/erp/fornecedor-form';
import type { Fornecedor } from '@/features/erp/model';
import { Empty, Loading, Modal, PageHeading, SearchField } from '@/features/erp/shared';
import { appRoute } from './root';

export const fornecedoresRoute = createRoute({ getParentRoute: () => appRoute, path: 'fornecedores', component: Fornecedores });

function Fornecedores() {
  const { data, isPending, error } = useQuery(fornecedoresQuery());
  const [busca, setBusca] = useState('');
  const [editando, setEditando] = useState<Fornecedor | 'novo' | null>(null);
  const termo = busca.trim().toLowerCase();
  const lista = (data ?? []).filter((f) => !termo || f.nome.toLowerCase().includes(termo) || (f.documento ?? '').includes(termo));

  return (
    <>
      <PageHeading title="Fornecedores" description="De quem você compra mercadoria.">
        <Button className="h-12" onClick={() => setEditando('novo')}>
          <Plus />
          Novo fornecedor
        </Button>
      </PageHeading>
      <SearchField value={busca} onChange={setBusca} placeholder="Buscar fornecedor" />
      {isPending ? (
        <Loading />
      ) : error ? (
        <Empty title="Não foi possível carregar" description={error.message} />
      ) : lista.length === 0 ? (
        <Empty title={termo ? 'Nenhum fornecedor encontrado' : 'Nenhum fornecedor cadastrado'} />
      ) : (
        <div className="mt-2">
          {lista.map((f) => (
            <button key={f.id} type="button" className="list-row w-full text-left" onClick={() => setEditando(f)}>
              <span className="product-avatar">
                <Factory className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block truncate font-medium ${f.ativo ? '' : 'text-muted-foreground line-through'}`}>{f.nome}</span>
                <span className="block text-xs text-muted-foreground">{[f.documento, f.telefone, f.contato].filter(Boolean).join(' · ') || 'Sem contato'}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      <Modal open={editando !== null} onClose={() => setEditando(null)} title={editando === 'novo' ? 'Novo fornecedor' : 'Editar fornecedor'}>
        {editando !== null && (
          <FornecedorForm key={editando === 'novo' ? 'novo' : editando.id} fornecedor={editando === 'novo' ? undefined : editando} onSalvo={() => setEditando(null)} />
        )}
      </Modal>
    </>
  );
}
