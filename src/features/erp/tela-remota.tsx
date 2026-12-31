import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react';
import { toast } from 'sonner';
import { Keyboard, MonitorUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { rodar } from './acoes';
import { abrirChamado } from './api';
import { assistir, textoRemoto, transmitir, type Comando } from './remoto';

// ===== lado do cliente: a sessão vive fora das telas, para continuar enquanto o cliente navega =====
type Estado = { fase: 'esperando' | 'vendo'; controla: boolean; parar: () => void } | null;
let estado: Estado = null;
const ouvintes = new Set<() => void>();
const mudar = (e: Estado) => {
  estado = e;
  ouvintes.forEach((o) => o());
};
const useEstado = () =>
  useSyncExternalStore(
    (o) => (ouvintes.add(o), () => ouvintes.delete(o)),
    () => estado,
  );

// Programa para Windows a partir da versão 1.4 (desktop/remoto.cjs). No navegador só dá para mostrar.
type Remoto = {
  preparar: (modo: 'controlar' | 'ver') => Promise<boolean>;
  comando: (c: Comando) => Promise<void>;
  fim: () => Promise<void>;
  aoEncerrar: (f: () => void) => void;
};
const programa = typeof window === 'undefined' ? undefined : (window as Window & { erpDesktop?: { remoto?: Remoto } }).erpDesktop;
const remoto = programa?.remoto;

async function mostrarTela(tela: string, controla: boolean) {
  if (remoto && !(await remoto.preparar(controla ? 'controlar' : 'ver'))) return; // o cliente tocou em "Não"
  let video: MediaStream;
  try {
    video = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 12 }, audio: false });
  } catch {
    void remoto?.fim();
    return void toast.error('A tela não foi mostrada: a permissão foi negada.');
  }
  const sessao = crypto.randomUUID();
  const parar = transmitir(
    sessao,
    video,
    (c) => controla && void remoto?.comando(c).catch(() => undefined),
    (e) => {
      if (e === 'fim') void remoto?.fim();
      mudar(e === 'fim' ? null : estado && { ...estado, fase: e });
    },
  );
  remoto?.aoEncerrar(parar);
  mudar({ fase: 'esperando', controla, parar });
  const r = await rodar(() => abrirChamado(textoRemoto(sessao), tela));
  if (!r.ok) parar();
}

/** Dentro da Ajuda. Só no computador: o celular não deixa o site mostrar a tela. */
export function MostrarTela({ tela, onClose }: { tela: string; onClose: () => void }) {
  const e = useEstado();
  if (e || (programa && !remoto) || !navigator.mediaDevices?.getDisplayMedia) return null;
  const abrir = (controla: boolean) => void mostrarTela(tela, controla).then(() => estado && onClose());
  return (
    <details className="rounded-md border px-3 py-2 text-sm">
      <summary className="flex cursor-pointer items-center gap-2 py-1 font-medium">
        <MonitorUp className="size-4" />
        Pedir acesso remoto
      </summary>
      <div className="grid gap-3 pt-2 pb-1">
        <p className="text-muted-foreground">
          O suporte entra no seu computador para resolver, até você tocar em Encerrar. Só peça se estiver falando com o suporte agora, e feche antes o banco e o que for particular.
        </p>
        {remoto && (
          <Button type="button" onClick={() => abrir(true)}>
            Deixar o suporte mexer no computador
          </Button>
        )}
        <Button type="button" variant="outline" onClick={() => abrir(false)}>
          Só mostrar a tela
        </Button>
        {!remoto && <p className="text-xs text-muted-foreground">Pelo navegador o suporte só vê. Para ele mexer, use o programa para Windows.</p>}
      </div>
    </details>
  );
}

/** Sempre à vista enquanto a tela está sendo mostrada. */
export function FaixaTelaRemota() {
  const e = useEstado();
  if (!e || remoto) return null; // no programa do Windows a barra dele já fica por cima de tudo
  return (
    <div role="status" className="no-print sticky top-0 z-40 flex flex-wrap items-center justify-center gap-3 bg-destructive px-4 py-2 text-sm text-white">
      <span>{e.fase === 'esperando' ? 'Sua tela está aberta para o suporte. Esperando ele entrar.' : e.controla ? 'O suporte está no seu computador.' : 'O suporte está vendo a sua tela.'}</span>
      <Button size="sm" variant="secondary" onClick={e.parar}>
        Encerrar
      </Button>
    </div>
  );
}

