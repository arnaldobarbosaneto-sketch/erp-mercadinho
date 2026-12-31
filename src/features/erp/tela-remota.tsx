import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react';
import { toast } from 'sonner';
import { Keyboard, MonitorUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { rodar } from './acoes';
import { abrirChamado } from './api';
import { aplicar, fazer, type Pagina } from './pagina-remota';
import { assistir, textoRemoto, transmitir, type Comando } from './remoto';

// ===== lado do cliente: a sessão vive fora das telas, para continuar enquanto o cliente navega =====
type Estado = { fase: 'esperando' | 'vendo'; faixa: string; parar: () => void } | null;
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

const UMA_HORA = 60 * 60_000;

/** Celular (ou navegador): o suporte usa só o Ecila, sem ver o resto do aparelho. */
async function mostrarEcila(tela: string) {
  const sessao = crypto.randomUUID();
  const parar = transmitir(sessao, null, fazer, (e) => {
    if (e === 'fim') clearTimeout(limite);
    mudar(e === 'fim' ? null : estado && { ...estado, fase: e });
  });
  const limite = setTimeout(parar, UMA_HORA);
  mudar({ fase: 'esperando', faixa: 'O suporte está usando o seu Ecila.', parar });
  const r = await rodar(() => abrirChamado(textoRemoto(sessao), tela));
  if (!r.ok) parar();
}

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
  mudar({ fase: 'esperando', faixa: controla ? 'O suporte está no seu computador.' : 'O suporte está vendo a sua tela.', parar });
  const r = await rodar(() => abrirChamado(textoRemoto(sessao), tela));
  if (!r.ok) parar();
}

/** Dentro da Ajuda. */
export function MostrarTela({ tela, onClose }: { tela: string; onClose: () => void }) {
  const e = useEstado();
  if (e || (programa && !remoto)) return null;
  const abrir = (modo: 'controlar' | 'ver' | 'ecila') => void (modo === 'ecila' ? mostrarEcila(tela) : mostrarTela(tela, modo === 'controlar')).then(() => estado && onClose());
  const mostra = !!navigator.mediaDevices?.getDisplayMedia; // celular não tem
  return (
    <details className="rounded-md border px-3 py-2 text-sm">
      <summary className="flex cursor-pointer items-center gap-2 py-1 font-medium">
        <MonitorUp className="size-4" />
        Pedir acesso remoto
      </summary>
      <div className="grid gap-3 pt-2 pb-1">
        <p className="text-muted-foreground">
          {remoto
            ? 'O suporte entra no seu computador para resolver, até você tocar em Encerrar. Só peça se estiver falando com o suporte agora, e feche antes o banco e o que for particular.'
            : 'O suporte usa o Ecila no seu lugar para resolver, até você tocar em Encerrar. Ele não vê senhas nem o que está fora do Ecila. Só peça se estiver falando com o suporte agora.'}
        </p>
        {remoto && (
          <Button type="button" onClick={() => abrir('controlar')}>
            Deixar o suporte mexer no computador
          </Button>
        )}
        {!remoto && (
          <Button type="button" onClick={() => abrir('ecila')}>
            Deixar o suporte mexer no Ecila
          </Button>
        )}
        {mostra && (
          <Button type="button" variant="outline" onClick={() => abrir('ver')}>
            Só mostrar a tela
          </Button>
        )}
        {!remoto && <p className="text-xs text-muted-foreground">Deixe o Ecila aberto na frente enquanto o suporte trabalha.</p>}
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
      <span>{e.fase === 'esperando' ? 'Acesso liberado. Esperando o suporte entrar.' : e.faixa}</span>
      <Button size="sm" variant="secondary" onClick={e.parar}>
        Encerrar
      </Button>
    </div>
  );
}

// ===== lado do painel =====
const avisos = {
  conectando: 'Conectando ao cliente…',
  caiu: 'Não conectou. Peça ao cliente para encerrar e abrir de novo. Se repetir, a internet de um dos lados bloqueia a conexão direta.',
  fim: 'O cliente encerrou.',
} as const;

// Estilos do próprio painel: é o mesmo sistema. Sem animação, porque o desenho é refeito a cada mudança.
const moldura = () =>
  `<!doctype html><html><head>${[...document.querySelectorAll('link[rel=stylesheet],style')].map((e) => e.outerHTML).join('')}<style>*{animation:none!important;transition:none!important}[data-foco]{outline:3px solid #f59e0b!important;outline-offset:1px}</style></head><body></body></html>`;

type Campo = { x: number; y: number; tipo: string; valor: string; opcoes: { v: string; nome: string }[] };

