import { createRoute, Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Ban, FolderDown, Printer, RefreshCw, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAcesso } from '@/features/erp/acesso';
import { fazer, tabela } from '@/features/erp/avancado';
import { imprimirComprovante } from '@/features/erp/desktop';
import { estadoFiscalQuery } from '@/features/erp/fiscal-ajustes';
import { chaveEmGrupos, erroDoWindows, fiscal, itemDaNota, lerNFCe, nomeStatus, sincronizarNotas, type NotaLocal } from '@/features/erp/fiscal';
import { dataHora, dinheiro, hoje, quantidade } from '@/features/erp/format';
import { useLoja } from '@/features/erp/loja';
import type { Produto } from '@/features/erp/model';
import { Empty, Field, Loading, Modal, PageHeading, Submit } from '@/features/erp/shared';
import { appRoute } from './root';

export const notasRoute = createRoute({ getParentRoute: () => appRoute, path: 'notas', component: Notas });
export const notaRoute = createRoute({ getParentRoute: () => appRoute, path: 'nota/$chave', component: Danfe });

// no programa do Windows: as notas deste computador; fora dele: a cópia do banco
const notasQuery = (lojaId: string) => ({
  queryKey: ['fiscal', 'notas', lojaId, !!fiscal],
  queryFn: async (): Promise<NotaLocal[]> =>
    fiscal
      ? (await fiscal.notas()).filter((n) => n.loja_id === lojaId)
      : tabela<NotaLocal>('notas_fiscais', (q) => q.eq('loja_id', lojaId).order('emitida_em', { ascending: false }).limit(300), 'chave, numero, serie, ambiente, tp_emis, status, protocolo, motivo, total, cpf, emitida_em, autorizada_em, cancelada_em, loja_id, venda_id, venda_chave'),
});

const cor: Record<string, string> = {
  autorizada: 'text-success',
  contingencia: 'text-warning',
  rejeitada: 'text-destructive',
  denegada: 'text-destructive',
  cancelada: 'text-muted-foreground line-through',
};
const horas = (iso: string) => (Date.now() - new Date(iso).getTime()) / 36e5;

