import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { saveKit } from './api';
import { rodar } from './acoes';
import { ListaProdutos } from './lista-produtos';
import type { ItemEstoque } from './model';
import { kitQuery } from './queries';
import { Loading } from './shared';

// Kit ou cesta: vender este produto baixa do estoque cada item da lista (o preço é o do próprio kit).
export function KitForm({ item, onFeito }: { item: ItemEstoque; onFeito: () => void }) {
  const qc = useQueryClient();
  const { data, isPending } = useQuery(kitQuery(item.produto_id));
  if (isPending) return <Loading />;
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        Monte a cesta ou o combo. Na venda, o estoque baixa de cada item e o custo é a soma deles. Deixe vazio se não for kit.
      </p>
      <ListaProdutos
        iniciais={data ?? []}
        semProduto={item.produto_id}
        botao="Salvar itens do kit"
        onSalvar={async (itens) => {
          const r = await rodar(() => saveKit({ data: { kitId: item.produto_id, itens } }));
          if (!r.ok) return;
          toast.success(itens.length ? 'Kit salvo' : 'Não é mais kit');
          await qc.invalidateQueries({ queryKey: ['erp'] });
          onFeito();
        }}
      />
    </div>
  );
}
