// O que o sistema (e só ele) enxerga do computador.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('erpDesktop', {
  impressoras: () => ipcRenderer.invoke('impressoras'),
  imprimir: (impressora) => ipcRenderer.invoke('imprimir', impressora),
  abrirAoLigar: (ligar) => ipcRenderer.invoke('abrir-ao-ligar', ligar),
  versao: () => ipcRenderer.invoke('versao'),
  tentarDeNovo: () => ipcRenderer.invoke('tentar-de-novo'),
  mostrar: () => ipcRenderer.invoke('mostrar'),
  fiscal: Object.fromEntries(
    ['estado', 'escolher-certificado', 'remover-certificado', 'configurar', 'importar-ibpt', 'status', 'emitir', 'reemitir', 'transmitir', 'cancelar', 'inutilizar', 'notas', 'nota', 'nao-sincronizadas', 'sincronizadas', 'exportar'].map((n) => [
      n.replace(/-(\w)/g, (_, l) => l.toUpperCase()),
      (...args) => ipcRenderer.invoke(`fiscal:${n}`, ...args),
    ]),
  ),
});
