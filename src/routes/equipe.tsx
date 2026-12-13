import { createRoute, Link } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { History, MessageCircle, Plus, Trash2, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { apagarConvite, criarConvite, getAuditoria, getEquipe, mudarMembro, removerMembro, salvarDescontoCaixa } from '@/features/erp/api';
import { lerValor, rodar } from '@/features/erp/acoes';
import { resumoAuditoria } from '@/features/erp/auditoria';
import { dataHora } from '@/features/erp/format';
import { lojasQuery } from '@/features/erp/queries';
import { Empty, Field, Loading, Modal, PageHeading, Submit } from '@/features/erp/shared';
import { linkWhatsApp } from '@/features/erp/whatsapp';
import { appRoute } from './root';

export const equipeRoute = createRoute({ getParentRoute: () => appRoute, path: 'equipe', component: Equipe });
export const auditoriaRoute = createRoute({ getParentRoute: () => appRoute, path: 'auditoria', component: Auditoria });

const LINK_SISTEMA = 'https://arnaldobarbosaneto-sketch.github.io/erp-mercadinho/';

function Equipe() {
  const qc = useQueryClient();
  const { data, isPending } = useQuery({ queryKey: ['erp', 'equipe'], queryFn: getEquipe });
  const lojas = useQuery(lojasQuery());
  const [convidando, setConvidando] = useState(false);
  const atualizar = () => qc.invalidateQueries({ queryKey: ['erp', 'equipe'] });
  if (isPending) return <Loading />;

  return (
    <>
      <PageHeading title="Equipe" description="Quem trabalha no caixa entra com a própria conta. O caixa vende, recebe fiado, troca e cancela; preços, estoque, compras e financeiro ficam só com você.">
        <Button variant="outline" className="h-12" asChild>
          <Link to="/auditoria">
            <History />
            Quem fez o quê
          </Link>
        </Button>
        <Button className="h-12" onClick={() => setConvidando(true)}>
          <Plus />
          Convidar caixa
        </Button>
      </PageHeading>

      <section className="metric-card mb-4 grid gap-1">
        <h2 className="mb-2 font-semibold">Pessoas</h2>
        {(data?.membros ?? []).length === 0 && <p className="text-sm text-muted-foreground">Ninguém ainda. Toque em “Convidar caixa”.</p>}
        {(data?.membros ?? []).map((m) => (
          <div key={m.usuario_id} className="flex items-center gap-3 border-b py-2 last:border-0">
            <span className="product-avatar">
              <UserRound className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{m.nome}</span>
              <span className="block text-xs text-muted-foreground">Caixa · desde {dataHora(m.criado_em).slice(0, 10)}</span>
            </span>
            <label className="flex items-center gap-2 text-sm">
              {m.ativo ? 'Ativo' : 'Bloqueado'}
              <Switch
                checked={m.ativo}
                onCheckedChange={async (ativo) => {
                  const r = await rodar(() => mudarMembro({ data: { usuarioId: m.usuario_id, ativo } }));
                  if (r.ok) await atualizar();
                }}
              />
            </label>
            <Button
              size="icon"
              variant="ghost"
              aria-label={`Tirar ${m.nome} da equipe`}
              onClick={async () => {
                if (!confirm(`Tirar ${m.nome} da equipe? Ela perde o acesso à sua loja; as vendas que fez continuam no sistema.`)) return;
                const r = await rodar(() => removerMembro({ data: m.usuario_id }));
                if (r.ok) await atualizar();
              }}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
        {(data?.convites ?? []).length > 0 && (
          <>
            <h3 className="mt-4 text-sm font-semibold">Convites esperando</h3>
            {data!.convites.map((c) => (
              <div key={c.codigo} className="flex items-center gap-3 py-1 text-sm">
                <span className="flex-1">
                  {c.nome} · código <b className="font-mono tracking-widest">{c.codigo}</b>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    const r = await rodar(() => apagarConvite({ data: c.codigo }));
                    if (r.ok) await atualizar();
                  }}
                >
                  Cancelar
                </Button>
              </div>
            ))}
          </>
        )}
      </section>

      <section className="metric-card grid gap-3">
        <h2 className="font-semibold">Desconto máximo do caixa</h2>
        <p className="text-sm text-muted-foreground">Quanto o caixa pode dar de desconto numa venda, por loja. Você não tem limite.</p>
        {(lojas.data ?? []).map((l) => (
          <DescontoLoja key={l.id} lojaId={l.id} nome={l.nome} valor={Number(l.desconto_caixa ?? 10)} />
        ))}
      </section>

      <Convidar open={convidando} onClose={() => setConvidando(false)} onFeito={atualizar} />
    </>
  );
}

function DescontoLoja({ lojaId, nome, valor }: { lojaId: string; nome: string; valor: number }) {
  const qc = useQueryClient();
  const [txt, setTxt] = useState(String(valor).replace('.', ','));
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const v = lerValor(txt, 'Desconto');
        if (v === null) return;
        setBusy(true);
        const r = await rodar(() => salvarDescontoCaixa({ data: { lojaId, desconto: Math.min(v, 100) } }));
        setBusy(false);
        if (r.ok) await qc.invalidateQueries({ queryKey: ['erp', 'lojas'] });
      }}
    >
      <div className="flex-1">
        <Field label={`${nome} (% da venda)`}>
          <Input inputMode="decimal" value={txt} onChange={(e) => setTxt(e.target.value)} />
        </Field>
      </div>
      <Button type="submit" variant="outline" className="h-10" disabled={busy}>
        Salvar
      </Button>
    </form>
  );
}