// ===== lado do painel =====
const avisos = {
  conectando: 'Conectando à tela do cliente…',
  caiu: 'Não conectou. Peça ao cliente para encerrar e abrir de novo. Se repetir, a internet de um dos lados bloqueia a conexão direta.',
  fim: 'O cliente encerrou.',
} as const;

export function VerTela({ sessao, loja, onClose }: { sessao: string; loja: string; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const ligacao = useRef<ReturnType<typeof assistir> | null>(null);
  const ultimo = useRef(0);
  const teclado = useRef<HTMLInputElement>(null);
  const [fase, setFase] = useState<'conectando' | 'vendo' | 'caiu' | 'fim'>('conectando');

  useEffect(() => {
    const l = assistir(
      sessao,
      (s) => {
        if (video.current) video.current.srcObject = s;
      },
      setFase,
    );
    ligacao.current = l;
    return l.parar;
  }, [sessao]);
  useEffect(() => {
    if (fase === 'vendo') area.current?.focus();
  }, [fase]);

  const mandar = (c: Comando) => ligacao.current?.comando(c);
  // posição de 0 a 1: o tamanho da tela do cliente não importa aqui
  const onde = (e: { clientX: number; clientY: number }) => {
    const r = video.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const botao = (e: PointerEvent, t: 'aperta' | 'solta') => {
    if (e.button !== 0 && e.button !== 2) return;
    mandar({ t, ...onde(e), b: e.button === 2 ? 'right' : 'left' });
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        className="flex h-[96dvh] w-[98vw] max-w-none flex-col gap-3 bg-card p-4 sm:max-w-none"
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogTitle className="pr-8 text-lg">Tela de {loja}</DialogTitle>
        <DialogDescription className="text-sm [@media(max-height:480px)]:hidden">
          {fase === 'vendo' ? 'Clique e digite na imagem para usar o computador do cliente. Se ele escolheu só mostrar, os cliques não fazem nada.' : 'O cliente vê uma faixa vermelha enquanto você estiver aqui.'}
        </DialogDescription>
        <div
          ref={area}
          tabIndex={0}
          aria-label="Tela do cliente"
          className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-md bg-black outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onKeyDown={(e) => {
            if (fase !== 'vendo' || e.nativeEvent.isComposing || ['Shift', 'Control', 'Alt', 'Meta', 'Dead'].includes(e.key)) return;
            e.preventDefault();
            e.stopPropagation();
            mandar({ t: 'tecla', k: e.key, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey });
          }}
        >
          <video
            ref={video}
            autoPlay
            muted
            playsInline
            className={`max-h-full max-w-full touch-none ${fase === 'vendo' ? '' : 'opacity-30'}`}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (e.pointerType === 'mouse') area.current?.focus(); // no celular o teclado aberto continua aberto
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId); // arrastar para fora não perde o soltar
              botao(e, 'aperta');
            }}
            onPointerUp={(e) => botao(e, 'solta')}
            onPointerMove={(e) => {
              if (e.timeStamp - ultimo.current < 40) return; // 25 por segundo bastam
              ultimo.current = e.timeStamp;
              mandar({ t: 'mover', ...onde(e) });
            }}
            onWheel={(e) => mandar({ t: 'roda', ...onde(e), dy: e.deltaY })}
          />
          {fase === 'vendo' && (
            <div className="absolute right-2 bottom-2 lg:hidden">
              <input
                ref={teclado}
                aria-label="Digitar no computador do cliente"
                className="pointer-events-none absolute size-px opacity-0"
                style={{ fontSize: 16 }} // menor que isso o iPhone dá zoom
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                defaultValue=" "
                onKeyDown={(e) => {
                  e.stopPropagation(); // aqui quem manda é o onInput: teclado de celular não diz qual tecla foi
                  if (e.key === 'Enter') mandar({ t: 'tecla', k: 'Enter' });
                }}
                onInput={(e) => {
                  const n = e.nativeEvent as InputEvent;
                  if (n.inputType.startsWith('delete')) mandar({ t: 'tecla', k: 'Backspace' });
                  else for (const k of n.data ?? '') mandar({ t: 'tecla', k });
                  e.currentTarget.value = ' '; // sempre tem o que apagar, senão o apagar não avisa
                }}
              />
              <Button type="button" size="sm" variant="secondary" onClick={() => teclado.current?.focus()}>
                <Keyboard />
                Teclado
              </Button>
            </div>
          )}
          {fase !== 'vendo' && <p className="absolute max-w-md px-4 text-center text-sm text-white">{avisos[fase]}</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
