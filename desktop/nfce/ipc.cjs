// Liga o emissor de NFC-e às telas do sistema. O certificado fica neste computador, cifrado pelo Windows.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { app, dialog, ipcMain, safeStorage, BrowserWindow } = require('electron');
const { lerCertificado } = require('./certificado.cjs');
const { Emissor } = require('./emissor.cjs');
const { lerIbpt, vencida } = require('./ibpt.cjs');
const S = require('./sefaz.cjs');

const pasta = () => path.join(app.getPath('userData'), 'fiscal');
const arq = (nome) => path.join(pasta(), nome);
const lerJson = (nome, padrao) => {
  try {
    return JSON.parse(fs.readFileSync(arq(nome), 'utf8'));
  } catch {
    return padrao;
  }
};
const gravarJson = (nome, dados) => {
  fs.mkdirSync(pasta(), { recursive: true });
  fs.writeFileSync(arq(nome), JSON.stringify(dados));
};

let emissor = null;
let transmitindo = null;

function certificado() {
  try {
    const { pfx, senha } = JSON.parse(safeStorage.decryptString(fs.readFileSync(arq('certificado.bin'))));
    return lerCertificado(Buffer.from(pfx, 'base64'), senha);
  } catch {
    return null;
  }
}

function pegarEmissor() {
  if (emissor) return emissor;
  const config = lerJson('config.json', null);
  const cert = certificado();
  if (!config?.emitente) throw new Error('Preencha os dados fiscais da loja em Ajustes → Nota fiscal');
  if (!cert) throw new Error('Escolha o certificado digital A1 em Ajustes → Nota fiscal');
  if (cert.validoAte < new Date()) throw new Error('O certificado digital venceu: renove e escolha o novo em Ajustes → Nota fiscal');
  emissor = new Emissor({
    pasta: pasta(),
    cert,
    config: { ...config, versao: `Ecila Sistemas ${app.getVersion()}` },
    transporte: S.transporteHttps(cert),
  });
  return emissor;
}

function estado() {
  const config = lerJson('config.json', null);
  const cert = fs.existsSync(arq('certificado.bin')) ? certificado() : null;
  let pendentes = 0;
  let ultimo = 0;
  try {
    const e = pegarEmissor();
    pendentes = e.listar().filter((n) => n.status === 'contingencia').length;
    ultimo = e.ultimoNumero();
  } catch {
    /* ainda não configurado */
  }
  const ibpt = lerJson('ibpt.json', null);
  return {
    pronto: !!(config?.emitente && cert && cert.validoAte > new Date()),
    // o código do CSC não volta para a tela: só se ele existe
    config: config && { ...config, autXml: config.autXml ?? [], csc: config.csc ? { id: config.csc.id, token: '' } : undefined },
    csc: !!config?.csc?.token,
    ibpt: ibpt && { versao: ibpt.versao, fonte: ibpt.fonte, vigenciaFim: ibpt.vigenciaFim, total: ibpt.total, vencida: vencida(ibpt, new Date().toISOString().slice(0, 10)) },
    certificado: cert && { nome: cert.nome, cnpj: cert.cnpj, validoAte: cert.validoAte.toISOString() },
    pendentes,
    ultimoNumero: ultimo,
  };
}

const chave = (c) => {
  if (typeof c !== 'string' || !/^\d{44}$/.test(c)) throw new Error('Chave de acesso inválida');
  return c;
};
const texto = (t, min, max) => {
  const s = String(t ?? '').trim();
  if (s.length < min || s.length > max) throw new Error(`A justificativa precisa ter de ${min} a ${max} letras`);
  return s;
};

async function transmitir() {
  transmitindo ??= pegarEmissor()
    .transmitirPendentes()
    .finally(() => (transmitindo = null));
  return transmitindo;
}

