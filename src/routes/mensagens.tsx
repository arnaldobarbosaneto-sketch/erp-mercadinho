import { createRoute } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Download, MessageCircle, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useAcesso } from '@/features/erp/acesso';
import { rodar } from '@/features/erp/acoes';
import { baixar, csv } from '@/features/erp/arquivos';
import { chamar, fazer, gravar, modelosPadrao, nomesTipo, preencher, tabela, vcard } from '@/features/erp/avancado';
import { dataHora, dinheiro, hoje, numero } from '@/features/erp/format';
import { useLoja } from '@/features/erp/loja';
import { Empty, Field, Loading, Modal, PageHeading } from '@/features/erp/shared';
import { linkWhatsApp } from '@/features/erp/whatsapp';
import { appRoute } from './root';

export const mensagensRoute = createRoute({ getParentRoute: () => appRoute, path: 'mensagens', component: Mensagens });

type Sugestao = { tipo: string; cliente_id: string | null; usuario_id: string | null; nome: string; telefone: string; referencia: string | null; dados: Record<string, unknown>; enviada: boolean };
type Modelo = { id: string; tipo: string; nome: string; texto: string };
const modelosQuery = { queryKey: ['erp', 'modelos'], queryFn: () => tabela<Modelo>('modelos_mensagem', (q) => q.order('nome')) };
const textoDoTipo = (modelos: Modelo[], tipo: string) => modelos.find((m) => m.tipo === tipo)?.texto ?? modelosPadrao[tipo] ?? modelosPadrao.livre;

async function enviar(s: { tipo: string; telefone: string | null; texto: string; cliente_id?: string | null; usuario_id?: string | null; referencia?: string | null }) {
  window.open(linkWhatsApp(s.telefone, s.texto), '_blank', 'noopener');
  return rodar(() => fazer('registrar_envio', { p_tipo: s.tipo, p_texto: s.texto, p_cliente_id: s.cliente_id ?? null, p_usuario_id: s.usuario_id ?? null, p_referencia: s.referencia ?? null }));
}

function Mensagens() {
  const dono = useAcesso().papel === 'dono';
  const abas = dono ? (['De hoje', 'Lista de transmissão', 'Modelos', 'Enviadas', 'Contatos'] as const) : (['De hoje', 'Enviadas'] as const);
  const [aba, setAba] = useState<string>('De hoje');
  return (
    <>
      <PageHeading title="Mensagens" description="Aniversários, cobranças, clientes sumidos, produto que chegou e recados da equipe, prontos para mandar no WhatsApp." />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {abas.map((a) => (
          <Button key={a} size="sm" className="shrink-0" variant={a === aba ? 'default' : 'outline'} onClick={() => setAba(a)}>
            {a}
          </Button>
        ))}
      </div>
      {aba === 'De hoje' && <DeHoje />}
      {aba === 'Lista de transmissão' && <Lista />}
      {aba === 'Modelos' && <Modelos />}
      {aba === 'Enviadas' && <Enviadas />}
      {aba === 'Contatos' && <Contatos />}
    </>
  );
}

function DeHoje() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['erp', 'mensagens-hoje'], queryFn: () => chamar<Sugestao[]>('mensagens_hoje') });
  const modelos = useQuery(modelosQuery);
  if (q.isPending || modelos.isPending) return <Loading />;
  const lista = q.data ?? [];
  if (!lista.length) return <Empty title="Nenhuma mensagem para hoje" description="Aqui aparecem aniversariantes, fiados parados, clientes sumidos, avisos de produto que chegou e as tarefas da equipe." />;
  return (
    <div className="grid gap-2 lg:grid-cols-2">
      {lista.map((s, i) => {
        const texto = preencher(textoDoTipo(modelos.data ?? [], s.tipo), { nome: s.nome, ...s.dados });
        return (
          <article key={i} className={`metric-card grid gap-2 ${s.enviada ? 'opacity-60' : ''}`}>
            <div className="flex items-center gap-2 text-sm">
              <b className="flex-1">{s.nome}</b>
              <span className="rounded bg-muted px-2 py-0.5 text-xs">{s.usuario_id && s.tipo === 'aniversario' ? 'Aniversário da equipe' : nomesTipo[s.tipo]}</span>
            </div>
            <p className="text-sm whitespace-pre-line text-muted-foreground">{texto}</p>
            <Button
              size="sm"
              variant={s.enviada ? 'outline' : 'default'}
              onClick={async () => (await enviar({ ...s, texto })).ok && qc.invalidateQueries({ queryKey: ['erp', 'mensagens-hoje'] })}
            >
              <MessageCircle />
              {s.enviada ? 'Mandar de novo' : 'Mandar no WhatsApp'}
            </Button>
          </article>
        );
      })}
    </div>
  );
}

