import { createRoute } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Plus, Trash2, UsersRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { definirTabelaCliente, excluirTabelaPreco, salvarPrecoTabela, salvarTabelaPreco } from '@/features/erp/api';
import { lerValor, rodar } from '@/features/erp/acoes';
import { dinheiro, numero } from '@/features/erp/format';
import { texto } from '@/features/erp/produto-form';
import { comTabela } from '@/features/erp/promocao';
import { clientesQuery, produtosQuery, tabelasPrecoQuery } from '@/features/erp/queries';
import { Empty, Field, Loading, Modal, PageHeading, SearchField, Submit } from '@/features/erp/shared';
import { appRoute } from './root';

export const atacadoRoute = createRoute({ getParentRoute: () => appRoute, path: 'atacado', component: Atacado });

function Atacado() {
  const { data, isPending } = useQuery(tabelasPrecoQuery());
  const clientes = useQuery(clientesQuery());
  const [aberta, setAberta] = useState<string | null>(null);
  const [nova, setNova] = useState(false);
  if (isPending) return <Loading />;
  const tabelas = data?.tabelas ?? [];
  const tabela = tabelas.find((t) => t.id === aberta);

  return (
    <>
      <PageHeading title="Preço de atacado" description="Tabelas especiais para lanchonetes, revendedores e quem compra muito. Na venda para esses clientes o preço muda sozinho.">
        <Button className="h-12" onClick={() => setNova(true)}>
          <Plus />
          Nova tabela
        </Button>
      </PageHeading>
      {tabelas.length === 0 ? (
        <Empty title="Nenhuma tabela ainda" description="Crie uma tabela (ex.: Lanchonetes, 8% de desconto), ponha preços especiais nos produtos que quiser e escolha os clientes." />
      ) : (
        tabelas.map((t) => {
          const qtdItens = data!.itens.filter((i) => i.tabela_id === t.id).length;
          const qtdClientes = (clientes.data ?? []).filter((c) => c.tabela_id === t.id).length;
          return (
            <button key={t.id} type="button" className="list-row w-full text-left" onClick={() => setAberta(t.id)}>
              <span className="product-avatar">
                <UsersRound className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{t.nome}</span>
                <span className="block text-xs text-muted-foreground">
                  {Number(t.desconto) > 0 ? `${String(t.desconto).replace('.', ',')}% em tudo` : 'sem desconto geral'} · {qtdItens} preço(s) especial(is) · {qtdClientes} cliente(s)
                </span>
              </span>
            </button>
          );
        })
      )}
      <Modal open={nova} onClose={() => setNova(false)} title="Nova tabela de preço">
        {nova && <TabelaForm onFeito={(id) => (setNova(false), setAberta(id))} />}
      </Modal>
      <Modal open={!!tabela} onClose={() => setAberta(null)} title={tabela?.nome ?? ''}>
        {tabela && <TabelaEditor key={tabela.id} tabela={tabela} onApagada={() => setAberta(null)} />}
      </Modal>
    </>
  );
}

type Tabela = { id: string; nome: string; desconto: number };

function TabelaForm({ tabela, onFeito }: { tabela?: Tabela; onFeito: (id: string) => void }) {
  const qc = useQueryClient();
  const [nome, setNome] = useState(tabela?.nome ?? '');
  const [desconto, setDesconto] = useState(tabela ? texto(Number(tabela.desconto)) : '');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const d = desconto.trim() ? numero(desconto) : 0;
        if (!Number.isFinite(d) || d < 0 || d > 90) return;
        setBusy(true);
        const r = await rodar(() => salvarTabelaPreco({ data: { id: tabela?.id, nome: nome.trim(), desconto: d } }));
        setBusy(false);
        if (!r.ok || !r.data) return;
        await qc.invalidateQueries({ queryKey: ['erp'] });
        onFeito(r.data.id);
      }}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
        <Field label="Nome *">
          <Input required value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Lanchonetes" />
        </Field>
        <Field label="Desconto (%)">
          <Input inputMode="decimal" value={desconto} onChange={(e) => setDesconto(e.target.value)} placeholder="0" />
        </Field>
      </div>
      <p className="text-xs text-muted-foreground">O desconto vale para todos os produtos que não tiverem um preço especial abaixo.</p>
      <Submit busy={busy}>{tabela ? 'Salvar' : 'Criar tabela'}</Submit>
    </form>
  );
}

