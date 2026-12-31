import { expect, test } from 'vitest';
import { ehCep, ehCnpj, foneBR, lerEmpresa } from './consulta-cnpj';

test('reconhece CNPJ (com ou sem letras) e CEP completos', () => {
  expect(ehCnpj('37.335.118/0001-80')).toBe(true);
  expect(ehCnpj('12.ABC.345/01DE-35')).toBe(true);
  expect(ehCnpj('123.456.789-09')).toBe(false);
  expect(ehCep('59012-300')).toBe(true);
  expect(ehCep('5901')).toBe(false);
});

test('lê a resposta da consulta, também quando faltam dados', () => {
  const e = lerEmpresa({
    tradeName: null,
    status: { code: 'CLOSED', label: 'Baixada' },
    company: { legalName: 'EMPRESA LTDA' },
    address: { street: 'Rua A', number: '10', district: 'Centro', city: 'Natal', municipality: '2408102', state: 'RN', postalCode: '59012300' },
    phones: [{ number: '+558433330000' }],
  });
  expect(e).toMatchObject({ razao: 'EMPRESA LTDA', fantasia: '', fone: '(84) 3333-0000', cod_municipio: '2408102', cep: '59012300', situacao: 'Baixada' });
  expect(lerEmpresa({})).toMatchObject({ razao: '', fone: '', cep: '', situacao: null });
  expect(foneBR('+5584999990000')).toBe('(84) 99999-0000');
});
