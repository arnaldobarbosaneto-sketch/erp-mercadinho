import { Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getPlanos, informarPagamento, linkMensalidade, minhaAssinatura, type Assinatura, type ContaPlataforma, type Situacao } from './api';
import { rodar } from './acoes';
import { useAcesso } from './acesso';
import { dataBR, dataHora, dinheiro, hoje, primeiroNome } from './format';
import { pixCopiaECola } from './pix';
import { Modal } from './shared';

// Se a 020 não rodou ou a internet caiu, a resposta guardada (ou "ok") vale: nunca trava por erro de rede.
export const assinaturaQuery = { queryKey: ['erp', 'assinatura'], queryFn: minhaAssinatura, staleTime: 60 * 60_000, retry: false } as const;

const dias = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000);

// recalcula com a data de hoje: a resposta guardada pode ter dias (o celular pode passar dias sem internet)
export function situacaoHoje(a: Pick<Assinatura, 'status' | 'vence_em' | 'aviso_em' | 'bloqueio_em'>, dia = hoje()): Situacao {
  if (a.status === 'cortesia') return 'ok';
  if (a.status === 'cancelada') return 'bloqueada';
  if (dia < a.aviso_em) return 'ok';
  if (dia <= a.vence_em) return 'avisar';
  if (dia <= a.bloqueio_em) return 'atrasada';
  return 'bloqueada';
}

export function useAssinatura() {
  const { data, isPending } = useQuery(assinaturaQuery);
  return { a: data, situacao: isPending ? undefined : data ? situacaoHoje(data) : 'ok' };
}

const nomeStatus = { teste: 'Aguardando o primeiro pagamento', ativa: 'Ativa', cortesia: 'Cortesia', cancelada: 'Cancelada' } as const;

// faixa no topo: perto de vencer (só o dono), atrasada e só consulta (todos)
export function AvisoAssinatura() {
  const { a, situacao } = useAssinatura();
  const dono = useAcesso().papel === 'dono';
  if (!a || !situacao || situacao === 'ok' || (situacao === 'avisar' && !dono)) return null;
  const faltam = dias(hoje(), a.vence_em);
  const texto =
    situacao === 'avisar'
      ? a.status === 'teste'
        ? `Seu acesso termina ${faltam === 0 ? 'hoje' : `em ${faltam} dia(s)`}. Escolha um plano para continuar vendendo.`
        : `Sua mensalidade vence ${faltam === 0 ? 'hoje' : `em ${faltam} dia(s), ${dataBR(a.vence_em)}`}.`
      : situacao === 'atrasada'
        ? `Mensalidade vencida em ${dataBR(a.vence_em)}. A partir de ${dataBR(a.bloqueio_em)} o sistema fica só para consulta.`
        : a.status === 'teste'
          ? 'Escolha um plano para começar a vender. Enquanto isso, você já pode cadastrar os produtos.'
          : 'Sistema só para consulta: vender e abrir caixa voltam assim que o pagamento for confirmado.';
  const cor = situacao === 'avisar' ? 'bg-warning-soft' : 'bg-destructive text-white';
  const conteudo = (
    <>
      {texto}
      {dono && <b className="ml-1 underline">{a.informado ? 'Pagamento avisado, aguardando confirmação.' : 'Pagar agora'}</b>}
    </>
  );
  return dono ? (
    <Link to="/ajustes" className={`no-print block px-4 py-2 text-center text-sm ${cor}`}>
      {conteudo}
    </Link>
  ) : (
    <p className={`no-print px-4 py-2 text-center text-sm ${cor}`}>{texto} Fale com o dono da loja.</p>
  );
}

const rotasTravadas = ['/vender', '/caixa'];

