import { createRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Camera, Minus, Package, Plus, ShoppingCart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { getVitrine, type ItemVitrine } from '@/features/erp/api';
import { dataBR, dinheiro, quantidade } from '@/features/erp/format';
import { Scanner } from '@/features/erp/scanner';
import { Field, Loading, Modal, SearchField } from '@/features/erp/shared';
import { linkWhatsApp, textoPedidoCliente } from '@/features/erp/whatsapp';
import { rootRoute } from './root';

// Páginas sem login: só existem se a loja ligar a vitrine em Lojas.
const vitrineQuery = (lojaId: string) => ({ queryKey: ['vitrine', lojaId], queryFn: () => getVitrine(lojaId), refetchInterval: 5 * 60_000, retry: 1 });

function Erro({ mensagem }: { mensagem: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-2 p-6 text-center">
      <Package className="size-10 text-muted-foreground" />
      <p className="font-medium">Esta página não está disponível.</p>
      <p className="text-sm text-muted-foreground">{mensagem}</p>
    </div>
  );
}

function Preco({ p, grande = false }: { p: ItemVitrine; grande?: boolean }) {
  const promo = p.preco < p.preco_venda;
  return (
    <span className="block">
      {promo && <span className={`block text-muted-foreground line-through ${grande ? 'text-2xl' : 'text-xs'}`}>{dinheiro(p.preco_venda)}</span>}
      <span className={`font-bold ${promo ? 'text-destructive' : ''} ${grande ? 'text-7xl' : 'text-lg'}`}>
        {dinheiro(p.preco)}
        <span className={grande ? 'text-3xl' : 'text-xs'}>{p.unidade === 'KG' ? '/kg' : ''}</span>
      </span>
    </span>
  );
}

// ---------- catálogo e pedido pelo WhatsApp ----------
export const vitrineRoute = createRoute({ getParentRoute: () => rootRoute, path: 'v/$lojaId', component: Catalogo });

function Catalogo() {
  const { lojaId } = vitrineRoute.useParams();
  const { data, isPending, error } = useQuery(vitrineQuery(lojaId));
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('');
  const [carrinho, setCarrinho] = useState<Record<string, number>>({});
  const [fechando, setFechando] = useState(false);
  if (isPending) return <Loading />;
  if (error) return <Erro mensagem={error.message} />;

  const termo = busca.trim().toLowerCase();
  const categorias = [...new Set(data.produtos.map((p) => p.categoria).filter(Boolean))].sort() as string[];
  const lista = data.produtos
    .filter((p) => (!categoria || p.categoria === categoria) && (!termo || p.nome.toLowerCase().includes(termo)))
    .sort((a, b) => Number(b.preco < b.preco_venda) - Number(a.preco < a.preco_venda) || Number(b.disponivel) - Number(a.disponivel));
  const itens = Object.entries(carrinho)
    .map(([id, qtd]) => ({ p: data.produtos.find((x) => x.id === id), qtd }))
    .filter((i): i is { p: ItemVitrine; qtd: number } => !!i.p && i.qtd > 0);
  const total = itens.reduce((t, i) => t + i.qtd * i.p.preco, 0);
  const passo = (p: ItemVitrine) => (p.unidade === 'KG' ? 0.5 : 1);
  const mudar = (p: ItemVitrine, d: number) => setCarrinho((c) => ({ ...c, [p.id]: Math.max(0, Math.round(((c[p.id] ?? 0) + d) * 10) / 10) }));

  return (
    <div className="mx-auto max-w-3xl px-4 pt-6 pb-28">
      <h1 className="text-2xl font-bold">{data.loja.nome}</h1>
      {data.loja.endereco && <p className="text-sm text-muted-foreground">{data.loja.endereco}</p>}
      <div className="mt-4">
        <SearchField value={busca} onChange={setBusca} placeholder="Procurar produto" />
      </div>
      {categorias.length > 1 && (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {['', ...categorias].map((c) => (
            <Button key={c || 'todas'} size="sm" variant={c === categoria ? 'default' : 'outline'} className="shrink-0" onClick={() => setCategoria(c)}>
              {c || 'Tudo'}
            </Button>
          ))}
        </div>
      )}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {lista.map((p) => (
          <div key={p.id} className={`flex flex-col rounded-lg border bg-card p-3 ${p.disponivel ? '' : 'opacity-50'}`}>
            {p.foto_url ? (
              <img src={p.foto_url} alt="" loading="lazy" className="mb-2 aspect-square w-full rounded object-cover" />
            ) : (
              <div className="mb-2 flex aspect-square w-full items-center justify-center rounded bg-muted">
                <Package className="size-8 text-muted-foreground" />
              </div>
            )}
            <span className="line-clamp-2 min-h-[2.5em] text-sm leading-tight">{p.nome}</span>
            <Preco p={p} />
            {p.preco < p.preco_venda && p.promo_ate && <span className="text-[11px] text-muted-foreground">até {dataBR(p.promo_ate)}</span>}
            <div className="mt-auto pt-2">
              {!p.disponivel ? (
                <span className="text-xs text-muted-foreground">Em falta</span>
              ) : carrinho[p.id] ? (
                <div className="flex items-center justify-between">
                  <Button size="icon" variant="outline" aria-label={`Menos ${p.nome}`} onClick={() => mudar(p, -passo(p))}>
                    <Minus />
                  </Button>
                  <span className="text-sm font-medium">
                    {quantidade(carrinho[p.id])}
                    {p.unidade === 'KG' ? ' kg' : ''}
                  </span>
                  <Button size="icon" variant="outline" aria-label={`Mais ${p.nome}`} onClick={() => mudar(p, passo(p))}>
                    <Plus />
                  </Button>
                </div>
              ) : (
                <Button size="sm" className="w-full" onClick={() => mudar(p, passo(p))}>
                  Adicionar
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
      {itens.length > 0 && data.loja.whatsapp && (
        <div className="fixed inset-x-0 bottom-0 border-t bg-card p-3">
          <Button className="mx-auto flex h-12 w-full max-w-3xl" onClick={() => setFechando(true)}>
            <ShoppingCart />
            Fazer pedido · {itens.length} item(ns) · {dinheiro(total)}
          </Button>
        </div>
      )}
      <Modal open={fechando} onClose={() => setFechando(false)} title="Seu pedido" description="O pedido vai pelo WhatsApp da loja; lá vocês combinam o pagamento.">
        {fechando && <FecharPedido loja={data.loja} itens={itens} />}
      </Modal>
    </div>
  );
}

function FecharPedido({ loja, itens }: { loja: { nome: string; whatsapp: string | null }; itens: { p: ItemVitrine; qtd: number }[] }) {
  const [c, setC] = useState({ nome: '', entrega: false, endereco: '', obs: '' });
  const texto = textoPedidoCliente(loja.nome, itens.map((i) => ({ nome: i.p.nome, qtd: i.qtd, preco: i.p.preco, unidade: i.p.unidade })), c);
  const ok = c.nome.trim() && (!c.entrega || c.endereco.trim());
  return (
    <div className="grid gap-3">
      {itens.map((i) => (
        <div key={i.p.id} className="flex justify-between text-sm">
          <span>
            {quantidade(i.qtd)}
            {i.p.unidade === 'KG' ? ' kg' : 'x'} {i.p.nome}
          </span>
          <span>{dinheiro(i.qtd * i.p.preco)}</span>
        </div>
      ))}
      <Field label="Seu nome *">
        <Input value={c.nome} onChange={(e) => setC({ ...c, nome: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant={!c.entrega ? 'default' : 'outline'} onClick={() => setC({ ...c, entrega: false })}>
          Vou buscar
        </Button>
        <Button type="button" variant={c.entrega ? 'default' : 'outline'} onClick={() => setC({ ...c, entrega: true })}>
          Entregar
        </Button>
      </div>
      {c.entrega && (
        <Field label="Endereço *">
          <Input value={c.endereco} onChange={(e) => setC({ ...c, endereco: e.target.value })} />
        </Field>
      )}
      <Field label="Observação">
        <Textarea value={c.obs} onChange={(e) => setC({ ...c, obs: e.target.value })} placeholder="Ex.: troco para 50" />
      </Field>
      <Button asChild className="h-12" disabled={!ok}>
        <a href={ok ? linkWhatsApp(loja.whatsapp, texto) : undefined} target="_blank" rel="noreferrer" aria-disabled={!ok}>
          Enviar pelo WhatsApp
        </a>
      </Button>
    </div>
  );
}

// ---------- consulta de preço (tablet ou celular na loja, com leitor) ----------
export const consultaRoute = createRoute({ getParentRoute: () => rootRoute, path: 'preco/$lojaId', component: Consulta });

function Consulta() {
  const { lojaId } = consultaRoute.useParams();
  const { data, isPending, error } = useQuery(vitrineQuery(lojaId));
  const [busca, setBusca] = useState('');
  const [achado, setAchado] = useState<ItemVitrine | 'nada' | null>(null);
  const [camera, setCamera] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!achado) return;
    const t = setTimeout(() => (setAchado(null), input.current?.focus()), 12_000);
    return () => clearTimeout(t);
  }, [achado]);
  if (isPending) return <Loading />;
  if (error) return <Erro mensagem={error.message} />;

  function procurar(texto: string) {
    const t = texto.trim();
    if (!t) return;
    const lt = t.toLowerCase();
    setAchado(data!.produtos.find((p) => p.codigo_barras === t) ?? data!.produtos.find((p) => p.nome.toLowerCase().includes(lt)) ?? 'nada');
    setBusca('');
  }
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 p-6 text-center">
      <h1 className="text-3xl font-bold">{data.loja.nome}</h1>
      <p className="text-xl text-muted-foreground">Passe o código de barras no leitor para ver o preço</p>
      <form
        className="flex w-full max-w-md gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          procurar(busca);
        }}
      >
        <Input ref={input} autoFocus value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Código ou nome" className="h-14 text-lg" aria-label="Código ou nome do produto" />
        <Button type="button" variant="outline" className="size-14" aria-label="Ler pela câmera" onClick={() => setCamera(true)}>
          <Camera />
        </Button>
      </form>
      {achado === 'nada' && <p className="text-2xl text-destructive">Produto não encontrado. Pergunte no caixa.</p>}
      {achado && achado !== 'nada' && (
        <div className="grid gap-3">
          {achado.foto_url && <img src={achado.foto_url} alt="" className="mx-auto size-40 rounded-lg object-cover" />}
          <p className="text-3xl font-semibold">{achado.nome}</p>
          <Preco p={achado} grande />
          {achado.preco < achado.preco_venda && achado.promo_ate && <p className="text-lg">Oferta até {dataBR(achado.promo_ate)}</p>}
        </div>
      )}
      <Scanner open={camera} onClose={() => setCamera(false)} onRead={(c) => (setCamera(false), procurar(c))} />
    </div>
  );
}

// ---------- TV de ofertas ----------
export const tvRoute = createRoute({ getParentRoute: () => rootRoute, path: 'tv/$lojaId', component: Tv });

function Tv() {
  const { lojaId } = tvRoute.useParams();
  const { data, isPending, error } = useQuery(vitrineQuery(lojaId));
  const [pagina, setPagina] = useState(0);
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => (setPagina((p) => p + 1), setAgora(new Date())), 8000);
    return () => clearInterval(t);
  }, []);
  if (isPending) return <Loading />;
  if (error) return <Erro mensagem={error.message} />;

  const ofertas = data.produtos.filter((p) => p.disponivel && p.preco < p.preco_venda);
  // sem promoção valendo, mostra os produtos com foto
  const itens = ofertas.length ? ofertas : data.produtos.filter((p) => p.disponivel && p.foto_url);
  const porTela = 6;
  const telas = Math.max(1, Math.ceil(itens.length / porTela));
  const atual = itens.slice((pagina % telas) * porTela, (pagina % telas) * porTela + porTela);
  return (
    <div className="flex min-h-dvh flex-col bg-[var(--marca,#7A1F3D)] p-[3vh] text-white">
      <header className="flex items-baseline justify-between">
        <h1 className="text-[6vh] font-extrabold text-[#FFD23F]">{ofertas.length ? 'OFERTAS' : data.loja.nome}</h1>
        <span className="text-[4vh] font-semibold">
          {data.loja.nome} · {agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
        </span>
      </header>
      <main className={`mt-[3vh] grid flex-1 grid-cols-3 gap-[2vh] ${atual.length > 3 ? 'grid-rows-2' : 'grid-rows-1'}`}>
        {atual.map((p) => (
          <div key={p.id} className="flex flex-col items-center justify-center rounded-2xl bg-white/10 p-[2vh] text-center">
            {p.foto_url && <img src={p.foto_url} alt="" className={`mb-[1vh] rounded-lg object-contain ${atual.length > 3 ? 'h-[16vh]' : 'h-[35vh]'}`} />}
            <span className="line-clamp-2 text-[3.2vh] leading-tight font-semibold">{p.nome}</span>
            {p.preco < p.preco_venda && <span className="text-[2.6vh] line-through opacity-75">{dinheiro(p.preco_venda)}</span>}
            <span className="text-[7vh] leading-none font-extrabold text-[#FFD23F]">
              {dinheiro(p.preco)}
              <span className="text-[3vh]">{p.unidade === 'KG' ? '/kg' : ''}</span>
            </span>
          </div>
        ))}
      </main>
      {telas > 1 && <p className="mt-[1vh] text-center text-[2vh] opacity-75">{`${(pagina % telas) + 1} / ${telas}`}</p>}
    </div>
  );
}

