import { expect, test, vi } from 'vitest';
vi.mock('./desktop', () => ({ papelDaTermica: () => null }));
vi.mock('./aparencia', () => ({ useAparencia: () => ({ aparencia: { logo: null } }) }));
import { cnpjBR, enderecoDaLoja, pontilhar } from './documentos';

test('logo da térmica: só preto e branco, mantendo a proporção do cinza', () => {
  const px = pontilhar(new Float32Array(64 * 64).fill(64), 64);
  expect(px.every((v) => v === 0 || v === 255)).toBe(true);
  expect(px.reduce((s, v) => s + v, 0) / px.length).toBeCloseTo(64, -1);
});

test('cabeçalho pula o que a loja não preencheu', () => {
  const vazia = { nome: 'X', cnpj: null, logradouro: null, numero_endereco: null, bairro: null, municipio: null, uf: 'RN', whatsapp: null };
  expect(enderecoDaLoja(vazia)).toBe('');
  expect(enderecoDaLoja({ ...vazia, logradouro: 'Rua A', municipio: 'Natal' })).toBe('Rua A - Natal/RN');
  expect(cnpjBR('10220359000128')).toBe('10.220.359/0001-28');
});
