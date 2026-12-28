import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useAparencia } from './aparencia';
import { operar, saveProduto } from './api';
import { lerValor, rodar } from './acoes';
import { buscarNomeNoCatalogo, nomeDoItem } from './catalogo';
import { segmentos } from './segmentos';
import { SugestoesCatalogo } from './sugestoes-catalogo';
import { comPercentual, margem, numero } from './format';
import { useLoja } from './loja';
import { categoriasProduto, type ItemEstoque, type Produto } from './model';
import { produtosQuery } from './queries';
import { Scanner } from './scanner';
import { Field, SearchField, Submit } from './shared';
import { tabela } from './avancado';

export const texto = (n: number | null | undefined) => (n == null || n === 0 ? '' : String(n).replace('.', ','));

const centavosTexto = (n: number) => n.toFixed(2).replace('.', ',');

export function ProdutoForm({
  item,
  codigoInicial,
  semEstoqueInicial = false,
  onSalvo,
}: {
  item?: ItemEstoque;
  codigoInicial?: string;
  semEstoqueInicial?: boolean; // na entrada de mercadoria o estoque vem da própria nota

  onSalvo: (produto: Produto | null) => void;
}) {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const [codigo, setCodigo] = useState(item?.codigo_barras ?? codigoInicial ?? '');
  const [nome, setNome] = useState(item?.nome ?? '');
  const [categoria, setCategoria] = useState(item?.categoria ?? '');
  const [outraCategoria, setOutraCategoria] = useState(false);
  const produtos = useQuery(produtosQuery());
  const { segmento } = useAparencia().aparencia;
  const sugeridas: string[] = segmento && segmento !== 'mercadinho' ? segmentos[segmento].exemplos.map((e) => String(e[1])) : categoriasProduto;
  const categorias = [...new Set([...sugeridas, ...(produtos.data ?? []).map((p) => p.categoria ?? ''), categoria])].filter(Boolean).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const [unidade, setUnidade] = useState<'UN' | 'KG'>(item?.unidade === 'KG' ? 'KG' : 'UN');
  const [custo, setCusto] = useState(texto(item?.preco_custo));
  const [venda, setVenda] = useState(texto(item?.preco_venda));
  // compra e percentuais só ajudam na conta: o banco guarda o custo e o preço de venda
  const [compra, setCompra] = useState(custo);
  const [pctCusto, setPctCusto] = useState('');
  const [lucro, setLucro] = useState<string | null>(null); // null = mostra o lucro do preço digitado
  const [estoqueInicial, setEstoqueInicial] = useState('');
  const [minimo, setMinimo] = useState('');
  const [ativo, setAtivo] = useState(item?.ativo ?? true);
  const [atalho, setAtalho] = useState(item?.atalho ?? false);
  const [localizacao, setLocalizacao] = useState(item?.localizacao ?? '');
  const [grupo, setGrupo] = useState(item?.grupo ?? '');
  const [scanner, setScanner] = useState(false);
  const [busy, setBusy] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [sugerido, setSugerido] = useState(false);
  const [buscaCatalogo, setBuscaCatalogo] = useState('');
  // dados fiscais (NFC-e): só vão para o banco se forem mexidos
  const [fiscal, setFiscal] = useState({ ncm: '', cest: '', csosn: '102', origem: '0' });
  const [mexeuFiscal, setMexeuFiscal] = useState(false);
  useEffect(() => {
    if (!item) return;
    void tabela<{ ncm: string | null; cest: string | null; csosn: string; origem: number }>('produtos', (q) => q.eq('id', item.produto_id), 'ncm, cest, csosn, origem')
      .then(([p]) => p && setFiscal({ ncm: p.ncm ?? '', cest: p.cest ?? '', csosn: p.csosn ?? '102', origem: String(p.origem ?? 0) }))
      .catch(() => undefined); // banco ainda sem a 018
  }, [item?.produto_id]); // eslint-disable-line react-hooks/exhaustive-deps
  const mudarFiscal = (campo: keyof typeof fiscal, valor: string) => {
    setFiscal((f) => ({ ...f, [campo]: valor }));
    setMexeuFiscal(true);
  };

  const lucroAtual = (numero(venda || '0') / numero(custo || '0') - 1) * 100;
  // só quem digitou o % de lucro tem o preço refeito quando o custo muda
  function aplicarLucro(custoTxt: string, pct: string | null) {
    const v = comPercentual(numero(custoTxt || '0'), numero(pct || '0'));
    if (pct?.trim() && v > 0) setVenda(centavosTexto(v));
  }
  function mudarCompra(valor: string, pct: string) {
    setCompra(valor);
    setPctCusto(pct);
    const c = comPercentual(numero(valor || '0'), numero(pct || '0'));
    if (!Number.isFinite(c)) return;
    setCusto(centavosTexto(c));
    aplicarLucro(centavosTexto(c), lucro);
  }
  function mudarCusto(valor: string) {
    setCusto(valor);
    setCompra(valor);
    setPctCusto('');
    aplicarLucro(valor, lucro);
  }

  const m = margem(numero(custo || '0'), numero(venda || '0'));

  // produto novo com código e sem nome: procura o nome no catálogo aberto
  async function sugerirNome(c: string) {
    if (item || nome.trim() || c.replace(/\D/g, '').length < 8) return;
    setBuscando(true);
    const n = await buscarNomeNoCatalogo(c);
    setBuscando(false);
    if (n) {
      setNome((atual) => (atual.trim() ? atual : n));
      setSugerido(true);
    }
  }
  useEffect(() => {
    if (codigoInicial) void sugerirNome(codigoInicial);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir o cadastro
  }, []);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const precoCusto = lerValor(custo || '0', 'Preço de custo');
    const precoVenda = lerValor(venda, 'Preço de venda');
    const inicial = item ? 0 : lerValor(estoqueInicial || '0', 'Estoque inicial');
    const min = item ? 0 : lerValor(minimo || '0', 'Estoque mínimo');
    if (precoCusto === null || precoVenda === null || inicial === null || min === null) return;
    const ncm = fiscal.ncm.replace(/\D/g, '');
    const cest = fiscal.cest.replace(/\D/g, '');
    if (mexeuFiscal && ncm && ncm.length !== 8) return void toast.error('O NCM tem 8 números');
    if (mexeuFiscal && cest && cest.length !== 7) return void toast.error('O CEST tem 7 números');
    setBusy(true);
    const r = await rodar(() =>
      saveProduto({
        data: {
          id: item?.produto_id,
          codigo_barras: codigo.trim() || null,
          nome: nome.trim(),
          categoria: categoria.trim() || null,
          unidade,
          preco_custo: precoCusto,
          preco_venda: precoVenda,
          ativo,
          atalho,
          localizacao: localizacao.trim() || null,
          grupo: grupo.trim() || null,
          ...(mexeuFiscal && {
            ncm: ncm || null,
            cest: cest || null,
            csosn: fiscal.csosn,
            cfop: fiscal.csosn === '500' ? '5405' : '5102', // substituição tributária usa 5405
            origem: Number(fiscal.origem),
          }),
        },
      }),
    );
    if (r.ok && r.data && !item) {
      // produto novo: lança o estoque inicial e o mínimo nesta loja
      const id = r.data.id;
      if (inicial > 0) await rodar(() => operar({ data: { action: 'ajustar', lojaId: loja.id, produtoId: id, contada: inicial, motivo: 'Estoque inicial' } }));
      if (min > 0) await rodar(() => operar({ data: { action: 'minimo', lojaId: loja.id, produtoId: id, minimo: min } }));
    }
    setBusy(false);
    if (r.ok) {
      await qc.invalidateQueries({ queryKey: ['erp'] });
      onSalvo(r.data);
    }
  }

  return (
    <form className="grid gap-4" onSubmit={salvar}>
      {!item && (
        <div className="grid min-w-0 gap-2">
          <SearchField value={buscaCatalogo} onChange={setBuscaCatalogo} placeholder="Procurar no catálogo (nome, marca ou código)" />
          <SugestoesCatalogo
            termo={buscaCatalogo}
            acao="Usar"
            onEscolher={(c) => {
              setCodigo(c.codigo);
              setNome(nomeDoItem(c));
              setSugerido(true);
              setBuscaCatalogo('');
            }}
          />
        </div>
      )}
      <Field label="Código de barras">
        <div className="flex gap-2">
          <Input inputMode="numeric" value={codigo} onChange={(e) => setCodigo(e.target.value)} onBlur={() => void sugerirNome(codigo)}
            onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} // o leitor manda Enter: não pode salvar sozinho
            placeholder="Opcional"
          />
          <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" aria-label="Ler código pela câmera" onClick={() => setScanner(true)}>
            <Camera />
          </Button>
        </div>
      </Field>
      <Field label="Nome *">
        <Input required value={nome} onChange={(e) => setNome(e.target.value)} placeholder={buscando ? 'Buscando no catálogo…' : ''} />
        {sugerido && <span className="text-xs font-normal text-muted-foreground">Nome sugerido pelo catálogo (dados do Open Food Facts, licença ODbL). Confira antes de salvar.</span>}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Categoria (grupo)">
          {outraCategoria ? (
            <Input autoFocus value={categoria} onChange={(e) => setCategoria(e.target.value)} placeholder="Nome da categoria" />
          ) : (
            <select
              value={categoria}
              onChange={(e) => {
                const outra = e.target.value === '+';
                setOutraCategoria(outra);
                setCategoria(outra ? '' : e.target.value);
              }}
            >
              <option value="">Sem categoria</option>
              {categorias.map((c) => (
                <option key={c}>{c}</option>
              ))}
              <option value="+">Outra (digitar)…</option>
            </select>
          )}
        </Field>
        <Field label="Unidade">
          <select value={unidade} onChange={(e) => setUnidade(e.target.value === 'KG' ? 'KG' : 'UN')}>
            <option value="UN">Por unidade</option>
            <option value="KG">Por quilo</option>
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Onde fica na loja">
          <Input value={localizacao} onChange={(e) => setLocalizacao(e.target.value)} placeholder="Ex.: corredor 2" />
        </Field>
        <Field label="Variações (sabor, tamanho)">
          <Input value={grupo} onChange={(e) => setGrupo(e.target.value)} placeholder="Ex.: Refrigerante 2L" />
        </Field>
      </div>
      <div className="grid grid-cols-3 items-end gap-3">
        <Field label="Valor de compra">
          <Input inputMode="decimal" value={compra} onChange={(e) => mudarCompra(e.target.value, pctCusto)} placeholder="0,00" />
        </Field>
        <Field label="% de custo">
          <Input inputMode="decimal" value={pctCusto} onChange={(e) => mudarCompra(compra, e.target.value)} placeholder="Frete, imposto" />
        </Field>
        <Field label="Preço de custo">
          <Input inputMode="decimal" value={custo} onChange={(e) => mudarCusto(e.target.value)} placeholder="0,00" />
        </Field>
      </div>
      <div className="grid grid-cols-3 items-end gap-3">
        <Field label="% de lucro">
          <Input
            inputMode="decimal"
            value={lucro ?? (Number.isFinite(lucroAtual) && venda ? lucroAtual.toFixed(1).replace('.', ',') : '')}
            onChange={(e) => {
              setLucro(e.target.value);
              aplicarLucro(custo, e.target.value);
            }}
            placeholder="0"
          />
        </Field>
        <div className="col-span-2">
          <Field label="Preço de venda *">
            <Input
              required
              inputMode="decimal"
              value={venda}
              onChange={(e) => {
                setVenda(e.target.value);
                setLucro(null);
              }}
              placeholder="0,00"
            />
          </Field>
        </div>
      </div>
      <p className="-mt-2 text-sm text-muted-foreground">
        Margem sobre a venda: <strong className={m < 0 ? 'text-destructive' : 'text-foreground'}>{Number.isFinite(m) ? m.toFixed(1).replace('.', ',') : '0'}%</strong>
        {item && ' · o custo é atualizado pela média nas entradas de mercadoria'}
      </p>
      {!item && !semEstoqueInicial && (
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Estoque inicial (${unidade === 'KG' ? 'kg' : 'un'})`}>
            <Input inputMode="decimal" value={estoqueInicial} onChange={(e) => setEstoqueInicial(e.target.value)} placeholder="0" />
          </Field>
          <Field label="Estoque mínimo">
            <Input inputMode="decimal" value={minimo} onChange={(e) => setMinimo(e.target.value)} placeholder="0" />
          </Field>
        </div>
      )}
      <details className="rounded-lg border p-3" open>
        <summary className="cursor-pointer text-sm font-medium">Dados fiscais (nota fiscal)</summary>
        <div className="mt-3 grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="NCM (8 números)">
              <Input inputMode="numeric" value={fiscal.ncm} onChange={(e) => mudarFiscal('ncm', e.target.value)} placeholder="Está na nota do fornecedor" />
            </Field>
            <Field label="CEST (se tiver)">
              <Input inputMode="numeric" value={fiscal.cest} onChange={(e) => mudarFiscal('cest', e.target.value)} />
            </Field>
          </div>
          <Field label="Alíquota (ICMS)">
            <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={fiscal.csosn} onChange={(e) => mudarFiscal('csosn', e.target.value)}>
              <option value="102">102 · Tributado pelo Simples (7%, 12%, 17%, 25%)</option>
              <option value="500">500 · Substituição tributária, FF (bebida, cigarro...)</option>
              <option value="103">103 · Isento pela faixa do Simples</option>
              <option value="300">300 · Imune</option>
              <option value="400">400 · Não tributado</option>
            </select>
          </Field>
          <Field label="Origem">
            <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={fiscal.origem} onChange={(e) => mudarFiscal('origem', e.target.value)}>
              <option value="0">0 · Nacional</option>
              <option value="1">1 · Importado direto</option>
              <option value="2">2 · Importado comprado no Brasil</option>
            </select>
          </Field>
          <p className="text-xs text-muted-foreground">No Simples a nota não leva a porcentagem: o imposto é pago no DAS. Na dúvida, copie o NCM e o CEST da nota do fornecedor e confirme a alíquota com o contador.</p>
        </div>
      </details>
      <label className="flex items-center justify-between gap-3 text-sm font-medium">
        Tecla rápida no PDV (para pão, gelo, sacola)
        <Switch checked={atalho} onCheckedChange={setAtalho} />
      </label>
      {item && (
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
          void sugerirNome(c);
        }}
      />
    </form>
  );
}
