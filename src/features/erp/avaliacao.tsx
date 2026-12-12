import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getAvaliacoes, pedirAvaliacao } from './api';
import { rodar } from './acoes';
import { linkWhatsApp } from './whatsapp';

export const linkAvaliacao = (id: string) => `${location.origin}${location.pathname}#/avaliar/${id}`;
export const textoAvaliacao = (loja: string, link: string) =>
  `Olá! Obrigado pela compra no ${loja}. Pode dar uma nota rapidinha para o nosso atendimento? Leva 10 segundos:\n${link}`;

// cria o link de avaliação desta venda e depois mostra o botão do WhatsApp
// (dois toques porque o celular bloqueia abrir o WhatsApp depois de esperar o servidor)
export function PedirAvaliacao({ venda, loja, telefone }: { venda: { id: string; loja_id: string; cliente_id: string | null }; loja: string; telefone: string | null | undefined }) {
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (link)
    return (
      <Button asChild className="h-12">
        <a href={linkWhatsApp(telefone, textoAvaliacao(loja, link))} target="_blank" rel="noreferrer">
          <Star />
          Enviar pesquisa no WhatsApp
        </a>
      </Button>
    );
  return (
    <Button
      variant="outline"
      className="h-12"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const r = await rodar(() => pedirAvaliacao({ data: { lojaId: venda.loja_id, vendaId: venda.id, clienteId: venda.cliente_id } }));
        setBusy(false);
        if (r.ok && r.data) setLink(linkAvaliacao(r.data.id));
      }}
    >
      <Star />
      Pedir avaliação
    </Button>
  );
}

const desde30 = () => new Date(Date.now() - 30 * 86_400_000).toISOString();

// cartão do painel: nota média dos últimos 30 dias e os últimos comentários
export function Satisfacao() {
  const [desde] = useState(desde30);
  const { data } = useQuery({ queryKey: ['erp', 'avaliacoes', desde.slice(0, 10)], queryFn: () => getAvaliacoes({ data: desde }) });
  if (!data?.length) return null;
  const media = data.reduce((t, a) => t + (a.nota ?? 0), 0) / data.length;
  const comentarios = data.filter((a) => a.comentario).slice(0, 3);
  return (
    <div className="metric-card mb-5">
      <p className="section-title mb-1">Satisfação dos clientes (30 dias)</p>
      <p className="flex items-center gap-2 text-2xl font-semibold">
        {media.toFixed(1).replace('.', ',')}
        <span className="flex text-amber-500" aria-label={`${media.toFixed(1)} de 5 estrelas`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Star key={n} className="size-5" fill={n <= Math.round(media) ? 'currentColor' : 'none'} />
          ))}
        </span>
        <span className="text-sm font-normal text-muted-foreground">{data.length} resposta(s)</span>
      </p>
      {comentarios.map((a, i) => (
        <p key={i} className="mt-2 border-t pt-2 text-sm">
          “{a.comentario}”<span className="text-muted-foreground"> — {a.clientes?.nome ?? 'cliente'}, {a.nota}★</span>
        </p>
      ))}
    </div>
  );
}
