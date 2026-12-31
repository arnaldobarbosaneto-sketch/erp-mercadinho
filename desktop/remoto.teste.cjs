const test = require('node:test');
const assert = require('node:assert');
const { entradas, noWindows } = require('./remoto.cjs');
const vk = (b) => [b.readUInt16LE(8), b.readUInt32LE(12) & 2 ? 'sobe' : 'desce'];

test('mouse: posição medida na tela inteira e nunca fora dela', () => {
  const [b] = entradas({ t: 'aperta', x: 0.5, y: 9, b: 'left' });
  assert.deepEqual([b.length, b.readUInt32LE(0), b.readInt32LE(8), b.readInt32LE(12), b.readUInt32LE(20)], [40, 0, 32768, 65535, 0x8003]);
  assert.equal(entradas({ t: 'roda', x: 0, y: 0, dy: 100 })[0].readInt32LE(16), -100);
});
test('letra vai como texto, atalho vai como tecla e solta tudo no fim', () => {
  const [d, s] = entradas({ t: 'tecla', k: 'ç' });
  assert.deepEqual([d.readUInt16LE(10), d.readUInt32LE(12), s.readUInt32LE(12)], ['ç'.charCodeAt(0), 4, 6]);
  assert.deepEqual(entradas({ t: 'tecla', k: 'v', ctrl: true }).map(vk), [[17, 'desce'], [86, 'desce'], [86, 'sobe'], [17, 'sobe']]);
  assert.deepEqual(entradas({ t: 'tecla', k: 'F2' }).map(vk), [[113, 'desce'], [113, 'sobe']]);
});
test('comando desconhecido não faz nada', () => {
  for (const c of [null, 'x', { t: 'executar' }, { t: 'tecla', k: 'LaunchMail' }, { t: 'roda', dy: 'a' }]) assert.deepEqual(entradas(c), []);
});
test('no Windows o mouse anda de verdade', { skip: process.platform !== 'win32' }, () => {
  const u = require('koffi').load('user32.dll');
  const onde = u.func('bool __stdcall GetCursorPos(void *p)');
  const pos = () => {
    const p = Buffer.alloc(8);
    assert.ok(onde(p));
    return [p.readInt32LE(0), p.readInt32LE(4)];
  };
  assert.equal(noWindows(entradas({ t: 'mover', x: 0, y: 0 })), 1);
  assert.deepEqual(pos(), [0, 0]);
  assert.equal(noWindows(entradas({ t: 'mover', x: 0.5, y: 0.5 })), 1);
  assert.ok(pos()[0] > 100, String(pos()));
  assert.equal(noWindows(entradas({ t: 'tecla', k: 'a' })), 2);
});
