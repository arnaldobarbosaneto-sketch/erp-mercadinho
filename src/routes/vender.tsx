import { createRoute, Link, useNavigate } from '@tanstack/react-router';
import { appRoute } from './root';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Camera, CheckCircle2, LoaderCircle, Minus, Plus, Printer, Trash2, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { caixaQuery, clientesQuery, produtosQuery } from '@/features/erp/queries';
import { operar } from '@/features/erp/api';
import { cartKey, dinheiro, itensRPC, lerCarrinho, numero, quantidade, totalCarrinho } from '@/features/erp/format';
import { formas, type CartItem, type Forma, type Produto } from '@/features/erp/model';
import { lerValor, rodar } from '@/features/erp/acoes';
import { Scanner } from '@/features/erp/scanner';
import { ClienteForm } from '@/features/erp/cliente-form';
import { useLoja } from '@/features/erp/loja';
import { Empty, Field, Loading, Modal, PageHeading, SearchField } from '@/features/erp/shared';

export const venderRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'vender',
  component: Vender,
});

function Vender() {
  const { user } = venderRoute.useRouteContext();
  const { loja } = useLoja();
  const caixa = useQuery(caixaQuery(loja.id));
  const produtos = useQuery(produtosQuery());
  const [concluida, setConcluida] = useState<{ id: string; total: number; troco: number } | null>(null);

  if (caixa.isPending || produtos.isPending) return <Loading />;
  if (caixa.error || produtos.error) {
    return <Empty title="Não foi possível carregar o PDV" description={(caixa.error ?? produtos.error)?.message} />;
  }
  if (concluida) return <VendaConcluida venda={concluida} onNova={() => setConcluida(null)} />;
  if (!caixa.data.resumo) return <CaixaFechado />;
  return <Pdv userId={user.id} produtos={produtos.data} onConcluida={setConcluida} />;
}

function CaixaFechado() {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const [valor, setValor] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <>
      <PageHeading title="Vender" description={`Abra o caixa de ${loja.nome} para começar a vender.`} />
      <div className="metric-card max-w-md">
        <p className="mb-4 font-medium">Caixa fechado</p>
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const v = lerValor(valor || '0', 'Troco inicial');
            if (v === null || busy) return;
            setBusy(true);
            const r = await rodar(() => operar({ data: { action: 'abrir', lojaId: loja.id, valor: v } }));
            setBusy(false);
            if (r.ok) {
              toast.success('Caixa aberto');
              await qc.invalidateQueries({ queryKey: ['erp'] });
            }
          }}
        >
          <Field label="Troco inicial na gaveta">
            <Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
          </Field>
          <Button type="submit" className="h-12" disabled={busy}>
            {busy && <LoaderCircle className="animate-spin" />}Abrir caixa
          </Button>
        </form>
      </div>
    </>
  );
}

