import { createRoute, useNavigate } from '@tanstack/react-router';
import { appRoute } from './root';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { Camera, Package, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { produtosQuery } from '@/features/erp/queries';
import { saveProduto } from '@/features/erp/api';
import { dinheiro, margem, numero, quantidade } from '@/features/erp/format';
import type { Produto } from '@/features/erp/model';
import { lerValor, rodar } from '@/features/erp/acoes';
import { Scanner } from '@/features/erp/scanner';
import { Empty, Field, Loading, Modal, PageHeading, SearchField, Submit } from '@/features/erp/shared';

export const produtosRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'produtos',
  // ?novo=<código> abre o cadastro já com o código (vem do PDV quando o código não existe)
  validateSearch: z.object({ novo: z.coerce.string().optional() }),
  component: Produtos,
});

function Produtos() {
  const { novo } = produtosRoute.useSearch();
  const navigate = useNavigate({ from: produtosRoute.fullPath });
  const { data, isPending, error } = useQuery(produtosQuery());
  const [busca, setBusca] = useState('');
  const [inativos, setInativos] = useState(false);
  const [editando, setEditando] = useState<Produto | 'novo' | null>(novo !== undefined ? 'novo' : null);

  const fechar = () => {
    setEditando(null);
    if (novo !== undefined) void navigate({ search: {} });
  };

  const termo = busca.trim().toLowerCase();
  const lista = (data ?? []).filter(
    (p) =>
      (inativos || p.ativo) &&
      (!termo ||
        p.nome.toLowerCase().includes(termo) ||
        (p.codigo_barras ?? '').includes(termo) ||
        (p.categoria ?? '').toLowerCase().includes(termo)),
  );

  return (
    <>
      <PageHeading title="Produtos" description="Mercadorias, preços e estoque.">
        <Button className="h-12" onClick={() => setEditando('novo')}>
          <Plus />
          Novo produto
        </Button>
      </PageHeading>
      <SearchField value={busca} onChange={setBusca} placeholder="Buscar produto ou código" />
      <label className="mt-3 flex w-fit items-center gap-3 text-sm">
        <Switch checked={inativos} onCheckedChange={setInativos} />
        Mostrar inativos
      </label>

      {isPending ? (
        <Loading />
      ) : error ? (
        <Empty title="Não foi possível carregar os produtos" description={error.message} />
      ) : lista.length === 0 ? (
        <Empty title={termo ? 'Nenhum produto encontrado' : 'Nenhum produto cadastrado'} />
      ) : (
        <div className="mt-2">
          {lista.map((p) => (
            <button key={p.id} type="button" className="list-row w-full text-left" onClick={() => setEditando(p)}>
              <span className="product-avatar">
                <Package className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block truncate font-medium ${p.ativo ? '' : 'text-muted-foreground line-through'}`}>{p.nome}</span>
                <span className="block text-xs text-muted-foreground">
                  {[p.categoria, p.codigo_barras].filter(Boolean).join(' · ') || 'Sem código'}
                </span>
              </span>
              <span className="text-right">
                <span className="block font-medium">{dinheiro(p.preco_venda)}</span>
                <span className={`block text-xs ${p.estoque <= 0 ? 'text-destructive' : 'text-muted-foreground'}`}>
                  {quantidade(p.estoque)} {p.unidade === 'KG' ? 'kg' : 'un'}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}

      <Modal open={editando !== null} onClose={fechar} title={editando === 'novo' ? 'Novo produto' : 'Editar produto'}>
        {editando !== null && (
          <ProdutoForm
            key={editando === 'novo' ? 'novo' : editando.id}
            produto={editando === 'novo' ? undefined : editando}
            codigoInicial={novo}
            onSalvo={fechar}
          />
        )}
      </Modal>
    </>
  );
}

const texto = (n: number | null | undefined) => (n == null ? '' : String(n).replace('.', ','));

function ProdutoForm({ produto, codigoInicial, onSalvo }: { produto?: Produto; codigoInicial?: string; onSalvo: () => void }) {
  const qc = useQueryClient();
  const [codigo, setCodigo] = useState(produto?.codigo_barras ?? codigoInicial ?? '');
  const [nome, setNome] = useState(produto?.nome ?? '');
  const [categoria, setCategoria] = useState(produto?.categoria ?? '');
  const [unidade, setUnidade] = useState<'UN' | 'KG'>(produto?.unidade === 'KG' ? 'KG' : 'UN');
  const [custo, setCusto] = useState(texto(produto?.preco_custo));
  const [venda, setVenda] = useState(texto(produto?.preco_venda));
  const [estoque, setEstoque] = useState(texto(produto?.estoque));
  const [ativo, setAtivo] = useState(produto?.ativo ?? true);
  const [scanner, setScanner] = useState(false);
  const [busy, setBusy] = useState(false);

  const m = margem(numero(custo || '0'), numero(venda || '0'));

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const precoCusto = lerValor(custo || '0', 'Preço de custo');
    const precoVenda = lerValor(venda, 'Preço de venda');
    const qtd = lerValor(estoque || '0', 'Estoque');
    if (precoCusto === null || precoVenda === null || qtd === null) return;
    setBusy(true);
    const r = await rodar(() =>
      saveProduto({
        data: {
          id: produto?.id,
          codigo_barras: codigo.trim() || null,
          nome: nome.trim(),
          categoria: categoria.trim() || null,
          unidade,
          preco_custo: precoCusto,
          preco_venda: precoVenda,
          estoque: qtd,
          ativo,
        },
      }),
    );
    setBusy(false);
    if (r.ok) {
      await qc.invalidateQueries({ queryKey: ['erp'] });
      onSalvo();
    }
  }

  return (
    <form className="grid gap-4" onSubmit={salvar}>
      <Field label="Código de barras">
        <div className="flex gap-2">
          <Input inputMode="numeric" value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Opcional" />
          <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" aria-label="Ler código pela câmera" onClick={() => setScanner(true)}>
            <Camera />
          </Button>
        </div>
      </Field>
      <Field label="Nome *">
        <Input required value={nome} onChange={(e) => setNome(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Categoria">
          <Input value={categoria} onChange={(e) => setCategoria(e.target.value)} placeholder="Ex.: Mercearia" />
        </Field>
        <Field label="Unidade">
          <select value={unidade} onChange={(e) => setUnidade(e.target.value === 'KG' ? 'KG' : 'UN')}>
            <option value="UN">Por unidade</option>
            <option value="KG">Por quilo</option>
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Preço de custo">
          <Input inputMode="decimal" value={custo} onChange={(e) => setCusto(e.target.value)} placeholder="0,00" />
        </Field>
        <Field label="Preço de venda *">
          <Input required inputMode="decimal" value={venda} onChange={(e) => setVenda(e.target.value)} placeholder="0,00" />
        </Field>
      </div>
      <p className="-mt-2 text-sm text-muted-foreground">
        Margem: <strong className={m < 0 ? 'text-destructive' : 'text-foreground'}>{Number.isFinite(m) ? m.toFixed(1).replace('.', ',') : '0'}%</strong>
      </p>
      <Field label={`Estoque (${unidade === 'KG' ? 'kg' : 'unidades'})`}>
        <Input inputMode="decimal" value={estoque} onChange={(e) => setEstoque(e.target.value)} placeholder="0" />
      </Field>
      {produto && (
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          Produto ativo (desative em vez de excluir)
          <Switch checked={ativo} onCheckedChange={setAtivo} />
        </label>
      )}
      <Submit busy={busy}>Salvar produto</Submit>
      <Scanner
        open={scanner}
        onClose={() => setScanner(false)}
        onRead={(c) => {
          setScanner(false);
          setCodigo(c);
        }}
      />
    </form>
  );
}
