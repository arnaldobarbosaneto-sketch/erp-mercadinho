import { supabase } from '@/lib/supabase';
import type { MensagemChamado } from './api';
import { juntar, mostrarPagina, type Pagina } from './pagina-remota';

// Tela do cliente dentro do painel: o vídeo e os comandos vão direto de um computador ao outro (WebRTC, cifrado).
// O Supabase só apresenta os dois, num canal com nome secreto que só o cliente e o painel conhecem.
const DIRETA: RTCConfiguration = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };

// Com a função "rede" ligada, usa também o servidor intermediário, para internet que bloqueia a ligação direta
// (dados móveis). Sem ela, ou se demorar, fica só a ligação direta.
async function rede(): Promise<RTCConfiguration> {
  const pedido = supabase.functions.invoke<{ iceServers?: RTCIceServer[] }>('rede', { body: {} }).then(
    (r) => r.data?.iceServers,
    () => undefined,
  );
  const extra = await Promise.race([pedido, new Promise<undefined>((ok) => setTimeout(ok, 5000))]);
  return extra?.length ? { iceServers: [...DIRETA.iceServers!, ...extra] } : DIRETA;
}
const PREFIXO = 'Pedido de acesso remoto: ';
const VALE = 30 * 60_000;

export type Comando =
  | { t: 'mover' | 'aperta' | 'solta'; x: number; y: number; b?: 'left' | 'right' }
  | { t: 'roda'; x: number; y: number; dy: number }
  | { t: 'toque'; x: number; y: number } // estes dois só existem no acesso pelo celular (pagina-remota.ts)
  | { t: 'escolhe'; x: number; y: number; v: string }
  | { t: 'tecla'; k: string; ctrl?: boolean; shift?: boolean; alt?: boolean };

/** Vai como mensagem do pedido de ajuda: avisa o suporte no celular e fica registrado quem abriu e quando. */
export const textoRemoto = (sessao: string) => PREFIXO + sessao;
export const ehRemoto = (texto: string) => texto.startsWith(PREFIXO);
export const semCodigo = (texto: string) => (ehRemoto(texto) ? 'Pediu acesso remoto' : texto);

/** A sessão que o cliente abriu há pouco nesta conversa. */
export function sessaoRemota(mensagens: MensagemChamado[], agora = Date.now()) {
  const m = mensagens.filter((x) => !x.suporte && ehRemoto(x.texto)).at(-1);
  if (!m || agora - Date.parse(m.em) > VALE) return null;
  const id = m.texto.slice(PREFIXO.length);
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) ? id : null;
}

type Sinal = { tipo: 'quero' | 'fim' } | { tipo: 'oferta' | 'resposta'; sdp: string };

function canal(sessao: string, ao: (s: Sinal) => void, pronto: () => void, falhou: () => void) {
  const c = supabase.channel(`tela-${sessao}`, { config: { broadcast: { self: false } } });
  c.on('broadcast', { event: 'sinal' }, ({ payload }) => ao(payload as Sinal)).subscribe((s) => {
    if (s === 'SUBSCRIBED') pronto();
    else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') falhou();
  });
  return {
    mandar: (s: Sinal) => void c.send({ type: 'broadcast', event: 'sinal', payload: s }),
    // manda o "fim" e sai na hora: canal pendurado impediria entrar de novo na mesma sessão
    encerrar: () => void c.send({ type: 'broadcast', event: 'sinal', payload: { tipo: 'fim' } satisfies Sinal }).finally(() => supabase.removeChannel(c)),
  };
}

// espera os caminhos de rede para mandar tudo de uma vez: uma ida e uma volta bastam
async function descrever(pc: RTCPeerConnection, d: RTCSessionDescriptionInit) {
  await pc.setLocalDescription(d);
  if (pc.iceGatheringState !== 'complete')
    await new Promise<void>((ok) => {
      const fim = setTimeout(ok, 3000);
      pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && (clearTimeout(fim), ok()));
    });
  return pc.localDescription!.sdp;
}

