import { createRoute } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Plus, Tag, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { excluirPromocao, savePromocao } from '@/features/erp/api';
import { lerValor, rodar } from '@/features/erp/acoes';
import { dataBR, dinheiro, hoje } from '@/features/erp/format';
import type { Produto, Promocao } from '@/features/erp/model';
import { descricaoPromocao } from '@/features/erp/promocao';
import { produtosQuery, promocoesQuery } from '@/features/erp/queries';
import { Empty, Field, Loading, Modal, PageHeading, SearchField, Submit } from '@/features/erp/shared';
import { appRoute } from './root';

export const promocoesRoute = createRoute({ getParentRoute: () => appRoute, path: 'promocoes', component: Promocoes });

type Linha = Promocao & { produtos: { nome: string; unidade: string; preco_venda: number } | null };

function situacao(p: Promocao, dia: string): { texto: string; valendo: boolean } {
  if (!p.ativo) return { texto: 'Desligada', valendo: false };
  if (p.inicio > dia) return { texto: `Começa em ${dataBR(p.inicio)}`, valendo: false };
  if (p.fim !== null && p.fim < dia) return { texto: `Acabou em ${dataBR(p.fim)}`, valendo: false };
  return { texto: p.fim ? `Valendo até ${dataBR(p.fim)}` : 'Valendo, sem data para acabar', valendo: true };
}

function Promocoes() {
  const { data, isPending, error } = useQuery(promocoesQuery());
  const [editando, setEditando] = useState<Linha | 'nova' | null>(null);
  const dia = hoje();

  return (
    <>
      <PageHeading title="Promoções" description="O PDV aplica sozinho a promoção que deixar o item mais barato.">
        <Button className="h-12" onClick={() => setEditando('nova')}>
          <Plus />
          Nova promoção
        </Button>
      </PageHeading>
      {isPending ? (
        <Loading />
      ) : error ? (
        <Empty title="Não foi possível carregar as promoções" description={error.message} />
      ) : data.length === 0 ? (
        <Empty title="Nenhuma promoção" description="Crie preço promocional, preço de atacado ou leve X pague Y." />
      ) : (
        [...data]
          .sort((a, b) => Number(situacao(b, dia).valendo) - Number(situacao(a, dia).valendo))
          .map((p) => {
            const s = situacao(p, dia);
            return (
              <button key={p.id} type="button" className="list-row w-full text-left" onClick={() => setEditando(p)}>
                <span className="product-avatar">
                  <Tag className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{p.produtos?.nome}</span>
                  <span className="block text-sm">
                    {descricaoPromocao(p, p.produtos?.unidade ?? 'UN')}
                    <span className="text-muted-foreground"> · normal {dinheiro(p.produtos?.preco_venda)}</span>
                  </span>
                  <span className={`block text-xs ${s.valendo ? 'font-medium text-success' : 'text-muted-foreground'}`}>{s.texto}</span>
                </span>
              </button>
            );
          })
      )}
      <Modal open={editando !== null} onClose={() => setEditando(null)} title={editando === 'nova' ? 'Nova promoção' : 'Editar promoção'}>
        {editando !== null && (
          <PromocaoForm key={editando === 'nova' ? 'nova' : editando.id} promocao={editando === 'nova' ? undefined : editando} onPronto={() => setEditando(null)} />
        )}
      </Modal>
    </>
  );
}

