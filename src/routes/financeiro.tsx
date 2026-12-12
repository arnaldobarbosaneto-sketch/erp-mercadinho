import { createRoute } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Camera, Plus } from 'lucide-react';
import { ContasFixas } from '@/features/erp/contas-fixas';
import { lerBoleto } from '@/features/erp/boleto';
import { Scanner } from '@/features/erp/scanner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { contasQuery, dreQuery, fluxoQuery, fornecedoresQuery, lojasQuery } from '@/features/erp/queries';
import { chamar, comAtraso, fazer, tabela } from '@/features/erp/avancado';
import { excluirConta, operar, saveConta } from '@/features/erp/api';
import { dataBR, dinheiro, hoje, numero } from '@/features/erp/format';
import { categoriasPagar, categoriasReceber, formaLabel, formasConta, type Conta, type FormaConta } from '@/features/erp/model';
import { lerValor, rodar } from '@/features/erp/acoes';
import { useLoja } from '@/features/erp/loja';
import { Empty, Field, Loading, Modal, PageHeading, Submit } from '@/features/erp/shared';
import { appRoute } from './root';

export const financeiroRoute = createRoute({ getParentRoute: () => appRoute, path: 'financeiro', component: Financeiro });

const valorTexto = (n: number) => n.toFixed(2).replace('.', ',');
const contasTxt = (n: number) => `${n} ${n === 1 ? 'conta' : 'contas'}`;
// "2026-12" -> 01/12 a 31/12
function doMes(mes: string) {
  const [a, m] = mes.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { inicio: `${mes}-01`, fim: `${mes}-${String(ultimo).padStart(2, '0')}` };
}
const origens: Record<string, string> = {
  vendas: 'Vendas recebidas',
  fiado: 'Fiado recebido',
  contas_recebidas: 'Contas recebidas',
  contas_pagas: 'Contas pagas',
  devolucoes: 'Devoluções a clientes',
};
const saidas = ['contas_pagas', 'devolucoes'];
type ContaComNomes = Conta & { fornecedores: { nome: string } | null; lojas: { nome: string } | null };

function Financeiro() {
  const { loja, ativas } = useLoja();
  const [todas, setTodas] = useState(false);
  const [aba, setAba] = useState<'contas' | 'fixas' | 'fluxo' | 'resultado'>('contas');
  const lojaId = todas ? null : loja.id;

  return (
    <>
      <PageHeading title="Financeiro" description={todas ? 'Todas as lojas.' : loja.nome} />
      {ativas.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-2">
          <Button size="sm" variant={todas ? 'outline' : 'default'} onClick={() => setTodas(false)}>
            {loja.nome}
          </Button>
          <Button size="sm" variant={todas ? 'default' : 'outline'} onClick={() => setTodas(true)}>
            Todas as lojas
          </Button>
        </div>
      )}
      <div className="mb-5 flex gap-2 overflow-x-auto border-b pb-3">
        {(
          [
            ['contas', 'Contas'],
            ['fixas', 'Contas fixas'],
            ['fluxo', 'Fluxo de caixa'],
            ['resultado', 'Resultado'],
          ] as const
        ).map(([id, label]) => (
          <Button key={id} className="shrink-0" variant={aba === id ? 'default' : 'ghost'} onClick={() => setAba(id)}>
            {label}
          </Button>
        ))}
      </div>
      {aba === 'contas' && <Contas lojaId={lojaId} />}
      {aba === 'fixas' && <ContasFixas />}
      {aba === 'fluxo' && <FluxoCaixa lojaId={lojaId} />}
      {aba === 'resultado' && <Resultado lojaId={lojaId} />}
    </>
  );
}

// ---------------- contas ----------------

