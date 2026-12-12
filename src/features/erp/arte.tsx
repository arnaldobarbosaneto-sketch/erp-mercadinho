import { useEffect, useRef, useState } from 'react';
import { corDoTema } from './aparencia';
import { Download, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { dataBR, dinheiro } from './format';
import type { Loja } from './model';

export type Oferta = { nome: string; de: number; por: number; unidade: string; fim: string | null };

// imagem 1080×1350 (formato de post e status) com até 8 ofertas
function desenhar(canvas: HTMLCanvasElement, loja: Loja, ofertas: Oferta[]) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = 1080;
  const H = 1350;
  canvas.width = W;
  canvas.height = H;
  const fonte = (peso: number, px: number) => `${peso} ${px}px Poppins, Arial, sans-serif`;
  ctx.fillStyle = corDoTema('--marca');
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#FFD23F';
  ctx.font = fonte(800, 120);
  ctx.textAlign = 'center';
  ctx.fillText('OFERTAS', W / 2, 160);
  ctx.fillStyle = '#fff';
  ctx.font = fonte(600, 44);
  ctx.fillText(loja.nome, W / 2, 225);

  const lista = ofertas.slice(0, 8);
  // poucas ofertas: linhas mais altas e o bloco centralizado no espaço livre
  const livre = H - 280 - 170;
  const altura = Math.min(200, livre / Math.max(lista.length, 1));
  const topo = 280 + (livre - altura * lista.length) / 2;
  lista.forEach((o, i) => {
    const y = topo + i * altura;
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.14)';
    ctx.fillRect(50, y, W - 100, altura - 12);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff';
    ctx.font = fonte(600, 40);
    let nome = o.nome;
    while (ctx.measureText(nome).width > 560 && nome.length > 4) nome = nome.slice(0, -2);
    ctx.fillText(nome === o.nome ? nome : `${nome.trimEnd()}…`, 80, y + altura / 2 + 2);
    ctx.font = fonte(500, 28);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText(`de ${dinheiro(o.de)}`, 80, y + altura / 2 + 38);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFD23F';
    ctx.font = fonte(800, 64);
    ctx.fillText(dinheiro(o.por) + (o.unidade === 'KG' ? '/kg' : ''), W - 80, y + altura / 2 + 22);
  });

  const fim = lista.map((o) => o.fim).filter(Boolean).sort()[0];
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = fonte(500, 30);
  const rodape = [fim ? `Válido até ${dataBR(fim)} ou enquanto durar o estoque` : 'Enquanto durar o estoque', [loja.endereco, loja.whatsapp && `WhatsApp ${loja.whatsapp}`].filter(Boolean).join(' · ')];
  rodape.filter(Boolean).forEach((t, i) => ctx.fillText(t as string, W / 2, H - 90 + i * 44));
}

export function ArteOfertas({ loja, ofertas }: { loja: Loja; ofertas: Oferta[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [url, setUrl] = useState('');
  useEffect(() => {
    let vivo = true;
    void document.fonts.ready.then(() => {
      if (!vivo || !ref.current) return;
      desenhar(ref.current, loja, ofertas);
      setUrl(ref.current.toDataURL('image/png'));
    });
    return () => {
      vivo = false;
    };
  }, [loja, ofertas]);

  async function compartilhar() {
    const blob = await (await fetch(url)).blob();
    const arquivo = new File([blob], 'ofertas.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [arquivo] })) await navigator.share({ files: [arquivo], title: `Ofertas ${loja.nome}` }).catch(() => undefined);
  }

  if (!ofertas.length) return <p className="text-sm text-muted-foreground">Nenhuma promoção de preço valendo hoje.</p>;
  return (
    <div className="grid gap-3">
      <canvas ref={ref} className="w-full rounded-lg border" />
      {ofertas.length > 8 && <p className="text-xs text-muted-foreground">Cabem 8 ofertas; as primeiras 8 entraram.</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button asChild variant="outline" disabled={!url}>
          <a href={url} download="ofertas.png">
            <Download />
            Baixar
          </a>
        </Button>
        <Button disabled={!url || typeof navigator.canShare !== 'function'} onClick={compartilhar}>
          <Share2 />
          Compartilhar
        </Button>
      </div>
    </div>
  );
}
