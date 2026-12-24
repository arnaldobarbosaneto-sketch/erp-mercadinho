import { rpcLivre } from './api';
import { nav } from './nav';

// falta de internet não é defeito, e estes o navegador solta sem quebrar nada
const IGNORAR = /failed to fetch|networkerror|load failed|network request failed|resizeobserver loop|aborted|aborterror|jwt expired|^script error/i;
export const valeAvisar = (mensagem: string) => !!mensagem && !IGNORAR.test(mensagem);

const enviados = new Set<string>();

/** Manda o erro para o Painel do sistema (uma vez por mensagem enquanto o app está aberto). Nunca atrapalha quem está usando. */
export function avisarErro(e: unknown, onde = '') {
  const mensagem = e instanceof Error ? e.message : String((e as { message?: unknown } | null)?.message ?? e ?? '');
  const rota = location.hash.replace(/^#/, '').split('?')[0] || '/';
  const tela = nav.find((n) => rota === n.to || rota.startsWith(`${n.to}/`))?.label ?? rota.split('/')[1] ?? '-';
  const chave = `${tela}|${onde}|${mensagem}`;
  // shortcut: erro sem internet não é guardado para depois, só entra quem consegue enviar na hora
  if (!valeAvisar(mensagem) || enviados.has(chave) || !navigator.onLine) return;
  enviados.add(chave);
  void rpcLivre('registrar_erro', {
    p: { tela, mensagem: onde ? `${onde}: ${mensagem}` : mensagem, detalhe: e instanceof Error ? e.stack : null, aparelho: navigator.userAgent },
  }).then(
    () => {},
    () => {},
  );
}

export function vigiarErros() {
  addEventListener('error', (e) => avisarErro(e.error ?? e.message));
  addEventListener('unhandledrejection', (e) => avisarErro(e.reason));
}