// Só consulta: Vender e Caixa ficam fechados; o resto (vendas, relatórios, exportar) continua aberto.
// Tela que já estava aberta quando venceu não fecha: nunca corta uma venda no meio.
// shortcut: a trava é só no aparelho (o banco ainda aceita vendas), para não perder a fila de vendas sem internet; travar no banco se alguém burlar.
export function TravaAssinatura({ path, children }: { path: string; children: ReactNode }) {
  const { situacao } = useAssinatura();
  const travaAqui = situacao === 'bloqueada' && rotasTravadas.some((r) => path === r || path.startsWith(`${r}/`));
  const [aberta, setAberta] = useState<string | null>(null);
  useEffect(() => {
    if (situacao && !travaAqui) setAberta(path);
  }, [path, situacao, travaAqui]);
  if (travaAqui && aberta !== path) return <TelaSoConsulta />;
  return children;
}

function TelaSoConsulta() {
  const nova = useAssinatura().a?.status === 'teste';
  const dono = useAcesso().papel === 'dono';
  const [pagar, setPagar] = useState(false);
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-12 text-center">
      <Lock className="size-12 text-muted-foreground" />
      <h1 className="mt-4 text-2xl font-semibold">{nova ? 'Escolha um plano para vender' : 'Sistema só para consulta'}</h1>
      <p className="mt-2 text-muted-foreground">
        {nova
          ? 'O caixa abre assim que o pagamento for confirmado. Enquanto isso, você já pode cadastrar produtos, clientes e fornecedores.'
          : 'A mensalidade está vencida. Você ainda pode ver vendas, relatórios e exportar tudo. Vender e abrir caixa voltam assim que o pagamento for confirmado.'}
      </p>
      <div className="mt-6 grid w-full gap-3">
        {dono ? (
          <Button className="h-12" onClick={() => setPagar(true)}>
            Pagar agora
          </Button>
        ) : (
          <p className="text-sm">Fale com o dono da loja para regularizar.</p>
        )}
        <Button asChild variant="outline">
          <Link to="/vendas">Ver vendas</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/exportar">Exportar meus dados</Link>
        </Button>
      </div>
      <PagarModal open={pagar} onClose={() => setPagar(false)} />
    </div>
  );
}

function PagarModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  // no programa do Windows o pagamento abre no navegador: guarda o vencimento de antes e confere até ele mudar
  const [esperando, setEsperando] = useState('');
  const { data: a } = useQuery({ ...assinaturaQuery, refetchInterval: esperando && open ? 5000 : false });
  const planos = useQuery({ queryKey: ['erp', 'planos'], queryFn: getPlanos, enabled: open });
  const [planoId, setPlanoId] = useState<number | undefined>();
  const [meses, setMeses] = useState(1);
  const [img, setImg] = useState('');
  const [busy, setBusy] = useState(false);
  const pagos = (planos.data ?? []).filter((p) => p.preco > 0);
  const plano = pagos.find((p) => p.id === (planoId ?? a?.plano_id)) ?? pagos[0];
  const lojas = a?.lojas ?? 1; // preço por loja
  const valor = plano ? Math.round(plano.preco * lojas * meses * 100) / 100 : 0;
  const codigo = !a?.online && a?.pix_chave && valor > 0 ? pixCopiaECola({ chave: a.pix_chave, nome: a.pix_nome || 'Mensalidade', cidade: a.pix_cidade || '', valor }) : '';
  useEffect(() => {
    if (codigo) void import('qrcode').then((m) => m.default.toDataURL(codigo, { margin: 1, width: 320 }))
      .then(setImg);
  }, [codigo]);

  useEffect(() => {
    if (!esperando || !a || a.vence_em === esperando) return;
    setEsperando('');
    toast.success(`Pagamento confirmado! Vence em ${dataBR(a.vence_em)}.`);
    onClose();
  }, [a, esperando, onClose]);

  async function pagarOnline() {
    if (!plano || !a) return;
    setBusy(true);
    const r = await rodar(() => linkMensalidade({ data: { meses, planoId: plano.id } }));
    setBusy(false);
    if (!r.ok || !r.data) return;
    if (!('erpDesktop' in window)) return location.assign(r.data);
    setEsperando(a.vence_em);
    window.open(r.data);
  }

  async function jaPaguei() {
    if (!plano) return;
    setBusy(true);
    const r = await rodar(() => informarPagamento({ data: { meses, planoId: plano.id } }));
    setBusy(false);
    if (!r.ok) return;
    toast.success('Pronto! Avisamos o pagamento. Assim que for confirmado, a data de vencimento muda.');
    await qc.invalidateQueries({ queryKey: ['erp', 'assinatura'] });
    onClose();
  }

  return (
    <Modal open={open} onClose={onClose} title="Pagar a mensalidade" description={a?.online ? 'Pague por Pix ou cartão na página da InfinitePay. O sistema libera sozinho.' : 'Pague o Pix no app do banco e depois toque em Já paguei.'}>
      <div className="grid gap-4">
        <div className="grid gap-2">
          <p className="text-sm font-medium">Plano</p>
          {pagos.map((p) => (
            <label key={p.id} className="flex items-center gap-3 rounded-md border p-3 text-sm">
              <input type="radio" name="plano" checked={plano?.id === p.id} onChange={() => setPlanoId(p.id)} />
              <span className="flex-1">
                <b>{p.nome}</b> · {p.nfce === undefined ? (p.max_lojas === null ? 'lojas sem limite' : p.max_lojas === 1 ? '1 loja' : `até ${p.max_lojas} lojas`) : p.nfce ? 'com nota fiscal' : 'sem nota fiscal'}
              </span>
              <span>{dinheiro(p.preco)}/mês{p.nfce !== undefined && ' por loja'}</span>
            </label>
          ))}
        </div>
        {lojas > 1 && <p className="text-sm text-muted-foreground">{lojas} lojas × {dinheiro(plano?.preco ?? 0)} por mês.</p>}
        <div className="grid grid-cols-4 gap-2" role="group" aria-label="Meses">
          {[1, 3, 6, 12].map((m) => (
            <Button key={m} variant={m === meses ? 'default' : 'outline'} onClick={() => setMeses(m)}>
              {m === 1 ? '1 mês' : `${m} meses`}
            </Button>
          ))}
        </div>
        {a?.online ? (
          <>
            <p className="text-center text-2xl font-semibold">{dinheiro(valor)}</p>
            <Button className="h-11" disabled={busy || !plano} onClick={pagarOnline}>
              {busy ? 'Abrindo...' : esperando ? 'Abrir o pagamento de novo' : 'Ir para o pagamento'}
            </Button>
            {esperando && <p className="text-center text-sm text-muted-foreground" role="status">Pague na página que abriu no navegador. Esta tela atualiza sozinha.</p>}
          </>
        ) : !a?.pix_chave ? (
          <p className="text-sm text-muted-foreground">A chave Pix para pagamento ainda não foi cadastrada. Fale com o suporte.</p>
        ) : (
          <div className="grid justify-items-center gap-3">
            {img && <img src={img} alt={`QR code do Pix de ${dinheiro(valor)}`} className="size-56" />}
            <p className="text-2xl font-semibold">{dinheiro(valor)}</p>
            <Button
              variant="outline"
              onClick={() =>
                navigator.clipboard.writeText(codigo).then(
                  () => toast.success('Código Pix copiado'),
                  () => toast.error('Não deu para copiar neste aparelho'),
                )
              }
            >
              Copiar o Pix copia e cola
            </Button>
          </div>
        )}
        {!a?.online && (
          <Button className="h-11" disabled={busy || !plano || !a?.pix_chave || a.informado} onClick={jaPaguei}>
            {a?.informado ? 'Pagamento já avisado' : 'Já paguei'}
          </Button>
        )}
      </div>
    </Modal>
  );
}

