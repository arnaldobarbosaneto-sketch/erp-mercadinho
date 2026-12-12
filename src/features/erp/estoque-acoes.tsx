import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { operar } from './api';
import { lerValor, rodar } from './acoes';
import { dataHora, quantidade } from './format';
import { useLoja } from './loja';
import { tiposMovimento, type ItemEstoque } from './model';
import { movimentosQuery } from './queries';
import { Field, Loading, Submit } from './shared';

const un = (item: ItemEstoque) => (item.unidade === 'KG' ? 'kg' : 'un');

// Inventário: informa o que tem de fato na prateleira; o sistema lança a diferença.
export function AjusteForm({ item, onFeito }: { item: ItemEstoque; onFeito: () => void }) {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const [contada, setContada] = useState('');
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const q = lerValor(contada, 'Quantidade');
    if (q === null || busy) return;
    setBusy(true);
    const r = await rodar(() => operar({ data: { action: 'ajustar', lojaId: loja.id, produtoId: item.produto_id, contada: q, motivo: motivo.trim() } }));
    setBusy(false);
    if (!r.ok) return;
    const dif = Number(r.data);
    toast.success(dif === 0 ? 'Estoque conferido, sem diferença' : `Estoque ajustado (${dif > 0 ? '+' : ''}${quantidade(dif)} ${un(item)})`);
    await qc.invalidateQueries({ queryKey: ['erp'] });
    onFeito();
  }

  return (
    <form className="grid gap-4" onSubmit={salvar}>
      <p className="text-sm text-muted-foreground">
        No sistema: <strong className="text-foreground">{quantidade(item.quantidade)} {un(item)}</strong> em {loja.nome}.
      </p>
      <Field label={`Quantidade contada (${un(item)})`}>
        <Input autoFocus required inputMode="decimal" value={contada} onChange={(e) => setContada(e.target.value)} />
      </Field>
      <Field label="Motivo">
        <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: inventário, quebra, vencido" />
      </Field>
      <Submit busy={busy}>Ajustar estoque</Submit>
    </form>
  );
}

export function TransferenciaForm({ item, onFeito }: { item: ItemEstoque; onFeito: () => void }) {
  const qc = useQueryClient();
  const { loja, ativas } = useLoja();
  const destinos = ativas.filter((l) => l.id !== loja.id);
  const [destino, setDestino] = useState(destinos[0]?.id ?? '');
  const [qtd, setQtd] = useState('');
  const [busy, setBusy] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const q = lerValor(qtd, 'Quantidade');
    if (q === null || busy) return;
    setBusy(true);
    const r = await rodar(() =>
      operar({ data: { action: 'transferir', origem: loja.id, destino, produtoId: item.produto_id, quantidade: q, motivo: '' } }),
    );
    setBusy(false);
    if (!r.ok) return;
    toast.success('Transferência feita');
    await qc.invalidateQueries({ queryKey: ['erp'] });
    onFeito();
  }

  if (destinos.length === 0) return <p className="text-sm text-muted-foreground">Cadastre outra loja em Lojas para transferir.</p>;
  return (
    <form className="grid gap-4" onSubmit={salvar}>
      <p className="text-sm text-muted-foreground">
        Sai de <strong className="text-foreground">{loja.nome}</strong> (tem {quantidade(item.quantidade)} {un(item)}).
      </p>
      <Field label="Para a loja">
        <select value={destino} onChange={(e) => setDestino(e.target.value)}>
          {destinos.map((l) => (
            <option key={l.id} value={l.id}>
              {l.nome}
            </option>
          ))}
        </select>
      </Field>
      <Field label={`Quantidade (${un(item)})`}>
        <Input autoFocus required inputMode="decimal" value={qtd} onChange={(e) => setQtd(e.target.value)} />
      </Field>
      <Submit busy={busy}>Transferir</Submit>
    </form>
  );
}

export function Historico({ item }: { item: ItemEstoque }) {
  const { loja } = useLoja();
  const { data, isPending, error } = useQuery(movimentosQuery(item.produto_id, loja.id));
  if (isPending) return <Loading />;
  if (error) return <p className="text-sm text-destructive">{error.message}</p>;
  if (data.length === 0) return <p className="text-sm text-muted-foreground">Nenhuma movimentação nesta loja.</p>;
  return (
    <div>
      {data.map((m) => (
        <div key={m.id} className="list-row py-3">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">{tiposMovimento[m.tipo] ?? m.tipo}</span>
            <span className="block text-xs text-muted-foreground">
              {dataHora(m.criado_em)}
              {m.motivo && ` · ${m.motivo}`}
            </span>
          </span>
          <span className={`text-sm font-medium ${m.quantidade < 0 ? 'text-destructive' : 'text-success'}`}>
            {m.quantidade > 0 ? '+' : ''}
            {quantidade(m.quantidade)}
          </span>
        </div>
      ))}
    </div>
  );
}
