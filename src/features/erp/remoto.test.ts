import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
import { sessaoRemota, textoRemoto } from './remoto';

const agora = Date.parse('2026-12-31T10:10:00Z');
const msg = (texto: string, em = '2026-12-31T10:00:00Z', suporte = false) => ({ texto, suporte, em });
const [A, B] = ['0b0e7a52-0000-4000-8000-000000000001', '0b0e7a52-0000-4000-8000-000000000002'];

describe('sessão de acesso remoto', () => {
  it('vale a última aberta pelo cliente', () => {
    expect(sessaoRemota([msg(textoRemoto(A)), msg(textoRemoto(B)), msg('pronto?')], agora)).toBe(B);
  });
  it('não vale depois de 30 minutos, nem do suporte, nem com texto estranho', () => {
    expect(sessaoRemota([msg(textoRemoto(A), '2026-12-31T09:39:00Z')], agora)).toBeNull();
    expect(sessaoRemota([msg(textoRemoto(A), undefined, true)], agora)).toBeNull();
    expect(sessaoRemota([msg(`${textoRemoto(A)}/../x`)], agora)).toBeNull();
    expect(sessaoRemota([msg('oi')], agora)).toBeNull();
  });
});