// cartão em Ajustes (só o dono)
export function AjustesAssinatura() {
  useQuery({ ...assinaturaQuery, refetchOnMount: 'always' }); // na volta do pagamento, a resposta guardada ainda é a velha
  const { a, situacao } = useAssinatura();
  const [pagar, setPagar] = useState(false);
  if (!a) return null;
  return (
    <section className="metric-card mb-4 grid max-w-xl gap-3" id="assinatura">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">Assinatura</h3>
          <p className="text-sm text-muted-foreground">
            {a.status === 'cortesia'
              ? 'Conta cortesia: sem mensalidade.'
              : `${nomeStatus[a.status]} · plano ${a.plano ?? '-'}${a.preco ? ` (${dinheiro(a.mensal ?? a.preco)}/mês${(a.lojas ?? 1) > 1 ? `, ${a.lojas} lojas` : ''})` : ''}${a.status === 'teste' && situacao === 'bloqueada' ? '' : ` · ${situacao === 'bloqueada' ? 'venceu' : 'vence'} em ${dataBR(a.vence_em)}`}`}
          </p>
        </div>
      </div>
      {a.status !== 'cortesia' && (
        <>
          {a.informado ? (
            <p className="rounded-md bg-warning-soft p-3 text-sm">Pagamento avisado. Assim que for confirmado, o vencimento é atualizado.</p>
          ) : (
            <Button onClick={() => setPagar(true)}>Pagar agora</Button>
          )}
          {a.pagamentos.length > 0 && (
            <div className="text-sm">
              <p className="mb-1 font-medium">Pagamentos</p>
              {a.pagamentos.map((p) => (
                <div key={p.informado_em} className="list-row">
                  <span className="flex-1">{dataHora(p.informado_em)}</span>
                  <span className="text-muted-foreground">{p.meses === 1 ? '1 mês' : `${p.meses} meses`}</span>
                  <span className="w-24 text-right">{dinheiro(p.valor)}</span>
                  <span className="w-24 text-right text-muted-foreground">{p.status === 'informado' ? 'aguardando' : p.status}</span>
                </div>
              ))}
            </div>
          )}
          <PagarModal open={pagar} onClose={() => setPagar(false)} />
        </>
      )}
    </section>
  );
}

// Números do negócio a partir das contas (a mensalidade mensal conta só quem paga e não está travado)
/** Mensagem pronta para cobrar a loja; nula quando não há o que cobrar agora. */
export function textoMensalidade(c: Pick<ContaPlataforma, 'nome' | 'lojas' | 'status' | 'situacao' | 'vence_em' | 'mensal' | 'preco'>) {
  if ((c.status !== 'ativa' && c.status !== 'teste') || c.situacao === 'ok') return null;
  const valor = c.mensal ?? c.preco;
  const quanto = valor ? ` (${dinheiro(valor)})` : '';
  const loja = c.lojas?.[0] ?? 'sua loja';
  const quando =
    c.status === 'teste'
      ? `Para a ${loja} começar a vender no Ecila, falta só o primeiro pagamento${quanto}.`
      : `A mensalidade do Ecila da ${loja}${quanto} ${c.situacao === 'avisar' ? 'vence' : 'venceu'} em ${dataBR(c.vence_em)}.`;
  return `Olá${c.nome ? `, ${primeiroNome(c.nome)}` : ''}! Aqui é da Ecila Sistemas. ${quando} Para pagar, abra o Ecila em Ajustes e toque em Pagar agora. Qualquer dúvida, é só chamar.`;
}

export function resumoPlataforma(contas: Pick<ContaPlataforma, 'status' | 'situacao' | 'preco' | 'mensal' | 'ultima_venda'>[], agora = Date.now()) {
  const pagantes = contas.filter((c) => c.status === 'ativa' && c.situacao !== 'bloqueada');
  return {
    contas: contas.length,
    vendendo: contas.filter((c) => c.ultima_venda && agora - Date.parse(c.ultima_venda) < 7 * 86_400_000).length,
    pagantes: pagantes.length,
    teste: contas.filter((c) => c.status === 'teste' && c.situacao !== 'bloqueada').length,
    atrasadas: contas.filter((c) => c.status !== 'cortesia' && c.status !== 'cancelada' && (c.situacao === 'atrasada' || c.situacao === 'bloqueada')).length,
    mensal: Math.round(pagantes.reduce((s, c) => s + (c.mensal ?? c.preco ?? 0), 0) * 100) / 100,
  };
}
