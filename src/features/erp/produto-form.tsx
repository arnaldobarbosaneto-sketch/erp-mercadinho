import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Camera } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { operar, saveProduto } from './api';
import { lerValor, rodar } from './acoes';
import { buscarNomeNoCatalogo, carregarCatalogo, nomeDoItem, procurarNoCatalogo, type ItemCatalogo } from './catalogo';
import { margem, numero } from './format';
import { useLoja } from './loja';
import type { ItemEstoque, Produto } from './model';
import { Scanner } from './scanner';
import { Field, SearchField, Submit } from './shared';

export const texto = (n: number | null | undefined) => (n == null || n === 0 ? '' : String(n).replace('.', ','));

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
  const [unidade, setUnidade] = useState<'UN' | 'KG'>(item?.unidade === 'KG' ? 'KG' : 'UN');
  const [custo, setCusto] = useState(texto(item?.preco_custo));
  const [venda, setVenda] = useState(texto(item?.preco_venda));
  const [estoqueInicial, setEstoqueInicial] = useState('');
  const [minimo, setMinimo] = useState('');
  const [ativo, setAtivo] = useState(item?.ativo ?? true);
  const [atalho, setAtalho] = useState(item?.atalho ?? false);
  const [scanner, setScanner] = useState(false);
  const [busy, setBusy] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [sugerido, setSugerido] = useState(false);
  const [buscaCatalogo, setBuscaCatalogo] = useState('');
  const [catalogo, setCatalogo] = useState<ItemCatalogo[] | 'carregando' | 'erro' | null>(null);
  const achados = Array.isArray(catalogo) && buscaCatalogo.trim().length >= 3 ? procurarNoCatalogo(catalogo, buscaCatalogo) : [];

  function procurar(t: string) {
    setBuscaCatalogo(t);
    if (catalogo !== null && catalogo !== 'erro') return;
    setCatalogo('carregando');
    carregarCatalogo().then(setCatalogo, () => setCatalogo('erro'));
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
          <SearchField value={buscaCatalogo} onChange={procurar} placeholder="Procurar no catálogo (nome, marca ou código)" />
          {catalogo === 'carregando' && <p className="text-xs text-muted-foreground">Baixando o catálogo de produtos brasileiros…</p>}
          {catalogo === 'erro' && <p className="text-xs text-destructive">Não deu para baixar o catálogo agora. Cadastre na mão ou tente de novo.</p>}
          {achados.map((c) => (
            <button
              key={c.codigo}
              type="button"
              className="flex min-w-0 items-center justify-between gap-3 rounded-lg border p-3 text-left text-sm hover:bg-muted"
              onClick={() => {
                setCodigo(c.codigo);
                setNome(nomeDoItem(c));
                setSugerido(true);
                setBuscaCatalogo('');
              }}
            >
              <span className="min-w-0 truncate">{nomeDoItem(c)}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{c.codigo}</span>
            </button>
          ))}
          {Array.isArray(catalogo) && buscaCatalogo.trim().length >= 3 && achados.length === 0 && (
            <p className="text-xs text-muted-foreground">Nada no catálogo com esse nome.</p>
          )}
        </div>
      )}
      <Field label="Código de barras">
        <div className="flex gap-2">
          <Input inputMode="numeric" value={codigo} onChange={(e) => setCodigo(e.target.value)} onBlur={() => void sugerirNome(codigo)} placeholder="Opcional" />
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
