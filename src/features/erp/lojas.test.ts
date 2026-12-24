import { expect, test, vi } from 'vitest';
const banco: { id: string; nome: string }[] = [];
vi.mock('@/lib/supabase', () => ({ supabase: {
  auth: { getSession: async () => ({ data: { session: { user: { id: 'dono', user_metadata: {} } } } }) },
  from: () => ({
    select: () => ({ order: async () => ({ data: [...banco], error: null }) }),
    insert: (l: { id: string; nome: string }) => ({ select: async () => {
      if (banco.some((b) => b.id === l.id)) return { data: null, error: { message: 'duplicate key', code: '23505' } };
      banco.push(l); return { data: [l], error: null }; } }),
  }) } }));
test('duas abas abertas juntas criam uma loja só', async () => {
  const { getLojas } = await import('./api');
  const [a, b] = await Promise.all([getLojas(), getLojas()]);
  expect(banco).toHaveLength(1);
  expect(a).toEqual(b);
});