function TabelaEditor({ tabela, onApagada }: { tabela: Tabela; onApagada: () => void }) {
  const qc = useQueryClient();
  const { data } = useQuery(tabelasPrecoQuery());
  const produtos = useQuery(produtosQuery());
  const clientes = useQuery(clientesQuery());
  const [busca, setBusca] = useState('');
  const [precos, setPrecos] = useState<Record<string, string>>({});
  const [buscaCliente, setBuscaCliente] = useState('');
  const atualizar = () => qc.invalidateQueries({ queryKey: ['erp'] });

  const itens = (data?.itens ?? []).filter((i) => i.tabela_id === tabela.id);
  const porId = new Map((produtos.data ?? []).map((p) => [p.id, p]));
  const regra = { desconto: Number(tabela.desconto), precos: new Map(itens.map((i) => [i.produto_id, Number(i.preco)])) };
  const termo = busca.trim().toLowerCase();
  const achados = termo
    ? (produtos.data ?? []).filter((p) => p.ativo && !regra.precos.has(p.id) && (p.nome.toLowerCase().includes(termo) || (p.codigo_barras ?? '').includes(termo))).slice(0, 6)
    : [];
  const daTabela = (clientes.data ?? []).filter((c) => c.tabela_id === tabela.id);
  const tc = buscaCliente.trim().toLowerCase();
  const clientesAchados = tc ? (clientes.data ?? []).filter((c) => c.ativo && c.tabela_id !== tabela.id && (c.nome ?? '').toLowerCase().includes(tc)).slice(0, 6) : [];

  async function gravar(produtoId: string, valor: string | null) {
    const preco = valor === null ? null : lerValor(valor, 'Preço');
    if (valor !== null && preco === null) return;
    if ((await rodar(() => salvarPrecoTabela({ data: { tabela_id: tabela.id, produto_id: produtoId, preco } }))).ok) {
      setPrecos((p) => ({ ...p, [produtoId]: '' }));
      await atualizar();
    }
  }

  return (
    <div className="grid gap-5">
      <TabelaForm tabela={tabela} onFeito={() => undefined} />

      <section className="grid gap-2">
        <h3 className="font-semibold">Preços especiais</h3>
        {itens.map((i) => {
          const p = porId.get(i.produto_id);
          if (!p) return null;
          return (
            <div key={i.produto_id} className="flex items-center gap-2 border-b py-2 text-sm">
              <span className="min-w-0 flex-1">
                {p.nome}
                <span className="block text-xs text-muted-foreground">
                  normal {dinheiro(p.preco_venda)} · custo {dinheiro(p.preco_custo)}
                </span>
              </span>
              <b className={Number(i.preco) < p.preco_custo ? 'text-destructive' : ''}>{dinheiro(Number(i.preco))}</b>
              <Button size="icon" variant="ghost" aria-label={`Tirar ${p.nome} da tabela`} onClick={() => gravar(p.id, null)}>
                <Trash2 />
              </Button>
            </div>
          );
        })}
        <SearchField value={busca} onChange={setBusca} placeholder="Adicionar produto com preço especial" />
        {achados.map((p) => (
          <form
            key={p.id}
            className="flex items-center gap-2 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              void gravar(p.id, precos[p.id] ?? '').then(() => setBusca(''));
            }}
          >
            <span className="min-w-0 flex-1">
              {p.nome}
              <span className="block text-xs text-muted-foreground">
                normal {dinheiro(p.preco_venda)}
                {regra.desconto > 0 && ` · com o desconto geral ${dinheiro(comTabela(p, regra).preco_venda)}`}
              </span>
            </span>
            <Input className="w-24" inputMode="decimal" aria-label={`Preço especial de ${p.nome}`} value={precos[p.id] ?? ''} onChange={(e) => setPrecos((x) => ({ ...x, [p.id]: e.target.value }))} placeholder="R$" />
            <Button type="submit" size="sm">
              Pôr
            </Button>
          </form>
        ))}
      </section>

      <section className="grid gap-2">
        <h3 className="font-semibold">Clientes nesta tabela</h3>
        {daTabela.length === 0 && <p className="text-sm text-muted-foreground">Nenhum ainda.</p>}
        {daTabela.map((c) => (
          <div key={c.cliente_id} className="flex items-center justify-between border-b py-2 text-sm">
            {c.nome}
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                if ((await rodar(() => definirTabelaCliente({ data: { clienteId: c.cliente_id!, tabelaId: null } }))).ok) await atualizar();
              }}
            >
              Tirar
            </Button>
          </div>
        ))}
        <SearchField value={buscaCliente} onChange={setBuscaCliente} placeholder="Adicionar cliente" />
        {clientesAchados.map((c) => (
          <button
            key={c.cliente_id}
            type="button"
            className="rounded-[var(--radius)] border px-3 py-2 text-left text-sm hover:bg-muted"
            onClick={async () => {
              if ((await rodar(() => definirTabelaCliente({ data: { clienteId: c.cliente_id!, tabelaId: tabela.id } }))).ok) {
                setBuscaCliente('');
                await atualizar();
              }
            }}
          >
            + {c.nome}
          </button>
        ))}
      </section>

      <Button
        variant="ghost"
        className="h-auto whitespace-normal py-2 text-destructive"
        onClick={async () => {
          if (!(await rodar(() => excluirTabelaPreco({ data: tabela.id }))).ok) return;
          await atualizar();
          onApagada();
        }}
      >
        Apagar tabela (os clientes voltam ao preço normal)
      </Button>
    </div>
  );
}
