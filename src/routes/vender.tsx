import { createRoute, Link } from '@tanstack/react-router';
import { appRoute } from './root';
import { useAparencia } from '@/features/erp/aparencia';
import { segmentos } from '@/features/erp/segmentos';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Banknote, Camera, CheckCircle2, CreditCard, HandCoins, LoaderCircle, Minus, Plus, Printer, QrCode, Scale, Split, Trash2, UserPlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cadastrosClienteQuery, caixaQuery, clientesQuery, embalagensQuery, produtosQuery, promocoesQuery, tabelasPrecoQuery } from '@/features/erp/queries';
import { pesar } from '@/features/erp/balanca-serial';
import { baudBalanca, visaoPdv } from '@/features/erp/preferencias';
import { GradeProdutos } from '@/features/erp/grade-produtos';
import { Balcao, ConsultaProduto, useTelaLarga, Visor, type Comando } from '@/features/erp/pdv-balcao';
import { ProdutoForm } from '@/features/erp/produto-form';
import { useAcesso } from '@/features/erp/acesso';
import { confirmar as perguntar } from '@/features/erp/confirmar';
import { pixCopiaECola } from '@/features/erp/pix';
import { lerTroca, trocaKey, type Troca } from '@/features/erp/troca';
import { clienteDaVendaKey } from '@/features/erp/cliente-extras';
import { operar, type PagamentoVenda } from '@/features/erp/api';
import { enviarVenda, fiadoPendente, guardarVenda, type VendaPendente } from '@/features/erp/fila';
import { cartKey, centavos, dataHora, dinheiro, itensRPC, lerCarrinho, numero, quantidade, separarQuantidade } from '@/features/erp/format';
import { bandeiras, formaLabel, formas, type ItemEstoque, type CartItem, type Forma, type Produto, type Promocao } from '@/features/erp/model';
import { comTabela, descricaoPromocao, precoItem, quantidadePelaEtiqueta, totalCarrinho } from '@/features/erp/promocao';
import { lerEtiqueta, semZeros } from '@/features/erp/balanca';
import { SugestoesCatalogo } from '@/features/erp/sugestoes-catalogo';
import { lerValor, rodar } from '@/features/erp/acoes';
import { Scanner } from '@/features/erp/scanner';
import { ClienteForm } from '@/features/erp/cliente-form';
import { useLoja } from '@/features/erp/loja';
import { Empty, Field, Loading, Modal, PageHeading, SearchField } from '@/features/erp/shared';
import { cpfValido, emitirNota, fiscal, itemDaNota, nomeStatus, semNcm, type EntradaNota, type NotaLocal } from '@/features/erp/fiscal';
import { estadoFiscalQuery } from '@/features/erp/fiscal-ajustes';
import { useAssinatura } from '@/features/erp/assinatura';
import { MandarCupom } from '@/features/erp/cupom-whatsapp';

