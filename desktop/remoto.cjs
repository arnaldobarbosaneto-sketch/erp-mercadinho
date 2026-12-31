// Acesso remoto do suporte: o painel vê a tela e manda mouse e teclado para este computador inteiro.
// O "sim" é dado numa janela do próprio Windows, fora da página: nem um site invadido consegue liberar sozinho.
const path = require('node:path');

const [MOVER, ESQ_DESCE, ESQ_SOBE, DIR_DESCE, DIR_SOBE, RODA, ABSOLUTO] = [0x1, 0x2, 0x4, 0x8, 0x10, 0x800, 0x8000];
const [ESTENDIDA, SOBE, UNICODE] = [0x1, 0x2, 0x4];
const VK = { Backspace: 8, Tab: 9, Enter: 13, Escape: 27, ' ': 32, PageUp: 33, PageDown: 34, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Insert: 45, Delete: 46 };
const ESTENDIDAS = new Set([33, 34, 35, 36, 37, 38, 39, 40, 45, 46]);
const TAMANHO = 40; // INPUT do Windows de 64 bits

const entre = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
function mouse(c, flags, dado = 0) {
  const b = Buffer.alloc(TAMANHO);
  b.writeInt32LE(Math.round(entre(c.x) * 65535), 8);
  b.writeInt32LE(Math.round(entre(c.y) * 65535), 12);
  b.writeInt32LE(dado, 16);
  b.writeUInt32LE(flags | MOVER | ABSOLUTO, 20);
  return b;
}
function tecla(vk, scan, flags) {
  const b = Buffer.alloc(TAMANHO);
  b.writeUInt32LE(1, 0);
  b.writeUInt16LE(vk, 8);
  b.writeUInt16LE(scan, 10);
  b.writeUInt32LE(flags, 12);
  return b;
}

/** Os registros INPUT para o SendInput; vazio se o comando não for conhecido. */
function entradas(c) {
  if (!c || typeof c !== 'object') return [];
  if (c.t === 'mover') return [mouse(c, 0)];
  if (c.t === 'aperta') return [mouse(c, c.b === 'right' ? DIR_DESCE : ESQ_DESCE)];
  if (c.t === 'solta') return [mouse(c, c.b === 'right' ? DIR_SOBE : ESQ_SOBE)];
  if (c.t === 'roda' && Number.isFinite(c.dy)) return [mouse(c, RODA, -Math.round(Math.min(600, Math.max(-600, c.dy))))];
  if (c.t !== 'tecla' || typeof c.k !== 'string') return [];
  const letra = [...c.k].length === 1 && c.k !== ' ';
  const f = /^F([1-9]|1[0-2])$/.exec(c.k);
  // letra solta (ou com AltGr, que chega como ctrl+alt) vai como texto: não depende do teclado do cliente
  if (letra && !!c.ctrl === !!c.alt) return [...Array(c.k.length).keys()].flatMap((i) => [tecla(0, c.k.charCodeAt(i), UNICODE), tecla(0, c.k.charCodeAt(i), UNICODE | SOBE)]);
  const vk = letra ? (/^[a-z0-9]$/i.test(c.k) ? c.k.toUpperCase().charCodeAt(0) : 0) : f ? 111 + Number(f[1]) : VK[c.k];
  if (!vk) return [];
  const mods = [c.ctrl && 17, c.alt && 18, c.shift && 16].filter(Boolean);
  const est = ESTENDIDAS.has(vk) ? ESTENDIDA : 0;
  return [...mods.map((m) => tecla(m, 0, 0)), tecla(vk, 0, est), tecla(vk, 0, est | SOBE), ...mods.reverse().map((m) => tecla(m, 0, SOBE))];
}

let enviar = null;
function noWindows(lista) {
  if (process.platform !== 'win32' || !lista.length) return 0;
  enviar ??= require('koffi').load('user32.dll').func('uint32_t __stdcall SendInput(uint32_t n, void *p, int tamanho)');
  return enviar(lista.length, Buffer.concat(lista), TAMANHO);
}

function registrar({ ipcMain, session, desktopCapturer, conferir, BrowserWindow, dialog, screen }) {
  let modo = null; // 'controlar' | 'ver': vale para uma sessão só
  let barra = null;
  let prazo = null;
  function encerrar(avisar) {
    if (avisar && modo) avisar.send('remoto-encerrado');
    modo = null;
    clearTimeout(prazo);
    const b = barra;
    barra = null;
    if (b && !b.isDestroyed()) b.destroy();
  }
  function mostrarBarra(dono) {
    const { workArea } = screen.getPrimaryDisplay();
    barra = new BrowserWindow({ width: 430, height: 48, x: Math.round(workArea.x + (workArea.width - 430) / 2), y: workArea.y, frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true, focusable: true, show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
    barra.setAlwaysOnTop(true, 'screen-saver');
    barra.once('ready-to-show', () => barra?.showInactive());
    barra.webContents.on('will-navigate', (e) => {
      e.preventDefault(); // o único link da barra é o "Encerrar"
      encerrar(dono);
    });
    barra.on('closed', () => barra && encerrar(dono));
    void barra.loadFile(path.join(__dirname, 'barra.html'));
  }
  ipcMain.handle('remoto-preparar', async (e, pedido) => {
    conferir(e);
    encerrar();
    if (pedido !== 'controlar' && pedido !== 'ver') return false;
    const { response } = await dialog.showMessageBox(BrowserWindow.fromWebContents(e.sender), {
      type: 'warning',
      title: 'Suporte da Ecila',
      message: pedido === 'controlar' ? 'Deixar o suporte ver e controlar este computador?' : 'Deixar o suporte ver a tela deste computador?',
      detail: 'Só permita se você pediu ajuda e está falando com o suporte agora. Feche antes o banco e o que for particular. Para parar, toque em Encerrar na barra que fica no alto da tela.',
      buttons: ['Não', 'Permitir'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (response !== 1) return false;
    modo = pedido;
    prazo = setTimeout(() => encerrar(e.sender), 60 * 60_000);
    e.sender.once('did-start-navigation', (_ev, _url, mesma) => mesma || encerrar());
    mostrarBarra(e.sender);
    return true;
  });
  ipcMain.handle('remoto-comando', (e, c) => {
    conferir(e);
    if (modo === 'controlar') noWindows(entradas(c));
  });
  ipcMain.handle('remoto-fim', (e) => {
    conferir(e);
    encerrar();
  });
  session.defaultSession.setDisplayMediaRequestHandler(async (pedido, ok) => {
    try {
      conferir({ senderFrame: pedido.frame });
      if (!modo) throw new Error('o cliente não permitiu');
      const telas = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
      // a principal: é nela que a posição do mouse é medida
      ok({ video: telas.find((t) => t.display_id === String(screen.getPrimaryDisplay().id)) ?? telas[0] });
    } catch {
      try {
        ok(null); // recusa; o Electron ainda reclama com um erro, sem efeito
      } catch {}
    }
  });
}
module.exports = { entradas, noWindows, registrar };
