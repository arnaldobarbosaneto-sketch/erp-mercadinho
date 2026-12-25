const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { URL_GITHUB, doSistema, ler, guardar } = require('./enderecos.cjs');

test('só os dois endereços do sistema são aceitos', () => {
  for (const u of ['https://ecilasistemas.com.br/', 'https://ecilasistemas.com.br/#/vender', `${URL_GITHUB}#/notas`]) assert.equal(doSistema(u), true, u);
  for (const u of ['http://ecilasistemas.com.br/', 'https://ecilasistemas.com.br.golpe.com/', 'https://ecilasistemas.com.br@golpe.com/', 'https://x.ecilasistemas.com.br/', 'https://ecilasistemas.com.br:8443/', 'https://arnaldobarbosaneto-sketch.github.io/outro/', 'file:///C:/x.html', ''])
    assert.equal(doSistema(u), false, u);
});

test('lembra o último endereço que abriu e ignora arquivo estragado', () => {
  const arq = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'end-')), 'endereco.json');
  assert.equal(ler(arq), URL_GITHUB);
  guardar(arq, 'https://golpe.com/');
  assert.equal(ler(arq), URL_GITHUB);
  guardar(arq, 'https://ecilasistemas.com.br/#/vender');
  assert.equal(ler(arq), 'https://ecilasistemas.com.br/');
  guardar(arq, URL_GITHUB);
  assert.equal(ler(arq), URL_GITHUB);
  fs.writeFileSync(arq, '{"endereco":"https://golpe.com/"}');
  assert.equal(ler(arq), URL_GITHUB);
});
