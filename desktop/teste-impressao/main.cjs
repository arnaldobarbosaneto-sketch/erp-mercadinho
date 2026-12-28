const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
app.whenReady().then(async () => {
  const j = new BrowserWindow({ show: false, width: 1280, height: 800 });
  const css = fs.readFileSync(process.env.CSS, 'utf8');
  await j.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<style>@media print{@page{margin:0}body{margin:0}.receipt{width:100%;max-width:80mm}}</style><div class="receipt">' + '<p>MERCADINHO TESTE 12345</p>'.repeat(12) + '</div>'));
  void css;
  console.log('IMPRESSORAS', JSON.stringify((await j.webContents.getPrintersAsync()).map((p) => [p.name, p.isDefault])));
  const extra = JSON.parse(process.env.EXTRA || '{}');
  j.webContents.print({ silent: true, deviceName: process.env.IMPRESSORA, printBackground: false, margins: { marginType: 'none' }, ...extra }, (ok, erro) => {
    console.log('RESULTADO', ok, erro);
    setTimeout(() => app.quit(), 8000);
  });
});
