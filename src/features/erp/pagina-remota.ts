import type { Comando } from './remoto';

// Celular não deixa um site mostrar a tela. Aqui vai a própria página do Ecila (o desenho dela, não um vídeo) e voltam
// os toques: o suporte usa o Ecila do cliente e não enxerga nada fora dele.

/** Só o miolo que mudou desde o último envio: digitar uma letra não reenvia a página toda. */
export function diferenca(de: string, para: string) {
  const max = Math.min(de.length, para.length);
  let i = 0;
  while (i < max && de[i] === para[i]) i++;
  let f = 0;
  while (f < max - i && de[de.length - 1 - f] === para[para.length - 1 - f]) f++;
  return { i, f, m: para.slice(i, para.length - f) };
}
export const aplicar = (de: string, d: { i: number; f: number; m: string }) => de.slice(0, d.i) + d.m + de.slice(de.length - d.f);

const PEDACO = 16_000; // o canal não leva mensagem grande
export function partes(dado: unknown) {
  // tudo que é meio caractere (emoji) vai escapado, para o corte nunca cair no meio dele
  const s = JSON.stringify(dado).replace(/[\ud800-\udfff]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`);
  const r: string[] = [];
  for (let i = 0; i < s.length; i += PEDACO) r.push((i + PEDACO < s.length ? '+' : '.') + s.slice(i, i + PEDACO));
  return r;
}
export function juntar<T>(pronto: (d: T) => void) {
  let s = '';
  return (p: string) => {
    s += p.slice(1);
    if (p[0] !== '.') return;
    const inteiro = s;
    s = '';
    pronto(JSON.parse(inteiro) as T);
  };
}

export type Pagina = { l: number; a: number; y: number; tema: string; i: number; f: number; m: string };

// ===== lado do cliente =====
function desenho() {
  const copia = document.body.cloneNode(true) as HTMLElement;
  const [de, para] = [document.body.querySelectorAll('*'), copia.querySelectorAll('*')];
  de.forEach((e, n) => {
    const c = para[n];
    if (e.scrollTop || e.scrollLeft) c.setAttribute('data-rola', `${e.scrollTop},${e.scrollLeft}`);
    if (e === document.activeElement) c.setAttribute('data-foco', '');
    if (e instanceof HTMLInputElement) {
      c.setAttribute('value', e.type === 'password' ? '•'.repeat(e.value.length) : e.type === 'file' ? '' : e.value); // senha nunca sai daqui
      c.toggleAttribute('checked', e.checked);
    } else if (e instanceof HTMLTextAreaElement) c.textContent = e.value;
    else if (e instanceof HTMLOptionElement) c.toggleAttribute('selected', e.selected);
  });
  copia.querySelectorAll('script,iframe').forEach((e) => e.remove());
  return copia.innerHTML;
}

/** Manda a página agora e a cada mudança. Devolve como parar. */
export function mostrarPagina(canal: RTCDataChannel) {
  let ultimo = '';
  let mudou = true;
  const marcar = () => void (mudou = true);
  const olho = new MutationObserver(marcar);
  olho.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  const eventos = ['input', 'change', 'scroll', 'focusin'] as const;
  eventos.forEach((e) => document.addEventListener(e, marcar, { capture: true, passive: true }));
  addEventListener('resize', marcar);
  const relogio = setInterval(() => {
    if (!mudou || canal.readyState !== 'open' || canal.bufferedAmount) return; // internet lenta: pula para a mais nova
    mudou = false;
    const html = desenho();
    const p: Pagina = { l: innerWidth, a: innerHeight, y: scrollY, tema: document.documentElement.className, ...diferenca(ultimo, html) };
    ultimo = html;
    partes(p).forEach((x) => canal.send(x));
  }, 300);
  return () => {
    clearInterval(relogio);
    olho.disconnect();
    eventos.forEach((e) => document.removeEventListener(e, marcar, { capture: true }));
    removeEventListener('resize', marcar);
  };
}

function valor(e: Element, v: string) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value')?.set?.call(e, v); // direto no campo: assim o React percebe
  e.dispatchEvent(new Event('input', { bubbles: true }));
  e.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Faz no Ecila do cliente o que o suporte fez no desenho. */
export function fazer(c: Comando) {
  if (c.t === 'tecla') {
    const e = document.activeElement ?? document.body;
    if (!e.dispatchEvent(new KeyboardEvent('keydown', { key: c.k, bubbles: true, cancelable: true }))) return;
    if (c.ctrl || c.alt) return;
    if (c.k === 'Enter' && e instanceof HTMLInputElement) e.form?.requestSubmit();
    else if (c.k === 'Enter' && e instanceof HTMLTextAreaElement) document.execCommand('insertText', false, '\n');
    else if (c.k === 'Enter' && e instanceof HTMLElement && e !== document.body) e.click();
    else if (c.k === 'Backspace') document.execCommand('delete');
    else if (c.k.length === 1) document.execCommand('insertText', false, c.k);
    return;
  }
  const [x, y] = [c.x * innerWidth, c.y * innerHeight];
  const e = document.elementFromPoint(x, y);
  if (!e) return;
  if (c.t === 'escolhe') {
    if (e instanceof HTMLSelectElement || e instanceof HTMLInputElement) valor(e, c.v);
  } else if (c.t === 'roda') {
    let r: Element | null = e;
    while (r && !(r.scrollHeight > r.clientHeight && /auto|scroll/.test(getComputedStyle(r).overflowY))) r = r.parentElement;
    (r ?? document.scrollingElement)?.scrollBy(0, c.dy);
  } else if (c.t === 'toque') {
    const o = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true };
    e.dispatchEvent(new PointerEvent('pointerdown', o));
    e.dispatchEvent(new MouseEvent('mousedown', o));
    const alvo = e.closest<HTMLElement>('input,textarea,select,button,a[href],[tabindex]');
    if (alvo) alvo.focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur();
    e.dispatchEvent(new PointerEvent('pointerup', o));
    e.dispatchEvent(new MouseEvent('mouseup', o));
    e.dispatchEvent(new MouseEvent('click', o));
  }
}
