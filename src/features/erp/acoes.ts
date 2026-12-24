import { toast } from 'sonner';
import { erro } from './shared';
import { avisarErro } from './erros';
import { numero } from './format';

// As server functions de escrita devolvem { data, error } em vez de lançar erro.
export async function rodar<T>(
  fn: () => Promise<{ data: T; error: string | null }>,
): Promise<{ ok: true; data: T } | { ok: false }> {
  try {
    const r = await fn();
    if (r.error) {
      toast.error(r.error);
      return { ok: false };
    }
    return { ok: true, data: r.data };
  } catch (e) {
    avisarErro(e);
    erro(e);
    return { ok: false };
  }
}

// Lê um valor digitado ("12,50", "0,350"); avisa e devolve null se não for número.
export function lerValor(texto: string, rotulo = 'Valor'): number | null {
  const n = numero(texto);
  if (!Number.isFinite(n)) {
    toast.error(`${rotulo} inválido`);
    return null;
  }
  return n;
}