type Concluida = { id: string | null; total: number; troco: number; nota?: NotaLocal | { erro: string } };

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
  const promocoes = useQuery(promocoesQuery());
  const [concluida, setConcluida] = useState<Concluida | null>(null);
  const [lido, setLido] = useState(''); // código bipado na tela de venda concluída: já entra na próxima venda

  if (caixa.isPending || produtos.isPending) return <Loading />;
  // sem internet a busca falha, mas o que ficou guardado no aparelho serve para vender
  if (!caixa.data || !produtos.data) {
    return <Empty title="Não foi possível carregar o PDV" description={(caixa.error ?? produtos.error)?.message} />;
  }
  if (concluida) return <VendaConcluida venda={concluida} onNova={(codigo = '') => (setLido(codigo), setConcluida(null))} />;
  if (!caixa.data.resumo) return <CaixaFechado />;
  // sem promoções carregadas o carrinho mostra o preço normal; o banco aplica a promoção na venda do mesmo jeito
  return <Pdv userId={user.id} produtos={produtos.data} promocoes={promocoes.data ?? []} onConcluida={setConcluida} codigoInicial={lido} />;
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
  promocoes,
  onConcluida,
  codigoInicial = '',
}: {
  userId: string;
  produtos: Produto[];
  promocoes: Promocao[];
  onConcluida: (v: Concluida) => void;
  codigoInicial?: string;
}) {
  const { loja } = useLoja();
  const embalagens = useQuery(embalagensQuery());
  const chave = cartKey(userId);
  const [carrinho, setCarrinho] = useState<CartItem[]>(() =>
    typeof window === 'undefined' ? [] : lerCarrinho(localStorage.getItem(chave)),
  );
  const [busca, setBusca] = useState('');
  const { aparencia } = useAparencia();
  const [grade] = useState(() => visaoPdv(aparencia.segmento ? segmentos[aparencia.segmento].pdv : 'lista') === 'grade');
  const balcao = useTelaLarga() && !grade;
  const dono = useAcesso().papel === 'dono';
  const [marcado, setMarcado] = useState<number | null>(null); // resultado da busca escolhido com as setas
  const [selecionado, setSelecionado] = useState<string | null>(null); // item da venda em que o F6 mexe
  const [consultando, setConsultando] = useState(false);
  const [alterando, setAlterando] = useState<ItemEstoque | null>(null);
  const [cadastro, setCadastro] = useState<{ codigo?: string; qtd?: number } | null>(null);
  const [scanner, setScanner] = useState(false);
  const [pesando, setPesando] = useState<{ produto: Produto; texto: string; index?: number } | null>(null);
  const [finalizando, setFinalizando] = useState(false);
  const [canceladas, setCanceladas] = useState(0);
  const [troca, setTroca] = useState<Troca | null>(() => (typeof window === 'undefined' ? null : lerTroca(localStorage.getItem(trocaKey(userId)))));
  const [clienteInicial, setClienteInicial] = useState<string | null>(() => {
    try {
      const v = localStorage.getItem(clienteDaVendaKey(userId));
      localStorage.removeItem(clienteDaVendaKey(userId));
      return v;
    } catch {
      return null;
    }
  });

  function encerrarTroca() {
    try {
      localStorage.removeItem(trocaKey(userId));
    } catch {
      // sem localStorage a troca já não sobreviveria ao recarregar
    }
    setTroca(null);
  }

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
  const total = totalCarrinho(itens, promocoes);

  const ativos = produtos.filter((p) => p.ativo);
  const atalhos = ativos.filter((p) => p.atalho);
  const { qtd: multiplicador, texto: procurado } = separarQuantidade(busca); // "2*arroz"
  const termo = procurado.toLowerCase();
  const resultados = termo
    ? ativos
        .filter((p) => p.nome.toLowerCase().includes(termo) || (p.codigo_barras ?? '').includes(termo))
        .slice(0, 20)
    : [];
  // número solto não escolhe sozinho entre vários: um código curto errado viraria outro produto
  const iMarcado = marcado ?? (/^\d+$/.test(termo) && resultados.length > 1 ? -1 : 0);
  const achado = itens.findIndex((i) => i.produto.id === selecionado);
  const atual = achado >= 0 ? achado : itens.length - 1;

  function buscar(texto: string) {
    setBusca(texto);
    setMarcado(null);
  }

  function somar(produto: Produto, qtd: number) {
    setSelecionado(produto.id);
    setCarrinho((c) => {
      const i = c.findIndex((x) => x.produto.id === produto.id);
      if (i < 0) return [...c, { produto, quantidade: Math.round(qtd * 1e6) / 1e6 }];
      return c.map((x, j) => (j === i ? { ...x, quantidade: Math.round((x.quantidade + qtd) * 1e6) / 1e6 } : x));
    });
  }

  function adicionar(produto: Produto, qtd = multiplicador) {
    if (qtd !== null && !quantidadeServe(qtd, produto.unidade === 'KG')) return;
    buscar('');
    if (qtd !== null) somar(produto, qtd);
    else if (produto.unidade === 'KG') setPesando({ produto, texto: '' });
    else somar(produto, 1);
  }

  function quantidadeServe(qtd: number, aceitaFracao: boolean) {
    if (!(qtd > 0 && qtd <= 9999)) return void toast.error('Quantidade inválida antes do *. Ex.: 2*código');
    if (!aceitaFracao && !Number.isInteger(qtd)) return void toast.error('Este produto é vendido por unidade: use um número inteiro antes do *');
    return true;
  }

  function porCodigo(codigo: string, qtd = multiplicador) {
    const p = ativos.find((x) => x.codigo_barras === codigo.trim());
    if (p) return adicionar(p, qtd);
    if (qtd !== null && !quantidadeServe(qtd, false)) return; // caixas, etiquetas e produto novo: só número inteiro
    const vezes = qtd ?? 1;
    const emb = embalagens.data?.find((e) => e.codigo_barras === codigo.trim());
    const daCaixa = emb && ativos.find((x) => x.id === emb.produto_id);
    if (emb && daCaixa) {
      buscar('');
      somar(daCaixa, Number(emb.fator) * vezes);
      return void toast.success(`${emb.descricao || 'Caixa'}: ${quantidade(Number(emb.fator) * vezes)} × ${daCaixa.nome}`);
    }
    const etiqueta = lerEtiqueta(codigo, loja);
    if (etiqueta) {
      const prod = ativos.find((x) => x.unidade === 'KG' && x.codigo_barras && semZeros(x.codigo_barras) === etiqueta.codigo);
      if (!prod) return void toast.error(`Etiqueta da balança: nenhum produto por kg com o código ${etiqueta.codigo}`);
      const q = (etiqueta.tipo === 'peso' ? etiqueta.valor : quantidadePelaEtiqueta(prod, etiqueta.valor, promocoes)) * vezes;
      buscar('');
      somar(prod, q);
      return void toast.success(`${prod.nome}: ${quantidade(q)} kg`);
    }
    toast.error('Produto não cadastrado', dono ? { action: { label: 'Cadastrar', onClick: () => cadastrar(codigo.trim(), vezes) } } : undefined);
  }

  // cadastro sem sair da venda: vindo de um código bipado, o produto salvo já entra na venda
  function cadastrar(codigo?: string, qtd?: number) {
    buscar('');
    setCadastro({ codigo, qtd });
  }

  // a venda seguinte não pode herdar desconto, cliente nem forma de pagamento da cancelada
  function cancelarVenda() {
    setCarrinho([]);
    setClienteInicial(null);
    setCanceladas((n) => n + 1);
  }

  function retirar(i: number) {
    if (!itens[i]) return;
    toast.info(`Retirado: ${itens[i].produto.nome}`);
    setSelecionado(null);
    setCarrinho((c) => c.filter((_, j) => j !== i));
  }

  async function lerBalanca() {
    try {
      const kg = await pesar(baudBalanca()!);
      setPesando((p) => (p ? { ...p, texto: String(kg).replace('.', ',') } : p));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não deu para ler a balança');
    }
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

  // o que foi bipado na tela "Venda concluída" entra como primeiro item
  const inicial = useRef(codigoInicial);
  useEffect(() => {
    const c = inicial.current.trim();
    inicial.current = '';
    if (/^\d{8,14}$/.test(c)) porCodigo(c);
    else if (c) buscar(c);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const vazio = itens.length === 0;
  const comandos: Comando[] = [
    { tecla: 'F2', label: 'Código do produto', fazer: () => document.getElementById('busca-pdv')?.focus() },
    { tecla: 'F3', label: 'Consultar produto', fazer: () => setConsultando(true) },
    { tecla: 'F4', label: 'Finalizar venda', fazer: () => setFinalizando(true), desligado: vazio },
    {
      tecla: 'F5',
      label: 'Cancelar venda',
      fazer: () => void perguntar('Cancelar a venda e tirar todos os itens?', 'Cancelar a venda').then((sim) => sim && cancelarVenda()),
      desligado: vazio,
    },
    { tecla: 'F6', label: 'Cancelar item', fazer: () => retirar(atual), desligado: vazio },
    { tecla: 'F8', label: 'Cadastrar produto', fazer: () => cadastrar(/^\d{8,14}$/.test(termo) ? termo : undefined), desligado: !dono },
  ];

  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      // cursor fora de qualquer campo (depois de um clique, de uma janela): o leitor de código e a digitação vão para a busca
      const alvo = e.target as HTMLElement;
      if (e.key.length === 1 && !alvo.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alertdialog"]')) {
        document.getElementById('busca-pdv')?.focus();
        return;
      }
      if (e.key === 'F11' && pesando && baudBalanca()) {
        e.preventDefault();
        if (!e.repeat) void lerBalanca();
        return;
      }
      const c = comandos.find((x) => x.tecla === (e.key === 'F10' ? 'F4' : e.key));
      if (!c) return;
      // aqui a tecla é da venda: não recarrega a página (F5) nem troca de tela
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat || c.desligado || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      c.fazer();
    }
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  });

  const avisoTroca = troca && (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
      <span>
        Troca: o cliente tem <strong>{dinheiro(troca.valor)}</strong> de crédito da venda de {dataHora(troca.quando)}. Passe o que ele vai levar.
      </span>
      <Button size="sm" variant="ghost" onClick={encerrarTroca}>
        Cancelar troca
      </Button>
    </div>
  );

  const campoBusca = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!termo) return;
        const exato = ativos.find((p) => p.codigo_barras === procurado);
        if (exato) adicionar(exato);
        else if (resultados.length === 1) adicionar(resultados[0]);
        else if (marcado === null && /^\d{8,14}$/.test(procurado)) porCodigo(procurado); // leitor USB: etiqueta da balança ou código não cadastrado
        else if (resultados[iMarcado]) adicionar(resultados[iMarcado]);
      }}
      onKeyDown={(e) => {
        const passo = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (!passo) return;
        e.preventDefault();
        const mover = (i: number, n: number) => Math.min(Math.max(i + passo, 0), n - 1);
        if (resultados.length) setMarcado(mover(iMarcado, resultados.length));
        else if (!termo && itens.length) setSelecionado(itens[mover(atual, itens.length)].produto.id);
      }}
    >
      {/* foco automático: leitor de código USB/Bluetooth "digita" o código + Enter aqui */}
      <SearchField id="busca-pdv" value={busca} onChange={buscar} placeholder="Nome ou código de barras" autoFocus>
        <Button type="button" variant="outline" size="icon" className="size-11 shrink-0 md:size-10" aria-label="Ler código pela câmera" onClick={() => setScanner(true)}>
          <Camera />
        </Button>
      </SearchField>
    </form>
  );

  const listaResultados = (
    <div className="mt-2 rounded-lg border bg-card">
      {resultados.length === 0 ? (
        <div className="grid gap-2 p-4">
          <p className="text-sm text-muted-foreground">Nenhum produto cadastrado com esse nome.</p>
          {dono && <SugestoesCatalogo termo={procurado} acao="Cadastrar" onEscolher={(c) => cadastrar(c.codigo, multiplicador ?? 1)} />}
        </div>
      ) : (
        resultados.map((p, i) => (
          <button key={p.id} type="button" className={`flex w-full items-center gap-3 border-b px-4 py-3 text-left last:border-0 hover:bg-muted ${i === iMarcado ? 'bg-accent' : ''}`} onClick={() => adicionar(p)}>
            <span className="min-w-0 flex-1 truncate">{p.nome}</span>
            <span className="text-sm text-muted-foreground">{p.unidade}</span>
            <span className="font-medium">{dinheiro(p.preco_venda)}</span>
          </button>
        ))
      )}
    </div>
  );

  return (
    <>
      {balcao ? (
        <Balcao
          itens={itens}
          atual={atual}
          total={total}
          promocoes={promocoes}
          comandos={comandos}
          aviso={avisoTroca}
          rapidos={atalhos}
          onRapido={(p) => adicionar(p)}
          onSelecionar={setSelecionado}
          onQtd={mudarQtd}
          onPeso={(i) => setPesando({ produto: itens[i].produto, texto: quantidade(itens[i].quantidade), index: i })}
          onRemover={retirar}
        >
          {campoBusca}
          {termo && listaResultados}
        </Balcao>
      ) : (
      <>
      <PageHeading title="Vender" description={carrinho.length ? loja.nome : 'Bipe, busque ou leia o código pela câmera.'}>
        {carrinho.length > 0 && (
          <Button variant="outline" onClick={cancelarVenda}>
            <Trash2 />
            Limpar
          </Button>
        )}
      </PageHeading>

      {avisoTroca}
      <div className={grade ? 'contents lg:grid lg:grid-cols-[minmax(0,1fr)_440px] lg:items-start lg:gap-6' : 'contents'}>
      <div className="contents lg:block lg:min-w-0">
      {campoBusca}

      {grade && (termo ? resultados.length > 0 : true) ? (
        <GradeProdutos produtos={termo ? resultados : ativos} promocoes={promocoes} onEscolher={(p) => adicionar(p)} filtrar={!termo} />
      ) : termo && (
        listaResultados
      )}

      {!grade && !termo && atalhos.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {atalhos.map((p) => (
            <Button key={p.id} variant="outline" className="h-12" onClick={() => adicionar(p)}>
              {p.nome}
            </Button>
          ))}
        </div>
      )}

      </div>
      <div className={grade ? 'contents lg:sticky lg:top-4 lg:block' : 'contents'}>
      <section className={grade ? 'mt-4 lg:mt-0 lg:max-h-[calc(100dvh-15rem)] lg:overflow-y-auto lg:rounded-[var(--radius)] lg:border lg:bg-card lg:px-4' : 'mt-4'}>
        {grade && <h2 className="section-title sticky top-0 z-10 -mx-4 hidden border-b bg-card px-4 py-2.5 lg:block">Carrinho {itens.length > 0 && `(${itens.length})`}</h2>}
        {itens.length === 0 ? (
          <Empty title="Carrinho vazio" description="Adicione produtos pela busca, pelo leitor ou pela câmera." />
        ) : (
          itens.map((item, i) => {
            const preco = precoItem(item.produto, item.quantidade, promocoes);
            return (
            <div key={item.produto.id} className="list-row flex-wrap gap-y-2">
              <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                <p className="truncate font-medium">{item.produto.nome}</p>
                <p className="text-sm text-muted-foreground">
                  {dinheiro(item.produto.preco_venda)} / {item.produto.unidade === 'KG' ? 'kg' : 'un'}
                  {preco.promocao && <span className="font-medium text-success"> · {descricaoPromocao(preco.promocao, item.produto.unidade)}</span>}
                </p>
              </div>
              {item.produto.unidade === 'KG' ? (
                <Button variant="outline" className="h-11 md:h-9" onClick={() => setPesando({ produto: item.produto, texto: quantidade(item.quantidade), index: i })}>
                  {quantidade(item.quantidade)} kg
                </Button>
              ) : (
                <div className="flex items-center gap-1">
                  <Button variant="outline" size="icon" className="size-11 md:size-9" aria-label="Diminuir" onClick={() => mudarQtd(i, -1)}>
                    <Minus />
                  </Button>
                  <span className="w-8 text-center font-medium">{item.quantidade}</span>
                  <Button variant="outline" size="icon" className="size-11 md:size-9" aria-label="Aumentar" onClick={() => mudarQtd(i, 1)}>
                    <Plus />
                  </Button>
                </div>
              )}
              <span className="ml-auto w-24 text-right font-medium">
                {preco.promocao && <span className="block text-xs font-normal text-muted-foreground line-through">{dinheiro(preco.normal)}</span>}
                {dinheiro(preco.total)}
              </span>
              <Button variant="ghost" size="icon" className="size-11 md:size-9" aria-label="Remover" onClick={() => retirar(i)}>
                <Trash2 />
              </Button>
            </div>
            );
          })
        )}
      </section>

      <div className="cart-total venda-total">
        <div>
          <p className="text-sm text-muted-foreground">{itens.length ? `Total a pagar · ${itens.length} ${itens.length === 1 ? 'produto' : 'produtos'}` : 'Total a pagar'}</p>
          <p className="total-visor">{dinheiro(total)}</p>
        </div>
        <Button className="h-12 px-8 text-base md:h-12" disabled={itens.length === 0} onClick={() => setFinalizando(true)} title="F4">
          Finalizar
        </Button>
      </div>
      </div>
      </div>
      </>
      )}

      <Scanner
        open={scanner}
        onClose={() => setScanner(false)}
        continuo={itens.length ? `${itens.length} ${itens.length === 1 ? 'produto' : 'produtos'} · ${dinheiro(total)}` : 'Carrinho vazio'}
        onRead={(codigo) => {
          // produto por kg pede o peso numa janela: a câmera fecha para ela aparecer
          if (ativos.find((x) => x.codigo_barras === codigo.trim())?.unidade === 'KG') setScanner(false);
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
          {baudBalanca() && (
            <Button
              type="button"
              variant="outline"
              className="h-12"
              onClick={() => void lerBalanca()}
            >
              <Scale />
              Ler da balança (F11)
            </Button>
          )}
          <Button type="submit" className="h-12">
            Confirmar peso
          </Button>
        </form>
      </Modal>

      <Modal open={consultando} onClose={() => setConsultando(false)} title="Consultar produto">
        <ConsultaProduto
          produtos={ativos}
          onEscolher={(p) => {
            setConsultando(false);
            adicionar(p, null);
          }}
          onAlterar={
            dono
              ? (item) => {
                  setConsultando(false);
                  setAlterando(item);
                }
              : undefined
          }
        />
      </Modal>

      <Modal open={!!alterando} onClose={() => setAlterando(null)} title="Alterar produto">
        {alterando && (
          <ProdutoForm
            item={alterando}
            onSalvo={() => {
              setAlterando(null);
              toast.success('Produto alterado');
            }}
          />
        )}
      </Modal>

      <Modal open={!!cadastro} onClose={() => setCadastro(null)} title="Novo produto">
        {cadastro && (
          <ProdutoForm
            codigoInicial={cadastro.codigo}
            onSalvo={(p) => {
              setCadastro(null);
              if (p && cadastro.codigo && p.codigo_barras === cadastro.codigo) adicionar(p, p.unidade === 'KG' ? null : (cadastro.qtd ?? 1));
              else toast.success('Produto cadastrado');
            }}
          />
        )}
      </Modal>

      <Finalizar
        key={canceladas}
        balcao={balcao}
        open={finalizando}
        onClose={() => setFinalizando(false)}
        itens={itens}
        subtotal={total}
        promocoes={promocoes}
        troca={troca}
        clienteInicial={clienteInicial}
        onConcluida={(v) => {
          setFinalizando(false);
          setCarrinho([]);
          // apaga já: a tela de venda sai agora e o efeito que guarda o carrinho não roda mais
          try {
            localStorage.removeItem(chave);
          } catch {
            // sem localStorage não há carrinho guardado
          }
          encerrarTroca();
          onConcluida(v);
        }}
      />
    </>
  );
}