function Contas({ lojaId }: { lojaId: string | null }) {
  const { data, isPending, error } = useQuery(contasQuery(lojaId));
  const [tipo, setTipo] = useState<'pagar' | 'receber'>('pagar');
  const [pagas, setPagas] = useState(false);
  const [nova, setNova] = useState(false);
  const [abertaId, setAbertaId] = useState<string | null>(null);
  const contas = (data ?? []) as ContaComNomes[];
  const aberta = contas.find((c) => c.id === abertaId) ?? null;
  const h = hoje();
  const lista = contas
    .filter((c) => c.tipo === tipo && (pagas ? c.pago_em !== null : c.pago_em === null))
    .sort((a, b) => (pagas ? (b.pago_em ?? '').localeCompare(a.pago_em ?? '') : a.vencimento.localeCompare(b.vencimento)));
  const abertas = contas.filter((c) => c.tipo === tipo && c.pago_em === null);
  const vencidas = abertas.filter((c) => c.vencimento < h);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button variant={tipo === 'pagar' ? 'default' : 'outline'} onClick={() => setTipo('pagar')}>
          A pagar
        </Button>
        <Button variant={tipo === 'receber' ? 'default' : 'outline'} onClick={() => setTipo('receber')}>
          A receber
        </Button>
        <Button className="ml-auto" onClick={() => setNova(true)}>
          <Plus />
          Nova conta
        </Button>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3">
        <div className="metric-card">
          <p className="text-sm text-muted-foreground">Em aberto</p>
          <p className="metric-value">{dinheiro(abertas.reduce((s, c) => s + c.valor, 0))}</p>
          <p className="text-xs text-muted-foreground">{contasTxt(abertas.length)}</p>
        </div>
        <div className="metric-card">
          <p className="text-sm text-muted-foreground">Vencidas</p>
          <p className={`metric-value ${vencidas.length ? 'text-destructive' : ''}`}>{dinheiro(vencidas.reduce((s, c) => s + c.valor, 0))}</p>
          <p className="text-xs text-muted-foreground">{contasTxt(vencidas.length)}</p>
        </div>
      </div>
      <label className="mb-2 flex w-fit items-center gap-2 text-sm">
        <Switch checked={pagas} onCheckedChange={setPagas} />
        Mostrar {tipo === 'pagar' ? 'pagas' : 'recebidas'}
      </label>
      {isPending ? (
        <Loading />
      ) : error ? (
        <Empty title="Não foi possível carregar as contas" description={error.message} />
      ) : lista.length === 0 ? (
        <Empty title={pagas ? 'Nenhuma conta quitada' : 'Nenhuma conta em aberto'} />
      ) : (
        lista.map((c) => {
          const atrasada = !c.pago_em && c.vencimento < h;
          return (
            <button key={c.id} type="button" className="list-row w-full text-left" onClick={() => setAbertaId(c.id)}>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{c.descricao}</span>
                <span className={`block text-xs ${atrasada ? 'text-destructive' : 'text-muted-foreground'}`}>
                  {c.pago_em
                    ? `${tipo === 'pagar' ? 'Paga' : 'Recebida'} em ${dataBR(c.pago_em)} · ${formaLabel(c.forma_pagamento ?? '')}`
                    : `${atrasada ? 'Venceu' : 'Vence'} em ${dataBR(c.vencimento)}`}
                  {` · ${c.categoria}`}
                  {lojaId === null && c.lojas && ` · ${c.lojas.nome}`}
                </span>
              </span>
              <span className={`font-medium ${atrasada ? 'text-destructive' : ''}`}>{dinheiro(c.valor_pago ?? c.valor)}</span>
            </button>
          );
        })
      )}
      <Modal open={nova} onClose={() => setNova(false)} title={tipo === 'pagar' ? 'Nova conta a pagar' : 'Nova conta a receber'}>
        {nova && <ContaForm key={tipo} tipo={tipo} onFeito={() => setNova(false)} />}
      </Modal>
      <Modal open={aberta !== null} onClose={() => setAbertaId(null)} title={aberta?.descricao ?? ''}>
        {aberta && <ContaDetalhe key={aberta.id + (aberta.pago_em ?? '')} conta={aberta} onFechar={() => setAbertaId(null)} />}
      </Modal>
    </>
  );
}

