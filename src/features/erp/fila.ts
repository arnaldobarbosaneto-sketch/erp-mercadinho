// Vendas sem internet: ficam guardadas neste aparelho e sobem sozinhas quando a internet volta.
// Cada venda tem um código único (chave); o banco grava uma vez só mesmo se chegar duas vezes.
import { useSyncExternalStore } from 'react';
import { supabase } from '@/lib/supabase';
import type { PagamentoVenda } from './api';

export type VendaPendente = {
  chave: string;
  usuario: string; // quem vendeu: só sobe com essa pessoa logada
  quando: string;
  lojaId: string;
  itens: { produto_id: string; quantidade: number }[];
  pagamentos: PagamentoVenda[];
  desconto: number;
  clienteId: string | null;
  comprador: string | null;
  total: number;
  fiado: number; // parte no fiado (para conferir o limite enquanto não sobe)
  erro?: string;
};

const CHAVE = 'erp:fila-vendas';
const avisar = () => window.dispatchEvent(new Event('erp-fila'));

function ler(): VendaPendente[] {
  try {
    return JSON.parse(localStorage.getItem(CHAVE) ?? '[]');
  } catch {
    return [];
  }
}
function gravar(fila: VendaPendente[]) {
  localStorage.setItem(CHAVE, JSON.stringify(fila)); // sem espaço no aparelho é melhor dar erro do que perder a venda
  avisar();
}
export const guardarVenda = (v: VendaPendente) => gravar([...ler().filter((x) => x.chave !== v.chave), v]);
export const descartarVenda = (chave: string) => gravar(ler().filter((x) => x.chave !== chave));
export const fiadoPendente = (clienteId: string) => ler().filter((v) => v.clienteId === clienteId).reduce((t, v) => t + v.fiado, 0);

// falha de rede (não chegou ao servidor ou a resposta se perdeu): guardar e mandar depois
export const ehErroDeRede = (msg: string) => /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(msg);

type Envio = { id: string } | { guardada: true } | { erro: string };
let caiu = 0;

// Internet que trava sem responder: o caixa não espera mais de 6 s, e as vendas seguintes nem tentam por 20 s.
// Se a primeira tentativa tiver chegado, a chave impede a venda repetida quando a guardada subir.
export async function enviarVenda(v: VendaPendente, offline: boolean): Promise<Envio> {
  if (!navigator.onLine || (!offline && Date.now() - caiu < 20_000)) return { guardada: true };
  const r = await Promise.race([mandar(v, offline), new Promise<Envio>((ok) => setTimeout(() => ok({ guardada: true }), offline ? 30_000 : 6_000))]);
  caiu = 'guardada' in r ? Date.now() : 0;
  return r;
}

async function mandar(v: VendaPendente, offline: boolean): Promise<Envio> {
  try {
    const { data, error } = await supabase.rpc('finalizar_venda_chave', {
      p_chave: v.chave,
      p_quando: v.quando,
      p_offline: offline,
      p_loja_id: v.lojaId,
      p_itens: v.itens,
      p_pagamentos: v.pagamentos,
      p_desconto: v.desconto,
      ...(v.clienteId ? { p_cliente_id: v.clienteId } : {}),
      ...(v.comprador ? { p_comprador: v.comprador } : {}),
    });
    if (error) return ehErroDeRede(error.message) ? { guardada: true } : { erro: error.message };
    return { id: data as string };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return ehErroDeRede(msg) ? { guardada: true } : { erro: msg };
  }
}

let enviando: Promise<number> | null = null;
// manda tudo o que está guardado; devolve quantas subiram
export function enviarFila(): Promise<number> {
  enviando ??= (async () => {
    let n = 0;
    const uid = (await supabase.auth.getSession()).data.session?.user.id;
    for (const v of ler().filter((x) => x.usuario === uid)) {
      const r = await enviarVenda(v, true);
      if ('guardada' in r) break; // sem internet de novo: para e tenta depois
      if ('id' in r) {
        descartarVenda(v.chave);
        n++;
      } else gravar(ler().map((x) => (x.chave === v.chave ? { ...x, erro: r.erro } : x)));
    }
    return n;
  })().finally(() => (enviando = null));
  return enviando;
}

let cache = { texto: '', fila: [] as VendaPendente[] };
function retrato() {
  const texto = localStorage.getItem(CHAVE) ?? '[]';
  if (texto !== cache.texto) cache = { texto, fila: ler() };
  return cache.fila;
}
const assinar = (f: () => void) => {
  window.addEventListener('erp-fila', f);
  window.addEventListener('storage', f);
  return () => {
    window.removeEventListener('erp-fila', f);
    window.removeEventListener('storage', f);
  };
};
export const useFila = () => useSyncExternalStore(assinar, retrato);

const assinarRede = (f: () => void) => {
  window.addEventListener('online', f);
  window.addEventListener('offline', f);
  return () => {
    window.removeEventListener('online', f);
    window.removeEventListener('offline', f);
  };
};
export const useOnline = () => useSyncExternalStore(assinarRede, () => navigator.onLine);