function Pdv({
  userId,
  produtos,
  onConcluida,
}: {
  userId: string;
  produtos: Produto[];
  onConcluida: (v: { id: string; total: number; troco: number }) => void;
}) {
  const navigate = useNavigate();
  const chave = cartKey(userId);
  const [carrinho, setCarrinho] = useState<CartItem[]>(() =>
    typeof window === 'undefined' ? [] : lerCarrinho(localStorage.getItem(chave)),
  );
  const [busca, setBusca] = useState('');
  const [scanner, setScanner] = useState(false);
  const [pesando, setPesando] = useState<{ produto: Produto; texto: string; index?: number } | null>(null);
  const [finalizando, setFinalizando] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(chave, JSON.stringify(carrinho));
    } catch {
      // sem localStorage (modo privado): o carrinho só não sobrevive ao recarregar
    }
  }, [chave, carrinho]);

  // preço sempre do cadastro atual (o banco também recalcula na venda)
  const porId = useMemo(() => new Map(produtos.map((p) => [p.id, p])), [produtos]);
  const itens = carrinho.map((i) => ({ ...i, produto: porId.get(i.produto.id) ?? i.produto }));
  const total = totalCarrinho(itens);

  const ativos = produtos.filter((p) => p.ativo);
  const termo = busca.trim().toLowerCase();
  const resultados = termo
    ? ativos
        .filter((p) => p.nome.toLowerCase().includes(termo) || (p.codigo_barras ?? '').includes(termo))
        .slice(0, 20)
    : [];

  function somar(produto: Produto, qtd: number) {
    setCarrinho((c) => {
      const i = c.findIndex((x) => x.produto.id === produto.id);
      if (i < 0) return [...c, { produto, quantidade: qtd }];
      return c.map((x, j) => (j === i ? { ...x, quantidade: Math.round((x.quantidade + qtd) * 1000) / 1000 } : x));
    });
  }

  function adicionar(produto: Produto) {
    setBusca('');
    if (produto.unidade === 'KG') setPesando({ produto, texto: '' });
    else somar(produto, 1);
  }

  function porCodigo(codigo: string) {
    const p = ativos.find((x) => x.codigo_barras === codigo.trim());
    if (p) return adicionar(p);
    toast.error('Produto não cadastrado', {
      action: { label: 'Cadastrar', onClick: () => void navigate({ to: '/produtos', search: { novo: codigo.trim() } }) },
    });
  }

  function confirmarPeso() {
    if (!pesando) return;
    const kg = numero(pesando.texto);
    if (!Number.isFinite(kg) || kg <= 0) return toast.error('Informe o peso em kg, ex.: 0,350');
    const q = Math.round(kg * 1000) / 1000;
    if (pesando.index === undefined) somar(pesando.produto, q);
    else setCarrinho((c) => c.map((x, j) => (j === pesando.index ? { ...x, quantidade: q } : x)));
    setPesando(null);
  }

  function mudarQtd(index: number, delta: number) {
    setCarrinho((c) =>
      c.flatMap((x, j) => (j !== index ? [x] : x.quantidade + delta <= 0 ? [] : [{ ...x, quantidade: x.quantidade + delta }])),
    );
  }

  return (
    <>
      <PageHeading title="Vender" description="Bipe, busque ou leia o código pela câmera.">
        {carrinho.length > 0 && (
          <Button variant="outline" onClick={() => setCarrinho([])}>
            <Trash2 />
            Limpar
          </Button>
        )}
      </PageHeading>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!termo) return;
          const exato = ativos.find((p) => p.codigo_barras === busca.trim());
          if (exato) adicionar(exato);
          else if (resultados.length === 1) adicionar(resultados[0]);
        }}
      >
        {/* foco automático: leitor de código USB/Bluetooth "digita" o código + Enter aqui */}
        <SearchField value={busca} onChange={setBusca} placeholder="Nome ou código de barras" autoFocus>
          <Button type="button" variant="outline" size="icon" className="size-12 shrink-0" aria-label="Ler código pela câmera" onClick={() => setScanner(true)}>
            <Camera />
          </Button>
        </SearchField>
      </form>

      {termo && (
        <div className="mt-2 rounded-lg border bg-card">
          {resultados.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">Nenhum produto encontrado.</p>
          ) : (
            resultados.map((p) => (
              <button key={p.id} type="button" className="flex w-full items-center gap-3 border-b px-4 py-3 text-left last:border-0 hover:bg-muted" onClick={() => adicionar(p)}>
                <span className="min-w-0 flex-1 truncate">{p.nome}</span>
                <span className="text-sm text-muted-foreground">{p.unidade}</span>
                <span className="font-medium">{dinheiro(p.preco_venda)}</span>
              </button>
            ))
          )}
        </div>
      )}

      <section className="mt-4">
        {itens.length === 0 ? (
          <Empty title="Carrinho vazio" description="Adicione produtos pela busca, pelo leitor ou pela câmera." />
        ) : (
          itens.map((item, i) => (
            <div key={item.produto.id} className="list-row flex-wrap gap-y-2">
              <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                <p className="truncate font-medium">{item.produto.nome}</p>
                <p className="text-sm text-muted-foreground">
                  {dinheiro(item.produto.preco_venda)} / {item.produto.unidade === 'KG' ? 'kg' : 'un'}
                </p>
              </div>
              {item.produto.unidade === 'KG' ? (
                <Button variant="outline" className="h-11" onClick={() => setPesando({ produto: item.produto, texto: quantidade(item.quantidade), index: i })}>
                  {quantidade(item.quantidade)} kg
                </Button>
              ) : (
                <div className="flex items-center gap-1">
                  <Button variant="outline" size="icon" className="size-11" aria-label="Diminuir" onClick={() => mudarQtd(i, -1)}>
                    <Minus />
                  </Button>
                  <span className="w-8 text-center font-medium">{item.quantidade}</span>
                  <Button variant="outline" size="icon" className="size-11" aria-label="Aumentar" onClick={() => mudarQtd(i, 1)}>
                    <Plus />
                  </Button>
                </div>
              )}
              <span className="ml-auto w-24 text-right font-medium">{dinheiro(Math.round(item.produto.preco_venda * item.quantidade * 100) / 100)}</span>
              <Button variant="ghost" size="icon" className="size-11" aria-label="Remover" onClick={() => setCarrinho((c) => c.filter((_, j) => j !== i))}>
                <Trash2 />
              </Button>
            </div>
          ))
        )}
      </section>

      <div className="cart-total">
        <div>
          <p className="text-sm text-muted-foreground">Total</p>
          <p className="text-3xl font-semibold">{dinheiro(total)}</p>
        </div>
        <Button className="h-14 px-8 text-base" disabled={itens.length === 0} onClick={() => setFinalizando(true)}>
          Finalizar
        </Button>
      </div>

      <Scanner
        open={scanner}
        onClose={() => setScanner(false)}
        onRead={(codigo) => {
          setScanner(false);
          porCodigo(codigo);
        }}
      />

      <Modal open={!!pesando} onClose={() => setPesando(null)} title={pesando?.produto.nome ?? ''} description="Informe o peso em kg.">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            confirmarPeso();
          }}
        >
          <Input
            autoFocus
            inputMode="decimal"
            className="h-14 text-2xl"
            placeholder="0,350"
            value={pesando?.texto ?? ''}
            onChange={(e) => setPesando((p) => (p ? { ...p, texto: e.target.value } : p))}
          />
          <Button type="submit" className="h-12">
            Confirmar peso
          </Button>
        </form>
      </Modal>

      <Finalizar
        open={finalizando}
        onClose={() => setFinalizando(false)}
        itens={itens}
        subtotal={total}
        onConcluida={(v) => {
          setFinalizando(false);
          setCarrinho([]);
          onConcluida(v);
        }}
      />
    </>
  );
}

