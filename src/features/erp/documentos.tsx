// Peças dos documentos impressos: cupom da impressora térmica (Cupom) e folha A4 (Folha).
// A térmica só faz preto, em pontos de 1/8 mm: cinza, letra fina e imagem redimensionada saem borradas.
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Database } from '@/lib/database.types';
import { useAparencia } from './aparencia';
import { papelDaTermica } from './desktop';
import { dataHora } from './format';
import { PRODUTO, SITE_URL } from './marca';

export function Cupom({ children }: { children: ReactNode }) {
  return (
    <div className="receipt" data-papel={papelDaTermica() ?? undefined}>
      <div>{children}</div>
    </div>
  );
}

export const LinhaCupom = ({ nome, valor, className = '' }: { nome: ReactNode; valor: ReactNode; className?: string }) => (
  <div className={`receipt-line ${className}`}>
    <span>{nome}</span>
    <span>{valor}</span>
  </div>
);

/** Logo pequena à esquerda e dados da loja ao lado; sem logo, os dados ficam no centro. */
export const TopoCupom = ({ children }: { children: ReactNode }) => (
  <div className="receipt-topo">
    <LogoCupom />
    <div>{children}</div>
  </div>
);

/** QR Code em vetor, com 25 mm ou mais (mínimo da NFC-e) e quadradinhos de pontos inteiros da impressora (1/8 mm). */
export function QrCode({ texto }: { texto: string }) {
  const [qr, setQr] = useState<{ n: number; d: string } | null>(null);
  useEffect(() => {
    let vivo = true;
    void import('qrcode').then((m) => {
      const { size: n, data } = m.default.create(texto, { errorCorrectionLevel: 'M' }).modules;
      let d = '';
      data.forEach((preto, i) => (d += preto ? `M${i % n} ${Math.floor(i / n)}h1v1h-1z` : ''));
      if (vivo) setQr({ n, d });
    });
    return () => void (vivo = false);
  }, [texto]);
  if (!qr) return null;
  const lado = `${(Math.ceil(200 / qr.n) * qr.n) / 8}mm`;
  return (
    <svg
      role="img"
      aria-label="QR Code da consulta"
      viewBox={`0 0 ${qr.n} ${qr.n}`}
      shapeRendering="crispEdges"
      className="mx-auto my-3"
      style={{ width: lado, height: lado }}
    >
      <path d={qr.d} fill="#000" />
    </svg>
  );
}

/** Difusão de Floyd-Steinberg: tons de cinza viram só pontos pretos e brancos. */
export function pontilhar(cinza: Float32Array, largura: number) {
  for (let i = 0; i < cinza.length; i++) {
    const novo = cinza[i] < 128 ? 0 : 255;
    const erro = cinza[i] - novo;
    cinza[i] = novo;
    const x = i % largura;
    if (x + 1 < largura) cinza[i + 1] += (erro * 7) / 16;
    if (i + largura >= cinza.length) continue;
    if (x > 0) cinza[i + largura - 1] += (erro * 3) / 16;
    cinza[i + largura] += (erro * 5) / 16;
    if (x + 1 < largura) cinza[i + largura + 1] += erro / 16;
  }
  return cinza;
}

/** Logo da loja já em preto e branco, com um pixel para cada ponto da impressora. */
export function LogoCupom() {
  const { logo } = useAparencia().aparencia;
  const [pronto, setPronto] = useState<{ src: string; mm: number } | null>(null);
  useEffect(() => {
    setPronto(null);
    if (!logo) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const k = Math.min(128 / img.naturalWidth, 112 / img.naturalHeight); // até 16 x 14 mm
      const [w, h] = [Math.max(1, Math.round(img.naturalWidth * k)), Math.max(1, Math.round(img.naturalHeight * k))];
      const tela = document.createElement('canvas');
      tela.width = w;
      tela.height = h;
      const c = tela.getContext('2d')!;
      c.fillStyle = '#fff';
      c.fillRect(0, 0, w, h);
      c.drawImage(img, 0, 0, w, h);
      const px = c.getImageData(0, 0, w, h);
      const cinza = new Float32Array(w * h);
      // contraste dobrado: cor escura vira preto e cor clara vira branco, com menos chuvisco no meio
      for (let i = 0; i < cinza.length; i++)
        cinza[i] = Math.min(255, Math.max(0, (px.data[i * 4] * 0.299 + px.data[i * 4 + 1] * 0.587 + px.data[i * 4 + 2] * 0.114) * 2 - 128));
      pontilhar(cinza, w).forEach((v, i) => px.data.fill(v, i * 4, i * 4 + 3));
      c.putImageData(px, 0, 0);
      setPronto({ src: tela.toDataURL(), mm: w / 8 });
    };
    img.src = logo;
    return () => void (img.onload = null);
  }, [logo]);
  return pronto && <img src={pronto.src} alt="" className="shrink-0 [image-rendering:pixelated]" style={{ width: `${pronto.mm}mm` }} />;
}

type DadosLoja = Pick<
  Database['public']['Tables']['lojas']['Row'],
  'nome' | 'cnpj' | 'logradouro' | 'numero_endereco' | 'bairro' | 'municipio' | 'uf' | 'whatsapp'
>;
export const cnpjBR = (c: string) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
export const enderecoDaLoja = (l: DadosLoja) =>
  [[l.logradouro, l.numero_endereco].filter(Boolean).join(', '), l.bairro, l.municipio && `${l.municipio}/${l.uf}`].filter(Boolean).join(' - ');

/** Documento em folha A4: não aparece na tela e, ao imprimir, sai no lugar dela. */
export function Folha({ titulo, loja, children }: { titulo: string; loja: DadosLoja; children: ReactNode }) {
  const { logo } = useAparencia().aparencia;
  return createPortal(
    <div className="so-impressao folha">
      <style>{'@media print{@page{size:A4;margin:16mm}}'}</style>
      <header>
        {logo && <img src={logo} alt="" />}
        <div>
          <b>{loja.nome}</b>
          {loja.cnpj && <p>CNPJ {cnpjBR(loja.cnpj)}</p>}
          <p>{enderecoDaLoja(loja)}</p>
        </div>
      </header>
      <h1>{titulo}</h1>
      {children}
      <footer>
        Impresso em {dataHora(new Date().toISOString())} pelo {PRODUTO}
      </footer>
    </div>,
    document.body,
  );
}

export const Assinatura = ({ nome, papel }: { nome: string; papel: string }) => (
  <div className="assinatura">
    <b>{nome}</b>
    <p>{papel}</p>
  </div>
);

/** Cupom que sai em Ajustes → Imprimir teste, no lugar da tela. */
export const CupomTeste = () =>
  createPortal(
    <div className="so-impressao">
      <Cupom>
        <TopoCupom>
          <h2>TESTE DE IMPRESSÃO</h2>
          <p>Confira se os valores da direita saem inteiros.</p>
        </TopoCupom>
        <div className="receipt-divider" />
        <LinhaCupom nome="Letra normal: ÁÇÃÊ 0123456789" valor="R$ 10,80" />
        <LinhaCupom className="receipt-total" nome="TOTAL" valor="R$ 1.234,56" />
        <div className="receipt-divider" />
        <QrCode texto={SITE_URL} />
      </Cupom>
    </div>,
    document.body,
  );
