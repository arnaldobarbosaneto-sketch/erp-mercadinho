import { createClient, type Session } from '@supabase/supabase-js';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '@/config';
import type { Database } from './database.types';

const CHAVE = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`; // a mesma que o Supabase já usa

/** O login guardado no aparelho. Vence a cada hora e só renova com internet; vencido ainda vale para vender sem ela. */
export function sessaoGuardada(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE) ?? 'null') as Session | null;
    return s?.user?.id && s.refresh_token ? s : null;
  } catch {
    return null;
  }
}

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { storageKey: CHAVE },
  global: {
    fetch: (url, o) => {
      // login vencido e ainda não renovado: o pedido iria como visitante e voltaria vazio ou negado. Conta como sem internet.
      const visitante = !new Headers(o?.headers).get('authorization')?.startsWith('Bearer ey');
      if (visitante && String(url).includes('/rest/v1/') && sessaoGuardada()) return Promise.reject(new TypeError('Failed to fetch'));
      return fetch(url, o);
    },
  },
});
