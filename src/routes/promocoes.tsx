import { createRoute } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Image, Plus, Tag, Trash2 } from 'lucide-react';
import { ArteOfertas, type Oferta } from '@/features/erp/arte';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { excluirPromocao, savePromocao } from '@/features/erp/api';
import { lerValor, rodar } from '@/features/erp/acoes';
import { dataBR, dinheiro, hoje } from '@/features/erp/format';
import type { Produto, Promocao } from '@/features/erp/model';
import { descricaoPromocao } from '@/features/erp/promocao';
import { produtosQuery, promocoesQuery, vencendoQuery } from '@/features/erp/queries';
import { useLoja } from '@/features/erp/loja';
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

// produtos com lote vencendo em até 15 dias: um toque cria preço 30% menor até a validade
function Vencendo({ promocoes }: { promocoes: Promocao[] }) {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const dia = hoje();
  const { data } = useQuery(vencendoQuery(loja.id));
  const [busy, setBusy] = useState(false);
  if (!data?.length) return null;
  const temPromo = (id: string) => promocoes.some((p) => p.produto_id === id && situacao(p, dia).valendo);
  async function rebaixar(v: NonNullable<typeof data>[number]) {
    if (busy) return;
    setBusy(true);
    const r = await rodar(() =>
      savePromocao({
        data: { produto_id: v.produto_id, tipo: 'preco', preco: Math.round(v.preco_venda * 70) / 100, a_partir_de: 1, leve: null, pague: null, inicio: dia, fim: v.validade, ativo: true },
      }),
    );
    setBusy(false);
    if (!r.ok) return;
    toast.success(`${v.nome}: 30% mais barato até ${dataBR(v.validade)}`);
    await qc.invalidateQueries({ queryKey: ['erp'] });
  }
  return (
    <section className="mb-6 rounded-lg border border-amber-500/50 bg-amber-500/5 p-4">
      <h2 className="mb-2 font-semibold">Vencendo</h2>
      {data.map((v) => (
        <div key={`${v.produto_id}-${v.validade}`} className="flex items-center justify-between gap-2 border-t py-2 text-sm">
          <span className="min-w-0 flex-1">
            {v.nome}
            <span className={`block text-xs ${v.validade < dia ? 'text-destructive' : 'text-muted-foreground'}`}>
              {v.validade < dia ? `Venceu em ${dataBR(v.validade)}: lance como perda em Produtos` : `Vence ${dataBR(v.validade)}`}
            </span>
          </span>
          {v.validade >= dia &&
            (temPromo(v.produto_id) ? (
              <span className="text-xs text-success">Já em promoção</span>
            ) : (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => rebaixar(v)}>
                Rebaixar 30% ({dinheiro(Math.round(v.preco_venda * 70) / 100)})
              </Button>
            ))}
        </div>
      ))}
    </section>
  );
}

function Promocoes() {
  const { data, isPending, error } = useQuery(promocoesQuery());
  const [editando, setEditando] = useState<Linha | 'nova' | null>(null);
  const [arte, setArte] = useState(false);
  const { loja } = useLoja();
  const dia = hoje();
  const ofertas = useMemo<Oferta[]>(
    () =>
      (data ?? [])
        .filter((p) => p.tipo === 'preco' && p.a_partir_de <= 1 && p.preco !== null && p.produtos && situacao(p, dia).valendo)
        .map((p) => ({ nome: p.produtos!.nome, de: p.produtos!.preco_venda, por: p.preco as number, unidade: p.produtos!.unidade, fim: p.fim })),
    [data, dia],
  );

  return (
    <>
      <PageHeading title="Promoções" description="O PDV aplica sozinho a promoção que deixar o item mais barato.">
        <Button className="h-12" variant="outline" onClick={() => setArte(true)}>
          <Image />
          Arte das ofertas
        </Button>
        <Button className="h-12" onClick={() => setEditando('nova')}>
          <Plus />
          Nova promoção
        </Button>
      </PageHeading>
      <Vencendo promocoes={data ?? []} />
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
      <Modal open={arte} onClose={() => setArte(false)} title="Arte das ofertas" description="Para postar no status do WhatsApp ou no Instagram.">
        {arte && <ArteOfertas loja={loja} ofertas={ofertas} />}
      </Modal>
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
