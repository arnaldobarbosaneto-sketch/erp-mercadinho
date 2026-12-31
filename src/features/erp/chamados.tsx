import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Textarea } from '@/components/ui/textarea';
import { rodar } from './acoes';
import { abrirChamado, chamadosLidos, meusChamados, responderChamado, type MensagemChamado } from './api';
import { dataHora } from './format';
import { semCodigo } from './remoto';
import { Submit } from './shared';

export const meusChamadosQuery = { queryKey: ['erp', 'meus-chamados'], queryFn: meusChamados, retry: false, refetchInterval: 5 * 60_000 } as const;

/** `suporte` diz de que lado está quem olha: as próprias mensagens ficam à direita. */
export function Mensagens({ lista, suporte = false }: { lista: MensagemChamado[]; suporte?: boolean }) {
  return (
    <ol className="grid gap-2">
      {lista.map((m, i) => (
        <li key={i} className={`max-w-[85%] rounded-md px-3 py-2 text-sm ${m.suporte === suporte ? 'justify-self-end bg-primary/10' : 'justify-self-start bg-muted'}`}>
          <span className="block whitespace-pre-wrap break-words">{semCodigo(m.texto)}</span>
          <span className="mt-1 block text-xs text-muted-foreground">
            {m.suporte ? 'Suporte' : suporte ? 'Cliente' : 'Você'} · {dataHora(m.em)}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function EscreverMensagem({ rotulo, botao, enviar, children }: { rotulo: string; botao: string; enviar: (texto: string) => Promise<boolean>; children?: (escrever: (t: string) => void) => ReactNode }) {
  const [texto, setTexto] = useState('');
  const [busy, setBusy] = useState(false);
  async function salvar(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    if (await enviar(texto.trim())) setTexto('');
    setBusy(false);
  }
  return (
    <form onSubmit={salvar} className="grid gap-2">
      {children?.(setTexto)}
      <Textarea aria-label={rotulo} placeholder={rotulo} value={texto} onChange={(e) => setTexto(e.target.value)} minLength={3} maxLength={2000} rows={3} required />
      <Submit busy={busy}>{botao}</Submit>
    </form>
  );
}

const situacao = { aberto: 'Esperando resposta', respondido: 'Respondido', resolvido: 'Resolvido' } as const;

/** Dentro da Ajuda: o cliente pede, acompanha e responde sem sair do sistema. */
export function PedirAjuda({ tela }: { tela: string }) {
  const qc = useQueryClient();
  const { data } = useQuery(meusChamadosQuery);
  const novas = data?.some((c) => !c.lido);
  const atualizar = () => qc.invalidateQueries({ queryKey: meusChamadosQuery.queryKey });
  useEffect(() => {
    if (novas) void chamadosLidos().then(() => qc.invalidateQueries({ queryKey: meusChamadosQuery.queryKey }));
  }, [novas, qc]);
  if (!data) return null; // shortcut: sem internet ou sem a migração 026, fica só o WhatsApp
  return (
    <div className="grid gap-3">
      <EscreverMensagem
        rotulo="Conte o que você precisa ou o que deu errado"
        botao="Enviar pedido"
        enviar={async (t) => {
          const r = await rodar(() => abrirChamado(t, tela));
          if (r.ok) toast.success('Pedido enviado. A resposta aparece aqui na Ajuda.');
          await atualizar();
          return r.ok;
        }}
      />
      {data.length > 0 && <p className="font-medium">Seus pedidos</p>}
      {data.map((c, i) => (
        <details key={c.id} className="rounded-md border px-3 py-2 text-sm" open={i === 0 && c.status !== 'resolvido'}>
          <summary className="flex cursor-pointer items-center gap-2 py-1">
            <span className="min-w-0 flex-1 truncate font-medium">{semCodigo(c.mensagens[0]?.texto ?? '')}</span>
            <span className={`badge ${c.status === 'respondido' ? 'status-open' : ''}`}>{situacao[c.status]}</span>
          </summary>
          <div className="grid gap-3 pt-2 pb-1">
            <Mensagens lista={c.mensagens} />
            <EscreverMensagem
              rotulo="Responder"
              botao="Enviar resposta"
              enviar={async (t) => {
                const r = await rodar(() => responderChamado(c.id, t));
                await atualizar();
                return r.ok;
              }}
            />
          </div>
        </details>
      ))}
    </div>
  );
}
