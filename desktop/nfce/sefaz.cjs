// Conversa com a SEFAZ (SOAP 1.2 com o certificado da loja). O RN autoriza NFC-e pela SEFAZ Virtual do RS (SVRS).
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');
const tls = require('node:tls');
const { DOMParser } = require('@xmldom/xmldom');

const SVRS = {
  2: 'https://nfce-homologacao.svrs.rs.gov.br/ws',
  1: 'https://nfce.svrs.rs.gov.br/ws',
};
const SERVICOS = {
  autorizar: ['NfeAutorizacao/NFeAutorizacao4.asmx', 'NFeAutorizacao4', 'nfeAutorizacaoLote'],
  consultar: ['NfeConsulta/NfeConsulta4.asmx', 'NFeConsultaProtocolo4', 'nfeConsultaNF'],
  status: ['NfeStatusServico/NfeStatusServico4.asmx', 'NFeStatusServico4', 'nfeStatusServicoNF'],
  evento: ['recepcaoevento/recepcaoevento4.asmx', 'NFeRecepcaoEvento4', 'nfeRecepcaoEvento'],
  inutilizar: ['nfeinutilizacao/nfeinutilizacao4.asmx', 'NFeInutilizacao4', 'nfeInutilizacaoNF'],
};

let raizes;
function autoridades() {
  if (!raizes) {
    const icp = fs.readFileSync(path.join(__dirname, 'icp-brasil.pem'), 'utf8').match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? [];
    raizes = [...tls.rootCertificates, ...icp];
  }
  return raizes;
}

function envelope(servico, corpo) {
  return (
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">' +
    `<soap12:Body><nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/${servico}">${corpo}</nfeDadosMsg></soap12:Body></soap12:Envelope>`
  );
}

// erro de rede "antes de chegar": dá para ir para a contingência sem risco de nota duplicada
class SemConexao extends Error {}

// transporte de verdade: HTTPS com o certificado da loja e as raízes da ICP-Brasil
function transporteHttps(cert, { timeout = 15000, ca } = {}) {
  return (url, corpo, acao) =>
    new Promise((resolve, reject) => {
      let enviou = false;
      const req = https.request(
        url,
        {
          method: 'POST',
          key: cert.keyPem,
          cert: cert.certPem,
          ca: ca ?? autoridades(),
          minVersion: 'TLSv1.2',
          headers: { 'Content-Type': `application/soap+xml; charset=utf-8; action="${acao}"`, 'Content-Length': Buffer.byteLength(corpo) },
          timeout,
        },
        (res) => {
          let dados = '';
          res.setEncoding('utf8');
          res.on('data', (c) => (dados += c));
          res.on('end', () => (res.statusCode >= 500 && !dados.includes('Envelope') ? reject(new Error(`SEFAZ respondeu ${res.statusCode}`)) : resolve(dados)));
        },
      );
      req.on('socket', (s) => s.on('secureConnect', () => (enviou = true)));
      req.on('timeout', () => req.destroy(Object.assign(new Error('A SEFAZ não respondeu a tempo'), { code: 'ETIMEDOUT' })));
      req.on('error', (e) => {
        const rede = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'ECONNRESET', 'ETIMEDOUT'].includes(e.code);
        // sem conexão segura estabelecida, o pedido nem chegou
        reject(rede && !enviou ? new SemConexao(e.message) : e);
      });
      req.end(corpo);
    });
}

const parser = () => new DOMParser({ onError: () => undefined });
function primeiro(no, nome) {
  return no.getElementsByTagNameNS('*', nome)[0] ?? null;
}
const texto = (no, nome) => primeiro(no, nome)?.textContent?.trim() ?? null;

// chama um serviço e devolve o XML da resposta (de dentro do envelope)
async function chamar(transporte, ambiente, servico, corpo) {
  const [caminho, nomeWsdl, metodo] = SERVICOS[servico];
  const resposta = await transporte(`${SVRS[ambiente]}/${caminho}`, envelope(nomeWsdl, corpo), `http://www.portalfiscal.inf.br/nfe/wsdl/${nomeWsdl}/${metodo}`);
  const doc = parser().parseFromString(resposta, 'text/xml');
  const ret = primeiro(doc, 'nfeResultMsg');
  const falha = texto(doc, 'Text') || texto(doc, 'faultstring');
  if (!ret) throw new Error(`Resposta inesperada da SEFAZ${falha ? `: ${falha}` : ''}`);
  return ret;
}

function protocolo(no) {
  const prot = primeiro(no, 'protNFe');
  if (!prot) return null;
  return {
    xml: prot.toString(),
    cStat: Number(texto(prot, 'cStat')),
    motivo: texto(prot, 'xMotivo'),
    nProt: texto(prot, 'nProt'),
    dhRecbto: texto(prot, 'dhRecbto'),
  };
}

module.exports = { SVRS, SERVICOS, envelope, SemConexao, transporteHttps, chamar, protocolo, texto, primeiro, autoridades };
