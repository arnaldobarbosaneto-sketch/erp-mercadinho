import { describe, expect, it } from 'vitest';
import { valeAvisar } from './erros';

describe('valeAvisar', () => {
  it('avisa defeito e ignora falta de internet', () => {
    expect(valeAvisar("Cannot read properties of undefined (reading 'nome')")).toBe(true);
    for (const m of ['', 'TypeError: Failed to fetch', 'NetworkError when attempting to fetch resource.', 'ResizeObserver loop completed', 'JWT expired']) expect(valeAvisar(m), m).toBe(false);
  });
});
