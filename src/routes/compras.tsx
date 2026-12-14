import { createRoute, Link, useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ArrowLeft, Camera, FileCode, LoaderCircle, Plus, Trash2, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { embalagensQuery, entradaQuery, entradasQuery, fornecedoresQuery, produtosQuery } from '@/features/erp/queries';
import { lerNFe, type ItemNota } from '@/features/erp/nfe';
import { supabase } from '@/lib/supabase';
import { operar, type ItemEntrada, type PagamentoCompra } from '@/features/erp/api';
import { dataBR, dinheiro, hoje, numero, quantidade } from '@/features/erp/format';
import { formasConta, type FormaConta, type Produto } from '@/features/erp/model';
import { lerValor, rodar } from '@/features/erp/acoes';
import { useLoja } from '@/features/erp/loja';
import { Scanner } from '@/features/erp/scanner';
import { FornecedorForm } from '@/features/erp/fornecedor-form';
import { ProdutoForm, texto } from '@/features/erp/produto-form';
import { Back, Empty, Field, Loading, Modal, PageHeading, SearchField } from '@/features/erp/shared';
import { appRoute } from './root';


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
  const embalagens = useQuery(embalagensQuery());
  const [faltando, setFaltando] = useState<ItemNota[]>([]); // itens do XML sem produto cadastrado
  const [totalNota, setTotalNota] = useState<number | null>(null);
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

  function adicionar(p: Produto, qtd = 0, custo = p.preco_custo) {
    setBusca('');
    setLinhas((ls) => [...ls, { produto: p, qtd: texto(qtd), custo: texto(custo), validade: '' }]);
  }
  // código do produto ou de uma caixa/fardo dele (entra a quantidade de dentro)
  function achar(codigo: string): { produto: Produto; fator: number } | null {
    const p = ativos.find((x) => x.codigo_barras === codigo);
    if (p) return { produto: p, fator: 1 };
    const e = embalagens.data?.find((x) => x.codigo_barras === codigo);
    const dono = e && ativos.find((x) => x.id === e.produto_id);
    return e && dono ? { produto: dono, fator: Number(e.fator) } : null;
  }
  function porCodigo(codigo: string) {
    const a = achar(codigo.trim());
    if (a) return adicionar(a.produto, a.fator === 1 ? 0 : a.fator);
    setNovoProduto(codigo.trim()); // código novo: cadastra sem sair da nota
  }
  async function importarXml(arquivo: File) {
    let n;
    try {
      n = lerNFe(await arquivo.text());
    } catch (e) {
      return void toast.error(e instanceof Error ? e.message : 'Não deu para ler o XML');
    }
    setNota(n.numero);
    if (n.data && n.data <= hoje()) setData(n.data);
    setTotalNota(n.total || null);
    const doc = n.cnpj.replace(/\D/g, '');
    const f = (fornecedores.data ?? []).find((x) => doc && (x.documento ?? '').replace(/\D/g, '') === doc);
    if (f) setFornecedorId(f.id);
    else toast.info(`Fornecedor ${n.fornecedor} (${n.cnpj}) não está cadastrado. Cadastre no + ao lado do fornecedor.`);
    const sem: ItemNota[] = [];
    const novas: Linha[] = [];
    const fiscais: Promise<unknown>[] = [];
    for (const it of n.itens) {
      const a = achar(it.codigo);
      // NCM/CEST da nota do fornecedor completam o cadastro (para a nota fiscal de venda)
      if (a && it.ncm && !a.produto.ncm)
        fiscais.push(Promise.resolve(supabase.from('produtos').update({ ncm: it.ncm, ...(it.cest && !a.produto.cest ? { cest: it.cest } : {}) }).eq('id', a.produto.id)));
      if (!a) sem.push(it);
      else
        novas.push({
          produto: a.produto,
          qtd: texto(Math.round(it.quantidade * a.fator * 1000) / 1000),
          custo: texto(Math.round((it.custo / a.fator) * 100) / 100),
          validade: '',
        });
    }
    setLinhas((ls) => [...ls, ...novas]);
    setFaltando(sem);
    toast.success(`${novas.length} de ${n.itens.length} itens da nota encontrados`);
    if (fiscais.length) {
      const ok = (await Promise.all(fiscais)).filter((r) => !(r as { error: unknown }).error).length;
      if (ok) {
        toast.info(`NCM preenchido em ${ok} produto(s) pela nota do fornecedor`);
        void qc.invalidateQueries({ queryKey: ['erp', 'produtos'] });
      }
    }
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

      <label className="mt-4 inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-primary">
        <FileCode className="size-4" />
        Importar o XML da nota do fornecedor
        <input
          type="file"
          accept=".xml,text/xml,application/xml"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void importarXml(f);
          }}
        />
      </label>
      {faltando.length > 0 && (
        <div className="mt-3 rounded-lg border border-amber-500/50 bg-amber-500/5 p-3 text-sm">
          <p className="mb-2 font-medium">Itens da nota sem produto cadastrado (cadastre ou ligue o código de caixa em Produtos → Caixa / fardo):</p>
          {faltando.map((it) => (
            <div key={it.codigo + it.descricao} className="flex items-center justify-between gap-2 border-t py-2">
              <span className="min-w-0 flex-1">
                {it.descricao}
                <span className="block text-xs text-muted-foreground">
                  {it.codigo} · {quantidade(it.quantidade)} {it.unidade} · {dinheiro(it.custo)} cada
                </span>
              </span>
              <Button type="button" size="sm" variant="outline" onClick={() => setNovoProduto(it.codigo)}>
                Cadastrar
              </Button>
            </div>
          ))}
        </div>
      )}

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
          {totalNota !== null && Math.abs(totalNota - total) >= 0.01 && (
            <p className="text-xs text-amber-600">Total da nota: {dinheiro(totalNota)} (diferença de frete, impostos ou desconto)</p>
          )}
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
              const it = faltando.find((x) => x.codigo === novoProduto);
              setNovoProduto(null);
              if (!p) return;
              if (!it) return adicionar(p);
              setFaltando((fs) => fs.filter((x) => x !== it));
              adicionar(p, it.quantidade, it.custo);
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
