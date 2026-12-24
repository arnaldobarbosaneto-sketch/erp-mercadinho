import { describe, expect, it } from 'vitest';
import { rotaDaTecla } from './atalhos';

const t = (key: string, mod: Partial<KeyboardEvent> = {}) => ({ key, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...mod });

describe('rotaDaTecla', () => {
  it('leva para a tela da tecla, se a pessoa pode abri-la', () => {
    expect(rotaDaTecla(t('F2'), ['/vender', '/produtos'])).toBe('/vender');
    expect(rotaDaTecla(t('F3'), ['/vender'])).toBeNull(); // caixa sem acesso a Produtos
  });
  it('deixa em paz teclas comuns e combinações do navegador', () => {
    expect(rotaDaTecla(t('a'), ['/vender'])).toBeNull();
    expect(rotaDaTecla(t('F5'), ['/vender'])).toBeNull();
    expect(rotaDaTecla(t('F2', { ctrlKey: true }), ['/vender'])).toBeNull();
  });
});
