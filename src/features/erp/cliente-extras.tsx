import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bell, MessageCircle, ShoppingBasket, Trash2, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { addAutorizado, addAviso, marcarAvisado, removerAutorizado, saveCliente, saveRancho } from './api';
import { rodar } from './acoes';
import { cartKey, centavos, dataHora, dinheiro, hoje } from './format';
import { ListaProdutos } from './lista-produtos';
import type { CartItem, Cliente } from './model';
import { cadastrosClienteQuery, fichaQuery, produtosQuery } from './queries';
import { Field, Modal, SearchField } from './shared';
import { linkWhatsApp } from './whatsapp';

// cliente escolhido antes de abrir o PDV (rancho do mês); o Finalizar já abre com ele
export const clienteDaVendaKey = (userId: string) => `erp-mercadinho:cliente-da-venda:${userId}`;

export function FichaCliente({ cliente }: { cliente: Cliente }) {
  const qc = useQueryClient();
  const { data } = useQuery(fichaQuery(cliente.id));
  if (!data) return null;
  const card = (rotulo: string, valor: string) => (
    <div className="metric-card">
      <p className="text-sm text-muted-foreground">{rotulo}</p>
      <p className="text-lg font-semibold">{valor}</p>
    </div>
  );

  async function usarLimite(valor: number) {
    const { id, nome, telefone, observacao, ativo, convenio } = cliente;
    const r = await rodar(() => saveCliente({ data: { id, nome, telefone, observacao, ativo, convenio, limite_fiado: valor } }));
    if (!r.ok) return;
    toast.success(`Limite de fiado: ${dinheiro(valor)}`);
    await qc.invalidateQueries({ queryKey: ['erp'] });
  }

  return (
    <section className="section-band">
      <h2 className="section-title mb-3">Ficha</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {card('Compras', String(data.qtd_compras))}
        {card('Total gasto', dinheiro(data.total_gasto))}
        {card('Ticket médio', dinheiro(data.ticket_medio))}
        {card('Última compra', data.ultima_compra ? dataHora(data.ultima_compra) : '—')}
      </div>
      {data.top_produtos.length > 0 && (
        <p className="mt-3 text-sm text-muted-foreground">Mais compra: {data.top_produtos.map((p) => p.nome).join(', ')}</p>
      )}
      {data.limite_sugerido != null && data.limite_sugerido !== cliente.limite_fiado && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
          <span>
            Limite sugerido: <strong>{dinheiro(data.limite_sugerido)}</strong>
            <span className="block text-xs text-muted-foreground">Pelo maior mês de compras no fiado ({dinheiro(data.maior_mes_fiado)}) nos últimos meses.</span>
          </span>
          <Button size="sm" variant="outline" onClick={() => usarLimite(data.limite_sugerido as number)}>
            Usar este limite
          </Button>
        </div>
      )}
    </section>
  );
}

