// Endereços do sistema. O do GitHub continua valendo: ele redireciona para o domínio próprio quando a troca é feita.
const fs = require('node:fs');

const ENDERECOS = ['https://ecilasistemas.com.br/', 'https://arnaldobarbosaneto-sketch.github.io/erp-mercadinho/'];
const [URL_DOMINIO, URL_GITHUB] = ENDERECOS;

// só o próprio sistema pode usar as funções do computador (impressora, balança, nota fiscal)
const doSistema = (url) => {
  try {
    const u = new URL(url);
    return !u.username && !u.password && ENDERECOS.some((e) => (u.origin + u.pathname).startsWith(e));
  } catch {
    return false;
  }
};

// abre pelo último endereço que funcionou: sem internet, só ele tem o sistema guardado
const ler = (arquivo) => {
  try {
    const e = JSON.parse(fs.readFileSync(arquivo, 'utf8')).endereco;
    return ENDERECOS.includes(e) ? e : URL_GITHUB;
  } catch {
    return URL_GITHUB;
  }
};
const guardar = (arquivo, url) => {
  const e = doSistema(url) && ENDERECOS.find((x) => url.startsWith(x));
  if (e && e !== ler(arquivo)) fs.writeFileSync(arquivo, JSON.stringify({ endereco: e }));
};

module.exports = { URL_GITHUB, URL_DOMINIO, doSistema, ler, guardar };
