import { createContext, useContext, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { erro } from './shared';
import { ehSegmento, type Segmento } from './segmentos';

// Aparência da conta: vale em todos os aparelhos (fica nos dados do login, sem tabela nova).
export type Bloco = { to: string; cor: string };
export type Aparencia = {
  cor: string;
  logo: string | null;
  cantos: 'retos' | 'suaves' | 'redondos';
  barra: string[];
  inicio: Bloco[];
  segmento: Segmento | null; // ramo escolhido no cadastro
  ocultas: string[]; // telas tiradas do menu (continuam abrindo pelo endereço)
  passosOk: boolean; // primeiros passos dispensados
};

export const temas = [
  ['Azul Ecila', '#0858B8'], // azul do logo
  ['Vinho', '#7A1F3D'],
  ['Azul', '#1D4ED8'],
  ['Verde', '#15803D'],
  ['Petróleo', '#0F766E'],
  ['Laranja', '#C2410C'],
  ['Vermelho', '#B91C1C'],
  ['Roxo', '#6D28D9'],
  ['Grafite', '#334155'],
] as const;
// cores dos blocos da tela inicial ('marca' = cor principal)
export const coresBloco = ['marca', '#1D4ED8', '#15803D', '#0F766E', '#C2410C', '#B91C1C', '#6D28D9', '#334155', '#A16207', '#BE185D'];

export const padrao: Aparencia = {
  cor: '#0858B8',
  logo: null,
  cantos: 'suaves',
  barra: ['/painel', '/vender', '/produtos', '/caixa'],
  inicio: [
    { to: '/vender', cor: 'marca' },
    { to: '/painel', cor: '#1D4ED8' },
    { to: '/caixa', cor: '#15803D' },
    { to: '/produtos', cor: '#C2410C' },
    { to: '/fiado', cor: '#6D28D9' },
    { to: '/vendas', cor: '#0F766E' },
    { to: '/compras', cor: '#A16207' },
    { to: '/promocoes', cor: '#BE185D' },
  ],
  segmento: null,
  ocultas: [],
  passosOk: false,
};

const hex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

// o que vem do login é editável pelo usuário: confere tudo antes de usar
export function lerAparencia(dados: unknown, rotas: readonly string[]): Aparencia {
  const d = (dados && typeof dados === 'object' ? dados : {}) as Partial<Record<keyof Aparencia, unknown>>;
  const barra = Array.isArray(d.barra) ? d.barra.filter((t): t is string => typeof t === 'string' && rotas.includes(t)).slice(0, 4) : [];
  const inicio = Array.isArray(d.inicio)
    ? (d.inicio as Bloco[]).filter((b) => b && rotas.includes(b.to) && (b.cor === 'marca' || hex(b.cor))).slice(0, 24)
    : null;
  return {
    cor: hex(d.cor) ? d.cor : padrao.cor,
    logo: typeof d.logo === 'string' && d.logo.startsWith('https://') ? d.logo : null,
    cantos: d.cantos === 'retos' || d.cantos === 'redondos' ? d.cantos : 'suaves',
    barra: barra.length === 4 ? barra : padrao.barra,
    inicio: inicio ?? padrao.inicio,
    segmento: ehSegmento(d.segmento) ? d.segmento : null,
    // nunca esconde o que dá acesso ao resto
    ocultas: Array.isArray(d.ocultas) ? d.ocultas.filter((t): t is string => typeof t === 'string' && rotas.includes(t) && !['/inicio', '/ajustes', '/vender'].includes(t)) : [],
    passosOk: d.passosOk === true,
  };
}

// #rrggbb → OKLCH (L 0–1, C, h em graus)
export function oklch(cor: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(cor.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360];
}

// Variáveis do tema a partir da cor escolhida. Cor clara demais escurece no modo claro
// (e vice-versa no escuro) para o texto continuar legível.
export function variaveis(a: Pick<Aparencia, 'cor' | 'cantos'>) {
  const [L, C, h] = oklch(a.cor);
  const f = (n: number) => n.toFixed(3);
  return {
    '--marca': `oklch(${f(Math.min(L, 0.55))} ${f(C)} ${f(h)})`,
    '--marca-escuro': `oklch(${f(Math.max(L, 0.74))} ${f(Math.min(C, 0.16))} ${f(h)})`,
    '--marca-escuro-fg': `oklch(0.2 0.02 ${f(h)})`,
    '--matiz': f(h),
    '--radius': a.cantos === 'retos' ? '0.125rem' : a.cantos === 'redondos' ? '1rem' : '0.5rem',
  };
}

export function aplicarAparencia(a: Pick<Aparencia, 'cor' | 'cantos'>) {
  for (const [k, v] of Object.entries(variaveis(a))) document.documentElement.style.setProperty(k, v);
  try {
    localStorage.setItem('erp:aparencia', JSON.stringify({ cor: a.cor, cantos: a.cantos }));
  } catch {
    // sem cache, só pisca a cor padrão ao abrir
  }
}
// ao abrir, antes do login: usa a última aparência deste aparelho
export function aplicarAparenciaGuardada() {
  try {
    const a = JSON.parse(localStorage.getItem('erp:aparencia') ?? 'null');
    if (a && hex(a.cor)) aplicarAparencia({ cor: a.cor, cantos: a.cantos });
  } catch {
    // cache estragado: fica a padrão
  }
}

type Ctx = { aparencia: Aparencia; salvar: (mudanca: Partial<Aparencia>) => Promise<void> };
const Contexto = createContext<Ctx | null>(null);
export const useAparencia = () => {
  const c = useContext(Contexto);
  if (!c) throw new Error('useAparencia fora do AparenciaProvider');
  return c;
};

export function AparenciaProvider({ user, rotas, doDono, children }: { user: User; rotas: readonly string[]; doDono?: unknown; children: React.ReactNode }) {
  const [aparencia, setAparencia] = useState(() => {
    const a = lerAparencia(doDono ?? user.user_metadata?.aparencia, rotas);
    aplicarAparencia(a);
    return a;
  });
  // o login guardado neste aparelho pode ser de antes de mudar a aparência em outro: busca a atual
  useEffect(() => {
    if (doDono !== undefined) return; // funcionário: aparência vem do dono
    void supabase.auth.getUser().then(({ data }) => {
      if (!data.user) return;
      const atual = lerAparencia(data.user.user_metadata?.aparencia, rotas);
      setAparencia((a) => {
        if (JSON.stringify(a) === JSON.stringify(atual)) return a;
        aplicarAparencia(atual);
        return atual;
      });
    });
  }, [rotas, doDono]);

  async function salvar(mudanca: Partial<Aparencia>) {
    const antes = aparencia;
    const nova = { ...aparencia, ...mudanca };
    setAparencia(nova);
    aplicarAparencia(nova);
    const { error } = await supabase.auth.updateUser({ data: { aparencia: nova } });
    if (error) {
      setAparencia(antes);
      aplicarAparencia(antes);
      erro(error);
    }
  }
  return <Contexto.Provider value={{ aparencia, salvar }}>{children}</Contexto.Provider>;
}

// cor do tema para o que não lê CSS (gráficos, canvas). marca = sempre a versão escura, boa para texto branco.
export function corDoTema(variavel: '--primary' | '--marca' = '--primary') {
  return getComputedStyle(document.documentElement).getPropertyValue(variavel).trim() || padrao.cor;
}