function ContaForm({ tipo, onFeito }: { tipo: 'pagar' | 'receber'; onFeito: () => void }) {
  const qc = useQueryClient();
  const { loja } = useLoja();
  const fornecedores = useQuery({ ...fornecedoresQuery(), enabled: tipo === 'pagar' });
  const categorias = tipo === 'pagar' ? categoriasPagar.filter((c) => c !== 'Mercadoria') : categoriasReceber;
  const [descricao, setDescricao] = useState('');
  const [categoria, setCategoria] = useState(categorias[0]);
  const [valor, setValor] = useState('');
  const [vencimento, setVencimento] = useState(hoje());
  const [parcelas, setParcelas] = useState('1');
  const [intervalo, setIntervalo] = useState('');
  const [fornecedorId, setFornecedorId] = useState('');
  const [pago, setPago] = useState(false);
  const [forma, setForma] = useState<FormaConta>('pix');
  const [busy, setBusy] = useState(false);
  const [lendo, setLendo] = useState(false);
  const [codigoBoleto, setCodigoBoleto] = useState('');

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const v = lerValor(valor, 'Valor');
    const n = Number(parcelas);
    const dias = intervalo.trim() ? Number(intervalo) : null;
    if (v === null) return;
    if (!Number.isInteger(n) || n < 1) return void toast.error('Número de parcelas inválido');
    if (dias !== null && (!Number.isInteger(dias) || dias < 1)) return void toast.error('Intervalo inválido');
    setBusy(true);
    const r = await rodar(() =>
      operar({
        data: {
          action: 'lancar',
          lojaId: loja.id,
          tipo,
          descricao: descricao.trim(),
          valor: v,
          vencimento,
          parcelas: pago ? 1 : n,
          intervaloDias: dias,
          observacao: codigoBoleto ? `Código do boleto: ${codigoBoleto}` : null,
          categoria,
          fornecedorId: fornecedorId || null,
          pago,
          forma: pago ? forma : null,
        },
      }),
    );
    setBusy(false);
    if (!r.ok) return;
    toast.success(n > 1 && !pago ? `${n} parcelas lançadas` : 'Conta lançada');
    await qc.invalidateQueries({ queryKey: ['erp'] });
    onFeito();
  }

  function usarBoleto(codigo: string) {
    try {
      const b = lerBoleto(codigo);
      setValor(String(b.valor).replace('.', ','));
      if (b.vencimento) setVencimento(b.vencimento);
      if (!descricao.trim()) setDescricao(b.tipo === 'convenio' ? 'Conta de consumo' : 'Boleto');
      setCodigoBoleto(b.codigo);
      toast.success(`Boleto lido: ${dinheiro(b.valor)}${b.vencimento ? `, vence ${dataBR(b.vencimento)}` : ' (confira o vencimento)'}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Boleto ilegível');
    }
  }

  return (
    <form className="grid gap-4" onSubmit={salvar}>
      {tipo === 'pagar' && (
        <div className="flex gap-2">
          <Input
            inputMode="numeric"
            aria-label="Linha digitável do boleto"
            placeholder="Cole a linha digitável do boleto"
            onChange={(e) => e.target.value.replace(/\D/g, '').length >= 44 && usarBoleto(e.target.value)}
          />
          <Button type="button" variant="outline" size="icon" className="size-11 shrink-0" aria-label="Ler boleto pela câmera" onClick={() => setLendo(true)}>
            <Camera />
          </Button>
        </div>
      )}
      <Field label="Descrição *">
        <Input required autoFocus value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder={tipo === 'pagar' ? 'Ex.: Conta de luz' : 'Ex.: Aluguel da sala'} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Categoria">
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            {categorias.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <Field label={pago ? 'Valor *' : 'Valor total *'}>
          <Input required inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
        </Field>
      </div>
      {tipo === 'pagar' && (
        <Field label="Fornecedor">
          <select value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)}>
            <option value="">Nenhum</option>
            {(fornecedores.data ?? []).filter((f) => f.ativo).map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome}
              </option>
            ))}
          </select>
        </Field>
      )}
      <label className="flex items-center justify-between gap-3 text-sm font-medium">
        Já {tipo === 'pagar' ? 'paga' : 'recebida'}
        <Switch checked={pago} onCheckedChange={setPago} />
      </label>
      {pago ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Data">
            <Input type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
          </Field>
          <Field label="Forma">
            <select value={forma} onChange={(e) => setForma(e.target.value as FormaConta)}>
              {formasConta.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-3">
          <Field label="1º vencimento">
            <Input type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
          </Field>
          <Field label="Parcelas">
            <Input inputMode="numeric" value={parcelas} onChange={(e) => setParcelas(e.target.value)} />
          </Field>
          <Field label="A cada (dias)">
            <Input inputMode="numeric" value={intervalo} onChange={(e) => setIntervalo(e.target.value)} placeholder="mês" />
          </Field>
        </div>
      )}
      <Submit busy={busy}>Lançar</Submit>
      <Scanner open={lendo} onClose={() => setLendo(false)} onRead={(c) => (setLendo(false), usarBoleto(c))} />
    </form>
  );
}

function ContaDetalhe({ conta, onFechar }: { conta: ContaComNomes; onFechar: () => void }) {
  const qc = useQueryClient();
  const pagar = conta.tipo === 'pagar';
  const [valor, setValor] = useState(valorTexto(conta.valor));
  const [data, setData] = useState(hoje());
  const [forma, setForma] = useState<FormaConta>('pix');
  const [doCaixa, setDoCaixa] = useState(false);
  const [editando, setEditando] = useState(false);
  const [busy, setBusy] = useState(false);
  const [banco, setBanco] = useState('');
  const [rateando, setRateando] = useState(false);
  const bancos = useQuery({ queryKey: ['erp', 'bancos'], queryFn: () => chamar<{ id: string; nome: string; ativo: boolean }[]>('saldos_bancos') });
  const cfg = useQuery({ queryKey: ['erp', 'financeiro-config'], queryFn: async () => (await tabela<Record<string, unknown>>('financeiro_config'))[0] ?? {} });
  const atraso = Math.round((Date.parse(hoje()) - Date.parse(conta.vencimento)) / 86_400_000);
  const corrigido = comAtraso(conta.valor, atraso, Number(cfg.data?.multa_atraso ?? 2), Number(cfg.data?.juros_mes ?? 1));

  const atualizar = () => qc.invalidateQueries({ queryKey: ['erp'] });

  async function quitar(e: React.FormEvent) {
    e.preventDefault();
    const v = lerValor(valor, 'Valor');
    if (v === null || busy) return;
    setBusy(true);
    const r = await rodar(() =>
      banco && !(forma === 'dinheiro' && doCaixa)
        ? fazer('pagar_pelo_banco', { p_conta_id: conta.id, p_banco: banco, p_forma: forma, p_valor: v, p_data: data })
        : operar({ data: { action: 'pagar', contaId: conta.id, forma, valor: v, data, doCaixa: forma === 'dinheiro' && doCaixa } }),
    );
    setBusy(false);
    if (!r.ok) return;
    toast.success(pagar ? 'Conta paga' : 'Conta recebida');
    await atualizar();
    onFechar();
  }

  async function estornar() {
    if (busy) return;
    setBusy(true);
    const r = await rodar(() => operar({ data: { action: 'estornar', contaId: conta.id } }));
    setBusy(false);
    if (!r.ok) return;
    toast.success('Pagamento desfeito');
    await atualizar();
  }

  async function excluir() {
    if (busy) return;
    setBusy(true);
    const r = await rodar(() => excluirConta({ data: conta.id }));
    setBusy(false);
    if (!r.ok) return;
    toast.success('Conta excluída');
    await atualizar();
    onFechar();
  }

  const info = (
    <div className="grid gap-1 text-sm">
      <p>
        <span className="text-muted-foreground">Valor:</span> <strong>{dinheiro(conta.valor)}</strong>
      </p>
      <p>
        <span className="text-muted-foreground">Vencimento:</span> {dataBR(conta.vencimento)}
      </p>
      <p>
        <span className="text-muted-foreground">Categoria:</span> {conta.categoria}
        {conta.fornecedores && ` · ${conta.fornecedores.nome}`}
      </p>
      {conta.pago_em && (
        <p>
          <span className="text-muted-foreground">{pagar ? 'Paga' : 'Recebida'}:</span> {dinheiro(conta.valor_pago)} em {dataBR(conta.pago_em)} ·{' '}
          {formaLabel(conta.forma_pagamento ?? '')}
          {conta.caixa_movimento_id && ' · pela gaveta do caixa'}
        </p>
      )}
    </div>
  );

  if (conta.pago_em) {
    return (
      <div className="grid gap-5">
        {info}
        <Button variant="outline" className="h-12" disabled={busy} onClick={estornar}>
          Desfazer pagamento
        </Button>
      </div>
    );
  }
  if (editando) return <EditarConta conta={conta} onFeito={() => setEditando(false)} />;
  return (
    <div className="grid gap-5">
      {info}
      <form className="grid gap-4 rounded-lg border p-4" onSubmit={quitar}>
        <p className="font-medium">{pagar ? 'Pagar' : 'Receber'}</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Valor">
            <Input required inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
          </Field>
          <Field label="Data">
            <Input type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </Field>
        </div>
        <Field label="Forma">
          <select value={forma} onChange={(e) => setForma(e.target.value as FormaConta)}>
            {formasConta.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </Field>
        {pagar && atraso > 0 && corrigido > conta.valor && (
          <Button type="button" variant="outline" size="sm" onClick={() => setValor(valorTexto(corrigido))}>
            Vencida há {atraso} dia(s): usar {dinheiro(corrigido)} com multa e juros
          </Button>
        )}
        {(bancos.data ?? []).some((b) => b.ativo) && !(forma === 'dinheiro' && doCaixa) && (
          <Field label={pagar ? 'Saiu de' : 'Entrou em'}>
            <select value={banco} onChange={(e) => setBanco(e.target.value)}>
              <option value="">Não informar</option>
              {(bancos.data ?? []).filter((b) => b.ativo).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nome}
                </option>
              ))}
            </select>
          </Field>
        )}
        {forma === 'dinheiro' && (
          <label className="flex items-center justify-between gap-3 text-sm">
            {pagar ? 'Saiu da gaveta do caixa aberto' : 'Entrou na gaveta do caixa aberto'}
            <Switch checked={doCaixa} onCheckedChange={setDoCaixa} />
          </label>
        )}
        <Submit busy={busy}>{pagar ? 'Confirmar pagamento' : 'Confirmar recebimento'}</Submit>
      </form>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="flex-1" onClick={() => setEditando(true)}>
          Corrigir
        </Button>
        <Button variant="outline" className="flex-1" onClick={() => setRateando(true)}>
          Ratear entre lojas
        </Button>
        <Button variant="outline" className="flex-1 text-destructive" disabled={busy} onClick={excluir}>
          Excluir
        </Button>
      </div>
      {rateando && <Ratear conta={conta} onFeito={onFechar} onClose={() => setRateando(false)} />}
    </div>
  );
}

// divide a conta entre as lojas pela porcentagem (ex.: aluguel do depósito, contador)
function Ratear({ conta, onFeito, onClose }: { conta: ContaComNomes; onFeito: () => void; onClose: () => void }) {
  const qc = useQueryClient();
  const lojas = useQuery(lojasQuery());
  const [pct, setPct] = useState<Record<string, string>>({});
  const ativas = (lojas.data ?? []).filter((l) => l.ativo);
  const soma = ativas.reduce((t, l) => t + (Number.isFinite(numero(pct[l.id] ?? '')) ? numero(pct[l.id] ?? '') : 0), 0);
  return (
    <Modal open onClose={onClose} title="Ratear entre lojas" description={`${conta.descricao} · ${dinheiro(conta.valor)}. A conta vira uma por loja.`}>
      <div className="grid gap-2">
        {ativas.map((l) => (
          <label key={l.id} className="flex items-center gap-2 text-sm">
            <span className="flex-1">{l.nome}</span>
            <Input className="w-20" inputMode="decimal" value={pct[l.id] ?? ''} onChange={(e) => setPct((p) => ({ ...p, [l.id]: e.target.value }))} />%
            <span className="w-24 text-right text-muted-foreground">{dinheiro((conta.valor * (numero(pct[l.id] ?? '') || 0)) / 100)}</span>
          </label>
        ))}
        <p className={`text-sm ${Math.abs(soma - 100) < 0.001 ? 'text-success' : 'text-destructive'}`}>Soma: {String(soma).replace('.', ',')}%</p>
        <Button
          disabled={Math.abs(soma - 100) > 0.001}
          onClick={async () => {
            const partes = ativas.filter((l) => numero(pct[l.id] ?? '') > 0).map((l) => ({ loja_id: l.id, pct: numero(pct[l.id]) }));
            const r = await rodar(() => fazer('ratear_conta', { p_conta_id: conta.id, p_partes: partes }));
            if (!r.ok) return;
            toast.success(`Dividida em ${r.data} contas`);
            await qc.invalidateQueries({ queryKey: ['erp'] });
            onFeito();
          }}
        >
          Ratear
        </Button>
      </div>
    </Modal>
  );
}

function EditarConta({ conta, onFeito }: { conta: Conta; onFeito: () => void }) {
  const qc = useQueryClient();
  const categorias = conta.tipo === 'pagar' ? categoriasPagar : categoriasReceber;
  const [descricao, setDescricao] = useState(conta.descricao);
  const [categoria, setCategoria] = useState(conta.categoria);
  const [valor, setValor] = useState(valorTexto(conta.valor));
  const [vencimento, setVencimento] = useState(conta.vencimento);
  const [busy, setBusy] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const v = lerValor(valor, 'Valor');
    if (v === null || busy) return;
    setBusy(true);
    const r = await rodar(() => saveConta({ data: { id: conta.id, descricao: descricao.trim(), categoria, valor: v, vencimento } }));
    setBusy(false);
    if (!r.ok) return;
    await qc.invalidateQueries({ queryKey: ['erp'] });
    onFeito();
  }

  return (
    <form className="grid gap-4" onSubmit={salvar}>
      <Field label="Descrição">
        <Input required value={descricao} onChange={(e) => setDescricao(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Valor">
          <Input required inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
        </Field>
        <Field label="Vencimento">
          <Input type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
        </Field>
      </div>
      <Field label="Categoria">
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          {[...new Set([conta.categoria, ...categorias])].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </Field>
      <Submit busy={busy}>Salvar correção</Submit>
    </form>
  );
}

// ---------------- fluxo de caixa ----------------

function SeletorMes({ mes, onChange }: { mes: string; onChange: (m: string) => void }) {
  return (
    <div className="mb-5 max-w-48">
      <Field label="Mês">
        <Input type="month" value={mes} onChange={(e) => e.target.value && onChange(e.target.value)} />
      </Field>
    </div>
  );
}

function FluxoCaixa({ lojaId }: { lojaId: string | null }) {
  const [mes, setMes] = useState(hoje().slice(0, 7));
  const { inicio, fim } = doMes(mes);
  const { data, isPending, error } = useQuery(fluxoQuery(inicio, fim, lojaId));

  return (
    <>
      <SeletorMes mes={mes} onChange={setMes} />
      {isPending ? (
        <Loading />
      ) : error ? (
        <Empty title="Não foi possível carregar o fluxo" description={error.message} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Card titulo="Entrou" valor={data.entradas} cor="text-success" />
            <Card titulo="Saiu" valor={data.saidas} cor="text-destructive" />
            <Card titulo="Saldo do mês" valor={data.entradas - data.saidas} cor={data.entradas - data.saidas < 0 ? 'text-destructive' : ''} />
            <Card titulo="Ainda a receber no mês" valor={data.a_receber} detalhe={`+ ${dinheiro(data.fiado_a_receber)} de fiado`} />
            <Card titulo="Ainda a pagar no mês" valor={data.a_pagar} />
            <Card
              titulo="Contas a pagar vencidas"
              valor={data.vencidas_pagar.total}
              cor={data.vencidas_pagar.qtd ? 'text-destructive' : ''}
              detalhe={contasTxt(data.vencidas_pagar.qtd)}
            />
          </div>
          <section className="section-band">
            <h2 className="section-title mb-2">De onde veio e para onde foi</h2>
            {Object.keys(data.por_origem).length === 0 && <p className="text-sm text-muted-foreground">Nada no mês.</p>}
            {Object.entries(data.por_origem).map(([o, v]) => (
              <div key={o} className="list-row">
                <span className="flex-1">{origens[o] ?? o}</span>
                <span className={`font-medium ${saidas.includes(o) ? 'text-destructive' : ''}`}>
                  {saidas.includes(o) ? '−' : '+'} {dinheiro(v)}
                </span>
              </div>
            ))}
          </section>
          <section className="section-band">
            <h2 className="section-title mb-2">Dia a dia</h2>
            {data.por_dia.length === 0 && <p className="text-sm text-muted-foreground">Nenhum movimento.</p>}
            {data.por_dia.map((d) => (
              <div key={d.dia} className="list-row">
                <span className="w-14 text-sm text-muted-foreground">{d.dia.slice(8, 10)}/{d.dia.slice(5, 7)}</span>
                <span className="flex-1 whitespace-nowrap text-xs text-success sm:text-sm">+{dinheiro(d.entradas)}</span>
                <span className="flex-1 whitespace-nowrap text-xs text-destructive sm:text-sm">−{dinheiro(d.saidas)}</span>
                <span className="whitespace-nowrap text-right font-medium">{dinheiro(d.entradas - d.saidas)}</span>
              </div>
            ))}
          </section>
        </>
      )}
    </>
  );
}

function Card({ titulo, valor, cor = '', detalhe }: { titulo: string; valor: number; cor?: string; detalhe?: string }) {
  return (
    <div className="metric-card">
      <p className="text-sm text-muted-foreground">{titulo}</p>
      <p className={`metric-value ${cor}`}>{dinheiro(valor)}</p>
      {detalhe && <p className="text-xs text-muted-foreground">{detalhe}</p>}
    </div>
  );
}

// ---------------- resultado do mês ----------------

function Resultado({ lojaId }: { lojaId: string | null }) {
  const [mes, setMes] = useState(hoje().slice(0, 7));
  const { inicio, fim } = doMes(mes);
  const { data, isPending, error } = useQuery(dreQuery(inicio, fim, lojaId));

  const linha = (rotulo: string, v: number, tipo: 'mais' | 'menos' | 'total' = 'mais') => (
    <div className={`flex justify-between py-2.5 ${tipo === 'total' ? 'border-t font-semibold' : 'text-sm'}`}>
      <span className={tipo === 'total' ? '' : 'text-muted-foreground'}>
        {tipo === 'menos' ? '(−) ' : tipo === 'mais' ? '' : '= '}
        {rotulo}
      </span>
      <span>{dinheiro(v)}</span>
    </div>
  );

  return (
    <>
      <SeletorMes mes={mes} onChange={setMes} />
      {isPending ? (
        <Loading />
      ) : error ? (
        <Empty title="Não foi possível calcular" description={error.message} />
      ) : (
        <div className="metric-card max-w-xl">
          {linha('Vendas', data.receita_bruta)}
          {linha('Descontos', data.descontos, 'menos')}
          {data.devolucoes > 0 && linha('Devoluções', data.devolucoes, 'menos')}
          {linha('Receita líquida', data.receita_liquida, 'total')}
          {linha('Custo das mercadorias vendidas', data.cmv, 'menos')}
          {linha('Lucro bruto', data.lucro_bruto, 'total')}
          {data.taxas > 0 && linha('Taxas da maquininha', data.taxas, 'menos')}
          {data.perdas > 0 && linha('Perdas (vencido, quebrado)', data.perdas, 'menos')}
          {data.despesas_por_categoria.map((d) => (
            <div key={d.categoria}>{linha(d.categoria, d.total, 'menos')}</div>
          ))}
          {data.outras_receitas > 0 && linha('Outras receitas', data.outras_receitas)}
          <div className={`mt-2 flex justify-between border-t-2 pt-3 text-xl font-semibold ${data.resultado < 0 ? 'text-destructive' : 'text-success'}`}>
            <span>{data.resultado < 0 ? 'Prejuízo' : 'Lucro'} do mês</span>
            <span>{dinheiro(data.resultado)}</span>
          </div>
          {data.receita_liquida > 0 && (
            <p className="mt-2 text-sm text-muted-foreground">
              Margem: {((data.resultado / data.receita_liquida) * 100).toFixed(1).replace('.', ',')}% do que foi vendido
            </p>
          )}
          {data.retiradas > 0 && (
            <>
              {linha('Retiradas do dono', data.retiradas, 'menos')}
              <div className={`flex justify-between border-t pt-2 font-semibold ${data.sobra < 0 ? 'text-destructive' : ''}`}>
                <span>Sobrou na empresa</span>
                <span>{dinheiro(data.sobra)}</span>
              </div>
            </>
          )}
          <p className="mt-4 text-xs text-muted-foreground">
            Despesas contam pelo mês do vencimento. Compras de mercadoria não entram aqui: já estão no custo das vendas.
          </p>
        </div>
      )}
    </>
  );
}
