import { createRoute, Link, useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ArrowLeft, Camera, LoaderCircle, Plus, Trash2, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { entradaQuery, entradasQuery, fornecedoresQuery, produtosQuery } from '@/features/erp/queries';
import { operar, type ItemEntrada, type PagamentoCompra } from '@/features/erp/api';
import { dinheiro, hoje, numero, quantidade } from '@/features/erp/format';
import { formasConta, type FormaConta, type Produto } from '@/features/erp/model';
import { lerValor, rodar } from '@/features/erp/acoes';
import { useLoja } from '@/features/erp/loja';
import { Scanner } from '@/features/erp/scanner';
import { FornecedorForm } from '@/features/erp/fornecedor-form';
import { ProdutoForm, texto } from '@/features/erp/produto-form';
import { Back, Empty, Field, Loading, Modal, PageHeading, SearchField } from '@/features/erp/shared';
import { appRoute } from './root';

const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export const comprasRoute = createRoute({ getParentRoute: () => appRoute, path: 'compras', component: Compras });

function Compras() {
  const { loja } = useLoja();
  const { data, isPending, error } = useQuery(entradasQuery(loja.id));
  return (
    <>
      <PageHeading title="Compras" description={`Entradas de mercadoria em ${loja.nome}.`}>
        <Button asChild className="h-12">
          <Link to="/compras/nova">
            <Plus />
            Nova entrada
          </Link>
        </Button>
      </PageHeading>
      {isPending ? (
        <Loading />
      ) : error ? (
        <Empty title="Não foi possível carregar" description={error.message} />
      ) : data.length === 0 ? (
        <Empty title="Nenhuma entrada ainda" description="Lance aqui a mercadoria que chegou: o estoque e o custo médio são atualizados." />
      ) : (
        data.map((e) => (
          <Link key={e.id} to="/compras/$id" params={{ id: e.id }} className="list-row">
            <span className="product-avatar">
              <Truck className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{e.fornecedores?.nome ?? 'Sem fornecedor'}</span>
              <span className="block text-xs text-muted-foreground">
                {dataBR(e.data)}
                {e.numero_nota && ` · nota ${e.numero_nota}`}
              </span>
            </span>
            <span className="font-medium">{dinheiro(e.total)}</span>
          </Link>
        ))
      )}
    </>
  );
}

export const compraRoute = createRoute({ getParentRoute: () => appRoute, path: 'compras/$id', component: Compra });

function Compra() {
  const { id } = compraRoute.useParams();
  const { data, isPending, error } = useQuery(entradaQuery(id));
  if (isPending) return <Loading />;
  if (error) return <Empty title="Entrada não encontrada" description={error.message} />;
  const { entrada, itens } = data;
  return (
    <>
      <Back>
        <Button asChild variant="ghost" className="-ml-3">
          <Link to="/compras">
            <ArrowLeft />
            Compras
          </Link>
        </Button>
      </Back>
      <PageHeading
        title={entrada.fornecedores?.nome ?? 'Entrada sem fornecedor'}
        description={`${dataBR(entrada.data)}${entrada.numero_nota ? ` · nota ${entrada.numero_nota}` : ''} · ${entrada.lojas?.nome ?? ''}`}
      />
      <div className="metric-card mb-4">
        <p className="text-sm text-muted-foreground">Total da nota</p>
        <p className="metric-value">{dinheiro(entrada.total)}</p>
      </div>
      {entrada.observacao && <p className="mb-4 text-sm text-muted-foreground">{entrada.observacao}</p>}
      {itens.map((i) => (
        <div key={i.id} className="list-row">
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{i.produtos?.nome}</span>
            <span className="block text-xs text-muted-foreground">
              {quantidade(i.quantidade)} {i.produtos?.unidade === 'KG' ? 'kg' : 'un'} × {dinheiro(i.custo_unitario)}
              {i.validade && ` · validade ${dataBR(i.validade)}`}
            </span>
          </span>
          <span className="font-medium">{dinheiro(i.total)}</span>
        </div>
      ))}
    </>
  );
}

export const compraNovaRoute = createRoute({ getParentRoute: () => appRoute, path: 'compras/nova', component: CompraNova });

type Linha = { produto: Produto; qtd: string; custo: string; validade: string };

function CompraNova() {
  const { loja } = useLoja();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const produtos = useQuery(produtosQuery());
  const fornecedores = useQuery(fornecedoresQuery());
  const [fornecedorId, setFornecedorId] = useState('');
  const [nota, setNota] = useState('');
  const [data, setData] = useState(hoje());
  const [obs, setObs] = useState('');
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [busca, setBusca] = useState('');
  const [scanner, setScanner] = useState(false);
  const [novoProduto, setNovoProduto] = useState<string | null>(null); // código do produto a cadastrar
  const [novoFornecedor, setNovoFornecedor] = useState(false);
  const [busy, setBusy] = useState(false);
  // pagamento da nota: vira conta a pagar no financeiro
  const [modoPag, setModoPag] = useState<'aprazo' | 'avista' | 'nenhum'>('aprazo');
  const [formaPag, setFormaPag] = useState<FormaConta>('pix');
  const [parcelas, setParcelas] = useState('1');
  const [primeiroVenc, setPrimeiroVenc] = useState(() => {
    const d = new Date(`${hoje()}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [intervalo, setIntervalo] = useState('');

  const ativos = useMemo(() => (produtos.data ?? []).filter((p) => p.ativo), [produtos.data]);
  const termo = busca.trim().toLowerCase();
  const resultados = termo ? ativos.filter((p) => p.nome.toLowerCase().includes(termo) || (p.codigo_barras ?? '').includes(termo)).slice(0, 15) : [];
  const total = linhas.reduce((s, l) => s + Math.round(numero(l.qtd || '0') * numero(l.custo || '0') * 100), 0) / 100;

  function adicionar(p: Produto) {
    setBusca('');
    setLinhas((ls) => [...ls, { produto: p, qtd: '', custo: texto(p.preco_custo), validade: '' }]);
  }
  function porCodigo(codigo: string) {
    const p = ativos.find((x) => x.codigo_barras === codigo.trim());
    if (p) return adicionar(p);
    setNovoProduto(codigo.trim()); // código novo: cadastra sem sair da nota
  }
  const mudar = (i: number, campo: 'qtd' | 'custo' | 'validade', v: string) =>
    setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, [campo]: v } : l)));

  async function registrar() {
    if (busy) return;
    if (linhas.length === 0) return void toast.error('Adicione os produtos da nota');
    const itens: ItemEntrada[] = [];
    for (const l of linhas) {
      const q = lerValor(l.qtd, `Quantidade de ${l.produto.nome}`);
      const c = lerValor(l.custo || '0', `Custo de ${l.produto.nome}`);
      if (q === null || c === null) return;
      itens.push({ produto_id: l.produto.id, quantidade: q, custo_unitario: c, validade: l.validade || null });
    }
    const n = Number(parcelas);
    const dias = intervalo.trim() ? Number(intervalo) : null;
    if (modoPag === 'aprazo' && (!Number.isInteger(n) || n < 1)) return void toast.error('Número de parcelas inválido');
    if (modoPag === 'aprazo' && dias !== null && (!Number.isInteger(dias) || dias < 1)) return void toast.error('Intervalo inválido');
    const pagamento: PagamentoCompra =
      modoPag === 'avista' ? { pago: true, forma: formaPag } : modoPag === 'aprazo' ? { parcelas: n, primeiro_vencimento: primeiroVenc, intervalo_dias: dias } : null;
    setBusy(true);
    const r = await rodar(() =>
      operar({
        data: { action: 'entrada', lojaId: loja.id, itens, fornecedorId: fornecedorId || null, numeroNota: nota.trim(), data, observacao: obs.trim(), pagamento },
      }),
    );
    setBusy(false);
    if (!r.ok) return;
    toast.success('Entrada registrada: estoque e custo atualizados');
    await qc.invalidateQueries({ queryKey: ['erp'] });
    await navigate({ to: '/compras/$id', params: { id: String(r.data) } });
  }

  if (produtos.isPending || fornecedores.isPending) return <Loading />;

  return (
    <>
      <Back>
        <Button asChild variant="ghost" className="-ml-3">
          <Link to="/compras">
            <ArrowLeft />
            Compras
          </Link>
        </Button>
      </Back>
      <PageHeading title="Nova entrada" description={`Mercadoria que chegou em ${loja.nome}.`} />

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Fornecedor">
          <div className="flex gap-2">
            <select value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)}>
              <option value="">Sem fornecedor</option>
              {(fornecedores.data ?? [])
                .filter((f) => f.ativo)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nome}
                  </option>
                ))}
            </select>
            <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" aria-label="Novo fornecedor" onClick={() => setNovoFornecedor(true)}>
              <Plus />
            </Button>
          </div>
        </Field>
        <Field label="Nº da nota">
          <Input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Opcional" />
        </Field>
        <Field label="Data">
          <Input type="date" value={data} max={hoje()} onChange={(e) => setData(e.target.value)} />
        </Field>
      </div>

      <form
        className="mt-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (!termo) return;
          const exato = ativos.find((p) => p.codigo_barras === busca.trim());
          if (exato) adicionar(exato);
          else if (resultados.length === 1) adicionar(resultados[0]);
          else if (/^\d{8,14}$/.test(busca.trim())) porCodigo(busca);
        }}
      >
        <SearchField value={busca} onChange={setBusca} placeholder="Produto ou código de barras">
          <Button type="button" variant="outline" size="icon" className="size-12 shrink-0" aria-label="Ler código pela câmera" onClick={() => setScanner(true)}>
            <Camera />
          </Button>
        </SearchField>
      </form>
      {termo && (
        <div className="mt-2 rounded-lg border bg-card">
          {resultados.map((p) => (
            <button key={p.id} type="button" className="flex w-full items-center gap-3 border-b px-4 py-3 text-left last:border-0 hover:bg-muted" onClick={() => adicionar(p)}>
              <span className="min-w-0 flex-1 truncate">{p.nome}</span>
              <span className="text-sm text-muted-foreground">custo {dinheiro(p.preco_custo)}</span>
            </button>
          ))}
          <button type="button" className="flex w-full items-center gap-2 px-4 py-3 text-left text-primary hover:bg-muted" onClick={() => setNovoProduto(/^\d+$/.test(busca.trim()) ? busca.trim() : '')}>
            <Plus className="size-4" />
            Cadastrar produto novo
          </button>
        </div>
      )}

      <section className="mt-4">
        {linhas.length === 0 ? (
          <Empty title="Nenhum produto na nota" description="Busque, bipe ou leia o código de cada produto que chegou." />
        ) : (
          linhas.map((l, i) => (
            <div key={`${l.produto.id}-${i}`} className="list-row flex-wrap gap-y-2">
              <span className="min-w-0 basis-full font-medium sm:flex-1 sm:basis-0">{l.produto.nome}</span>
              <label className="grid w-24 gap-1 text-xs text-muted-foreground">
                Qtd ({l.produto.unidade === 'KG' ? 'kg' : 'un'})
                <Input className="h-11" inputMode="decimal" value={l.qtd} onChange={(e) => mudar(i, 'qtd', e.target.value)} />
              </label>
              <label className="grid w-28 gap-1 text-xs text-muted-foreground">
                Custo unit.
                <Input className="h-11" inputMode="decimal" value={l.custo} onChange={(e) => mudar(i, 'custo', e.target.value)} />
              </label>
              <label className="grid w-40 gap-1 text-xs text-muted-foreground">
                Validade
                <Input className="h-11" type="date" value={l.validade} onChange={(e) => mudar(i, 'validade', e.target.value)} />
              </label>
              <Button variant="ghost" size="icon" className="ml-auto size-11 self-end" aria-label="Remover" onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))}>
                <Trash2 />
              </Button>
            </div>
          ))
        )}
      </section>

      <section className="section-band grid gap-4">
        <h2 className="section-title">Pagamento da nota</h2>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['aprazo', 'A prazo (boleto)'],
              ['avista', 'À vista (já paguei)'],
              ['nenhum', 'Não lançar no financeiro'],
            ] as const
          ).map(([id, label]) => (
            <Button key={id} type="button" size="sm" variant={modoPag === id ? 'default' : 'outline'} onClick={() => setModoPag(id)}>
              {label}
            </Button>
          ))}
        </div>
        {modoPag === 'avista' && (
          <Field label="Forma">
            <select value={formaPag} onChange={(e) => setFormaPag(e.target.value as FormaConta)}>
              {formasConta.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        {modoPag === 'aprazo' && (
          <div className="grid grid-cols-3 gap-3">
            <Field label="Parcelas">
              <Input inputMode="numeric" value={parcelas} onChange={(e) => setParcelas(e.target.value)} />
            </Field>
            <Field label="1º vencimento">
              <Input type="date" value={primeiroVenc} onChange={(e) => setPrimeiroVenc(e.target.value)} />
            </Field>
            <Field label="A cada (dias)">
              <Input inputMode="numeric" value={intervalo} onChange={(e) => setIntervalo(e.target.value)} placeholder="mês" />
            </Field>
          </div>
        )}
      </section>

      <Field label="Observação">
        <Input value={obs} onChange={(e) => setObs(e.target.value)} />
      </Field>

      <div className="cart-total">
        <div>
          <p className="text-sm text-muted-foreground">Total da nota</p>
          <p className="text-3xl font-semibold">{dinheiro(total)}</p>
        </div>
        <Button className="h-14 px-6 text-base" disabled={busy || linhas.length === 0} onClick={registrar}>
          {busy && <LoaderCircle className="animate-spin" />}
          Registrar entrada
        </Button>
      </div>

      <Scanner
        open={scanner}
        onClose={() => setScanner(false)}
        onRead={(c) => {
          setScanner(false);
          porCodigo(c);
        }}
      />
      <Modal open={novoProduto !== null} onClose={() => setNovoProduto(null)} title="Cadastrar produto">
        {novoProduto !== null && (
          <ProdutoForm
            key={novoProduto}
            codigoInicial={novoProduto || undefined}
            semEstoqueInicial
            onSalvo={(p) => {
              setNovoProduto(null);
              if (p) adicionar(p);
            }}
          />
        )}
      </Modal>
      <Modal open={novoFornecedor} onClose={() => setNovoFornecedor(false)} title="Novo fornecedor">
        <FornecedorForm
          onSalvo={(id) => {
            setNovoFornecedor(false);
            setFornecedorId(id);
          }}
        />
      </Modal>
    </>
  );
}