function Notas() {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const dono = useAcesso().papel === 'dono';
  const { data, isPending, error } = useQuery(notasQuery(loja.id));
  const [cancelando, setCancelando] = useState<NotaLocal | null>(null);
  const [inutilizando, setInutilizando] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mesXml, setMesXml] = useState(() => hoje().slice(0, 7));
  const atualizar = () => qc.invalidateQueries({ queryKey: ['fiscal'] });

  async function acao(fn: () => Promise<unknown>, ok: string) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      void sincronizarNotas();
      toast.success(ok);
      await atualizar();
    } catch (e) {
      toast.error(erroDoWindows(e));
    } finally {
      setBusy(false);
    }
  }

  async function transmitir() {
    await acao(async () => {
      const r = await fiscal!.transmitir();
      if (r.length === 0) throw new Error('Ainda sem resposta da SEFAZ: confira a internet e tente de novo');
    }, 'Notas transmitidas');
  }

  // rejeitada: refaz com os dados fiscais atuais dos produtos (corrija o NCM e tente de novo)
  async function tentarDeNovo(n: NotaLocal) {
    await acao(async () => {
      const ids = (n.payload?.itens ?? []).map((i) => i.produto_id).filter(Boolean) as string[];
      const produtos = ids.length ? await tabela<Produto>('produtos', (q) => q.in('id', ids)) : [];
      const itens = (n.payload?.itens ?? []).map((i) => {
        const p = produtos.find((x) => x.id === i.produto_id);
        return p ? itemDaNota(p, i.quantidade, i.total) : i;
      });
      const r = await fiscal!.reemitir(n.chave, { itens });
      if (r.status === 'rejeitada') throw new Error(`Rejeitada de novo: ${r.motivo}`);
    }, 'Nota emitida');
  }

  async function exportar() {
    // o programa do Windows não tem prompt(): o mês vem do campo ao lado do botão
    const mes = mesXml;
    if (!/^\d{4}-\d{2}$/.test(mes)) return void toast.error('Escolha o mês');
    try {
      const r = await fiscal!.exportar(mes);
      if (r) toast.success(`${r.quantidade} XML(s) salvos em ${r.pasta}`);
    } catch (e) {
      toast.error(erroDoWindows(e));
    }
  }

  if (isPending) return <Loading />;
  if (error) return <Empty title="Não foi possível carregar as notas" description={error.message} />;
  const pendentes = data.filter((n) => n.status === 'contingencia');
  const atrasada = pendentes.some((n) => horas(n.emitida_em) > 20);

  return (
    <>
      <PageHeading title="Notas fiscais" description={fiscal ? 'NFC-e emitidas neste computador.' : 'Cópia das NFC-e emitidas pelo programa do Windows.'}>
        {fiscal && (
          <div className="flex flex-wrap gap-2">
            {pendentes.length > 0 && (
              <Button disabled={busy} onClick={transmitir}>
                <Send />
                Transmitir {pendentes.length}
              </Button>
            )}
            {dono && (
              <>
                <Input type="month" aria-label="Mês dos XMLs" className="w-40" value={mesXml} onChange={(e) => setMesXml(e.target.value)} />
                <Button variant="outline" onClick={exportar}>
                  <FolderDown />
                  XMLs do mês
                </Button>
                <Button variant="outline" onClick={() => setInutilizando(true)}>
                  Inutilizar números
                </Button>
              </>
            )}
          </div>
        )}
      </PageHeading>
      {atrasada && (
        <p className="metric-card mb-4 border-destructive text-sm text-destructive">
          Há nota sem internet há mais de 20 horas. A SEFAZ aceita até 24 horas: conecte a internet e toque em Transmitir.
        </p>
      )}
      {data.length === 0 ? (
        <Empty title="Nenhuma nota ainda" description={fiscal ? 'Configure em Ajustes → Nota fiscal; depois cada venda sai com a NFC-e.' : 'A nota sai pelo programa para Windows.'} />
      ) : (
        <div className="grid gap-2">
          {data.map((n) => (
            <div key={n.chave} className="metric-card flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  Nº {n.numero} · série {n.serie} · {dinheiro(Number(n.total))}
                  {n.ambiente === 2 && <span className="ml-2 text-xs text-muted-foreground">(teste)</span>}
                </p>
                <p className="text-xs text-muted-foreground">
                  {dataHora(n.emitida_em)} · <span className={cor[n.status]}>{nomeStatus[n.status]}</span>
                  {n.motivo && n.status !== 'autorizada' && ` · ${n.motivo}`}
                </p>
                {n.status === 'rejeitada' && n.motivo?.startsWith('539') && (
                  <p className="mt-1 text-xs">
                    Este número já foi usado por outro sistema da loja. Em Ajustes → Nota fiscal, troque para uma série que nunca foi usada (ex.: 2), salve e toque em Tentar de
                    novo.
                  </p>
                )}
              </div>
              {n.status !== 'rejeitada' && n.status !== 'denegada' && (
                <Button asChild size="sm" variant="outline">
                  <Link to="/nota/$chave" params={{ chave: n.chave }}>
                    <Printer />
                    DANFE
                  </Link>
                </Button>
              )}
              {fiscal && n.status === 'rejeitada' && n.payload && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => tentarDeNovo(n)}>
                  <RefreshCw />
                  Tentar de novo
                </Button>
              )}
              {fiscal && dono && n.status === 'autorizada' && (
                <Button size="sm" variant="outline" onClick={() => setCancelando(n)}>
                  <Ban />
                  Cancelar
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      <Modal open={!!cancelando} onClose={() => setCancelando(null)} title={`Cancelar a nota nº ${cancelando?.numero ?? ''}`}>
        {cancelando && (
          <Justificar
            aviso={horas(cancelando.autorizada_em ?? cancelando.emitida_em) > 0.5 ? 'Passou de 30 minutos: a SEFAZ pode recusar o cancelamento.' : null}
            botao="Cancelar nota"
            busy={busy}
            onConfirmar={(j) => acao(() => fiscal!.cancelar(cancelando.chave, j).then(() => setCancelando(null)), 'Nota cancelada')}
          />
        )}
      </Modal>
      <Modal open={inutilizando} onClose={() => setInutilizando(false)} title="Inutilizar números pulados">
        <Inutilizar
          busy={busy}
          onConfirmar={(i, f, j) =>
            acao(async () => {
              const r = await fiscal!.inutilizar(i, f, j);
              await fazer('registrar_inutilizacao', { p: { loja_id: loja.id, ...r, justificativa: j } }).catch(() => undefined);
              setInutilizando(false);
            }, 'Números inutilizados')
          }
        />
      </Modal>
    </>
  );
}

function Justificar({ aviso, botao, busy, onConfirmar }: { aviso: string | null; botao: string; busy: boolean; onConfirmar: (j: string) => void }) {
  const [j, setJ] = useState('');
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (j.trim().length < 15) return void toast.error('Escreva o motivo com pelo menos 15 letras');
        onConfirmar(j.trim());
      }}
    >
      {aviso && <p className="text-sm text-destructive">{aviso}</p>}
      <Field label="Motivo (vai para a SEFAZ)">
        <Input value={j} onChange={(e) => setJ(e.target.value)} placeholder="Ex.: cliente desistiu da compra" maxLength={255} />
      </Field>
      <p className="text-xs text-muted-foreground">O estoque e o caixa não mudam: se a venda também foi desfeita, faça a devolução no comprovante.</p>
      <Submit busy={busy}>{botao}</Submit>
    </form>
  );
}

function Inutilizar({ busy, onConfirmar }: { busy: boolean; onConfirmar: (i: number, f: number, j: string) => void }) {
  const [i, setI] = useState('');
  const [f, setF] = useState('');
  const [j, setJ] = useState('');
  function enviar(e: FormEvent) {
    e.preventDefault();
    const [a, b] = [Number(i), Number(f || i)];
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < a) return void toast.error('Informe os números (do menor para o maior)');
    if (j.trim().length < 15) return void toast.error('Escreva o motivo com pelo menos 15 letras');
    onConfirmar(a, b, j.trim());
  }
  return (
    <form className="grid gap-3" onSubmit={enviar}>
      <p className="text-sm text-muted-foreground">Use quando um número de nota ficou sem uso (o programa travou, por exemplo). Não serve para nota já emitida.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Do número">
          <Input inputMode="numeric" value={i} onChange={(e) => setI(e.target.value)} />
        </Field>
        <Field label="Até o número">
          <Input inputMode="numeric" value={f} onChange={(e) => setF(e.target.value)} placeholder={i} />
        </Field>
      </div>
      <Field label="Motivo">
        <Input value={j} onChange={(e) => setJ(e.target.value)} placeholder="Ex.: numeração pulada por falha no sistema" maxLength={255} />
      </Field>
      <Submit busy={busy}>Inutilizar</Submit>
    </form>
  );
}

