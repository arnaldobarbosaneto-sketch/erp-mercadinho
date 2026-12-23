// QR Code da NFC-e. Com o CSC da loja: versão 2, que o site da SEFAZ-RN lê (é o que o outro sistema da loja usa).
// Sem CSC: versão 3 (NT 2025.001), online só com a chave; em contingência leva os dados e uma assinatura.
'use strict';
const crypto = require('node:crypto');
const { assinarTexto } = require('./assinar.cjs');

// endereços do RN (consulta pelo QR Code e pela chave)
const URLS = {
  RN: {
    1: { qr: 'https://nfce.sefaz.rn.gov.br/consultarNFCe.aspx', qr2: 'http://nfce.set.rn.gov.br/consultarNFCe.aspx', chave: 'https://nfce.sefaz.rn.gov.br/portalDFE/NFCe/ConsultaNFCe.aspx' },
    2: { qr: 'http://hom.nfce.set.rn.gov.br/consultarNFCe.aspx', chave: 'www.set.rn.gov.br/nfce/consulta' },
  },
};

function urlsDaUF(uf, ambiente, trocas = {}, v2 = false) {
  const u = URLS[uf]?.[ambiente];
  if (!u) throw new Error(`Sem endereços de consulta para ${uf}`);
  return { qr: trocas.qr || (v2 && u.qr2) || u.qr, chave: trocas.chave || u.chave };
}

const sha1 = (t) => crypto.createHash('sha1').update(t, 'utf8').digest('hex').toUpperCase();

function qrCode({ url, chave, tpAmb, tpEmis, dhEmi, vNF, cpf, csc, digest }, cert) {
  const base = `${url}${url.includes('?') ? '' : '?p='}`;
  if (csc?.token) {
    const id = String(Number(csc.id));
    if (Number(tpEmis) !== 9) {
      const t = `${chave}|2|${tpAmb}|${id}`;
      return `${base}${t}|${sha1(t + csc.token)}`;
    }
    // contingência: dia, valor e o DigestValue da assinatura (cada letra em hexadecimal)
    const t = `${chave}|2|${tpAmb}|${dhEmi.slice(8, 10)}|${Number(vNF).toFixed(2)}|${Buffer.from(String(digest), 'utf8').toString('hex').toUpperCase()}|${id}`;
    return `${base}${t}|${sha1(t + csc.token)}`;
  }
  if (Number(tpEmis) !== 9) return `${base}${chave}|3|${tpAmb}`;
  const dia = dhEmi.slice(8, 10);
  const valor = Number(vNF).toFixed(2);
  const dest = cpf ? `2|${cpf}` : '|';
  const texto = `${chave}|3|${tpAmb}|${dia}|${valor}|${dest}`;
  return `${base}${texto}|${assinarTexto(texto, cert)}`;
}

module.exports = { URLS, urlsDaUF, qrCode };