function Convidar({ open, onClose, onFeito }: { open: boolean; onClose: () => void; onFeito: () => void }) {
  const [nome, setNome] = useState('');
  const [codigo, setCodigo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fechar = () => {
    setNome('');
    setCodigo(null);
    onClose();
  };
  const mensagem = (c: string) =>
    `Oi, ${nome.trim().split(/\s+/)[0]}! Para entrar no caixa da loja:\n1. Abra ${LINK_SISTEMA}\n2. Crie sua conta com seu e-mail\n3. Vá em Ajustes > Entrar numa equipe e digite o código ${c}\nO código vale por 7 dias.`;

  return (
    <Modal open={open} onClose={fechar} title="Convidar caixa" description="A pessoa cria a conta dela e digita o código. Cada código serve uma vez e vale 7 dias.">
      {codigo ? (
        <div className="grid gap-4 text-center">
          <p className="font-mono text-4xl font-semibold tracking-[0.3em]">{codigo}</p>
          <Button asChild className="h-12">
            <a href={linkWhatsApp(null, mensagem(codigo))} target="_blank" rel="noreferrer">
              <MessageCircle />
              Mandar pelo WhatsApp
            </a>
          </Button>
          <Button variant="outline" onClick={fechar}>
            Pronto
          </Button>
        </div>
      ) : (
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!nome.trim()) return;
            setBusy(true);
            const r = await rodar(() => criarConvite({ data: nome.trim() }));
            setBusy(false);
            if (!r.ok) return;
            setCodigo(String(r.data));
            onFeito();
          }}
        >
          <Field label="Nome de quem vai trabalhar no caixa">
            <Input value={nome} onChange={(e) => setNome(e.target.value)} autoFocus required />
          </Field>
          <Submit busy={busy}>Gerar código</Submit>
        </form>
      )}
    </Modal>
  );
}

const periodos = [
  { dias: 1, label: 'Hoje' },
  { dias: 7, label: '7 dias' },
  { dias: 30, label: '30 dias' },
];

function Auditoria() {
  const [dias, setDias] = useState(7);
  const [pessoa, setPessoa] = useState('');
  const desde = new Date();
  desde.setHours(0, 0, 0, 0);
  desde.setDate(desde.getDate() - (dias - 1));
  const { data, isPending } = useQuery({ queryKey: ['erp', 'auditoria', dias], queryFn: () => getAuditoria({ data: desde.toISOString() }) });
  const pessoas = [...new Set((data ?? []).map((a) => a.quem))].sort();
  const lista = (data ?? []).filter((a) => !pessoa || a.quem === pessoa);

  return (
    <>
      <PageHeading title="Quem fez o quê" description="Descontos, cancelamentos, trocas, sangrias, fechamentos de caixa, ajustes de estoque e mudanças de preço." />
      <div className="mb-4 flex flex-wrap gap-2">
        {periodos.map((p) => (
          <Button key={p.dias} size="sm" variant={dias === p.dias ? 'default' : 'outline'} onClick={() => setDias(p.dias)}>
            {p.label}
          </Button>
        ))}
        <select className="h-8 rounded-md border bg-background px-2 text-sm" value={pessoa} onChange={(e) => setPessoa(e.target.value)} aria-label="Pessoa">
          <option value="">Todo mundo</option>
          {pessoas.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </div>
      {isPending ? (
        <Loading />
      ) : lista.length === 0 ? (
        <Empty title="Nada registrado neste período" />
      ) : (
        <section className="metric-card grid gap-0">
          {lista.map((a) => (
            <div key={a.id} className="border-b py-2 text-sm last:border-0">
              <span className="font-medium">{a.acao}</span> <span className="text-muted-foreground">· {a.quem} · {dataHora(a.criado_em)}</span>
              {resumoAuditoria(a.detalhe as Record<string, unknown>) && <span className="block text-muted-foreground">{resumoAuditoria(a.detalhe as Record<string, unknown>)}</span>}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
