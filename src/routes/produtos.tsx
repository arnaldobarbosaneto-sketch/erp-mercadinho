import { createRoute, useNavigate } from '@tanstack/react-router';
import { appRoute } from './root';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { z } from 'zod';
import { type LucideIcon, ArrowLeftRight, Boxes, ClipboardCheck, History, Package, Package2, PackageMinus, Plus, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { estoqueQuery } from '@/features/erp/queries';
import { operar } from '@/features/erp/api';
import { dinheiro, quantidade } from '@/features/erp/format';
import type { ItemEstoque } from '@/features/erp/model';
import { lerValor, rodar } from '@/features/erp/acoes';
import { useLoja } from '@/features/erp/loja';
import { KitForm } from '@/features/erp/kit-form';
import { CustosLista, EmbalagensForm, FotoProduto, SaidaForm } from '@/features/erp/estoque-extras';
import { SugestoesCatalogo } from '@/features/erp/sugestoes-catalogo';
import { AjusteForm, Historico, TransferenciaForm } from '@/features/erp/estoque-acoes';
import { ProdutoForm, texto } from '@/features/erp/produto-form';
import { Empty, Loading, Modal, PageHeading, SearchField } from '@/features/erp/shared';

export const produtosRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'produtos',
  // ?novo=<código> abre o cadastro já com o código (vem do PDV quando o código não existe)
  validateSearch: z.object({ novo: z.coerce.string().optional() }),
  component: Produtos,
});

const filtros = ['Todos', 'Estoque baixo', 'Sem estoque', 'Negativo'] as const;
type Filtro = (typeof filtros)[number];
const baixo = (p: ItemEstoque) => p.minimo > 0 && p.quantidade <= p.minimo;
const un = (p: { unidade: string }) => (p.unidade === 'KG' ? 'kg' : 'un');