function Finalizar({
  open,
  onClose,
  itens,
  subtotal,
  onConcluida,
}: {
  open: boolean;
  onClose: () => void;
  itens: CartItem[];
  subtotal: number;
  onConcluida: (v: { id: string; total: number; troco: number }) => void;
}) {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const clientes = useQuery({ ...clientesQuery(), enabled: open });
  const [forma, setForma] = useState<Forma>('dinheiro');
  const [descontoTxt, setDescontoTxt] = useState('');
  const [recebidoTxt, setRecebidoTxt] = useState('');
  const [clienteId, setClienteId] = useState<string | null>(null);
  const [buscaCliente, setBuscaCliente] = useState('');
  const [novoCliente, setNovoCliente] = useState(false);
  const [busy, setBusy] = useState(false);

  const desconto = descontoTxt.trim() ? numero(descontoTxt) : 0;
  const total = Math.round((subtotal - (Number.isFinite(desconto) ? desconto : 0)) * 100) / 100;
  const recebido = recebidoTxt.trim() ? numero(recebidoTxt) : null;
  const troco = recebido !== null && Number.isFinite(recebido) ? Math.round((recebido - total) * 100) / 100 : 0;
  const cliente = clientes.data?.find((c) => c.cliente_id === clienteId);
  const listaClientes = (clientes.data ?? [])
    .filter((c) => c.ativo && (c.nome ?? '').toLowerCase().includes(buscaCliente.trim().toLowerCase()))
    .slice(0, 8);

  async function confirmar() {
    if (busy) return;
    const d = lerValor(descontoTxt || '0', 'Desconto');
    if (d === null) return;
    const rec = forma === 'dinheiro' && recebidoTxt.trim() ? lerValor(recebidoTxt, 'Valor recebido') : null;
    if (forma === 'dinheiro' && recebidoTxt.trim() && rec === null) return;
    if (forma === 'fiado' && !clienteId) return toast.error('Escolha o cliente para vender fiado');
    setBusy(true);
    const r = await rodar(() =>
      operar({
        data: {
          action: 'vender',
          lojaId: loja.id,
          itens: itensRPC(itens),
          forma,
          desconto: d,
          clienteId: forma === 'fiado' ? clienteId : null,
          recebido: rec,
        },
      }),
    );
    setBusy(false);
    if (!r.ok) return;
    await qc.invalidateQueries({ queryKey: ['erp'] });
    setDescontoTxt('');
    setRecebidoTxt('');
    setClienteId(null);
    setForma('dinheiro');
    onConcluida({ id: String(r.data), total, troco: forma === 'dinheiro' && rec !== null ? Math.round((rec - total) * 100) / 100 : 0 });
  }

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent side="bottom" className="max-h-[92dvh] overflow-y-auto rounded-t-xl">
        <SheetHeader>
          <SheetTitle>Finalizar venda</SheetTitle>
          <SheetDescription>Total: {dinheiro(total)}</SheetDescription>
        </SheetHeader>
        <div className="mx-auto grid w-full max-w-lg gap-5 px-4 pb-6">
          <div className="payment-grid">
            {formas.map((f) => (
              <Button key={f.value} type="button" className="h-14" variant={forma === f.value ? 'default' : 'outline'} onClick={() => setForma(f.value)}>
                {f.label}
              </Button>
            ))}
          </div>

          <Field label="Desconto (R$)">
            <Input inputMode="decimal" value={descontoTxt} onChange={(e) => setDescontoTxt(e.target.value)} placeholder="0,00" />
          </Field>

          {forma === 'dinheiro' && (
            <div className="grid grid-cols-2 items-end gap-3">
              <Field label="Valor recebido">
                <Input inputMode="decimal" value={recebidoTxt} onChange={(e) => setRecebidoTxt(e.target.value)} placeholder={dinheiro(total)} />
              </Field>
              <div className="pb-2">
                <p className="text-sm text-muted-foreground">Troco</p>
                <p className={`text-2xl font-semibold ${troco < 0 ? 'text-destructive' : ''}`}>{dinheiro(troco)}</p>
              </div>
            </div>
          )}

          {forma === 'fiado' && (
            <div className="grid gap-3">
              {cliente ? (
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <p className="font-medium">{cliente.nome}</p>
                    <p className="text-sm text-muted-foreground">
                      Deve {dinheiro(cliente.saldo)}
                      {cliente.limite_fiado != null && ` · limite ${dinheiro(cliente.limite_fiado)}`}
                    </p>
                  </div>
                  <Button variant="ghost" onClick={() => setClienteId(null)}>
                    Trocar
                  </Button>
                </div>
              ) : (
                <>
                  <SearchField value={buscaCliente} onChange={setBuscaCliente} placeholder="Buscar cliente">
                    <Button type="button" variant="outline" size="icon" className="size-12 shrink-0" aria-label="Novo cliente" onClick={() => setNovoCliente(true)}>
                      <UserPlus />
                    </Button>
                  </SearchField>
                  {clientes.isPending ? (
                    <Loading />
                  ) : (
                    listaClientes.map((c) => (
                      <button key={c.cliente_id} type="button" className="flex items-center justify-between rounded-lg border p-3 text-left hover:bg-muted" onClick={() => setClienteId(c.cliente_id)}>
                        <span>{c.nome}</span>
                        <span className="text-sm text-muted-foreground">deve {dinheiro(c.saldo)}</span>
                      </button>
                    ))
                  )}
                </>
              )}
            </div>
          )}

          <Button className="h-14 text-base" disabled={busy} onClick={confirmar}>
            {busy && <LoaderCircle className="animate-spin" />}
            Confirmar venda · {dinheiro(total)}
          </Button>
        </div>

        <Modal open={novoCliente} onClose={() => setNovoCliente(false)} title="Novo cliente">
          <ClienteForm
            rapido
            onSalvo={(id) => {
              setNovoCliente(false);
              setClienteId(id);
            }}
          />
        </Modal>
      </SheetContent>
    </Sheet>
  );
}

function VendaConcluida({ venda, onNova }: { venda: { id: string; total: number; troco: number }; onNova: () => void }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-10 text-center">
      <CheckCircle2 className="size-16 text-success" />
      <h1 className="mt-4 text-2xl font-semibold">Venda concluída</h1>
      <p className="mt-2 text-3xl font-semibold">{dinheiro(venda.total)}</p>
      {venda.troco > 0 && <p className="mt-2 text-lg">Troco: {dinheiro(venda.troco)}</p>}
      <div className="mt-8 grid w-full gap-3">
        <Button asChild variant="outline" className="h-12">
          <Link to="/comprovante/$id" params={{ id: venda.id }}>
            <Printer />
            Imprimir comprovante
          </Link>
        </Button>
        <Button className="h-12" onClick={onNova}>
          Nova venda
        </Button>
      </div>
    </div>
  );
}
