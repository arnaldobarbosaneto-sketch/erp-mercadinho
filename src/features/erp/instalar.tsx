import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PRODUTO } from './marca';

type PedidoInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const CHAVE = 'erp:instalar-dispensado';
// o Chrome avisa uma vez só, logo ao abrir: guardamos o aviso antes de a tela montar
let pedido: PedidoInstalar | null = null;
const avisar = new Set<() => void>();
if (typeof window !== 'undefined')
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pedido = e as PedidoInstalar;
    avisar.forEach((f) => f());
  });

const instalado = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const iphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

/** Faixa no celular convidando a pôr o sistema na tela inicial (some depois de instalar ou de "Agora não"). */
export function ConviteInstalar() {
  const [, mudou] = useState(0);
  const [fora, setFora] = useState(() => {
    try {
      return instalado() || localStorage.getItem(CHAVE) === '1';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    const f = () => mudou((n) => n + 1);
    avisar.add(f);
    return () => void avisar.delete(f);
  }, []);
  if (fora || (!pedido && !iphone())) return null;

  function dispensar() {
    try {
      localStorage.setItem(CHAVE, '1');
    } catch {
      /* sem armazenamento: some só nesta visita */
    }
    setFora(true);
  }

  return (
    <div className="no-print flex items-center gap-3 border-b bg-card px-4 py-2 text-sm md:hidden">
      <Download className="size-5 shrink-0 text-primary" />
      <p className="min-w-0 flex-1">
        {pedido ? (
          <>Instale o {PRODUTO} no celular: abre mais rápido e funciona sem internet.</>
        ) : (
          <>
            Para instalar: toque em <strong>Compartilhar</strong> e depois em <strong>Adicionar à Tela de Início</strong>.
          </>
        )}
      </p>
      {pedido && (
        <Button
          size="sm"
          className="h-10 shrink-0"
          onClick={async () => {
            await pedido?.prompt();
            if ((await pedido?.userChoice)?.outcome === 'accepted') setFora(true);
            pedido = null;
          }}
        >
          Instalar
        </Button>
      )}
      <Button size="icon" variant="ghost" className="size-10 shrink-0" aria-label="Agora não" onClick={dispensar}>
        <X />
      </Button>
    </div>
  );
}
