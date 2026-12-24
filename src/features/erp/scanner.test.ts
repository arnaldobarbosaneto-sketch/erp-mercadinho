import { describe, expect, it } from 'vitest';
import { leituraNova } from './scanner';

describe('leituraNova (câmera contínua)', () => {
  it('não conta duas vezes o mesmo produto parado na frente da câmera', () => {
    expect(leituraNova('789', 1000, null)).toBe(true);
    expect(leituraNova('789', 2000, { codigo: '789', quando: 1000 })).toBe(false);
    expect(leituraNova('789', 2600, { codigo: '789', quando: 1000 })).toBe(true); // passou de novo: outra unidade
    expect(leituraNova('123', 1100, { codigo: '789', quando: 1000 })).toBe(true);
  });
});