/** O Ecila do celular do cliente, desenhado aqui. Os toques voltam para lá. */
function EcilaDoCliente({ pagina, mandar }: { pagina: Pagina & { html: string }; mandar: (c: Comando) => void }) {
  const quadro = useRef<HTMLIFrameElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const dedo = useRef<{ x: number; y: number; ultimo: number; andou: boolean } | null>(null);
  const [pronto, setPronto] = useState(false);
  const [escala, setEscala] = useState(1);
  const [campo, setCampo] = useState<Campo | null>(null);
  const [srcDoc] = useState(moldura);
  const { l, a } = pagina;

  useEffect(() => {
    const medir = () => caixa.current && setEscala(Math.min(caixa.current.clientWidth / l, caixa.current.clientHeight / a, 1.6));
    medir();
    const o = new ResizeObserver(medir);
    if (caixa.current) o.observe(caixa.current);
    return () => o.disconnect();
  }, [l, a]);
  useEffect(() => {
    const d = quadro.current?.contentDocument;
    if (!pronto || !d) return;
    d.documentElement.className = pagina.tema;
    d.body.innerHTML = pagina.html;
    d.querySelectorAll('[data-rola]').forEach((e) => ([e.scrollTop, e.scrollLeft] = e.getAttribute('data-rola')!.split(',').map(Number)));
    quadro.current!.contentWindow!.scrollTo(0, pagina.y);
  }, [pagina, pronto]);

  const onde = (e: { clientX: number; clientY: number }, alvo: Element) => {
    const r = alvo.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  function tocar(p: { x: number; y: number }) {
    // lista e data abrem uma janela do próprio aparelho, que daqui não dá para tocar: escolhe aqui e manda o resultado
    const e = quadro.current?.contentDocument?.elementFromPoint(p.x * l, p.y * a)?.closest('select,input[type=date],input[type=month],input[type=time]') as HTMLSelectElement | HTMLInputElement | null;
    if (e && !e.disabled) return setCampo({ ...p, tipo: e.type, valor: e.value, opcoes: 'options' in e ? [...e.options].filter((o) => !o.disabled).map((o) => ({ v: o.value, nome: o.text })) : [] });
    mandar({ t: 'toque', ...p });
  }
  const escolher = (v: string) => {
    if (campo) mandar({ t: 'escolhe', x: campo.x, y: campo.y, v });
    setCampo(null);
  };

  return (
    <div ref={caixa} className="absolute inset-0 grid place-items-center overflow-hidden">
      <div className="relative overflow-hidden rounded-md bg-white" style={{ width: l * escala, height: a * escala }}>
        {/* sem allow-scripts: nada do que chega do cliente roda aqui */}
        <iframe ref={quadro} title="Ecila do cliente" sandbox="allow-same-origin" srcDoc={srcDoc} onLoad={() => setPronto(true)} tabIndex={-1} className="origin-top-left border-0" style={{ width: l, height: a, transform: `scale(${escala})` }} />
        <div
          data-toques
          className="absolute inset-0 cursor-pointer touch-none"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            if (e.pointerType !== 'mouse') e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            dedo.current = { x: e.clientX, y: e.clientY, ultimo: e.clientY, andou: false };
          }}
          onPointerMove={(e) => {
            const d = dedo.current;
            if (!d) return;
            if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) d.andou = true;
            if (!d.andou || Math.abs(e.clientY - d.ultimo) < 12) return;
            mandar({ t: 'roda', ...onde({ clientX: d.x, clientY: d.y }, e.currentTarget), dy: (d.ultimo - e.clientY) / escala });
            d.ultimo = e.clientY;
          }}
          onPointerUp={(e) => {
            if (dedo.current && !dedo.current.andou) tocar(onde(e, e.currentTarget));
            dedo.current = null;
          }}
          onPointerCancel={() => (dedo.current = null)}
          onWheel={(e) => mandar({ t: 'roda', ...onde(e, e.currentTarget), dy: e.deltaY })}
        />
      </div>
      {campo && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-black/60 p-4" onKeyDown={(e) => e.stopPropagation()}>
          <div role="group" aria-label="Escolher no Ecila do cliente" className="grid max-h-full w-full max-w-sm gap-2 overflow-y-auto rounded-md bg-card p-4 text-card-foreground">
            {campo.opcoes.map((o) => (
              <Button key={o.v} type="button" variant={o.v === campo.valor ? 'default' : 'outline'} onClick={() => escolher(o.v)}>
                {o.nome}
              </Button>
            ))}
            {!campo.opcoes.length && <Input type={campo.tipo} aria-label="Novo valor" autoFocus value={campo.valor} onChange={(e) => setCampo({ ...campo, valor: e.target.value })} />}
            {!campo.opcoes.length && (
              <Button type="button" onClick={() => escolher(campo.valor)}>
                Usar
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={() => setCampo(null)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function VerTela({ sessao, loja, onClose }: { sessao: string; loja: string; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const ligacao = useRef<ReturnType<typeof assistir> | null>(null);
  const ultimo = useRef(0);
  const teclado = useRef<HTMLInputElement>(null);
  const [fase, setFase] = useState<'conectando' | 'vendo' | 'caiu' | 'fim'>('conectando');

  const [pagina, setPagina] = useState<(Pagina & { html: string }) | null>(null);

  useEffect(() => {
    let html = '';
    const l = assistir(
      sessao,
      (s) => {
        if (video.current) video.current.srcObject = s;
      },
      (p) => setPagina({ ...p, html: (html = aplicar(html, p)) }),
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
          {pagina ? 'Toque, role e digite para usar o Ecila do cliente. Senhas não aparecem.' : fase === 'vendo' ? 'Clique e digite na imagem para usar o computador do cliente. Se ele escolheu só mostrar, os cliques não fazem nada.' : 'O cliente vê uma faixa vermelha enquanto você estiver aqui.'}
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
          {pagina && fase === 'vendo' && <EcilaDoCliente pagina={pagina} mandar={mandar} />}
          <video
            ref={video}
            hidden={!!pagina}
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
            <div className="absolute right-2 bottom-2 z-10 lg:hidden">
              <input
                ref={teclado}
                aria-label="Digitar no aparelho do cliente"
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
