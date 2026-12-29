import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Menu, Minus, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAparencia } from './aparencia';
import { dinheiro, quantidade } from './format';
import { useLoja } from './loja';
import { PRODUTO, SIMBOLO } from './marca';
import type { CartItem, ItemEstoque, Produto, Promocao } from './model';
import { descricaoPromocao, precoItem } from './promocao';
import { estoqueQuery } from './queries';
import { Empty, SearchField } from './shared';

export type Comando = { tecla: string; label: string; fazer: () => void; desligado?: boolean };

const largo = typeof matchMedia === 'undefined' ? null : matchMedia('(min-width:1024px)');
/** Tela de computador: a venda ocupa a janela inteira; no celular e no tablet fica a lista. */
export const useTelaLarga = () =>
  useSyncExternalStore(
    (avisar) => {
      largo?.addEventListener('change', avisar);
      return () => largo?.removeEventListener('change', avisar);
    },
    () => !!largo?.matches,
  );

const un = (p: Pick<Produto, 'unidade'>) => (p.unidade === 'KG' ? 'kg' : 'un');
const manterCursor = (e: React.MouseEvent) => e.preventDefault(); // o clique não tira o cursor da busca

export function Balcao({
  itens,
  atual,
  total,
  promocoes,
  comandos,
  aviso,
  rapidos,
  onRapido,
  onSelecionar,
  onQtd,
  onPeso,
  onRemover,
  children,
}: {
  itens: CartItem[];
  atual: number; // linha marcada, ou -1
  total: number;
  promocoes: Promocao[];
  comandos: Comando[];
  aviso?: ReactNode;
  rapidos: Produto[];
  onRapido: (p: Produto) => void;
  onSelecionar: (id: string) => void;
  onQtd: (i: number, delta: number) => void;
  onPeso: (i: number) => void;
  onRemover: (i: number) => void;
  children: ReactNode; // busca
}) {
  const { loja } = useLoja();
  const { aparencia } = useAparencia();
  const item = itens[atual];
  const linha = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    linha.current?.scrollIntoView({ block: 'nearest' }); // com chaves: o Chrome novo devolve uma Promise, e o React a chamaria como limpeza
  }, [item?.produto.id, item?.quantidade]);

  return (
    <div className="pdv">
      <header className="pdv-topo">
        <Link to="/inicio" className="pdv-menu">
          <Menu className="size-5" />
          Menu
        </Link>
        <h1>{itens.length ? 'Venda em andamento' : 'Caixa livre'}</h1>
        <span className="truncate text-right text-sm">{loja.nome}</span>
      </header>
      {aviso}
      <div className="pdv-meio">
        <dl className="pdv-visores">
          <Visor nome="Valor unitário" valor={dinheiro(item?.produto.preco_venda ?? 0)} />
          <Visor nome="Quantidade" valor={item ? `${quantidade(item.quantidade)} ${un(item.produto)}` : '0'} />
          <Visor nome="Total do item" valor={dinheiro(item ? precoItem(item.produto, item.quantidade, promocoes).total : 0)} />
          <Visor nome="Total da venda" valor={dinheiro(total)} grande />
        </dl>
        <div className="pdv-itens" onMouseDown={manterCursor}>
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th>Código</th>
                <th>Produto</th>
                <th className="text-right">Quant.</th>
                <th className="text-right">Valor</th>
                <th className="text-right">Total</th>
                <th>
                  <span className="sr-only">Tirar</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {itens.map((x, i) => {
                const preco = precoItem(x.produto, x.quantidade, promocoes);
                return (
                  <tr key={x.produto.id} ref={i === atual ? linha : undefined} aria-selected={i === atual} onClick={() => onSelecionar(x.produto.id)}>
                    <td>{i + 1}</td>
                    <td>{x.produto.codigo_barras ?? '—'}</td>
                    <td className="pdv-nome">
                      {x.produto.nome}
                      {preco.promocao && <span className="block text-xs font-medium text-success">{descricaoPromocao(preco.promocao, x.produto.unidade)}</span>}
                    </td>
                    <td>
                      {x.produto.unidade === 'KG' ? (
                        <Button variant="ghost" className="ml-auto flex h-8 px-2" onClick={() => onPeso(i)}>
                          {quantidade(x.quantidade)} kg
                        </Button>
                      ) : (
                        <span className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="icon" className="size-8" aria-label="Diminuir" onClick={() => onQtd(i, -1)}>
                            <Minus />
                          </Button>
                          {x.quantidade}
                          <Button variant="ghost" size="icon" className="size-8" aria-label="Aumentar" onClick={() => onQtd(i, 1)}>
                            <Plus />
                          </Button>
                        </span>
                      )}
                    </td>
                    <td className="text-right">{dinheiro(x.produto.preco_venda)}</td>
                    <td className="text-right font-semibold">{dinheiro(preco.total)}</td>
                    <td>
                      <Button variant="ghost" size="icon" className="size-8" aria-label="Remover" onClick={() => onRemover(i)}>
                        <Trash2 />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div className="pdv-baixo">
        <div className="grid min-w-0 content-end gap-2">
          <p className="pdv-produto">{item?.produto.nome ?? ' '}</p>
          {rapidos.length > 0 && (
            <div className="flex gap-2 overflow-x-auto" onMouseDown={manterCursor}>
              {rapidos.map((p) => (
                <Button key={p.id} variant="outline" className="h-9 shrink-0 text-foreground" onClick={() => onRapido(p)}>
                  {p.nome}
                </Button>
              ))}
            </div>
          )}
          <div className="pdv-busca">{children}</div>
          <p className="text-sm">
            Código ou nome do produto. Para vários: <b>2*código</b> ou <b>2*nome</b>
          </p>
        </div>
        <div className="pdv-logo">
          <img src={aparencia.logo || SIMBOLO} alt="" />
          {!aparencia.logo && <strong>{PRODUTO}</strong>}
        </div>
      </div>
      <nav className="pdv-comandos" aria-label="Comandos rápidos" onMouseDown={manterCursor}>
        {comandos.map((c) => (
          <button key={c.tecla} type="button" disabled={c.desligado} onClick={c.fazer}>
            <kbd>{c.tecla}</kbd> {c.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

export function Visor({ nome, valor, grande }: { nome: string; valor: string; grande?: boolean }) {
  return (
    <div className={grande ? 'pdv-visor pdv-visor-total' : 'pdv-visor'}>
      <dd>{valor}</dd>
      <dt>{nome}</dt>
    </div>
  );
}

/** F3: ver preço e estoque sem mexer na venda; tocar no produto põe na venda. */
export function ConsultaProduto({
  produtos,
  onEscolher,
  onAlterar,
}: {
  produtos: Produto[];
  onEscolher: (p: Produto) => void;
  onAlterar?: (item: ItemEstoque) => void; // só o dono
}) {
  const { loja } = useLoja();
  const estoque = useQuery(estoqueQuery(loja.id));
  const [busca, setBusca] = useState('');
  const termo = busca.trim().toLowerCase();
  const lista = termo ? produtos.filter((p) => p.nome.toLowerCase().includes(termo) || (p.codigo_barras ?? '').includes(termo)).slice(0, 30) : [];
  return (
    <div className="grid gap-3">
      <SearchField value={busca} onChange={setBusca} placeholder="Nome ou código do produto" autoFocus />
      {termo && lista.length === 0 && <Empty title="Nenhum produto encontrado" />}
      <div>
        {lista.map((p) => {
          const e = estoque.data?.find((x) => x.produto_id === p.id);
          return (
            <div key={p.id} className="list-row">
              <button type="button" className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left hover:bg-accent" onClick={() => onEscolher(p)}>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{p.nome}</span>
                  <span className="block text-xs text-muted-foreground">
                    {p.codigo_barras ?? 'Sem código'}
                    {e && ` · estoque ${quantidade(e.quantidade)} ${un(p)}`}
                  </span>
                </span>
                <span className="text-lg font-semibold">{dinheiro(p.preco_venda)}</span>
              </button>
              {onAlterar && e && (
                <Button type="button" variant="outline" size="sm" aria-label={`Alterar ${p.nome}`} onClick={() => onAlterar(e)}>
                  Alterar
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
