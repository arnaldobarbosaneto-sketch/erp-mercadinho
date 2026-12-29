import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { tabela } from './avancado';
import { lerNFCe } from './fiscal';
import { comprovanteQuery } from './queries';
import { Field, Modal } from './shared';
import { linkWhatsApp, textoComprovante } from './whatsapp';

/** Nota válida da venda, com o link do QR Code (o mesmo do cupom impresso). */
async function notaDaVenda(vendaId: string) {
  const [n] = await tabela<{ numero: number; xml: string | null }>(
    'notas_fiscais',
    (q) => q.eq('venda_id', vendaId).in('status', ['autorizada', 'contingencia']).limit(1),
    'numero, xml',
  ).catch(() => []);
  return n ? { numero: n.numero, url: n.xml ? lerNFCe(n.xml).qrCode || null : null } : null;
}

/** Botão que manda o comprovante (e a nota, se tiver) para o WhatsApp do cliente. */
export function MandarCupom({ vendaId, esperarNota = false, tecla }: { vendaId: string; esperarNota?: boolean; tecla?: string }) {
  const [aberto, setAberto] = useState(false);
  const [fone, setFone] = useState<string | null>(null);
  const dados = useQuery(comprovanteQuery(vendaId));
  // a nota acabou de sair: a cópia no banco chega em segundos
  const nota = useQuery({
    queryKey: ['erp', 'nota-da-venda', vendaId],
    queryFn: () => notaDaVenda(vendaId),
    refetchInterval: (q) => (esperarNota && !q.state.data && q.state.dataUpdateCount < 10 ? 3000 : false),
  });
  if (!dados.data) return null;
  const { venda, itens } = dados.data;
  const numero = fone ?? venda.clientes?.telefone ?? '';
  const texto = textoComprovante(venda, itens, venda.venda_pagamentos, nota.data);
  return (
    <>
      <Button variant="outline" className="h-12" onClick={() => setAberto(true)}>
        {tecla ? <kbd>{tecla}</kbd> : <MessageCircle />}
        Mandar pelo WhatsApp
      </Button>
      <Modal open={aberto} onClose={() => setAberto(false)} title="Mandar pelo WhatsApp" description={nota.data ? 'Vai o comprovante e o link da nota fiscal.' : 'Vai o comprovante da venda.'}>
        <div className="grid gap-4">
          <Field label="WhatsApp do cliente">
            <Input type="tel" inputMode="tel" autoComplete="off" placeholder="(84) 9 9999-9999" value={numero} onChange={(e) => setFone(e.target.value)} />
          </Field>
          <pre className="max-h-48 overflow-auto rounded-md bg-muted p-3 text-xs whitespace-pre-wrap">{texto}</pre>
          <Button asChild className="h-12">
            <a href={linkWhatsApp(numero, texto)} target="_blank" rel="noreferrer" onClick={() => setAberto(false)}>
              <MessageCircle />
              Abrir o WhatsApp
            </a>
          </Button>
          <p className="text-xs text-muted-foreground">Sem número, o WhatsApp abre para você escolher a conversa.</p>
        </div>
      </Modal>
    </>
  );
}
