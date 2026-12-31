import { useQuery } from '@tanstack/react-query';
import { Keyboard, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { sitePublico } from './api';
import { useAssinatura } from './assinatura';
import { PedirAjuda } from './chamados';
import { useLoja } from './loja';
import { PRODUTO } from './marca';
import { PERGUNTAS, PERGUNTAS_DO_SISTEMA } from './perguntas';
import { Modal } from './shared';
import { LINK_PRIVACIDADE, LINK_TERMOS } from './termos';
import { MostrarTela } from './tela-remota';
import { linkWhatsApp } from './whatsapp';

/** A mensagem já leva a loja, a tela e o plano: o suporte não precisa perguntar. */
export function textoSuporte(loja: string, tela: string, plano: string | null | undefined) {
  return `Olá! Preciso de ajuda no ${PRODUTO}.\nLoja: ${loja}\nTela: ${tela}\nPlano: ${plano ?? '-'}\n\nMinha dúvida: `;
}

export function Ajuda({ open, onClose, tela, onAtalhos }: { open: boolean; onClose: () => void; tela: string; onAtalhos: () => void }) {
  const site = useQuery({ queryKey: ['site-publico'], queryFn: sitePublico, enabled: open, staleTime: 60 * 60_000 });
  const { loja } = useLoja();
  const { a } = useAssinatura();
  return (
    <Modal open={open} onClose={onClose} title="Ajuda" description="Fale com a gente ou veja as dúvidas mais comuns.">
      <div className="grid gap-4">
        <PedirAjuda tela={tela} />
        <MostrarTela tela={tela} onClose={onClose} />
        {site.data?.whatsapp ? (
          <Button asChild variant="outline" className="h-11">
            <a href={linkWhatsApp(site.data.whatsapp, textoSuporte(loja.nome, tela, a?.plano))} target="_blank" rel="noreferrer">
              <MessageCircle />
              Falar com o suporte no WhatsApp
            </a>
          </Button>
        ) : (
          site.isFetched && <p className="text-sm text-muted-foreground">O WhatsApp de atendimento ainda não foi configurado.</p>
        )}
        <Button variant="outline" className="hidden h-11 md:inline-flex" onClick={onAtalhos}>
          <Keyboard />
          Atalhos do teclado (F1)
        </Button>
        <div className="grid gap-1">
          <p className="font-medium">Perguntas frequentes</p>
          {[...PERGUNTAS_DO_SISTEMA, ...PERGUNTAS].map(([q, r]) => (
            <details key={q} className="rounded-md border px-3 py-2 text-sm">
              <summary className="cursor-pointer py-1 font-medium">{q}</summary>
              <p className="pt-1 pb-2 text-muted-foreground">{r}</p>
            </details>
          ))}
        </div>
        <p className="text-center text-xs text-muted-foreground">
          <a className="underline" href={LINK_TERMOS} target="_blank" rel="noreferrer">
            Termos de uso
          </a>
          {' · '}
          <a className="underline" href={LINK_PRIVACIDADE} target="_blank" rel="noreferrer">
            Política de privacidade
          </a>
        </p>
      </div>
    </Modal>
  );
}