function registrar(conferir) {
  const h = (nome, fn) =>
    ipcMain.handle(`fiscal:${nome}`, (e, ...args) => {
      conferir(e);
      return fn(...args);
    });

  h('estado', estado);

  h('escolher-certificado', async (senha) => {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('O Windows não liberou a proteção de senhas neste computador');
    const r = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow(), {
      title: 'Certificado digital A1 da loja',
      filters: [{ name: 'Certificado A1', extensions: ['pfx', 'p12'] }],
      properties: ['openFile'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    const pfx = fs.readFileSync(r.filePaths[0]);
    const cert = lerCertificado(pfx, String(senha ?? '')); // senha errada ou arquivo ruim: avisa aqui
    fs.mkdirSync(pasta(), { recursive: true });
    fs.writeFileSync(arq('certificado.bin'), safeStorage.encryptString(JSON.stringify({ pfx: pfx.toString('base64'), senha: String(senha ?? '') })));
    emissor = null;
    return { nome: cert.nome, cnpj: cert.cnpj, validoAte: cert.validoAte.toISOString() };
  });

  h('remover-certificado', () => {
    fs.rmSync(arq('certificado.bin'), { force: true });
    emissor = null;
  });

  h('configurar', (c) => {
    if (!c?.emitente?.cnpj) throw new Error('Falta o CNPJ da loja');
    const cert = certificado();
    if (cert?.cnpj && cert.cnpj.slice(0, 8) !== String(c.emitente.cnpj).slice(0, 8))
      throw new Error(`O certificado é do CNPJ ${cert.cnpj}, diferente do CNPJ da loja`);
    gravarJson('config.json', {
      loja_id: c.loja_id,
      ambiente: Number(c.ambiente) === 1 ? 1 : 2,
      serie: Math.max(1, Math.min(999, Number(c.serie) || 1)),
      emitente: c.emitente,
      respTec: c.respTec || undefined,
      urls: c.urls || undefined,
      // CSC: só neste computador; vazio mantém o que já estava, '-' apaga
      autXml: Array.isArray(c.autXml) ? c.autXml.map((d) => String(d).replace(/\D/g, '')).filter((d) => d.length === 14 || d.length === 11).slice(0, 10) : lerJson('config.json', null)?.autXml,
      csc: c.csc?.token === '-' ? undefined : c.csc?.token ? { id: Number(c.csc.id) || 1, token: String(c.csc.token).trim() } : lerJson('config.json', null)?.csc,
    });
    emissor = null;
    // o banco sabe o último número usado (por outro computador ou antes de reinstalar)
    if (Number(c.ultimoNumero) > 0) pegarEmissor().ajustarNumero(Number(c.ultimoNumero));
    return estado();
  });

  // tabela do IBPT (CSV do estado da loja, escolhido na tela): vale para as próximas notas
  h('importar-ibpt', (texto) => {
    const t = lerIbpt(texto);
    fs.mkdirSync(pasta(), { recursive: true });
    gravarJson('ibpt.json', t);
    emissor = null;
    return estado();
  });

  h('status', () => pegarEmissor().status());
  h('emitir', (entrada) => pegarEmissor().emitir(entrada));
  h('reemitir', (c, entrada) => pegarEmissor().reemitir(chave(c), entrada ?? {}));
  h('transmitir', transmitir);
  h('cancelar', (c, just) => pegarEmissor().cancelar(chave(c), texto(just, 15, 255)));
  h('inutilizar', (inicio, fim, just) => {
    const [i, f] = [Number(inicio), Number(fim)];
    if (!Number.isInteger(i) || !Number.isInteger(f) || i < 1 || f < i) throw new Error('Faixa de números inválida');
    return pegarEmissor().inutilizar(i, f, texto(just, 15, 255));
  });
  h('notas', () => {
    try {
      return pegarEmissor()
        .listar()
        .slice(0, 300)
        .map(({ xmlOriginal, xml, evento_xml, ...n }) => n); // eslint-disable-line no-unused-vars
    } catch {
      return [];
    }
  });
  h('nota', (c) => {
    const n = pegarEmissor().obter(chave(c));
    if (!n) return null;
    const { xmlOriginal, ...resto } = n; // eslint-disable-line no-unused-vars
    return resto;
  });
  h('nao-sincronizadas', () => {
    try {
      return pegarEmissor().naoSincronizadas();
    } catch {
      return [];
    }
  });
  h('sincronizadas', (chaves) => pegarEmissor().marcarSincronizadas((chaves ?? []).map(chave)));
  h('exportar', async (mes) => {
    if (!/^\d{4}-\d{2}$/.test(String(mes))) throw new Error('Mês inválido');
    const r = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow(), {
      title: 'Pasta para salvar os XMLs',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    return { quantidade: pegarEmissor().exportar(r.filePaths[0], mes), pasta: r.filePaths[0] };
  });

  // notas em contingência: tenta mandar a cada 5 minutos, sozinho
  setInterval(
    () => {
      try {
        if (pegarEmissor().listar().some((n) => n.status === 'contingencia')) transmitir().catch(() => undefined);
      } catch {
        /* não configurado */
      }
    },
    5 * 60 * 1000,
  ).unref();
}

module.exports = { registrar };
