import { createRoute, Link } from '@tanstack/react-router';
import { appRoute } from './root';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { ArrowDownToLine, ArrowUpFromLine, LoaderCircle, Lock, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { caixaQuery } from '@/features/erp/queries';
import { operar } from '@/features/erp/api';
import { centavos, dataHora, dinheiro, hora } from '@/features/erp/format';
import { Visor } from '@/features/erp/pdv-balcao';
import { linkWhatsApp, textoResumoDia } from '@/features/erp/whatsapp';
import { entradasPorForma, formaLabel, type Resumo, type Venda } from '@/features/erp/model';
import { lerValor, rodar } from '@/features/erp/acoes';
import { Empty, Field, Loading, Modal, PageHeading, Submit } from '@/features/erp/shared';
import { useLoja } from '@/features/erp/loja';

export const caixaRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'caixa',
  component: Caixa,
});

function Caixa() {
  const { loja } = useLoja();
  const { data, isPending, error } = useQuery(caixaQuery(loja.id));
  if (isPending) return <Loading />;
  if (!data) return <Empty title="Não foi possível carregar o caixa" description={error.message} />;
  return data.resumo ? <CaixaAberto resumo={data.resumo} vendas={data.vendas} /> : <CaixaFechado historico={data.historico} />;
}

function CaixaFechado({ historico }: { historico: { id: string; fechado_em: string | null; valor_abertura: number; valor_esperado: number | null; valor_contado: number | null }[] }) {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const [valor, setValor] = useState('');
  const [busy, setBusy] = useState(false);

  async function abrir(e: React.FormEvent) {
    e.preventDefault();
    const v = lerValor(valor || '0', 'Troco inicial');
    if (v === null || busy) return;
    setBusy(true);
    const r = await rodar(() => operar({ data: { action: 'abrir', lojaId: loja.id, valor: v } }));
    setBusy(false);
    if (r.ok) {
      toast.success('Caixa aberto');
      setValor('');
      await qc.invalidateQueries({ queryKey: ['erp'] });
    }
  }

  return (
    <>
      <PageHeading title="Caixa" description={`O caixa de ${loja.nome} está fechado.`}>
        <span className="badge status-closed">Fechado</span>
      </PageHeading>
      <form className="metric-card grid max-w-md gap-4" onSubmit={abrir}>
        <Field label="Troco inicial na gaveta">
          <Input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
        </Field>
        <Submit busy={busy}>Abrir caixa</Submit>
      </form>

      <section className="section-band">
        <h2 className="section-title mb-2">Últimos fechamentos</h2>
        {historico.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum caixa fechado ainda.</p>
        ) : (
          historico.map((c) => {
            const dif = (c.valor_contado ?? 0) - (c.valor_esperado ?? 0);
            return (
              <div key={c.id} className="list-row flex-wrap">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{c.fechado_em ? dataHora(c.fechado_em) : '—'}</span>
                  <span className="block text-xs text-muted-foreground">
                    Abertura {dinheiro(c.valor_abertura)} · esperado {dinheiro(c.valor_esperado)} · contado {dinheiro(c.valor_contado)}
                  </span>
                </span>
                <span className={`font-medium ${dif < 0 ? 'text-destructive' : dif > 0 ? 'text-success' : 'text-muted-foreground'}`}>
                  {dif > 0 ? '+' : ''}
                  {dinheiro(dif)}
                </span>
              </div>
            );
          })
        )}
      </section>
    </>
  );
}