function PromocaoForm({ promocao, onPronto }: { promocao?: Linha; onPronto: () => void }) {
  const qc = useQueryClient();
  const produtos = useQuery(produtosQuery());
  const [produtoId, setProdutoId] = useState(promocao?.produto_id ?? '');
  const [busca, setBusca] = useState('');
  const [tipo, setTipo] = useState(promocao?.tipo ?? 'preco');
  const [preco, setPreco] = useState(promocao?.preco != null ? String(promocao.preco).replace('.', ',') : '');
  const [aPartir, setAPartir] = useState(String(promocao?.a_partir_de ?? 1).replace('.', ','));
  const [leve, setLeve] = useState(String(promocao?.leve ?? 3));
  const [pague, setPague] = useState(String(promocao?.pague ?? 2));
  const [inicio, setInicio] = useState(promocao?.inicio ?? hoje());
  const [fim, setFim] = useState(promocao?.fim ?? '');
  const [ativo, setAtivo] = useState(promocao?.ativo ?? true);
  const [busy, setBusy] = useState(false);

  const produto: Produto | undefined = produtos.data?.find((p) => p.id === produtoId);
  const porKg = produto?.unidade === 'KG';
  const termo = busca.trim().toLowerCase();
  const achados = termo ? (produtos.data ?? []).filter((p) => p.ativo && p.nome.toLowerCase().includes(termo)).slice(0, 8) : [];

  async function atualizar() {
    await qc.invalidateQueries({ queryKey: ['erp', 'promocoes'] });
    onPronto();
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!produto) return void toast.error('Escolha o produto');
    const ehPreco = tipo === 'preco' || porKg;
    const p = ehPreco ? lerValor(preco, 'Preço') : null;
    const a = ehPreco ? lerValor(aPartir || '1', 'Quantidade mínima') : 1;
    if (ehPreco && (p === null || a === null)) return;
    const l = Number(leve);
    const pg = Number(pague);
    if (!ehPreco && !(Number.isInteger(l) && Number.isInteger(pg) && pg >= 1 && l > pg)) {
      return void toast.error('No leve e pague, "pague" tem que ser menor que "leve" (ex.: leve 3 pague 2)');
    }
    if (fim && fim < inicio) return void toast.error('O fim não pode ser antes do início');
    setBusy(true);
    const r = await rodar(() =>
      savePromocao({
        data: {
          id: promocao?.id,
          produto_id: produto.id,
          tipo: ehPreco ? 'preco' : 'leve_pague',
          preco: ehPreco ? p : null,
          a_partir_de: ehPreco ? (a as number) || 1 : 1,
          leve: ehPreco ? null : l,
          pague: ehPreco ? null : pg,
          inicio,
          fim: fim || null,
          ativo,
        },
      }),
    );
    setBusy(false);
    if (!r.ok) return;
    toast.success('Promoção salva');
    await atualizar();
  }

  async function excluir() {
    if (!promocao || busy) return;
    setBusy(true);
    const r = await rodar(() => excluirPromocao({ data: promocao.id }));
    setBusy(false);
    if (!r.ok) return;
    toast.success('Promoção excluída');
    await atualizar();
  }

  return (
    <form className="grid gap-4" onSubmit={salvar}>
      {produto ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
          <div className="min-w-0">
            <p className="truncate font-medium">{produto.nome}</p>
            <p className="text-sm text-muted-foreground">
              Preço normal {dinheiro(produto.preco_venda)} / {porKg ? 'kg' : 'un'}
            </p>
          </div>
          {!promocao && (
            <Button type="button" variant="ghost" onClick={() => setProdutoId('')}>
              Trocar
            </Button>
          )}
        </div>
      ) : (
        <div className="grid gap-2">
          <SearchField value={busca} onChange={setBusca} placeholder="Buscar produto" autoFocus />
          {achados.map((p) => (
            <button key={p.id} type="button" className="flex items-center justify-between rounded-lg border p-3 text-left hover:bg-muted" onClick={() => setProdutoId(p.id)}>
              <span className="truncate">{p.nome}</span>
              <span className="text-sm text-muted-foreground">{dinheiro(p.preco_venda)}</span>
            </button>
          ))}
        </div>
      )}

      {!porKg && (
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" className="h-12" variant={tipo === 'preco' ? 'default' : 'outline'} onClick={() => setTipo('preco')}>
            Preço promocional
          </Button>
          <Button type="button" className="h-12" variant={tipo === 'leve_pague' ? 'default' : 'outline'} onClick={() => setTipo('leve_pague')}>
            Leve e pague
          </Button>
        </div>
      )}

      {tipo === 'preco' || porKg ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Preço por ${porKg ? 'kg' : 'unidade'} *`}>
            <Input inputMode="decimal" required value={preco} onChange={(e) => setPreco(e.target.value)} placeholder="0,00" />
          </Field>
          <Field label={`A partir de (${porKg ? 'kg' : 'un'})`}>
            <Input inputMode="decimal" value={aPartir} onChange={(e) => setAPartir(e.target.value)} placeholder="1" />
          </Field>
          <p className="col-span-2 -mt-1 text-xs text-muted-foreground">Deixe 1 para promoção simples. Mais que 1 vira preço de atacado.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Leve">
            <Input inputMode="numeric" value={leve} onChange={(e) => setLeve(e.target.value)} />
          </Field>
          <Field label="Pague">
            <Input inputMode="numeric" value={pague} onChange={(e) => setPague(e.target.value)} />
          </Field>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field label="Começa em">
          <Input type="date" required value={inicio} onChange={(e) => setInicio(e.target.value)} />
        </Field>
        <Field label="Acaba em (opcional)">
          <Input type="date" value={fim} min={inicio} onChange={(e) => setFim(e.target.value)} />
        </Field>
      </div>

      {promocao && (
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          Promoção ligada
          <Switch checked={ativo} onCheckedChange={setAtivo} />
        </label>
      )}
      <Submit busy={busy}>Salvar promoção</Submit>
      {promocao && (
        <Button type="button" variant="ghost" className="text-destructive" disabled={busy} onClick={excluir}>
          <Trash2 />
          Excluir promoção
        </Button>
      )}
    </form>
  );
}
