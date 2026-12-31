import { expect, it } from 'vitest';
import { aplicar, diferenca, juntar, partes } from './pagina-remota';

it('a diferença refaz a página, qualquer que seja a mudança', () => {
  for (const [a, b] of [['', '<p>a</p>'], ['<p>a</p>', '<p>ab</p>'], ['aaa', 'aa'], ['aa', 'aaaa'], ['x', ''], ['igual', 'igual'], ['😀', '😁']]) expect(aplicar(a, diferenca(a, b))).toBe(b);
});
it('mensagem grande chega inteira, sem quebrar emoji no corte', () => {
  const m = 'x' + '😀ç'.repeat(20_000);
  const p = partes({ m });
  expect(p.length).toBeGreaterThan(1);
  expect(p.join('')).not.toMatch(/[\ud800-\udfff]/);
  let r = '';
  const le = juntar<{ m: string }>((d) => (r = d.m));
  p.forEach(le);
  expect(r).toBe(m);
});