export function Autorizados({ clienteId, convenio }: { clienteId: string; convenio: boolean }) {
  const qc = useQueryClient();
  const { data } = useQuery(cadastrosClienteQuery(clienteId));
  const [nome, setNome] = useState('');
  const atualizar = () => qc.invalidateQueries({ queryKey: ['erp', 'cadastros-cliente', clienteId] });

  return (
    <section className="section-band">
      <h2 className="section-title">{convenio ? 'Funcionários do convênio' : 'Autorizados na conta'}</h2>
      <p className="mb-3 text-sm text-muted-foreground">
        {convenio ? 'Quem pode comprar na conta da empresa.' : 'Quem pode comprar fiado nesta conta (filho, vizinho). O nome sai em cada compra.'}
      </p>
      {(data?.autorizados ?? []).map((a) => (
        <div key={a.id} className="list-row">
          <span className="flex-1">{a.nome}</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Tirar ${a.nome}`}
            onClick={async () => {
              if ((await rodar(() => removerAutorizado({ data: a.id }))).ok) await atualizar();
            }}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <form
        className="mt-2 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!nome.trim()) return;
          if ((await rodar(() => addAutorizado({ data: { clienteId, nome: nome.trim() } }))).ok) {
            setNome('');
            await atualizar();
          }
        }}
      >
        <Input aria-label="Nome do autorizado" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome de quem pode comprar" />
        <Button type="submit" variant="outline" className="shrink-0">
          <UserPlus />
          Autorizar
        </Button>
      </form>
    </section>
  );
}

export function Rancho({ clienteId, userId }: { clienteId: string; userId: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data } = useQuery(cadastrosClienteQuery(clienteId));
  const produtos = useQuery(produtosQuery());
  const [editando, setEditando] = useState(false);
  const rancho = data?.rancho ?? [];

  function vender() {
    const porId = new Map((produtos.data ?? []).map((p) => [p.id, p]));
    const carrinho: CartItem[] = rancho.flatMap((r) => {
      const p = porId.get(r.produto_id);
      return p && p.ativo ? [{ produto: p, quantidade: r.quantidade }] : [];
    });
    try {
      localStorage.setItem(cartKey(userId), JSON.stringify(carrinho));
      localStorage.setItem(clienteDaVendaKey(userId), clienteId);
    } catch {
      return void toast.error('Não foi possível montar o carrinho neste aparelho');
    }
    void navigate({ to: '/vender' });
  }

  return (
    <section className="section-band">
      <h2 className="section-title">Rancho do mês</h2>
      <p className="mb-3 text-sm text-muted-foreground">Lista fixa que o cliente leva todo mês. "Vender" monta o carrinho com ela.</p>
      {rancho.length > 0 && (
        <p className="mb-3 text-sm">
          {rancho.map((r) => `${r.quantidade} ${r.produtos?.nome}`).join(' · ')}
          <span className="block text-muted-foreground">
            Cerca de {dinheiro(centavos(rancho.reduce((s, r) => s + (r.produtos?.preco_venda ?? 0) * r.quantidade, 0)))} (sem promoções)
          </span>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {rancho.length > 0 && (
          <Button onClick={vender}>
            <ShoppingBasket />
            Vender o rancho
          </Button>
        )}
        <Button variant="outline" onClick={() => setEditando(true)}>
          {rancho.length ? 'Mudar a lista' : 'Montar a lista'}
        </Button>
      </div>
      <Modal open={editando} onClose={() => setEditando(false)} title="Rancho do mês">
        {editando && (
          <ListaProdutos
            iniciais={rancho}
            botao="Salvar rancho"
            onSalvar={async (itens) => {
              if (!(await rodar(() => saveRancho({ data: { clienteId, itens } }))).ok) return;
              await qc.invalidateQueries({ queryKey: ['erp', 'cadastros-cliente', clienteId] });
              setEditando(false);
            }}
          />
        )}
      </Modal>
    </section>
  );
}

export function Avisos({ clienteId }: { clienteId: string }) {
  const qc = useQueryClient();
  const { data } = useQuery(cadastrosClienteQuery(clienteId));
  const produtos = useQuery(produtosQuery());
  const [busca, setBusca] = useState('');
  const termo = busca.trim().toLowerCase();
  const achados = termo ? (produtos.data ?? []).filter((p) => p.ativo && p.nome.toLowerCase().includes(termo)).slice(0, 5) : [];
  const atualizar = () => qc.invalidateQueries({ queryKey: ['erp'] });

  return (
    <section className="section-band">
      <h2 className="section-title">Avise quando chegar</h2>
      <p className="mb-3 text-sm text-muted-foreground">Produto em falta que o cliente pediu. Quando entrar estoque, aparece no Painel para avisar.</p>
      {(data?.avisos ?? []).map((a) => (
        <div key={a.id} className="list-row">
          <Bell className="size-4 text-muted-foreground" />
          <span className="flex-1">{a.produtos?.nome}</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Tirar o pedido"
            onClick={async () => {
              if ((await rodar(() => marcarAvisado({ data: a.id }))).ok) await atualizar();
            }}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <SearchField value={busca} onChange={setBusca} placeholder="Produto que o cliente quer" />
      {achados.map((p) => (
        <button
          key={p.id}
          type="button"
          className="mt-2 flex w-full items-center rounded-lg border p-3 text-left text-sm hover:bg-muted"
          onClick={async () => {
            if ((await rodar(() => addAviso({ data: { clienteId, produtoId: p.id } }))).ok) {
              setBusca('');
              await atualizar();
            }
          }}
        >
          {p.nome}
        </button>
      ))}
    </section>
  );
}

type Lancamento = { tipo: string; valor: number; criado_em: string; vendas: { comprador: string | null } | null };

// Extrato de um mês: compras por pessoa, pronto para cobrar a empresa do convênio (ou qualquer cliente)
export function ExtratoMes({ cliente, lancamentos }: { cliente: Cliente; lancamentos: Lancamento[] }) {
  const [aberto, setAberto] = useState(false);
  const [mes, setMes] = useState(hoje().slice(0, 7));
  const doMes = lancamentos.filter((l) => l.tipo === 'compra' && dataHora(l.criado_em).slice(3, 10) === `${mes.slice(5, 7)}/${mes.slice(0, 4)}`);
  const porPessoa = new Map<string, number>();
  for (const l of doMes) {
    const quem = l.vendas?.comprador ?? cliente.nome;
    porPessoa.set(quem, centavos((porPessoa.get(quem) ?? 0) + l.valor));
  }
  const total = centavos(doMes.reduce((s, l) => s + l.valor, 0));
  const textoExtrato = [
    `*Extrato de ${cliente.nome} — ${mes.slice(5, 7)}/${mes.slice(0, 4)}*`,
    ...[...porPessoa].map(([quem, v]) => `${quem}: ${dinheiro(v)}`),
    `*Total: ${dinheiro(total)}*`,
  ].join('\n');

  return (
    <>
      <Button variant="outline" className="h-12" onClick={() => setAberto(true)}>
        Extrato do mês
      </Button>
      <Modal open={aberto} onClose={() => setAberto(false)} title="Extrato do mês" description="Compras no fiado, por quem comprou.">
        <div className="grid gap-3">
          <Field label="Mês">
            <Input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} />
          </Field>
          {doMes.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma compra no fiado neste mês.</p>
          ) : (
            <>
              {[...porPessoa].map(([quem, v]) => (
                <div key={quem} className="flex justify-between border-b py-2 text-sm">
                  <span>{quem}</span>
                  <span className="font-medium">{dinheiro(v)}</span>
                </div>
              ))}
              {doMes.map((l, i) => (
                <p key={i} className="text-xs text-muted-foreground">
                  {dataHora(l.criado_em)} · {l.vendas?.comprador ?? cliente.nome} · {dinheiro(l.valor)}
                </p>
              ))}
              <p className="flex justify-between text-lg font-semibold">
                <span>Total</span>
                <span>{dinheiro(total)}</span>
              </p>
              <Button asChild variant="outline">
                <a href={linkWhatsApp(cliente.telefone, textoExtrato)} target="_blank" rel="noreferrer">
                  <MessageCircle />
                  Mandar no WhatsApp
                </a>
              </Button>
            </>
          )}
        </div>
      </Modal>
    </>
  );
}
