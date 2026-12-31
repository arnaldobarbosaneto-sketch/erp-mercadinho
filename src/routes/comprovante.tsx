import { createRoute, Link, useNavigate } from '@tanstack/react-router';
import { imprimirComprovante } from '@/features/erp/desktop';
import { PedirAvaliacao } from '@/features/erp/avaliacao';
import { appRoute } from './root';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { ArrowLeftRight, FileText, Printer, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { operar } from '@/features/erp/api';
import { lerValor, rodar } from '@/features/erp/acoes';
import { comprovanteQuery } from '@/features/erp/queries';
import { cnpjBR, Cupom, enderecoDaLoja, LinhaCupom, TopoCupom } from '@/features/erp/documentos';
import { cartKey, centavos, dataHora, dinheiro, numero, quantidade, valorPuro } from '@/features/erp/format';
import { formaLabel, formas, type Forma } from '@/features/erp/model';
import { useLoja } from '@/features/erp/loja';
import { MandarCupom } from '@/features/erp/cupom-whatsapp';
import { trocaKey } from '@/features/erp/troca';
import { Empty, Field, Loading, Modal } from '@/features/erp/shared';
import { tabela } from '@/features/erp/avancado';
import { emitirNota, fiscal, itemDaNota, semNcm, type NotaLocal } from '@/features/erp/fiscal';
import { estadoFiscalQuery } from '@/features/erp/fiscal-ajustes';
import { useAssinatura } from '@/features/erp/assinatura';

export const comprovanteRoute = createRoute({
  getParentRoute: () => appRoute,
  path: 'comprovante/$id',
  component: Comprovante,
});

type Dados = Awaited<ReturnType<NonNullable<ReturnType<typeof comprovanteQuery>['queryFn']>>>;

const devolvidoDe = (i: Dados['itens'][number]) => i.devolucao_itens.reduce((s, d) => s + d.quantidade, 0);
const restanteDe = (i: Dados['itens'][number]) => Math.round((i.quantidade - devolvidoDe(i)) * 1e6) / 1e6;

function Comprovante() {
  const { id } = comprovanteRoute.useParams();
  const { data, isPending, error } = useQuery(comprovanteQuery(id));
  const { lojas } = useLoja();
  const [devolvendo, setDevolvendo] = useState<'devolver' | 'trocar' | null>(null);
  if (isPending) return <Loading />;
  if (error) return <Empty title="Comprovante não encontrado" description={error.message} />;
  const { venda, itens } = data;
  const pagamentos = venda.venda_pagamentos;
  const podeDevolver = !venda.cancelada_em && itens.some((i) => restanteDe(i) > 0);
  const loja = lojas.find((l) => l.id === venda.loja_id);
  const linha = (nome: string, valor: string) => <LinhaCupom nome={nome} valor={valor} />;

  return (
    <>
      <div className="no-print mb-4 flex flex-wrap justify-center gap-2">
        <Button className="h-12" onClick={() => void imprimirComprovante()}>
          <Printer />
          Imprimir
        </Button>
        <MandarCupom vendaId={venda.id} />
        {!venda.cancelada_em && <NotaDaVenda venda={venda} itens={itens} />}
        {!venda.cancelada_em && <PedirAvaliacao venda={venda} loja={venda.lojas?.nome ?? ''} telefone={venda.clientes?.telefone} />}
        {podeDevolver && (
          <>
            <Button variant="outline" className="h-12" onClick={() => setDevolvendo('devolver')}>
              <Undo2 />
              Devolver itens
            </Button>
            <Button variant="outline" className="h-12" onClick={() => setDevolvendo('trocar')}>
              <ArrowLeftRight />
              Trocar itens
            </Button>
          </>
        )}
      </div>
      <Cupom>
        <TopoCupom>
          <h2>{venda.lojas?.nome}</h2>
          {loja?.cnpj && <p>CNPJ {cnpjBR(loja.cnpj)}</p>}
          {loja && <p>{enderecoDaLoja(loja)}</p>}
          {loja?.whatsapp && <p>WhatsApp {loja.whatsapp}</p>}
          {venda.cancelada_em && <h2 className="mt-1">VENDA CANCELADA</h2>}
        </TopoCupom>
        <div className="receipt-divider" />
        {linha('Comprovante', dataHora(venda.criado_em))}
        <div className="receipt-divider" />
        {itens.map((i) => {
          const cheio = centavos(i.preco_unitario * i.quantidade);
          return (
            <div key={i.id}>
              <LinhaCupom
                nome={
                  <>
                    {i.descricao}{' '}
                    <span className="whitespace-nowrap">
                      {quantidade(i.quantidade)} x {valorPuro(i.preco_unitario)}
                    </span>
                  </>
                }
                valor={valorPuro(cheio)}
              />
              {cheio > i.total && linha('  Promoção', `- ${valorPuro(centavos(cheio - i.total))}`)}
            </div>
          );
        })}
        <div className="receipt-divider" />
        {venda.desconto > 0 && linha('Subtotal', dinheiro(venda.subtotal))}
        {venda.desconto > 0 && linha('Desconto', `- ${dinheiro(venda.desconto)}`)}
        <LinhaCupom className="receipt-total" nome="TOTAL" valor={dinheiro(venda.total)} />
        {pagamentos.length > 1
          ? pagamentos.map((p) => <div key={p.forma}>{linha(formaLabel(p.forma), dinheiro(p.valor))}</div>)
          : linha('Pagamento', formaLabel(venda.forma_pagamento))}
        {venda.valor_recebido != null && (
          <LinhaCupom nome={`Recebido em dinheiro ${dinheiro(venda.valor_recebido)}`} valor={`Troco ${dinheiro(venda.troco)}`} />
        )}
        {venda.clientes?.nome && linha('Cliente', venda.clientes.nome)}
        {venda.devolucoes.length > 0 && (
          <>
            <div className="receipt-divider" />
            {venda.devolucoes.map((d) => (
              <div key={d.id} className="mb-1">
                <p>Devolução {dataHora(d.criado_em)}</p>
                {linha(`  ${d.forma === 'fiado' ? 'Crédito no fiado' : formaLabel(d.forma)}`, `- ${dinheiro(d.valor)}`)}
              </div>
            ))}
          </>
        )}
        <div className="receipt-divider" />
        <p className="text-center">
          Obrigado pela preferência!
          <br />
          <b>NÃO É DOCUMENTO FISCAL</b>
        </p>
      </Cupom>
      <Modal
        open={devolvendo !== null}
        onClose={() => setDevolvendo(null)}
        title={devolvendo === 'trocar' ? 'Trocar itens' : 'Devolver itens'}
        description={
          devolvendo === 'trocar'
            ? 'Escolha o que o cliente devolveu. O valor vira crédito na venda nova, no PDV.'
            : 'A mercadoria volta para o estoque desta loja.'
        }
      >
        {devolvendo && <Devolucao dados={data} trocar={devolvendo === 'trocar'} onPronto={() => setDevolvendo(null)} />}
      </Modal>
    </>
  );
}

function Devolucao({ dados, trocar, onPronto }: { dados: Dados; trocar: boolean; onPronto: () => void }) {
  const navigate = useNavigate();
  const { user } = comprovanteRoute.useRouteContext();
  const qc = useQueryClient();
  const { loja } = useLoja();
  const { venda, itens } = dados;
  const teveFiado = venda.venda_pagamentos.some((p) => p.forma === 'fiado');
  const [qtds, setQtds] = useState<Record<string, string>>({});
  const [forma, setForma] = useState<Forma>(teveFiado && venda.cliente_id ? 'fiado' : 'dinheiro');
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);

  // mesma conta do banco: valor pago no item, com o desconto da venda rateado
  const fator = venda.subtotal > 0 ? venda.total / venda.subtotal : 0;
  const jaDevolvido = venda.devolucoes.reduce((s, d) => s + d.valor, 0);
  const valorDe = (i: (typeof itens)[number]) => {
    const q = numero(qtds[i.id] ?? '');
    return Number.isFinite(q) && q > 0 ? centavos((i.total * q * fator) / i.quantidade) : 0;
  };
  const estimado = Math.min(centavos(itens.reduce((s, i) => s + valorDe(i), 0)), centavos(venda.total - jaDevolvido));
  const opcoes = formas.filter((f) => f.value !== 'fiado' || venda.cliente_id);

  async function confirmar() {
    if (busy) return;
    const lista: { venda_item_id: string; quantidade: number }[] = [];
    for (const i of itens) {
      const txt = (qtds[i.id] ?? '').trim();
      if (!txt) continue;
      const q = lerValor(txt, `Quantidade de ${i.descricao}`);
      if (q === null) return;
      if (q > 0) lista.push({ venda_item_id: i.id, quantidade: q });
    }
    if (lista.length === 0) return void toast.error('Informe quanto voltou de cada item');
    if (trocar) {
      // nada é gravado aqui: a troca só acontece quando a venda nova for confirmada no PDV
      try {
        localStorage.setItem(trocaKey(user.id), JSON.stringify({ vendaId: venda.id, itens: lista, valor: estimado, quando: venda.criado_em }));
        localStorage.setItem(cartKey(user.id), '[]'); // a troca começa com o carrinho vazio
      } catch {
        return void toast.error('Não foi possível guardar a troca neste aparelho');
      }
      return void navigate({ to: '/vender' });
    }
    setBusy(true);
    const r = await rodar(() => operar({ data: { action: 'devolver', lojaId: loja.id, vendaId: venda.id, itens: lista, forma, motivo } }));
    setBusy(false);
    if (!r.ok) return;
    toast.success(forma === 'fiado' ? 'Devolução lançada como crédito no fiado' : 'Devolução registrada');
    void qc.invalidateQueries({ queryKey: ['erp'] });
    onPronto();
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        {itens.map((i) => {
          const resta = restanteDe(i);
          const kg = i.produtos?.unidade === 'KG';
          return (
            <div key={i.id} className="grid grid-cols-[minmax(0,1fr)_6.5rem] items-center gap-3 rounded-lg border p-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{i.descricao}</p>
                <p className="text-xs text-muted-foreground">
                  Vendido {quantidade(i.quantidade)}
                  {devolvidoDe(i) > 0 && ` · já devolvido ${quantidade(devolvidoDe(i))}`}
                </p>
              </div>
              {resta > 0 ? (
                <div className="grid gap-1">
                  <Input
                    aria-label={`Quantidade devolvida de ${i.descricao}`}
                    inputMode={kg ? 'decimal' : 'numeric'}
                    value={qtds[i.id] ?? ''}
                    onChange={(e) => setQtds((q) => ({ ...q, [i.id]: e.target.value }))}
                    placeholder="0"
                  />
                  <button type="button" className="text-xs text-primary underline" onClick={() => setQtds((q) => ({ ...q, [i.id]: quantidade(resta) }))}>
                    tudo ({quantidade(resta)})
                  </button>
                </div>
              ) : (
                <span className="text-right text-xs text-muted-foreground">devolvido</span>
              )}
            </div>
          );
        })}
      </div>

      {!trocar && (
        <div className="grid gap-2">
          <p className="text-sm font-medium">Como o valor volta para o cliente</p>
          <div className="payment-grid">
            {opcoes.map((f) => (
              <Button key={f.value} type="button" className="h-12" variant={forma === f.value ? 'default' : 'outline'} onClick={() => setForma(f.value)}>
                {f.value === 'fiado' ? 'Crédito no fiado' : f.label}
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {forma === 'dinheiro'
              ? 'O dinheiro sai da gaveta do caixa aberto.'
              : forma === 'fiado'
                ? `Abate da conta de ${venda.clientes?.nome ?? 'cliente'}.`
                : 'Faça o estorno no banco ou na maquininha; aqui fica só o registro.'}
          </p>
        </div>
      )}

      {!trocar && (
        <Field label="Motivo (opcional)">
          <Input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: produto vencido" />
        </Field>
      )}

      <Button className="h-12" disabled={busy} onClick={confirmar}>
        {trocar ? `Usar ${dinheiro(estimado)} na venda nova` : `Devolver ${dinheiro(estimado)}`}
      </Button>
    </div>
  );
}

// NFC-e da venda: imprime a que já saiu ou emite agora (venda feita no celular, ou sem NCM na hora)
function NotaDaVenda({ venda, itens }: { venda: Dados['venda']; itens: Dados['itens'] }) {
  const planoComNota = useAssinatura().a?.nfce !== false;
  const qc = useQueryClient();
  const estado = useQuery(estadoFiscalQuery);
  const notas = useQuery({
    queryKey: ['fiscal', 'da-venda', venda.id],
    queryFn: async () => {
      const locais = fiscal ? (await fiscal.notas()).filter((n) => n.venda_id === venda.id || (venda.chave && n.venda_chave === venda.chave)) : [];
      const banco = await tabela<NotaLocal>('notas_fiscais', (q) => q.eq('venda_id', venda.id), 'chave, status').catch(() => []);
      return [...locais, ...banco.filter((b) => !locais.some((l) => l.chave === b.chave))];
    },
  });
  const [busy, setBusy] = useState(false);
  const valida = notas.data?.find((n) => n.status === 'autorizada' || n.status === 'contingencia');
  if (valida)
    return (
      <Button asChild variant="outline" className="h-12">
        <Link to="/nota/$chave" params={{ chave: valida.chave }}>
          <FileText />
          Nota fiscal
        </Link>
      </Button>
    );
  if (!planoComNota || !estado.data?.pronto || estado.data.config?.loja_id !== venda.loja_id || notas.isPending) return null;

  async function emitir() {
    if (busy) return;
    // só o que não voltou entra na nota
    const lista = itens
      .map((i) => {
        const resta = i.quantidade - i.devolucao_itens.reduce((t, d) => t + d.quantidade, 0);
        return resta > 0 && i.produtos ? itemDaNota(i.produtos, resta, centavos((i.total * resta) / i.quantidade)) : null;
      })
      .filter((x): x is NonNullable<typeof x> => !!x);
    if (lista.length < itens.length) return void toast.error('Venda com devolução: a nota fiscal precisa sair antes da devolução');
    const falta = semNcm(lista);
    if (falta.length) return void toast.error(`Sem NCM: ${falta.join(', ')}. Preencha em Produtos.`);
    setBusy(true);
    const r = await emitirNota({
      loja_id: venda.loja_id,
      venda_id: venda.id,
      venda_chave: venda.chave,
      itens: lista,
      desconto: Number(venda.desconto),
      pagamentos: venda.venda_pagamentos.map((p) => ({
        forma: p.forma,
        valor: p.forma === 'dinheiro' ? centavos(Number(p.valor) + Number(venda.troco)) : Number(p.valor),
      })),
    });
    if ('erro' in r) toast.error(r.erro);
    else if (r.status === 'autorizada' || r.status === 'contingencia')
      toast.success(r.status === 'autorizada' ? 'Nota fiscal autorizada' : 'Nota emitida sem internet: será transmitida depois');
    else toast.error(`Nota ${r.status}: ${r.motivo}`);
    await qc.invalidateQueries({ queryKey: ['fiscal'] });
    setBusy(false); // só depois de a nota aparecer: antes disso o botão emitiria outra
  }
  return (
    <Button variant="outline" className="h-12" disabled={busy} onClick={emitir}>
      <FileText />
      Emitir nota fiscal
    </Button>
  );
}