function Produtos() {
  const { novo } = produtosRoute.useSearch();
  const navigate = useNavigate({ from: produtosRoute.fullPath });
  const { loja } = useLoja();
  const { data, isPending, error } = useQuery(estoqueQuery(loja.id));
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('Todos');
  const [inativos, setInativos] = useState(false);
  const [novoAberto, setNovoAberto] = useState(novo !== undefined);
  const [codigoNovo, setCodigoNovo] = useState<string | undefined>(novo);
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const aberto = data?.find((p) => p.produto_id === abertoId) ?? null;

  const fecharNovo = () => {
    setNovoAberto(false);
    setCodigoNovo(undefined);
    if (novo !== undefined) void navigate({ search: {} });
  };

  const termo = busca.trim().toLowerCase();
  const lista = (data ?? []).filter(
    (p) =>
      (inativos || p.ativo) &&
      (filtro === 'Todos' || (filtro === 'Estoque baixo' ? baixo(p) : filtro === 'Negativo' ? p.quantidade < 0 : p.quantidade <= 0)) &&
      (!termo || [p.nome, p.categoria, p.localizacao, p.grupo].some((t) => (t ?? '').toLowerCase().includes(termo)) || (p.codigo_barras ?? '').includes(termo)),
  );
  const negativos = (data ?? []).filter((p) => p.ativo && p.quantidade < 0).length;

  return (
    <>
      <PageHeading title="Produtos" description={`Preços e estoque em ${loja.nome}.`}>
        <Button className="h-12" onClick={() => setNovoAberto(true)}>
          <Plus />
          Novo produto
        </Button>
      </PageHeading>
      <SearchField value={busca} onChange={setBusca} placeholder="Buscar produto ou código" />
      {negativos > 0 && (
        <button type="button" className="mt-3 w-full rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-left text-sm" onClick={() => setFiltro('Negativo')}>
          <b className="text-destructive">{negativos} produto(s) com estoque negativo.</b> Vendeu mais do que entrou: falta lançar compra ou contar de novo.
        </button>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {filtros.map((f) => (
          <Button key={f} size="sm" variant={f === filtro ? 'default' : 'outline'} onClick={() => setFiltro(f)}>
            {f}
          </Button>
        ))}
        <label className="ml-1 flex items-center gap-2 text-sm">
          <Switch checked={inativos} onCheckedChange={setInativos} />
          Inativos
        </label>
      </div>

      {isPending ? (
        <Loading />
      ) : error ? (
        <Empty title="Não foi possível carregar os produtos" description={error.message} />
      ) : lista.length === 0 ? (
        <>
          <Empty title={termo || filtro !== 'Todos' ? 'Nenhum produto encontrado' : 'Nenhum produto cadastrado'} />
          <SugestoesCatalogo
            termo={busca}
            acao="Cadastrar"
            onEscolher={(c) => {
              setCodigoNovo(c.codigo);
              setNovoAberto(true);
            }}
          />
        </>
      ) : (
        <div className="mt-3 md:rounded-[var(--radius)] md:border md:bg-card md:px-4">
          {/* no computador vira tabela; no celular, nome em cima e detalhes embaixo */}
          <div className="hidden items-center gap-3 border-b py-2.5 text-xs font-medium text-muted-foreground md:flex">
            <span className="w-9 shrink-0" />
            <span className="flex-1">Produto</span>
            <span className="w-36">Categoria</span>
            <span className="w-36">Código</span>
            <span className="w-24 text-right">Preço</span>
            <span className="w-28 text-right">Estoque</span>
          </div>
          {lista.map((p) => (
            <button key={p.produto_id} type="button" className="list-row w-full text-left last:border-0 hover:bg-accent" onClick={() => setAbertoId(p.produto_id)}>
              {p.foto_url ? (
                <img src={p.foto_url} alt="" className="size-9 shrink-0 rounded-[var(--radius)] object-cover" />
              ) : (
                <span className="product-avatar">
                  <Package />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className={`block truncate font-medium ${p.ativo ? '' : 'text-muted-foreground line-through'}`}>{p.nome}</span>
                <span className="block truncate text-xs text-muted-foreground md:hidden">{[p.grupo, p.categoria, p.localizacao && `📍 ${p.localizacao}`, p.codigo_barras].filter(Boolean).join(' · ') || 'Sem código'}</span>
                {(p.grupo || p.localizacao) && (
                  <span className="hidden truncate text-xs text-muted-foreground md:block">{[p.grupo, p.localizacao && `📍 ${p.localizacao}`].filter(Boolean).join(' · ')}</span>
                )}
              </span>
              <span className="hidden w-36 truncate text-muted-foreground md:block">{p.categoria ?? '—'}</span>
              <span className="hidden w-36 truncate text-muted-foreground md:block">{p.codigo_barras ?? '—'}</span>
              <span className="text-right md:contents">
                <span className="block font-medium md:w-24">{dinheiro(p.preco_venda)}</span>
                <span className={`block text-xs md:w-28 md:text-sm ${p.quantidade <= 0 || baixo(p) ? 'text-destructive' : 'text-muted-foreground'}`}>
                  {quantidade(p.quantidade)} {un(p)}
                  {baixo(p) && ' · baixo'}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}

      <Modal open={novoAberto} onClose={fecharNovo} title="Novo produto">
        {novoAberto && <ProdutoForm key={codigoNovo ?? 'novo'} codigoInicial={codigoNovo} onSalvo={fecharNovo} />}
      </Modal>
      <Modal open={aberto !== null} onClose={() => setAbertoId(null)} title={aberto?.nome ?? ''}>
        {aberto && <ProdutoDetalhe key={aberto.produto_id} item={aberto} onFechar={() => setAbertoId(null)} />}
      </Modal>
    </>
  );
}

function ProdutoDetalhe({ item, onFechar }: { item: ItemEstoque; onFechar: () => void }) {
  const { loja, ativas } = useLoja();
  const qc = useQueryClient();
  const [aba, setAba] = useState<'dados' | 'ajuste' | 'transferir' | 'historico' | 'kit' | 'saida' | 'embalagens' | 'custos'>('dados');
  const [minimo, setMinimo] = useState(texto(item.minimo));
  const [busy, setBusy] = useState(false);

  async function salvarMinimo() {
    const m = lerValor(minimo || '0', 'Estoque mínimo');
    if (m === null || busy || m === item.minimo) return;
    setBusy(true);
    const r = await rodar(() => operar({ data: { action: 'minimo', lojaId: loja.id, produtoId: item.produto_id, minimo: m } }));
    setBusy(false);
    if (r.ok) await qc.invalidateQueries({ queryKey: ['erp'] });
  }

  const abas: { id: typeof aba; label: string; icon: LucideIcon }[] = [
    { id: 'dados', label: 'Dados', icon: Package },
    { id: 'ajuste', label: 'Ajustar', icon: ClipboardCheck },
    ...(ativas.length > 1 ? [{ id: 'transferir' as const, label: 'Transferir', icon: ArrowLeftRight }] : []),
    { id: 'historico', label: 'Histórico', icon: History },
    { id: 'saida', label: 'Perda / devolver', icon: PackageMinus },
    { id: 'custos', label: 'Custos', icon: TrendingUp },
    { id: 'embalagens', label: 'Caixa / fardo', icon: Package2 },
    { id: 'kit', label: 'Kit / cesta', icon: Boxes },
  ];

  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">Estoque em {loja.nome}</p>
          <p className={`text-xl font-semibold ${item.quantidade <= 0 || baixo(item) ? 'text-destructive' : ''}`}>
            {quantidade(item.quantidade)} {un(item)}
          </p>
        </div>
        <label className="grid gap-1 rounded-lg border p-3 text-xs text-muted-foreground">
          Estoque mínimo
          <Input className="h-9 min-h-0 text-base" inputMode="decimal" value={minimo} onChange={(e) => setMinimo(e.target.value)} onBlur={salvarMinimo} placeholder="0" />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        {abas.map((a) => (
          <Button key={a.id} size="sm" variant={aba === a.id ? 'default' : 'outline'} onClick={() => setAba(a.id)}>
            <a.icon />
            {a.label}
          </Button>
        ))}
      </div>
      {aba === 'dados' && (
        <>
          <FotoProduto item={item} />
          <ProdutoForm item={item} onSalvo={onFechar} />
        </>
      )}
      {aba === 'ajuste' && <AjusteForm item={item} onFeito={() => setAba('historico')} />}
      {aba === 'transferir' && <TransferenciaForm item={item} onFeito={() => setAba('historico')} />}
      {aba === 'historico' && <Historico item={item} />}
      {aba === 'kit' && <KitForm item={item} onFeito={onFechar} />}
      {aba === 'saida' && <SaidaForm item={item} onFeito={() => setAba('historico')} />}
      {aba === 'custos' && <CustosLista item={item} />}
      {aba === 'embalagens' && <EmbalagensForm item={item} />}
    </div>
  );
}