type Parte = { forma: Forma; valor: string; bandeira?: string; autorizacao?: string };
const ehCartao = (f: Forma) => f === 'debito' || f === 'credito';

function Finalizar({
  balcao,
  open,
  onClose,
  itens,
  subtotal: subtotalNormal,
  promocoes,
  troca,
  clienteInicial,
  onConcluida,
}: {
  balcao: boolean; // computador: janela com os valores ao lado e as formas nas teclas
  open: boolean;
  onClose: () => void;
  itens: CartItem[];
  subtotal: number;
  promocoes: Promocao[];
  troca: Troca | null;
  clienteInicial: string | null;
  onConcluida: (v: Concluida) => void;
}) {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const { user } = venderRoute.useRouteContext();
  const clientes = useQuery({ ...clientesQuery(), enabled: open });
  // a última parte fica com o restante; as outras têm valor digitado
  const [partes, setPartes] = useState<Parte[]>([{ forma: 'dinheiro', valor: '' }]);
  const [descontoTxt, setDescontoTxt] = useState('');
  const [recebidoTxt, setRecebidoTxt] = useState('');
  const [clienteId, setClienteId] = useState<string | null>(clienteInicial);
  const [escolhendoCliente, setEscolhendoCliente] = useState(false);
  const [comprador, setComprador] = useState('');
  const [mostrarPix, setMostrarPix] = useState(false);
  const [cartao, setCartao] = useState<{ i: number; forma: 'debito' | 'credito'; bandeira: string; autorizacao: string } | null>(null);
  const cadastros = useQuery({ ...cadastrosClienteQuery(clienteId ?? ''), enabled: open && !!clienteId });
  const autorizados = clienteId ? (cadastros.data?.autorizados ?? []) : [];
  const [buscaCliente, setBuscaCliente] = useState('');
  const [novoCliente, setNovoCliente] = useState(false);
  const [busy, setBusy] = useState(false);
  const enviando = useRef(false); // trava na hora: dois toques no mesmo instante chegam antes de o botão desligar
  enviando.current = busy;
  const [cpf, setCpf] = useState('');
  const estadoFiscal = useQuery({ ...estadoFiscalQuery, enabled: open && !!fiscal });
  const planoComNota = useAssinatura().a?.nfce !== false;
  const emiteNota = planoComNota && !!estadoFiscal.data?.pronto && estadoFiscal.data.config?.loja_id === loja.id;

  const cliente = clientes.data?.find((c) => c.cliente_id === clienteId);
  // cliente com tabela de atacado: mesmos preços que o banco vai cobrar
  const tabelas = useQuery({ ...tabelasPrecoQuery(), enabled: open && !!cliente?.tabela_id });
  const tabela = tabelas.data?.tabelas.find((t) => t.id === cliente?.tabela_id) ?? null;
  const regra = tabela
    ? { desconto: Number(tabela.desconto), precos: new Map(tabelas.data!.itens.filter((i) => i.tabela_id === tabela.id).map((i) => [i.produto_id, Number(i.preco)])) }
    : null;
  const subtotal = regra ? totalCarrinho(itens.map((i) => ({ ...i, produto: comTabela(i.produto, regra) })), promocoes) : subtotalNormal;
  // itens da nota com o mesmo preço que a venda cobra (tabela do cliente e promoção)
  const itensNota = emiteNota
    ? itens.map((i) => {
        const p = regra ? comTabela(i.produto, regra) : i.produto;
        return itemDaNota(p, i.quantidade, precoItem(p, i.quantidade, promocoes).total);
      })
    : [];
  const faltaNcm = semNcm(itensNota);

  const desconto = descontoTxt.trim() ? numero(descontoTxt) : 0;
  const total = centavos(subtotal - (Number.isFinite(desconto) ? desconto : 0));
  const digitado = (p: Parte) => (Number.isFinite(numero(p.valor)) ? numero(p.valor) : 0);
  const credito = troca?.valor ?? 0;
  const restante = centavos(total - credito - partes.slice(0, -1).reduce((s, p) => s + digitado(p), 0));
  const valorDe = (i: number) => (i === partes.length - 1 ? restante : digitado(partes[i]));
  const iDinheiro = partes.findIndex((p) => p.forma === 'dinheiro');
  const emDinheiro = iDinheiro >= 0 ? valorDe(iDinheiro) : 0;
  const recebido = recebidoTxt.trim() ? numero(recebidoTxt) : null;
  const troco = recebido !== null && Number.isFinite(recebido) ? centavos(recebido - emDinheiro) : 0;
  // sem digitar o recebido em dinheiro, ainda falta receber
  const pago = centavos(credito + partes.reduce((s, _, i) => s + (i === iDinheiro ? 0 : valorDe(i)), 0) + (iDinheiro >= 0 && recebido !== null && Number.isFinite(recebido) ? recebido : 0));
  const temFiado = partes.some((p) => p.forma === 'fiado');
  const iPix = partes.findIndex((p) => p.forma === 'pix');
  const listaClientes = (clientes.data ?? [])
    .filter((c) => c.ativo && (c.nome ?? '').toLowerCase().includes(buscaCliente.trim().toLowerCase()))
    .slice(0, 8);

  const mudar = (i: number, p: Partial<Parte>) => setPartes((ps) => ps.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const trocarForma = (i: number, forma: Forma) => mudar(i, { forma, bandeira: undefined, autorizacao: undefined });
  function dividir() {
    const livre = formas.find((f) => !partes.some((p) => p.forma === f.value));
    if (livre) setPartes((ps) => [...ps, { forma: livre.value, valor: '' }]);
  }
  const tirar = (i: number) => setPartes((ps) => ps.filter((_, j) => j !== i).map((p, j, arr) => (j === arr.length - 1 ? { ...p, valor: '' } : p)));

  // as teclas valem para a única forma ou, no pagamento dividido, para a última (a do restante)
  function escolher(forma: Forma) {
    const i = partes.length - 1;
    if (partes.some((p, j) => j !== i && p.forma === forma)) return void toast.error(`${formaLabel(forma)} já está neste pagamento`);
    trocarForma(i, forma);
    if (forma === 'dinheiro') setTimeout(() => document.getElementById('recebido-pdv')?.focus());
  }
  function abrirCartao(i = partes.length - 1) {
    const p = partes[i];
    setCartao({ i, forma: p.forma === 'debito' ? 'debito' : 'credito', bandeira: p.bandeira ?? '', autorizacao: p.autorizacao ?? '' });
  }
  function guardarCartao() {
    if (!cartao) return;
    const { i, forma, bandeira, autorizacao } = cartao;
    if (partes.some((p, j) => j !== i && p.forma === forma)) return void toast.error(`${formaLabel(forma)} já está neste pagamento`);
    mudar(i, { forma, bandeira: bandeira || undefined, autorizacao: autorizacao.trim() || undefined });
    setCartao(null);
  }

  useEffect(() => {
    if (!open) return;
    const teclas: Record<string, () => void> = {
      F1: () => escolher('dinheiro'),
      F3: () => abrirCartao(),
      F4: () => escolher('fiado'),
      F8: () => escolher('pix'),
      F10: () => void confirmar(),
      F11: onClose,
    };
    function tecla(e: KeyboardEvent) {
      if (!/^F([1-9]|1[01])$/.test(e.key) || e.ctrlKey || e.altKey || e.metaKey) return;
      // com o pagamento aberto nenhuma tecla recarrega a página nem troca de tela
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat || busy || mostrarPix || novoCliente || cartao) return;
      teclas[e.key]?.();
    }
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  });

  async function confirmar() {
    if (busy || enviando.current) return;
    const d = lerValor(descontoTxt || '0', 'Desconto');
    if (d === null) return;
    const pagamentos: PagamentoVenda[] = [];
    for (const [i, p] of partes.entries()) {
      const ultima = i === partes.length - 1;
      const v = ultima ? null : lerValor(p.valor, `Valor em ${formaLabelCurta(p.forma)}`);
      if (!ultima && v === null) return;
      pagamentos.push({ forma: p.forma, ...(v !== null ? { valor: v } : {}) });
    }
    if (troca && total < credito) return void toast.error(`Na troca o cliente precisa levar pelo menos ${dinheiro(credito)}`);
    if (restante < 0) return void toast.error(`Os valores passam do total em ${dinheiro(-restante)}`);
    const rec = iDinheiro >= 0 && recebidoTxt.trim() ? lerValor(recebidoTxt, 'Valor recebido') : null;
    if (iDinheiro >= 0 && recebidoTxt.trim() && rec === null) return;
    if (rec !== null) pagamentos[iDinheiro].recebido = rec;
    if (temFiado && !clienteId) return void toast.error('Escolha o cliente para vender fiado');
    if (cpf.trim() && !cpfValido(cpf)) return void toast.error('CPF inválido');
    enviando.current = true;
    setBusy(true);
    let id: string | null = null;
    let chaveVenda: string | null = null;
    if (troca) {
      // troca precisa da venda original: só com internet
      const r = await rodar(() =>
        operar({
          data: {
            action: 'vender',
            lojaId: loja.id,
            itens: itensRPC(itens),
            pagamentos,
            desconto: d,
            clienteId,
            comprador: comprador || null,
            troca: { vendaId: troca.vendaId, itens: troca.itens },
          },
        }),
      );
      if (!r.ok) return void setBusy(false);
      id = String(r.data);
    } else {
      chaveVenda = crypto.randomUUID();
      const iFiado = partes.findIndex((p) => p.forma === 'fiado');
      const venda: VendaPendente = {
        chave: chaveVenda,
        usuario: user.id,
        quando: new Date().toISOString(),
        lojaId: loja.id,
        itens: itensRPC(itens),
        pagamentos,
        desconto: d,
        clienteId,
        comprador: comprador || null,
        total,
        fiado: iFiado >= 0 ? valorDe(iFiado) : 0,
      };
      const r = await enviarVenda(venda, false);
      if ('erro' in r) {
        setBusy(false);
        return void toast.error(r.erro);
      }
      if ('id' in r) id = r.id;
      else {
        // sem internet: confere o fiado pelo último saldo guardado + o que já está na fila
        if (venda.fiado > 0 && cliente?.limite_fiado != null) {
          const deve = centavos(Number(cliente.saldo) + fiadoPendente(cliente.cliente_id ?? "") + venda.fiado);
          if (deve > Number(cliente.limite_fiado))
            return void (setBusy(false), toast.error(`Passa do limite de fiado (${dinheiro(Number(cliente.limite_fiado))}): ficaria devendo ${dinheiro(deve)}`));
        }
        guardarVenda(venda);
        toast.info('Sem internet: venda guardada neste aparelho. Ela sobe sozinha quando a internet voltar.');
      }
    }
    // NFC-e: depois da venda gravada; se não sair, a venda continua valendo
    let nota: Concluida['nota'];
    if (emiteNota && faltaNcm.length === 0) {
      const pagNota: EntradaNota['pagamentos'] = partes.map((p, i) => ({
        forma: p.forma,
        valor: i === iDinheiro && rec !== null ? rec : valorDe(i),
        ...(ehCartao(p.forma) && { bandeira: p.bandeira, autorizacao: p.autorizacao }),
      }));
      if (credito > 0) pagNota.push({ forma: 'troca', valor: credito });
      nota = await emitirNota({
        loja_id: loja.id,
        venda_id: id,
        venda_chave: chaveVenda,
        cpf: cpf.replace(/\D/g, '') || undefined,
        itens: itensNota,
        desconto: d,
        pagamentos: pagNota.filter((p) => p.valor > 0),
      });
      if ('erro' in nota) toast.error(`Venda feita, mas a nota fiscal não saiu: ${nota.erro}`);
      void qc.invalidateQueries({ queryKey: ['fiscal'] });
    }
    // sem esperar as telas atualizarem: com o botão solto e o carrinho cheio, apertar de novo faria outra venda e outra nota
    if (id) void qc.invalidateQueries({ queryKey: ['erp'] });
    setBusy(false);
    setCpf('');
    setDescontoTxt('');
    setRecebidoTxt('');
    setClienteId(null);
    setComprador('');
    setEscolhendoCliente(false);
    setPartes([{ forma: 'dinheiro', valor: '' }]);
    onConcluida({ id, total, troco: rec !== null ? centavos(rec - emDinheiro) : 0, nota });
  }

  return (
    <Sheet open={open} onOpenChange={(v) => !v && !busy && onClose()}>
      <SheetContent
        side="bottom"
        className={balcao ? 'pgto' : 'max-h-[92dvh] overflow-y-auto rounded-t-xl'}
        onOpenAutoFocus={(e) => {
          if (!balcao) return;
          e.preventDefault(); // começa no valor recebido, não no botão de fechar
          (document.getElementById('recebido-pdv') ?? (e.currentTarget as HTMLElement)).focus();
        }}
      >
        <SheetHeader>
          <SheetTitle>Finalizar venda</SheetTitle>
          <SheetDescription>
            Total: {dinheiro(total)}
            {tabela && subtotal < subtotalNormal && ` · preço de atacado (${tabela.nome}): −${dinheiro(centavos(subtotalNormal - subtotal))}`}
            {troca && ` · troca −${dinheiro(credito)} · a pagar ${dinheiro(Math.max(centavos(total - credito), 0))}`}
          </SheetDescription>
        </SheetHeader>
        <div className={balcao ? 'pgto-corpo' : 'contents'}>
        <div className={balcao ? 'grid min-w-0 content-start gap-4' : 'mx-auto grid w-full max-w-lg gap-5 px-4 pb-6'}>
          {balcao && partes.length === 1 && (
            <div className="grid gap-2">
              <div className="grid grid-cols-2 gap-2">
                {FORMAS_TECLA.map((f) => {
                  const marcada = f.forma ? partes[0].forma === f.forma : ehCartao(partes[0].forma);
                  return (
                    <Button key={f.tecla} type="button" className="h-13 justify-start text-base" variant={marcada ? 'default' : 'outline'} aria-pressed={marcada} onClick={() => (f.forma ? escolher(f.forma) : abrirCartao())}>
                      <f.icon className="!size-5" />
                      <kbd className="font-sans font-bold">{f.tecla}</kbd> {f.label}
                    </Button>
                  );
                })}
              </div>
              {ehCartao(partes[0].forma) && (
                <p className="text-sm">
                  {[formaLabel(partes[0].forma), bandeiras.find((b) => b.codigo === partes[0].bandeira)?.nome, partes[0].autorizacao && `transação ${partes[0].autorizacao}`].filter(Boolean).join(' · ')}
                </p>
              )}
              <Button type="button" variant="ghost" className="justify-self-start" onClick={dividir}>
                <Split />
                Dividir em mais de uma forma
              </Button>
            </div>
          )}
          {balcao && partes.length === 1 ? null : partes.length === 1 ? (
            <div className="grid gap-2">
              <div className="payment-grid">
                {formas.map((f) => (
                  <Button key={f.value} type="button" className="h-14" variant={partes[0].forma === f.value ? 'default' : 'outline'} onClick={() => trocarForma(0, f.value)}>
                    {f.label}
                  </Button>
                ))}
              </div>
              <Button type="button" variant="ghost" className="justify-self-start" onClick={dividir}>
                <Split />
                Dividir em mais de uma forma
              </Button>
            </div>
          ) : (
            <div className="grid gap-2">
              <p className="text-sm font-medium">Pagamento dividido</p>
              {partes.map((p, i) => (
                <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
                  <select aria-label="Forma" value={p.forma} onChange={(e) => trocarForma(i, e.target.value as Forma)}>
                    {formas.map((f) => (
                      <option key={f.value} value={f.value} disabled={partes.some((x, j) => j !== i && x.forma === f.value)}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                  {i < partes.length - 1 ? (
                    <Input aria-label={`Valor em ${formaLabelCurta(p.forma)}`} inputMode="decimal" value={p.valor} onChange={(e) => mudar(i, { valor: e.target.value })} placeholder="0,00" />
                  ) : (
                    <p className={`px-1 text-right text-sm ${restante < 0 ? 'text-destructive' : ''}`}>
                      <span className="block font-semibold">{dinheiro(restante)}</span>
                      <span className="text-xs text-muted-foreground">o restante</span>
                    </p>
                  )}
                  <span className="flex">
                    {emiteNota && ehCartao(p.forma) && (
                      <Button type="button" variant="ghost" size="icon" className="size-11" aria-label="Dados do cartão" onClick={() => abrirCartao(i)}>
                        <CreditCard />
                      </Button>
                    )}
                    <Button type="button" variant="ghost" size="icon" className="size-11" aria-label="Tirar esta forma" onClick={() => tirar(i)}>
                      <X />
                    </Button>
                  </span>
                </div>
              ))}
              {partes.length < formas.length && (
                <Button type="button" variant="outline" className="justify-self-start" onClick={dividir}>
                  <Plus />
                  Outra forma
                </Button>
              )}
            </div>
          )}

          {iPix >= 0 && (
            <Button type="button" variant="outline" className="justify-self-start" onClick={() => setMostrarPix(true)}>
              <QrCode />
              QR code do Pix ({dinheiro(valorDe(iPix))})
            </Button>
          )}

          <Field label="Desconto (R$)">
            <Input inputMode="decimal" value={descontoTxt} onChange={(e) => setDescontoTxt(e.target.value)} placeholder="0,00" />
          </Field>

          {emiteNota && (
            <Field label="CPF na nota (opcional)">
              <Input inputMode="numeric" value={cpf} onChange={(e) => setCpf(e.target.value)} placeholder="Só se o cliente pedir" />
            </Field>
          )}
          {emiteNota && faltaNcm.length > 0 && (
            <p className="text-sm text-destructive">
              Sem NCM, a nota fiscal não sai: {faltaNcm.join(', ')}. Preencha em Produtos → editar → Dados fiscais.
            </p>
          )}

          {iDinheiro >= 0 && (
            <div className={balcao ? 'grid' : 'grid grid-cols-2 items-end gap-3'}>
              <Field label={partes.length > 1 ? 'Recebido em dinheiro' : 'Valor recebido'}>
                <Input id="recebido-pdv" className={balcao ? 'h-12 text-xl' : ''} inputMode="decimal" value={recebidoTxt} onChange={(e) => setRecebidoTxt(e.target.value)} placeholder={dinheiro(emDinheiro)} />
              </Field>
              {!balcao && (
                <div className="pb-2">
                  <p className="text-sm text-muted-foreground">Troco</p>
                  <p className={`text-2xl font-semibold ${troco < 0 ? 'text-destructive' : ''}`}>{dinheiro(troco)}</p>
                </div>
              )}
            </div>
          )}

          {!cliente && !temFiado && !escolhendoCliente && (
            <Button type="button" variant="ghost" className="justify-self-start" onClick={() => setEscolhendoCliente(true)}>
              <UserPlus />
              Identificar o cliente (opcional)
            </Button>
          )}
          {(temFiado || cliente || escolhendoCliente) && (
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
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setClienteId(null);
                      setComprador('');
                    }}
                  >
                    Trocar
                  </Button>
                </div>
              ) : (
                <>
                  <div
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && e.target instanceof HTMLInputElement && buscaCliente.trim() && listaClientes[0]) setClienteId(listaClientes[0].cliente_id);
                    }}
                  >
                    <SearchField value={buscaCliente} onChange={setBuscaCliente} placeholder="Buscar cliente" autoFocus={balcao}>
                      <Button type="button" variant="outline" size="icon" className="size-12 shrink-0" aria-label="Novo cliente" onClick={() => setNovoCliente(true)}>
                        <UserPlus />
                      </Button>
                    </SearchField>
                  </div>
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
              {cliente && autorizados.length > 0 && (
                <Field label="Quem está comprando">
                  <select value={comprador} onChange={(e) => setComprador(e.target.value)}>
                    <option value="">{cliente.nome} (titular)</option>
                    {autorizados.map((a) => (
                      <option key={a.id} value={a.nome}>
                        {a.nome}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
            </div>
          )}

          {!balcao && (
          <div className="sticky -bottom-6 -mx-6 -mb-6 border-t bg-background px-6 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
            <Button className="h-14 w-full text-base" disabled={busy} onClick={confirmar}>
              {busy && <LoaderCircle className="animate-spin" />}
              Confirmar venda · {dinheiro(total)}
              <kbd className="ml-1 hidden rounded border border-current/30 px-1 font-mono text-xs opacity-80 md:inline">F10</kbd>
            </Button>
          </div>
          )}
        </div>
        {balcao && (
          <aside className="pgto-valores">
            <dl>
              <Linha nome="Valor dos produtos" valor={subtotal} />
              <Linha nome="Desconto" valor={centavos(subtotal - total)} />
              {troca && <Linha nome="Crédito da troca" valor={credito} />}
              <Linha nome="Total" valor={total} grande />
              <Linha nome="Pago" valor={pago} />
              <Linha nome="Falta receber" valor={Math.max(centavos(total - pago), 0)} />
              <Linha nome="Troco" valor={Math.max(centavos(pago - total), 0)} grande />
            </dl>
          </aside>
        )}
        </div>
        {balcao && (
          <div className="pgto-acoes">
            <Button type="button" variant="outline" className="h-13 text-base" disabled={busy} onClick={onClose}>
              <kbd className="font-sans font-bold">F11</kbd> Voltar para a venda
            </Button>
            <Button type="button" className="h-13 text-base" disabled={busy} onClick={confirmar}>
              {busy && <LoaderCircle className="animate-spin" />}
              <kbd className="font-sans font-bold">F10</kbd> Confirmar venda
            </Button>
          </div>
        )}

        <Modal open={!!cartao} onClose={() => setCartao(null)} title="Dados do cartão" description={emiteNota ? 'A bandeira e o número da transação vão na nota fiscal e podem ficar em branco.' : undefined}>
          {cartao && (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                e.stopPropagation();
                guardarCartao();
              }}
              onKeyDown={(e) => {
                // Enter numa lista não envia o formulário sozinho
                if (e.key === 'Enter' && e.target instanceof HTMLSelectElement) {
                  e.preventDefault();
                  guardarCartao();
                }
              }}
            >
              <Field label="Tipo de operação">
                <select autoFocus value={cartao.forma} onChange={(e) => setCartao({ ...cartao, forma: e.target.value as 'debito' | 'credito' })}>
                  <option value="credito">Crédito</option>
                  <option value="debito">Débito</option>
                </select>
              </Field>
              {emiteNota && (
                <>
                  <Field label="Bandeira">
                    <select value={cartao.bandeira} onChange={(e) => setCartao({ ...cartao, bandeira: e.target.value })}>
                      <option value="">Não informar</option>
                      {bandeiras.map((b) => (
                        <option key={b.codigo} value={b.codigo}>
                          {b.nome}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Número da transação">
                    <Input value={cartao.autorizacao} maxLength={40} onChange={(e) => setCartao({ ...cartao, autorizacao: e.target.value })} placeholder="Autorização no papel da maquininha" />
                  </Field>
                </>
              )}
              <Button type="submit" className="h-12">
                OK
              </Button>
            </form>
          )}
        </Modal>
        <Modal open={mostrarPix} onClose={() => setMostrarPix(false)} title="Pix">
          {mostrarPix && iPix >= 0 && <PixQr valor={valorDe(iPix)} />}
        </Modal>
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

// as mesmas teclas do sistema que a loja usava antes
const FORMAS_TECLA: { tecla: string; label: string; forma?: Forma; icon: typeof QrCode }[] = [
  { tecla: 'F1', label: 'Dinheiro', forma: 'dinheiro', icon: Banknote },
  { tecla: 'F3', label: 'Cartão', icon: CreditCard },
  { tecla: 'F4', label: 'Fiado', forma: 'fiado', icon: HandCoins },
  { tecla: 'F8', label: 'Pix', forma: 'pix', icon: QrCode },
];

function Linha({ nome, valor, grande }: { nome: string; valor: number; grande?: boolean }) {
  return (
    <div className={grande ? 'pgto-linha pgto-grande' : 'pgto-linha'}>
      <dt>{nome}</dt>
      <dd>{dinheiro(valor)}</dd>
    </div>
  );
}

// QR code do Pix com o valor, feito no aparelho com a chave da loja
function PixQr({ valor }: { valor: number }) {
  const { loja } = useLoja();
  const [img, setImg] = useState('');
  const codigo = loja.pix_chave
    ? pixCopiaECola({ chave: loja.pix_chave, nome: loja.pix_nome || loja.nome, cidade: loja.pix_cidade || '', valor })
    : '';
  useEffect(() => {
    if (codigo) void import('qrcode').then((m) => m.default.toDataURL(codigo, { margin: 1, width: 320 }))
      .then(setImg);
  }, [codigo]);
  if (!codigo) return <p className="text-sm text-muted-foreground">Cadastre a chave Pix da loja em Mais → Lojas → Editar.</p>;
  return (
    <div className="grid justify-items-center gap-3">
      {img && <img src={img} alt={`QR code do Pix de ${dinheiro(valor)}`} className="size-64" />}
      <p className="text-2xl font-semibold">{dinheiro(valor)}</p>
      <Button
        variant="outline"
        onClick={() =>
          navigator.clipboard.writeText(codigo).then(
            () => toast.success('Código Pix copiado'),
            () => toast.error('Não deu para copiar neste aparelho'),
          )
        }
      >
        Copiar o Pix copia e cola
      </Button>
      <p className="text-center text-xs text-muted-foreground">Confira no app do banco se o Pix caiu antes de confirmar a venda.</p>
    </div>
  );
}

const formaLabelCurta = (f: Forma) => formas.find((x) => x.value === f)?.label.toLowerCase() ?? f;

function VendaConcluida({ venda, onNova }: { venda: Concluida; onNova: (codigo?: string) => void }) {
  // o caixa bipa o produto do próximo cliente sem tocar em "Nova venda": o leitor digita o código + Enter
  const nova = useRef(onNova);
  nova.current = onNova;
  useEffect(() => {
    let lido = '';
    function tecla(e: KeyboardEvent) {
      if (e.ctrlKey || e.altKey || e.metaKey || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      if (e.key === 'F2') nova.current();
      else if (e.key === 'Enter' && lido) {
        e.preventDefault();
        nova.current(lido);
      } else if (e.key.length === 1 && !(e.target as HTMLElement).closest?.('input, textarea, select')) {
        e.preventDefault();
        lido += e.key;
      }
    }
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);
  const larga = useTelaLarga();
  const nota = venda.nota && 'chave' in venda.nota ? venda.nota : null;
  const imprime = nota?.status === 'autorizada' || nota?.status === 'contingencia';
  if (!larga)
    return (
      <div className="concluida">
        <h1 className="flex items-center justify-center gap-2 text-xl font-semibold">
          <CheckCircle2 className="size-7" />
          Venda concluída
        </h1>
        <dl className="concluida-visores">
          {venda.troco > 0 && <Visor nome="Troco" valor={dinheiro(venda.troco)} grande />}
          <Visor nome="Total da venda" valor={dinheiro(venda.total)} grande={!(venda.troco > 0)} />
          {venda.troco > 0 && <Visor nome="Recebido" valor={dinheiro(centavos(venda.total + venda.troco))} />}
        </dl>
        {nota && !imprime && (
          <p className="concluida-aviso text-destructive">
            Nota fiscal {nomeStatus[nota.status].toLowerCase()}: {nota.motivo}.{' '}
            <Link to="/notas" className="underline">
              Ver notas
            </Link>
          </p>
        )}
        {!venda.id && <p className="concluida-aviso">Feita sem internet: o comprovante fica disponível em Vendas quando ela subir.</p>}
        <div className="pdv-comandos concluida-acoes">
          <button type="button" className="concluida-nova" onClick={() => onNova()}>
            Nova venda
          </button>
          {nota && imprime && (
            <Link to="/nota/$chave" params={{ chave: nota.chave }}>
              Imprimir nota fiscal{nota.status === 'contingencia' && ' (sem internet)'}
            </Link>
          )}
          {venda.id && (
            <Link to="/comprovante/$id" params={{ id: venda.id }}>
              Imprimir comprovante
            </Link>
          )}
          {venda.id && <MandarCupom vendaId={venda.id} esperarNota={!!nota} />}
        </div>
      </div>
    );
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-10 text-center">
      <CheckCircle2 className="size-16 text-success" />
      <h1 className="mt-4 text-2xl font-semibold">Venda concluída</h1>
      <p className="mt-2 text-3xl font-semibold">{dinheiro(venda.total)}</p>
      {venda.troco > 0 && <p className="mt-2 text-lg">Troco: {dinheiro(venda.troco)}</p>}
      <div className="mt-8 grid w-full gap-3">
        {venda.nota && 'chave' in venda.nota && (venda.nota.status === 'autorizada' || venda.nota.status === 'contingencia') && (
          <Button asChild className="h-12">
            <Link to="/nota/$chave" params={{ chave: venda.nota.chave }}>
              <Printer />
              Imprimir nota fiscal
              {venda.nota.status === 'contingencia' && ' (sem internet)'}
            </Link>
          </Button>
        )}
        {venda.nota && 'chave' in venda.nota && venda.nota.status !== 'autorizada' && venda.nota.status !== 'contingencia' && (
          <p className="text-sm text-destructive">
            Nota fiscal {nomeStatus[venda.nota.status].toLowerCase()}: {venda.nota.motivo}.{' '}
            <Link to="/notas" className="underline">
              Ver notas
            </Link>
          </p>
        )}
        {venda.id ? (
          <>
            <MandarCupom vendaId={venda.id} esperarNota={!!venda.nota && 'chave' in venda.nota} />
            <Button asChild variant="outline" className="h-12">
              <Link to="/comprovante/$id" params={{ id: venda.id }}>
                <Printer />
                Imprimir comprovante
              </Link>
            </Button>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Feita sem internet: o comprovante fica disponível em Vendas quando ela subir.</p>
        )}
        <Button className="h-12" onClick={() => onNova()}>
          Nova venda
        </Button>
      </div>
    </div>
  );
}