// ===== DANFE NFC-e (80 mm) =====
function Danfe() {
  const { chave } = notaRoute.useParams();
  const { data, isPending, error } = useQuery({
    queryKey: ['fiscal', 'nota', chave],
    queryFn: async () => {
      const local = fiscal ? await fiscal.nota(chave) : null;
      if (local?.xml) return { status: local.status, xml: local.xml };
      const [n] = await tabela<{ status: string; xml: string | null }>('notas_fiscais', (q) => q.eq('chave', chave), 'status, xml');
      if (!n?.xml) throw new Error('O XML desta nota está no computador que emitiu');
      return { status: n.status, xml: n.xml };
    },
  });
  const [qr, setQr] = useState('');
  const nota = data ? lerNFCe(data.xml) : null;
  useEffect(() => {
    if (nota?.qrCode) void import('qrcode').then((m) => m.default.toDataURL(nota.qrCode, { margin: 0, width: 300, errorCorrectionLevel: 'M' }))
      .then(setQr);
  }, [nota?.qrCode]);
  if (isPending) return <Loading />;
  if (error || !nota) return <Empty title="Nota não encontrada" description={error?.message} />;
  const linha = (a: string, b: string) => (
    <div className="receipt-line">
      <span>{a}</span>
      <span>{b}</span>
    </div>
  );

  return (
    <>
      <div className="no-print mb-4 flex justify-center">
        <Button className="h-12" onClick={() => void imprimirComprovante()}>
          <Printer />
          Imprimir
        </Button>
      </div>
      <div className="receipt text-[11px] leading-tight">
        <p className="text-center font-semibold">{nota.emitente.razao}</p>
        <p className="text-center">
          CNPJ {nota.emitente.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')} · IE {nota.emitente.ie}
        </p>
        <p className="text-center">{nota.emitente.endereco}</p>
        <p className="mt-2 border-t border-dashed pt-2 text-center font-semibold">Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica</p>
        {nota.homologacao && <p className="text-center font-semibold">EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO - SEM VALOR FISCAL</p>}
        {nota.contingencia && <p className="text-center font-semibold">EMITIDA EM CONTINGÊNCIA</p>}
        {data.status === 'cancelada' && <p className="text-center text-base font-bold">NOTA CANCELADA</p>}

        <div className="mt-2 border-t border-dashed pt-2">
          {nota.itens.map((i, k) => (
            <div key={k} className="mb-1">
              <p>
                {i.codigo} {i.nome}
              </p>
              {linha(`${quantidade(i.quantidade)} ${i.unidade} x ${dinheiro(i.unitario)}`, dinheiro(i.total))}
            </div>
          ))}
        </div>
        <div className="mt-2 border-t border-dashed pt-2">
          {linha('Qtd. total de itens', String(nota.itens.length))}
          {linha('Valor total R$', dinheiro(nota.subtotal))}
          {nota.desconto > 0 && linha('Descontos R$', dinheiro(nota.desconto))}
          <div className="receipt-line font-semibold">
            <span>Valor a pagar R$</span>
            <span>{dinheiro(nota.total)}</span>
          </div>
          {linha('FORMA DE PAGAMENTO', 'VALOR PAGO R$')}
          {nota.pagamentos.map((p, k) => (
            <div key={k}>{linha(p.forma, dinheiro(p.valor))}</div>
          ))}
          {nota.troco > 0 && linha('Troco R$', dinheiro(nota.troco))}
          {nota.tributos > 0 && (
            <p className="mt-1">Informação dos Tributos Totais Incidentes (Lei Federal 12.741/2012): {dinheiro(nota.tributos)}</p>
          )}
        </div>
        <div className="mt-2 border-t border-dashed pt-2 text-center">
          <p>Consulte pela Chave de Acesso em {nota.urlChave}</p>
          <p className="font-mono">{chaveEmGrupos(nota.chave)}</p>
          <p className="mt-1">{nota.cpf ? `CONSUMIDOR CPF: ${nota.cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')}` : 'CONSUMIDOR NÃO IDENTIFICADO'}</p>
          <p className="mt-1 font-semibold">
            NFC-e nº {String(nota.numero).padStart(9, '0')} Série {String(nota.serie).padStart(3, '0')} {dataHora(nota.emissao)}
          </p>
          {nota.protocolo ? (
            <p>
              Protocolo de autorização: {nota.protocolo} {nota.autorizada && dataHora(nota.autorizada)}
            </p>
          ) : (
            <p className="font-semibold">Pendente de autorização</p>
          )}
          {qr && <img src={qr} alt="QR Code da consulta" className="mx-auto mt-2 size-36" />}
          {nota.infCpl && <p className="mt-2">{nota.infCpl}</p>}
        </div>
      </div>
    </>
  );
}
