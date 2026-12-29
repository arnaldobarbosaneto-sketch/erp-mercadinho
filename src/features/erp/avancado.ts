// Base das telas avançadas (financeiro, equipe, análises, mensagens): chamadas ao banco e contas puras.
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { dataBR, dinheiro, hoje, primeiroNome, quantidade } from './format';

// tabelas e funções das migrações 012–015 ainda não estão nos tipos gerados
export const livre = supabase as unknown as SupabaseClient;

export async function chamar<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await livre.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}
// para usar com rodar(): devolve o erro em vez de lançar
export async function fazer(fn: string, args: Record<string, unknown> = {}) {
  const { data, error } = await livre.rpc(fn, args);
  return { data: data as unknown, error: error?.message ?? null };
}
export async function tabela<T = Record<string, unknown>>(nome: string, montar: (q: ReturnType<ReturnType<SupabaseClient['from']>['select']>) => unknown = (q) => q, colunas = '*'): Promise<T[]> {
  const { data, error } = (await montar(livre.from(nome).select(colunas))) as { data: T[] | null; error: { message: string } | null };
  if (error) throw new Error(error.message);
  return data ?? [];
}
export async function gravar(nome: string, acao: 'insert' | 'update' | 'delete' | 'upsert', valores: Record<string, unknown> | Record<string, unknown>[] | null, filtro?: Record<string, unknown>) {
  let q;
  const t = livre.from(nome);
  if (acao === 'insert') q = t.insert(valores!);
  else if (acao === 'upsert') q = t.upsert(valores!);
  else if (acao === 'update') q = t.update(valores!).match(filtro ?? {});
  else q = t.delete().match(filtro ?? {});
  const { error } = await q;
  return { data: null, error: error?.message ?? null };
}

export const mesAtual = () => `${hoje().slice(0, 7)}-01`;
export const nomeMes = (mes: string) => new Date(`${mes.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
export function mudarMes(mes: string, n: number) {
  const d = new Date(`${mes.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}
export const horas = (min: number | null | undefined) => {
  if (min == null) return '—';
  const m = Math.abs(Math.round(min));
  return `${min < 0 ? '−' : ''}${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
};

// ===== análises: cada coluna diz como mostrar o valor =====
export type Coluna = [chave: string, rotulo: string, formato: string];
export type Analise = { colunas: Coluna[]; linhas: Record<string, unknown>[]; resumo: string | null };
export function celula(v: unknown, formato: string, linha?: Record<string, unknown>): string {
  if (formato === 'auto') return celula(v, String(linha?._f ?? 'texto'));
  if (v == null || v === '') return '—';
  const n = Number(v);
  switch (formato) {
    case 'dinheiro':
      return dinheiro(n);
    case 'qtd':
      return quantidade(n);
    case 'int':
      return String(Math.round(n));
    case 'pct':
      return `${String(n).replace('.', ',')}%`;
    case 'data':
      return dataBR(String(v).slice(0, 10));
    default:
      return String(v);
  }
}

// ===== mensagens =====
export const modelosPadrao: Record<string, string> = {
  aniversario: 'Feliz aniversário, {nome}! 🎉 Todo mundo aqui do {loja} deseja um dia muito especial. Passe aqui para comemorar com a gente!',
  cobranca: 'Olá, {nome}! Aqui é do {loja}. Seu fiado está em {valor}. Quando puder acertar, é só passar aqui ou mandar um Pix. Obrigado!',
  sumido: 'Oi, {nome}! Sentimos sua falta aqui no {loja}. Tem novidade e oferta boa esperando por você. Vem nos visitar!',
  chegou: 'Oi, {nome}! O {produto} que você pediu chegou no {loja}, por {preco}. Separamos para você?',
  equipe: 'Bom dia, {nome}! Tarefas de hoje: {tarefas}.',
  promocao: 'Oi, {nome}! Ofertas da semana no {loja}: {ofertas}',
  agradecimento: 'Obrigado pela compra, {nome}! Volte sempre ao {loja}.',
  recibo: 'Recebemos {valor} do seu fiado, {nome}. Obrigado! — {loja}',
  livre: 'Olá, {nome}!',
};
export const nomesTipo: Record<string, string> = {
  aniversario: 'Aniversário',
  cobranca: 'Cobrança',
  sumido: 'Cliente sumido',
  chegou: 'Produto chegou',
  equipe: 'Tarefas da equipe',
  promocao: 'Promoção',
  agradecimento: 'Agradecimento',
  recibo: 'Recibo de pagamento',
  livre: 'Mensagem livre',
};
export function preencher(texto: string, dados: Record<string, unknown>) {
  return texto.replace(/\{(\w+)\}/g, (todo, k: string) => {
    const v = dados[k];
    if (v == null || v === '') return todo === '{nome}' ? '' : todo;
    if (k === 'nome') return primeiroNome(String(v));
    if (k === 'valor' || k === 'preco') return dinheiro(Number(v));
    return String(v);
  });
}

// contatos para importar no celular (vCard 3.0)
export function vcard(contatos: { nome: string; telefone: string | null }[]) {
  const limpar = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, ' ');
  return contatos
    .filter((c) => c.telefone && c.telefone.replace(/\D/g, '').length >= 8)
    .map((c) => {
      let n = c.telefone!.replace(/\D/g, '');
      if (n.length === 10 || n.length === 11) n = `55${n}`;
      return ['BEGIN:VCARD', 'VERSION:3.0', `FN:${limpar(c.nome)}`, `N:${limpar(c.nome)};;;;`, `TEL;TYPE=CELL:+${n}`, 'END:VCARD'].join('\r\n');
    })
    .join('\r\n');
}

// "e se": efeito no lucro do mês de vender mais e de mudar o custo
export function cenario(base: { receita: number; cmv: number; despesas: number }, vendasPct: number, custoPct: number) {
  const receita = base.receita * (1 + vendasPct / 100);
  const cmv = base.cmv * (1 + vendasPct / 100) * (1 + custoPct / 100);
  const lucro = receita - cmv - base.despesas;
  return { receita, cmv, lucro, diferenca: lucro - (base.receita - base.cmv - base.despesas) };
}

// valor de uma conta vencida com multa (uma vez) e juros por dia (pró-rata do mês)
export function comAtraso(valor: number, dias: number, multaPct: number, jurosMes: number) {
  if (dias <= 0) return valor;
  const c = (v: number) => Math.round(v * 100) / 100;
  return c(valor + c((valor * multaPct) / 100) + c(((valor * jurosMes) / 100 / 30) * dias));
}

// chave pública VAPID (base64url) no formato que o navegador quer
export function chaveBytes(b64url: string) {
  const b = atob(b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
