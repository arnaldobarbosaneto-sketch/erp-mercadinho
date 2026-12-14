// ERP Mercadinho para Windows: uma janela que abre o sistema publicado (as atualizações do sistema
// chegam sozinhas) e libera o que o navegador não deixa: impressão direta na térmica,
// balança no cabo serial sem perguntar, câmera, abrir ao ligar o computador e nota fiscal (NFC-e).
const { app, BrowserWindow, ipcMain, session, shell } = require('electron');
const path = require('node:path');
const { autoUpdater } = require('electron-updater');
const fiscal = require('./nfce/ipc.cjs');

const URL_APP = 'https://arnaldobarbosaneto-sketch.github.io/erp-mercadinho/';
const ORIGEM = new URL(URL_APP).origin;
const OFFLINE = path.join(__dirname, 'offline.html');

// só o próprio sistema pode usar as funções do computador
const doSistema = (url) => {
  try {
    const u = new URL(url);
    return u.origin === ORIGEM && u.pathname.startsWith('/erp-mercadinho/');
  } catch {
    return false;
  }
};
// links de WhatsApp, GitHub etc. abrem no navegador do computador
const abrirFora = (url) => {
  if (/^(https?:|mailto:|whatsapp:)/.test(url)) void shell.openExternal(url);
};

let janela = null;

function criarJanela() {
  janela = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 360,
    show: false,
    title: 'ERP Mercadinho',
    icon: path.join(__dirname, 'icone.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  janela.removeMenu();
  janela.once('ready-to-show', () => {
    janela.maximize();
    janela.show();
  });
  janela.webContents.setWindowOpenHandler(({ url }) => {
    abrirFora(url);
    return { action: 'deny' };
  });
  janela.webContents.on('will-navigate', (e, url) => {
    if (doSistema(url) || url.startsWith('file:')) return;
    e.preventDefault();
    abrirFora(url);
  });
  // sem internet: mostra um aviso e tenta de novo sozinho
  janela.webContents.on('did-fail-load', (_e, codigo, _desc, url, principal) => {
    if (principal && codigo !== -3 && doSistema(url)) void janela.loadFile(OFFLINE);
  });
  void janela.loadURL(URL_APP);
}

function permissoes() {
  const ses = session.defaultSession;
  const permitidas = new Set(['media', 'serial', 'clipboard-sanitized-write', 'fullscreen', 'notifications']);
  ses.setPermissionRequestHandler((wc, permissao, ok) => ok(permitidas.has(permissao) && doSistema(wc.getURL())));
  ses.setPermissionCheckHandler((wc, permissao) => permitidas.has(permissao) && !!wc && doSistema(wc.getURL()));
  ses.setDevicePermissionHandler((d) => d.deviceType === 'serial' && d.origin === ORIGEM);
  // balança: usa a primeira porta serial (o Electron não mostra a janelinha de escolha do Chrome)
  ses.on('select-serial-port', (e, portas, _wc, escolher) => {
    e.preventDefault();
    escolher(portas[0]?.portId ?? '');
  });
}

function funcoes() {
  const conferir = (e) => {
    if (!doSistema(e.senderFrame?.url ?? '')) throw new Error('Origem não autorizada');
  };
  ipcMain.handle('impressoras', async (e) => {
    conferir(e);
    const lista = await e.sender.getPrintersAsync();
    return lista.map((p) => ({ nome: p.name, padrao: !!p.isDefault }));
  });
  ipcMain.handle('imprimir', (e, impressora) => {
    conferir(e);
    if (typeof impressora !== 'string' || !impressora) throw new Error('Escolha a impressora em Ajustes');
    return new Promise((ok) =>
      e.sender.print({ silent: true, deviceName: impressora, printBackground: false, margins: { marginType: 'none' } }, (sucesso, erro) =>
        ok(sucesso ? null : erro || 'A impressora não respondeu'),
      ),
    );
  });
  ipcMain.handle('abrir-ao-ligar', (e, ligar) => {
    conferir(e);
    if (typeof ligar === 'boolean') app.setLoginItemSettings({ openAtLogin: ligar });
    return app.getLoginItemSettings().openAtLogin;
  });
  ipcMain.handle('versao', () => app.getVersion());
  // clique no aviso: traz a janela para frente
  ipcMain.handle('mostrar', (e) => {
    if (!doSistema(e.senderFrame?.url ?? '') || !janela) return;
    if (janela.isMinimized()) janela.restore();
    janela.show();
    janela.focus();
  });
  ipcMain.handle('tentar-de-novo', () => janela?.loadURL(URL_APP));
  fiscal.registrar(conferir);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (!janela) return;
    if (janela.isMinimized()) janela.restore();
    janela.focus();
  });
  // os avisos do Windows precisam do mesmo id do instalador
  app.setAppUserModelId('br.com.erpmercadinho.app');
  app.whenReady().then(() => {
    permissoes();
    funcoes();
    criarJanela();
    // atualização do próprio programa (rara: o sistema em si já se atualiza sozinho)
    autoUpdater.checkForUpdatesAndNotify().catch(() => undefined);
  });
  app.on('window-all-closed', () => app.quit());
}
