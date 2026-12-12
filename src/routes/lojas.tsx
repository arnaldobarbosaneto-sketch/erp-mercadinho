import { createRoute } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Check, Plus, Store } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { saveLoja } from '@/features/erp/api';
import { rodar } from '@/features/erp/acoes';
import { useLoja } from '@/features/erp/loja';
import type { Loja } from '@/features/erp/model';
import { Field, Modal, PageHeading, Submit } from '@/features/erp/shared';
import { appRoute } from './root';

export const lojasRoute = createRoute({ getParentRoute: () => appRoute, path: 'lojas', component: Lojas });

function Lojas() {
  const { lojas, loja, setLojaId } = useLoja();
  const [editando, setEditando] = useState<Loja | 'nova' | null>(null);

  return (
    <>
      <PageHeading title="Lojas" description="Cada loja tem seu estoque e seu caixa. Produtos, preços e clientes valem para todas.">
        <Button className="h-12" onClick={() => setEditando('nova')}>
          <Plus />
          Nova loja
        </Button>
      </PageHeading>
      {lojas.map((l) => (
        <div key={l.id} className="list-row">
          <span className="product-avatar">
            <Store className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className={`block truncate font-medium ${l.ativo ? '' : 'text-muted-foreground line-through'}`}>{l.nome}</span>
            <span className="block text-xs text-muted-foreground">{l.id === loja.id ? 'Loja deste aparelho' : l.ativo ? 'Ativa' : 'Desativada'}</span>
          </span>
          {l.ativo && l.id !== loja.id && (
            <Button variant="outline" size="sm" onClick={() => setLojaId(l.id)}>
              <Check />
              Usar aqui
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => setEditando(l)}>
            Editar
          </Button>
        </div>
      ))}
      <Modal open={editando !== null} onClose={() => setEditando(null)} title={editando === 'nova' ? 'Nova loja' : 'Editar loja'}>
        {editando !== null && <LojaForm key={editando === 'nova' ? 'nova' : editando.id} loja={editando === 'nova' ? undefined : editando} onSalvo={() => setEditando(null)} />}
      </Modal>
    </>
  );
}

function LojaForm({ loja, onSalvo }: { loja?: Loja; onSalvo: () => void }) {
  const qc = useQueryClient();
  const { ativas } = useLoja();
  const [nome, setNome] = useState(loja?.nome ?? '');
  const [ativo, setAtivo] = useState(loja?.ativo ?? true);
  const [busy, setBusy] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (loja && !ativo && ativas.length === 1 && ativas[0].id === loja.id) return void toast.error('Precisa haver ao menos uma loja ativa');
    setBusy(true);
    const r = await rodar(() => saveLoja({ data: { id: loja?.id, nome: nome.trim(), ativo } }));
    setBusy(false);
    if (r.ok) {
      await qc.invalidateQueries({ queryKey: ['erp'] });
      onSalvo();
    }
  }

  return (
    <form className="grid gap-4" onSubmit={salvar}>
      <Field label="Nome da loja *">
        <Input required autoFocus value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Mercadinho Centro" />
      </Field>
      {loja && (
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          Loja ativa
          <Switch checked={ativo} onCheckedChange={setAtivo} />
        </label>
      )}
      <Submit busy={busy}>Salvar loja</Submit>
    </form>
  );
}
