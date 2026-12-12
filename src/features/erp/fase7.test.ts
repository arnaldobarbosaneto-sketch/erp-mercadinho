import { describe, expect, it } from 'vitest';
import { BinaryBitmap, EAN13Reader, HybridBinarizer, RGBLuminanceSource } from '@zxing/library';
import { barrasEan13, eanValido } from './ean';

// desenha as barras numa imagem e lê com o mesmo leitor que o PDV usa
function ler(bits: string) {
  const escala = 3;
  const largura = (bits.length + 20) * escala;
  const altura = 30;
  const px = new Uint8ClampedArray(largura * altura).fill(255);
  for (let y = 0; y < altura; y++)
    [...bits].forEach((b, i) => {
      if (b === '1') for (let k = 0; k < escala; k++) px[y * largura + (i + 10) * escala + k] = 0;
    });
  const img = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(px, largura, altura)));
  return new EAN13Reader().decode(img).getText();
}

describe('EAN-13', () => {
  it('valida o dígito', () => {
    expect(eanValido('7891000100103')).toBe(true);
    expect(eanValido('7891000100104')).toBe(false);
    expect(eanValido('1234')).toBe(false);
  });
  it.each(['7891000100103', '7896006711117', '5901234123457', '0012345678905'])('o leitor lê de volta %s', (c) => {
    const b = barrasEan13(c);
    expect(b).toHaveLength(95);
    expect(ler(b)).toBe(c);
  });
});

import { novoPreco, precoSugerido } from './precos';
describe('preços', () => {
  const arroz = { preco_venda: 6, preco_custo: 4 };
  it('igual ao banco', () => {
    expect(novoPreco(arroz, 'percentual', 10, false)).toBe(6.6);
    expect(novoPreco({ ...arroz, preco_venda: 6.6 }, 'percentual', 10, true)).toBe(6.99);
    expect(novoPreco(arroz, 'margem', 65, true)).toBe(6.49);
    expect(novoPreco(arroz, 'margem', 0, true)).toBe(4);
    expect(novoPreco({ preco_venda: 3, preco_custo: 0 }, 'margem', 30, false)).toBeNull();
  });
  it('calculadora', () => {
    expect(precoSugerido(10, 4, 2, 20)).toBe(13.52); // 10 / 0,74
    expect(precoSugerido(10, 50, 30, 20)).toBeNull();
  });
});

import { lerPesoSerial } from './balanca-serial';
describe('balança serial', () => {
  it('formatos comuns', () => {
    expect(lerPesoSerial('\x0200350\x03')).toBe(0.35);
    expect(lerPesoSerial('  1.250kg\r\n')).toBe(1.25);
    expect(lerPesoSerial('\x02012345\x03')).toBe(12.345);
    expect(lerPesoSerial('PESO: 0,875')).toBe(0.875);
  });
  it('recusa instável e vazio', () => {
    expect(lerPesoSerial('\x02IIIII\x03')).toBeNull();
    expect(lerPesoSerial('\x02SSSSS\x03')).toBeNull();
    expect(lerPesoSerial('')).toBeNull();
  });
});