function CaixaAberto({ resumo, vendas }: { resumo: Resumo; vendas: Venda[] }) {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const [movimento, setMovimento] = useState<'sangria' | 'suprimento' | null>(null);
  const [fechando, setFechando] = useState(false);
  const [resultado, setResultado] = useState<{ esperado: number; contado: number; diferenca: number } | null>(null);
  const [cancelar, setCancelar] = useState<Venda | null>(null);
  const [valor, setValor] = useState('');
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);

  const atualizar = () => qc.invalidateQueries({ queryKey: ['erp'] });

  async function movimentar(e: React.FormEvent) {
    e.preventDefault();
    if (!movimento || busy) return;
    const v = lerValor(valor);
    if (v === null) return;
    setBusy(true);
    const r = await rodar(() => operar({ data: { action: 'movimentar', lojaId: loja.id, tipo: movimento, valor: v, motivo: motivo.trim() } }));
    setBusy(false);
    if (!r.ok) return;
    toast.success(movimento === 'sangria' ? 'Sangria registrada' : 'Suprimento registrado');
    setMovimento(null);
    setValor('');
    setMotivo('');
    await atualizar();
  }

  async function fechar(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const v = lerValor(valor, 'Valor contado');
    if (v === null) return;
    setBusy(true);
    const r = await rodar(() => operar({ data: { action: 'fechar', lojaId: loja.id, valor: v, observacao: motivo.trim() } }));
    setBusy(false);
    if (!r.ok) return;
    setResultado(r.data as { esperado: number; contado: number; diferenca: number });
    setValor('');
    setMotivo('');
  }

  async function confirmarCancelamento() {
    if (!cancelar || busy) return;
    setBusy(true);
    const r = await rodar(() => operar({ data: { action: 'cancelar', vendaId: cancelar.id } }));
    setBusy(false);
    setCancelar(null);
    if (!r.ok) return;
    toast.success('Venda cancelada e estoque devolvido');
    await atualizar();
  }

  const vendidoEmDinheiro = resumo.por_forma.dinheiro ?? 0;
  const fiadoEmDinheiro = resumo.fiado_por_forma?.dinheiro ?? 0;
  // a conta mostrada tem de fechar com o valor do banco: se ele somar algo a mais, aparece em vez de sumir
  const outros = centavos(resumo.dinheiro_esperado - (resumo.valor_abertura + vendidoEmDinheiro + fiadoEmDinheiro + resumo.suprimentos - resumo.sangrias - resumo.devolucoes));

  const linha = (rotulo: string, v: number, destaque = false) => (
    <div className={`flex justify-between py-2 ${destaque ? 'border-t pt-3 text-lg font-semibold' : 'text-sm'}`}>
      <span className={destaque ? '' : 'text-muted-foreground'}>{rotulo}</span>
      <span>{dinheiro(v)}</span>
    </div>
  );

  return (
    <>
      <PageHeading title="Caixa" description={`${loja.nome} · aberto em ${dataHora(resumo.aberto_em)}`}>
        <span className="badge status-open">Aberto</span>
      </PageHeading>

      <section className="hoje hoje-caixa" aria-label="Situação do caixa">
        <dl className="hoje-visores">
          <Visor nome="Tem que ter na gaveta" valor={dinheiro(resumo.dinheiro_esperado)} grande />
          {Object.entries(entradasPorForma(resumo)).map(([f, v]) => (
            <Visor key={f} nome={`Entrou em ${f === 'pix' ? 'Pix' : formaLabel(f).toLowerCase()}`} valor={dinheiro(v)} />
          ))}
        </dl>
        <button type="button" className="hoje-vender" onClick={() => setFechando(true)}>
          <Lock className="size-6" />
          Fechar caixa
        </button>
        <div className="pdv-comandos caixa-acoes">
          <button type="button" onClick={() => setMovimento('sangria')}>
            <ArrowUpFromLine className="mr-2 size-5" />
            Sangria<span className="caixa-explica">&nbsp;(tirar dinheiro)</span>
          </button>
          <button type="button" onClick={() => setMovimento('suprimento')}>
            <ArrowDownToLine className="mr-2 size-5" />
            Suprimento<span className="caixa-explica">&nbsp;(colocar dinheiro)</span>
          </button>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="metric-card">
          <h2 className="section-title mb-2">Conta da gaveta</h2>
          {linha('Troco inicial', resumo.valor_abertura)}
          {linha('+ Vendas em dinheiro', vendidoEmDinheiro)}
          {fiadoEmDinheiro > 0 && linha('+ Fiado recebido em dinheiro', fiadoEmDinheiro)}
          {resumo.suprimentos > 0 && linha('+ Suprimentos', resumo.suprimentos)}
          {resumo.sangrias > 0 && linha('− Sangrias', resumo.sangrias)}
          {resumo.devolucoes > 0 && linha('− Devoluções em dinheiro', resumo.devolucoes)}
          {outros !== 0 && linha('Outros ajustes', outros)}
          {linha('Tem que ter na gaveta', resumo.dinheiro_esperado, true)}
        </div>
        <div className="metric-card">
          <h2 className="section-title mb-2">Vendas por forma</h2>
          {Object.entries(resumo.por_forma).map(([f, v]) => (
            <div key={f}>{linha(formaLabel(f), v)}</div>
          ))}
          {linha(`${resumo.qtd_vendas} ${resumo.qtd_vendas === 1 ? 'venda' : 'vendas'}`, resumo.total_vendas, true)}
          {resumo.fiado_recebido > 0 && <p className="mt-2 text-xs text-muted-foreground">Fora isso, entraram {dinheiro(resumo.fiado_recebido)} de fiado antigo.</p>}
        </div>
      </div>

      <section className="section-band">
        <h2 className="section-title mb-2">Vendas deste caixa</h2>
        {vendas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma venda ainda.</p>
        ) : (
          vendas.map((v) => (
            <div key={v.id} className="list-row flex-wrap">
              <span className="w-14 text-sm text-muted-foreground">{hora(v.criado_em)}</span>
              <span className="min-w-0 flex-1">
                <span className={`block font-medium ${v.cancelada_em ? 'text-muted-foreground line-through' : ''}`}>{dinheiro(v.total)}</span>
                <span className="block text-xs text-muted-foreground">
                  {formaLabel(v.forma_pagamento)}
                  {v.cancelada_em && ' · cancelada'}
                </span>
              </span>
              <Button asChild variant="ghost" size="sm">
                <Link to="/comprovante/$id" params={{ id: v.id }}>
                  Comprovante
                </Link>
              </Button>
              {!v.cancelada_em && (
                <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setCancelar(v)}>
                  Cancelar
                </Button>
              )}
            </div>
          ))
        )}
      </section>

      <Modal open={movimento !== null} onClose={() => setMovimento(null)} title={movimento === 'sangria' ? 'Sangria' : 'Suprimento'}>
        <form className="grid gap-4" onSubmit={movimentar}>
          <Field label="Valor">
            <Input autoFocus required inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
          </Field>
          <Field label="Motivo">
            <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={movimento === 'sangria' ? 'Ex.: pagamento de fornecedor' : 'Ex.: mais troco'} />
          </Field>
          <Submit busy={busy}>Registrar</Submit>
        </form>
      </Modal>

      <Modal
        open={fechando}
        onClose={() => {
          setFechando(false);
          if (resultado) {
            setResultado(null);
            void atualizar();
          }
        }}
        title={resultado ? 'Caixa fechado' : 'Fechar caixa'}
        description={resultado ? undefined : 'Conte o dinheiro da gaveta e informe o valor.'}
      >
        {resultado ? (
          <div className="grid gap-1">
            {linha('Esperado', resultado.esperado)}
            {linha('Contado', resultado.contado)}
            <div className={`flex justify-between border-t pt-3 text-lg font-semibold ${resultado.diferenca < 0 ? 'text-destructive' : ''}`}>
              <span>{resultado.diferenca < 0 ? 'Faltou' : resultado.diferenca > 0 ? 'Sobrou' : 'Diferença'}</span>
              <span>{dinheiro(Math.abs(resultado.diferenca))}</span>
            </div>
            <Button asChild variant="outline" className="mt-4 h-12">
              <a href={linkWhatsApp(null, textoResumoDia(loja.nome, resumo, resultado))} target="_blank" rel="noreferrer">
                <MessageCircle />
                Mandar o resumo do dia no WhatsApp
              </a>
            </Button>
            <Button
              className="h-12"
              onClick={() => {
                setFechando(false);
                setResultado(null);
                void atualizar();
              }}
            >
              Concluir
            </Button>
          </div>
        ) : (
          <form className="grid gap-4" onSubmit={fechar}>
            <Field label="Valor contado na gaveta">
              <Input autoFocus required inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder={dinheiro(resumo.dinheiro_esperado)} />
            </Field>
            <Field label="Observação">
              <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            </Field>
            <Submit busy={busy}>Fechar caixa</Submit>
          </form>
        )}
      </Modal>

      <AlertDialog open={cancelar !== null} onOpenChange={(o) => !o && setCancelar(null)}>
        <AlertDialogContent>
          <AlertDialogTitle>Cancelar venda de {cancelar ? dinheiro(cancelar.total) : ''}?</AlertDialogTitle>
          <AlertDialogDescription>Os produtos voltam para o estoque e, se for fiado, a compra sai da conta do cliente.</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                void confirmarCancelamento();
              }}
            >
              {busy && <LoaderCircle className="animate-spin" />}Cancelar venda
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