/** Lado do cliente: mostra a tela (ou, sem ela, a página do Ecila) e recebe os comandos. Quem encerra de qualquer lado corta tudo. */
export function transmitir(sessao: string, tela: MediaStream | null, aoComando: (c: Comando) => void, aoMudar: (e: 'vendo' | 'esperando' | 'fim') => void) {
  let pc: RTCPeerConnection | null = null;
  let acabou = false;
  let pararPagina: (() => void) | undefined;
  const imagem = tela?.getVideoTracks()[0];
  if (imagem) imagem.contentHint = 'detail'; // letra nítida vale mais que movimento liso
  const parar = () => {
    if (acabou) return;
    acabou = true;
    c.encerrar();
    pc?.close();
    pararPagina?.();
    tela?.getTracks().forEach((t) => t.stop());
    aoMudar('fim');
  };
  async function oferecer() {
    const config = await rede();
    if (acabou) return;
    pc?.close(); // um suporte por vez: quem chegou por último
    const p = (pc = new RTCPeerConnection(config));
    tela?.getTracks().forEach((t) => p.addTrack(t, tela));
    const dados = p.createDataChannel('comandos');
    if (!tela)
      dados.onopen = () => {
        pararPagina?.();
        pararPagina = mostrarPagina(dados);
      };
    dados.onmessage = (e) => {
      try {
        aoComando(JSON.parse(e.data as string) as Comando);
      } catch {
        // comando quebrado: ignora
      }
    };
    p.onconnectionstatechange = () => {
      if (p !== pc || acabou) return;
      if (p.connectionState === 'connected') aoMudar('vendo');
      else if (p.connectionState === 'failed' || p.connectionState === 'disconnected') aoMudar('esperando');
    };
    c.mandar({ tipo: 'oferta', sdp: await descrever(p, await p.createOffer()) });
  }
  const c = canal(
    sessao,
    (s) => {
      if (acabou) return;
      if (s.tipo === 'quero') void oferecer();
      else if (s.tipo === 'resposta' && pc?.signalingState === 'have-local-offer') void pc.setRemoteDescription({ type: 'answer', sdp: s.sdp });
      else if (s.tipo === 'fim') aoMudar('esperando');
    },
    () => undefined,
    () => undefined,
  );
  imagem?.addEventListener('ended', parar);
  return parar;
}

/** Lado do painel: recebe a tela e manda os comandos. */
export function assistir(sessao: string, aoVideo: (s: MediaStream) => void, aoPagina: (p: Pagina) => void, aoMudar: (e: 'conectando' | 'vendo' | 'caiu' | 'fim') => void) {
  let pc: RTCPeerConnection | null = null;
  let dados: RTCDataChannel | null = null;
  let vendo = false;
  let saiu = false;
  const config = rede();
  const c = canal(
    sessao,
    (s) => {
      if (s.tipo === 'fim') return aoMudar('fim');
      if (s.tipo === 'oferta') void responder(s.sdp);
    },
    () => c.mandar({ tipo: 'quero' }),
    () => aoMudar('caiu'),
  );
  const demora = setTimeout(() => !vendo && aoMudar('caiu'), 30_000);
  async function responder(sdp: string) {
    const cfg = await config;
    if (saiu) return;
    pc?.close();
    const p = (pc = new RTCPeerConnection(cfg));
    p.ontrack = (e) => e.streams[0] && aoVideo(e.streams[0]);
    p.ondatachannel = (e) => {
      dados = e.channel;
      const junta = juntar(aoPagina); // só o celular manda página; no computador vem vídeo
      dados.onmessage = (m) => junta(String(m.data));
    };
    p.onconnectionstatechange = () => {
      if (p !== pc) return;
      if (p.connectionState === 'connected') {
        vendo = true;
        aoMudar('vendo');
      } else if (p.connectionState === 'failed') aoMudar('caiu');
    };
    await p.setRemoteDescription({ type: 'offer', sdp });
    c.mandar({ tipo: 'resposta', sdp: await descrever(p, await p.createAnswer()) });
  }
  return {
    comando: (x: Comando) => dados?.readyState === 'open' && dados.send(JSON.stringify(x)),
    parar: () => {
      saiu = true;
      clearTimeout(demora);
      c.encerrar();
      pc?.close();
    },
  };
}
