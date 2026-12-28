const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
app.whenReady().then(async () => {
  const j = new BrowserWindow({ show: false, width: 1280, height: 800 });
  const css = fs.readFileSync(process.env.CSS, 'utf8');
  const linhas = '<p>MERCADINHO TESTE 12345</p><div class="receipt-line"><span>Arroz</span><span>R$ 6,49</span></div>'.repeat(12);
  const arq = require('node:path').join(app.getPath('temp'), 'cupom.html');
  fs.writeFileSync(arq, `<!doctype html><meta charset="utf-8"><style>${css}</style><div class="app-layout"><div class="min-w-0 flex-1"><main class="main-content"><div class="receipt"><div>${linhas}</div></div></main></div></div>`);
  await j.loadFile(arq);
  console.log('IMPRESSORAS', JSON.stringify((await j.webContents.getPrintersAsync()).map((p) => [p.name, p.isDefault])));
  const extra = JSON.parse(process.env.EXTRA || '{}');
  j.webContents.print({ silent: true, deviceName: process.env.IMPRESSORA, printBackground: false, margins: { marginType: 'none' }, ...extra }, (ok, erro) => {
    console.log('RESULTADO', ok, erro);
    setTimeout(() => app.quit(), 8000);
  });
});
