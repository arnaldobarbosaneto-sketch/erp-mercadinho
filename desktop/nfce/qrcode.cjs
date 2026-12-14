// QR Code da NFC-e, versão 3 (NT 2025.001): sem CSC. Online só leva a chave; em contingência leva os dados e uma assinatura.
'use strict';
const { assinarTexto } = require('./assinar.cjs');

// endereços do RN (consulta pelo QR Code e pela chave)
const URLS = {
  RN: {
    1: { qr: 'https://nfce.sefaz.rn.gov.br/consultarNFCe.aspx', chave: 'https://nfce.sefaz.rn.gov.br/portalDFE/NFCe/ConsultaNFCe.aspx' },
    2: { qr: 'http://hom.nfce.set.rn.gov.br/consultarNFCe.aspx', chave: 'www.set.rn.gov.br/nfce/consulta' },
  },
};

function urlsDaUF(uf, ambiente, trocas = {}) {
  const u = URLS[uf]?.[ambiente];
  if (!u) throw new Error(`Sem endereços de consulta para ${uf}`);
  return { qr: trocas.qr || u.qr, chave: trocas.chave || u.chave };
}

function qrCode({ url, chave, tpAmb, tpEmis, dhEmi, vNF, cpf }, cert) {
  const base = `${url}${url.includes('?') ? '' : '?p='}`;
  if (Number(tpEmis) !== 9) return `${base}${chave}|3|${tpAmb}`;
  const dia = dhEmi.slice(8, 10);
  const valor = Number(vNF).toFixed(2);
  const dest = cpf ? `2|${cpf}` : '|';
  const texto = `${chave}|3|${tpAmb}|${dia}|${valor}|${dest}`;
  return `${base}${texto}|${assinarTexto(texto, cert)}`;
}

module.exports = { URLS, urlsDaUF, qrCode };