type Alvo = { id: string; nome: string; telefone: string; gasto: number | null; ultima: string | null; saldo: number | null };
function Lista() {
  const modelos = useQuery(modelosQuery);
  const { loja } = useLoja();
  const [f, setF] = useState({ gastou_min: '', sem_comprar_dias: '', com_fiado: false, aniversario_mes: false, categoria: '' });
  const [alvos, setAlvos] = useState<Alvo[] | null>(null);
  const [texto, setTexto] = useState('');
  const [feitos, setFeitos] = useState<Set<string>>(new Set());
  async function buscar() {
    const filtro = {
      ...(f.gastou_min ? { gastou_min: numero(f.gastou_min) } : {}),
      ...(f.sem_comprar_dias ? { sem_comprar_dias: Number(f.sem_comprar_dias) } : {}),
      ...(f.com_fiado ? { com_fiado: true } : {}),
      ...(f.aniversario_mes ? { aniversario_mes: true } : {}),
      ...(f.categoria.trim() ? { categoria: f.categoria.trim() } : {}),
    };
    const r = await rodar(() => fazer('publico_alvo', { p_filtro: filtro }));
    if (r.ok) {
      setAlvos(r.data as Alvo[]);
      setFeitos(new Set());
      if (!texto) setTexto(textoDoTipo(modelos.data ?? [], 'promocao'));
    }
  }
  return (
    <div className="grid gap-4">
      <section className="metric-card grid gap-3">
        <h2 className="font-semibold">Para quem</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="Gastou nos últimos 90 dias (mín. R$)">
            <Input inputMode="decimal" value={f.gastou_min} onChange={(e) => setF({ ...f, gastou_min: e.target.value })} />
          </Field>
          <Field label="Sem comprar há (dias)">
            <Input inputMode="numeric" value={f.sem_comprar_dias} onChange={(e) => setF({ ...f, sem_comprar_dias: e.target.value })} />
          </Field>
          <Field label="Comprou da categoria">
            <Input value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })} placeholder="Ex.: Bebidas" />
          </Field>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <Switch checked={f.com_fiado} onCheckedChange={(v) => setF({ ...f, com_fiado: v })} /> Com fiado em aberto
          </label>
          <label className="flex items-center gap-2">
            <Switch checked={f.aniversario_mes} onCheckedChange={(v) => setF({ ...f, aniversario_mes: v })} /> Aniversariantes do mês
          </label>
        </div>
        <Button onClick={buscar}>Buscar clientes</Button>
        <p className="text-xs text-muted-foreground">Só entram clientes com telefone e que aceitam mensagens. O WhatsApp abre um contato por vez.</p>
      </section>
      {alvos && (
        <>
          <Field label={`Mensagem para ${alvos.length} cliente(s) — use {nome}, {loja}`}>
            <Textarea rows={4} value={texto} onChange={(e) => setTexto(e.target.value)} />
          </Field>
          <div className="grid gap-2">
            {alvos.map((a) => (
              <div key={a.id} className={`list-row text-sm ${feitos.has(a.id) ? 'opacity-50' : ''}`}>
                <span className="min-w-0 flex-1">
                  <b className="block">{a.nome}</b>
                  <span className="text-xs text-muted-foreground">
                    {a.gasto ? `gastou ${dinheiro(Number(a.gasto))}` : 'sem compras em 90 dias'}
                    {Number(a.saldo) > 0 && ` · deve ${dinheiro(Number(a.saldo))}`}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    const ofertas = await chamar<{ nome: string; preco_venda: number; preco_promocao: number | null }[]>('oferta_personalizada', { p_cliente_id: a.id });
                    if (!ofertas.length) return alert('Esse cliente ainda não tem compras identificadas');
                    const lista = ofertas.map((o) => `${o.nome} por ${dinheiro(Number(o.preco_promocao ?? o.preco_venda))}`).join(', ');
                    const t = preencher(textoDoTipo(modelos.data ?? [], 'promocao'), { nome: a.nome, loja: loja.nome, ofertas: lista });
                    if ((await enviar({ tipo: 'promocao', telefone: a.telefone, texto: t, cliente_id: a.id })).ok) setFeitos((s) => new Set(s).add(a.id));
                  }}
                >
                  Oferta dele
                </Button>
                <Button
                  size="sm"
                  onClick={async () => {
                    const t = preencher(texto, { nome: a.nome, loja: loja.nome, valor: a.saldo });
                    if ((await enviar({ tipo: 'promocao', telefone: a.telefone, texto: t, cliente_id: a.id })).ok) setFeitos((s) => new Set(s).add(a.id));
                  }}
                >
                  <MessageCircle />
                  Mandar
                </Button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Modelos() {
  const qc = useQueryClient();
  const q = useQuery(modelosQuery);
  const [edit, setEdit] = useState<Partial<Modelo> | null>(null);
  if (q.isPending) return <Loading />;
  const tipos = Object.keys(nomesTipo);
  return (
    <div className="grid max-w-2xl gap-3">
      <p className="text-sm text-muted-foreground">
        Variáveis: {'{nome}'} (primeiro nome), {'{loja}'}, {'{valor}'}, {'{produto}'}, {'{preco}'}, {'{tarefas}'}, {'{ofertas}'}. Sem modelo seu, o sistema usa o padrão.
      </p>
      {tipos.map((t) => {
        const seus = (q.data ?? []).filter((m) => m.tipo === t);
        return (
          <section key={t} className="metric-card grid gap-2">
            <div className="flex items-center gap-2">
              <h2 className="flex-1 font-semibold">{nomesTipo[t]}</h2>
              <Button size="sm" variant="outline" onClick={() => setEdit({ tipo: t, nome: nomesTipo[t], texto: modelosPadrao[t] })}>
                <Plus />
                Meu modelo
              </Button>
            </div>
            {seus.length ? (
              seus.map((m) => (
                <div key={m.id} className="flex gap-2 text-sm">
                  <button type="button" className="flex-1 text-left" onClick={() => setEdit(m)}>
                    <b>{m.nome}:</b> {m.texto}
                  </button>
                  <Button size="icon" variant="ghost" aria-label="Apagar" onClick={async () => (await rodar(() => gravar('modelos_mensagem', 'delete', null, { id: m.id }))).ok && qc.invalidateQueries({ queryKey: ['erp'] })}>
                    <Trash2 />
                  </Button>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">Padrão: {modelosPadrao[t]}</p>
            )}
          </section>
        );
      })}
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={`Modelo: ${nomesTipo[edit.tipo!]}`}>
          <div className="grid gap-3">
            <Input value={edit.nome ?? ''} onChange={(e) => setEdit({ ...edit, nome: e.target.value })} aria-label="Nome do modelo" />
            <Textarea rows={5} value={edit.texto ?? ''} onChange={(e) => setEdit({ ...edit, texto: e.target.value })} aria-label="Texto" />
            <p className="rounded bg-muted p-2 text-sm">{preencher(edit.texto ?? '', { nome: 'Maria Silva', loja: 'Mercadinho', valor: 57.9, produto: 'Café 500g', preco: 18.9, tarefas: 'Repor bebidas', ofertas: 'Arroz 5kg por R$ 24,90' })}</p>
            <Button
              onClick={async () => {
                const { id, ...campos } = edit;
                const r = await rodar(() => (id ? gravar('modelos_mensagem', 'update', campos, { id }) : gravar('modelos_mensagem', 'insert', campos)));
                if (!r.ok) return;
                setEdit(null);
                await qc.invalidateQueries({ queryKey: ['erp'] });
              }}
            >
              Salvar
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Enviadas() {
  const q = useQuery({ queryKey: ['erp', 'enviadas'], queryFn: () => tabela<{ id: string; tipo: string; texto: string; enviado_por: string; enviado_em: string }>('mensagens_enviadas', (x) => x.order('enviado_em', { ascending: false }).limit(150)) });
  if (q.isPending) return <Loading />;
  if (!q.data?.length) return <Empty title="Nenhuma mensagem enviada ainda" />;
  return (
    <div className="grid max-w-2xl gap-2">
      {q.data.map((m) => (
        <div key={m.id} className="border-b py-2 text-sm">
          <span className="block text-xs text-muted-foreground">
            {nomesTipo[m.tipo] ?? m.tipo} · {m.enviado_por} · {dataHora(m.enviado_em)}
          </span>
          <span className="block">{m.texto}</span>
        </div>
      ))}
    </div>
  );
}

function Contatos() {
  async function exportar(fiado: boolean) {
    const clientes = await tabela<{ cliente_id: string; nome: string; telefone: string | null; saldo: number; ultimo_pagamento: string | null; ativo: boolean }>('vw_fiado_saldos', (q) => q.order('nome'));
    if (fiado) {
      const devendo = clientes.filter((c) => Number(c.saldo) > 0);
      baixar(`fiado-${hoje()}.csv`, csv(devendo.map((c) => ({ cliente: c.nome, telefone: c.telefone ?? '', deve: Number(c.saldo), ultimo_pagamento: c.ultimo_pagamento?.slice(0, 10) ?? '' }))));
    } else baixar(`clientes-${hoje()}.vcf`, vcard(clientes.filter((c) => c.ativo)));
  }
  return (
    <div className="grid max-w-xl gap-3">
      <section className="metric-card grid gap-2">
        <h2 className="font-semibold">Contatos para o celular</h2>
        <p className="text-sm text-muted-foreground">Baixe o arquivo e abra no celular: os clientes entram na agenda e aparecem no WhatsApp (bom para lista de transmissão, que só chega a quem salvou o seu número).</p>
        <Button variant="outline" onClick={() => exportar(false)}>
          <Download />
          Baixar contatos (.vcf)
        </Button>
      </section>
      <section className="metric-card grid gap-2">
        <h2 className="font-semibold">Fiado para cobrar</h2>
        <Button variant="outline" onClick={() => exportar(true)}>
          <Download />
          Baixar planilha do fiado
        </Button>
      </section>
    </div>
  );
}
