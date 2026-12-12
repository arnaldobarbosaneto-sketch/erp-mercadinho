import { createRoute, Link } from '@tanstack/react-router';
import { appRoute } from './root';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { ArrowLeft, HandCoins, MessageCircle, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { clienteQuery } from '@/features/erp/queries';
import { operar } from '@/features/erp/api';
import { dataHora, dinheiro } from '@/features/erp/format';
import { formaLabel } from '@/features/erp/model';
import { lerValor, rodar } from '@/features/erp/acoes';
import { ClienteForm } from '@/features/erp/cliente-form';
import { Back, Empty, Field, Loading, Modal, PageHeading, Submit } from '@/features/erp/shared';
import { useLoja } from '@/features/erp/loja';
import { linkWhatsApp, textoCobranca } from '@/features/erp/whatsapp';
import { Autorizados, Avisos, ExtratoMes, FichaCliente, Rancho } from '@/features/erp/cliente-extras';

export const clienteRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'fiado/$id',
  component: ClienteDetalhe,
});

type FormaReceber = 'dinheiro' | 'pix' | 'debito' | 'credito';
const formasReceber: FormaReceber[] = ['dinheiro', 'pix', 'debito', 'credito'];

function ClienteDetalhe() {
  const { id } = clienteRoute.useParams();
  const qc = useQueryClient();
  const { loja } = useLoja();
  const { user } = clienteRoute.useRouteContext();
  const { data, isPending, error } = useQuery(clienteQuery(id));
  const [editando, setEditando] = useState(false);
  const [recebendo, setRecebendo] = useState(false);
  const [valor, setValor] = useState('');
  const [forma, setForma] = useState<FormaReceber>('dinheiro');
  const [obs, setObs] = useState('');
  const [busy, setBusy] = useState(false);

  if (isPending) return <Loading />;
  if (error) return <Empty title="Cliente não encontrado" description={error.message} />;
  const { cliente, saldo, lancamentos } = data;
  const deve = saldo.saldo ?? 0;

  async function receber(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const v = lerValor(valor);
    if (v === null) return;
    setBusy(true);
    const r = await rodar(() => operar({ data: { action: 'receber', lojaId: loja.id, clienteId: id, valor: v, forma, observacao: obs.trim() } }));
    setBusy(false);
    if (!r.ok) return;
    toast.success('Pagamento registrado');
    setRecebendo(false);
    setValor('');
    setObs('');
    await qc.invalidateQueries({ queryKey: ['erp'] });
  }

  return (
    <>
      <Back>
        <Button asChild variant="ghost" className="-ml-3">
          <Link to="/fiado">
            <ArrowLeft />
            Fiado
          </Link>
        </Button>
      </Back>
      <PageHeading title={cliente.nome} description={cliente.telefone || 'Sem telefone'}>
        <Button variant="outline" className="h-12" onClick={() => setEditando(true)}>
          <Pencil />
          Editar
        </Button>
      </PageHeading>

      <div className="grid grid-cols-2 gap-3">
        <div className="metric-card">
          <p className="text-sm text-muted-foreground">Saldo devedor</p>
          <p className={`metric-value ${deve > 0 ? 'text-destructive' : ''}`}>{dinheiro(deve)}</p>
        </div>
        <div className="metric-card">
          <p className="text-sm text-muted-foreground">Limite</p>
          <p className="metric-value">{cliente.limite_fiado == null ? 'Sem limite' : dinheiro(cliente.limite_fiado)}</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button className="h-12 flex-1 sm:flex-none" disabled={deve <= 0} onClick={() => setRecebendo(true)}>
          <HandCoins />
          Receber pagamento
        </Button>
        {deve > 0 && (
          <Button asChild variant="outline" className="h-12 flex-1 sm:flex-none">
            <a href={linkWhatsApp(cliente.telefone, textoCobranca(cliente.nome, deve, loja.nome))} target="_blank" rel="noreferrer">
              <MessageCircle />
              Cobrar no WhatsApp
            </a>
          </Button>
        )}
        <ExtratoMes cliente={cliente} lancamentos={lancamentos} />
      </div>
      {cliente.observacao && <p className="mt-4 text-sm text-muted-foreground">{cliente.observacao}</p>}

      <FichaCliente cliente={cliente} />
      <Autorizados clienteId={id} convenio={cliente.convenio} />
      <Rancho clienteId={id} userId={user.id} />
      <Avisos clienteId={id} />

      <section className="section-band">
        <h2 className="section-title mb-2">Extrato</h2>
        {lancamentos.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum lançamento ainda.</p>
        ) : (
          lancamentos.map((l) => (
            <div key={l.id} className="list-row">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">
                  {l.tipo === 'compra' ? `Compra${l.vendas?.comprador ? ` · por ${l.vendas.comprador}` : ''}` : l.tipo === 'devolucao' ? 'Devolução (crédito)' : `Pagamento · ${formaLabel(l.forma_pagamento ?? '')}`}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {dataHora(l.criado_em)}
                  {l.observacao && ` · ${l.observacao}`}
                </span>
              </span>
              {l.tipo !== 'pagamento' && l.venda_id && (
                <Link to="/comprovante/$id" params={{ id: l.venda_id }} className="text-sm text-primary underline-offset-4 hover:underline">
                  Ver venda
                </Link>
              )}
              <span className={`w-28 text-right font-medium ${l.tipo === 'compra' ? 'text-destructive' : 'text-success'}`}>
                {l.tipo === 'compra' ? '+' : '−'} {dinheiro(l.valor)}
              </span>
            </div>
          ))
        )}
      </section>

      <Modal open={editando} onClose={() => setEditando(false)} title="Editar cliente">
        <ClienteForm cliente={cliente} onSalvo={() => setEditando(false)} />
      </Modal>

      <Modal open={recebendo} onClose={() => setRecebendo(false)} title="Receber pagamento" description={`${cliente.nome} deve ${dinheiro(deve)}`}>
        <form className="grid gap-4" onSubmit={receber}>
          <Field label="Valor">
            <Input autoFocus required inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder={dinheiro(deve)} />
          </Field>
          <div className="payment-grid">
            {formasReceber.map((f) => (
              <Button key={f} type="button" className="h-12" variant={forma === f ? 'default' : 'outline'} onClick={() => setForma(f)}>
                {formaLabel(f)}
              </Button>
            ))}
          </div>
          <Field label="Observação">
            <Input value={obs} onChange={(e) => setObs(e.target.value)} />
          </Field>
          <Submit busy={busy}>Registrar pagamento</Submit>
        </form>
      </Modal>
    </>
  );
}
