// Testes do emissor de NFC-e com uma SEFAZ de mentira: node --test desktop/nfce/teste.cjs
// Com o pacote de esquemas da SEFAZ (PL_009_V4) em NFE_SCHEMAS, também valida os XML no xmllint.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const https = require('node:https');
const { execFileSync } = require('node:child_process');
const forge = require('node-forge');
const { SignedXml } = require('xml-crypto');
const X = require('./xml.cjs');
const S = require('./sefaz.cjs');
const { lerCertificado } = require('./certificado.cjs');
const { Emissor } = require('./emissor.cjs');
const crypto = require('node:crypto');
const { lerIbpt, percentuais, vencida } = require('./ibpt.cjs');
const { qrCode, urlsDaUF } = require('./qrcode.cjs');

// ===== certificado de mentira (e-CNPJ) =====
function certificado(cn, emissor) {
  const keys = forge.pki.rsa.generateKeyPair(2048) // OpenSSL novo recusa chave de 1024 no TLS;
  const c = forge.pki.createCertificate();
  c.publicKey = keys.publicKey;
  c.serialNumber = String(Math.floor(Math.random() * 1e8));
  c.validity.notBefore = new Date(Date.now() - 864e5);
  c.validity.notAfter = new Date(Date.now() + 365 * 864e5);
  c.setSubject([{ name: 'commonName', value: cn }]);
  c.setIssuer([{ name: 'commonName', value: emissor ?? cn }]);
  c.sign(keys.privateKey, forge.md.sha256.create());
  return { keys, cert: c };
}
const loja = certificado('MERCADINHO TESTE LTDA:12345678000195');
const pfx = Buffer.from(forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(loja.keys.privateKey, [loja.cert], 'senha123', { algorithm: '3des' })).getBytes(), 'binary');

const emitente = {
  cnpj: '12345678000195',
  ie: '200000001',
  razao: 'Mercadinho Teste LTDA',
  fantasia: 'Mercadinho Teste',
  crt: 1,
  endereco: { logradouro: 'Rua das Flores', numero: '10', bairro: 'Centro', codMunicipio: '2408102', municipio: 'Natal', uf: 'RN', cep: '59000000', fone: '84 3222-0000' },
};
const venda = {
  loja_id: 'loja-1',
  venda_id: 'venda-1',
  cpf: '12345678909',
  itens: [
    { codigo: 'ARROZ1', ean: '7896006716112', nome: 'Arroz Tipo 1 1kg', ncm: '10063021', cfop: '5102', csosn: '102', origem: 0, unidade: 'UN', quantidade: 2, total: 12.98 },
    { codigo: 'QUEIJO', ean: '2001234000004', nome: 'Queijo coalho & manteiga', ncm: '04069090', csosn: '500', cest: '1702600', unidade: 'KG', quantidade: 0.4567, total: 18.27 },
    { codigo: 'REFRI', ean: '123', nome: 'Refrigerante 2L', ncm: '22021000', csosn: '500', unidade: 'UN', quantidade: 3, total: 26.97 },
  ],
  desconto: 1.22,
  pagamentos: [
    { forma: 'pix', valor: 20 },
    { forma: 'dinheiro', valor: 40 },
  ],
};

// ===== validação no esquema oficial (se o pacote estiver disponível) =====
const ESQUEMAS = process.env.NFE_SCHEMAS;
function valida(xml, xsd) {
  if (!ESQUEMAS) return;
  const f = path.join(os.tmpdir(), `nfce-${Math.random()}.xml`);
  fs.writeFileSync(f, xml);
  try {
    execFileSync('xmllint', ['--noout', '--schema', path.join(ESQUEMAS, xsd), f], { stdio: 'pipe' });
  } catch (e) {
    assert.fail(`XML fora do esquema ${xsd}:\n${e.stderr?.toString()}`);
  } finally {
    fs.rmSync(f, { force: true });
  }
}
function assinaturaValida(xml, cert) {
  const doc = new (require('@xmldom/xmldom').DOMParser)().parseFromString(xml, 'text/xml');
  const sigs = doc.getElementsByTagNameNS('http://www.w3.org/2000/09/xmldsig#', 'Signature');
  const v = new SignedXml({ publicCert: cert.certPem });
  v.loadSignature(sigs[0]);
  return v.checkSignature(xml);
}

// ===== SEFAZ de mentira =====
function sefaz(roteiro) {
  const pedidos = [];
  const fn = async (url, corpo) => {
    pedidos.push({ url, corpo });
    const passo = typeof roteiro === 'function' ? roteiro(url, corpo, pedidos.length) : roteiro.shift();
    if (passo instanceof Error) throw passo;
    return `<?xml version="1.0"?><soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><nfeResultMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/X">${passo}</nfeResultMsg></soap:Body></soap:Envelope>`;
  };
  fn.pedidos = pedidos;
  return fn;
}
const chaveDe = (corpo) => (corpo.match(/Id="NFe(\d{44})"/) ?? corpo.match(/<chNFe>(\d{44})<\/chNFe>/))[1];
const prot = (chave, cStat = 100, motivo = 'Autorizado o uso da NF-e', nProt = '324260000012345') =>
  `<protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><verAplic>SVRS</verAplic><chNFe>${chave}</chNFe><dhRecbto>2026-12-13T10:00:01-03:00</dhRecbto><nProt>${nProt}</nProt><digVal>x</digVal><cStat>${cStat}</cStat><xMotivo>${motivo}</xMotivo></infProt></protNFe>`;
const retLote = (chave, cStat, motivo) => `<retEnviNFe versao="4.00"><tpAmb>2</tpAmb><cStat>104</cStat><xMotivo>Lote processado</xMotivo>${prot(chave, cStat, motivo)}</retEnviNFe>`;
const retConsulta = (chave, autorizada) =>
  autorizada ? `<retConsSitNFe versao="4.00"><cStat>100</cStat><xMotivo>Autorizado</xMotivo>${prot(chave)}</retConsSitNFe>` : `<retConsSitNFe versao="4.00"><cStat>217</cStat><xMotivo>NF-e nao consta na base de dados da SEFAZ</xMotivo></retConsSitNFe>`;

let relogio = new Date('2026-12-13T13:05:00Z');
const cert = lerCertificado(pfx, 'senha123');
function novoEmissor(transporte, extra = {}) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'nfce-'));
  return new Emissor({ pasta, cert, transporte, config: { ambiente: 2, serie: 1, emitente, ...extra }, agora: () => relogio, aleatorio: () => 0.12345678 });
}

// ===== testes =====
test('certificado: lê chave, CNPJ e validade; senha errada avisa', () => {
  assert.strictEqual(cert.cnpj, '12345678000195');
  assert.match(cert.keyPem, /PRIVATE KEY/);
  assert.ok(cert.validoAte > new Date());
  assert.throws(() => lerCertificado(pfx, 'errada'), /senha/);
});

test('chave de acesso: dígito verificador (módulo 11)', () => {
  // exemplo do Manual de Orientação ao Contribuinte
  assert.strictEqual(X.digito('5206043300991100250655012000000780026730161'), 5);
  const ch = X.montarChave({ cUF: 24, aamm: '2612', cnpj: '12345678000195', serie: 1, numero: 7, tpEmis: 1, cNF: '12345678' });
  assert.strictEqual(ch.length, 44);
  assert.strictEqual(Number(ch[43]), X.digito(ch.slice(0, 43)));
});

test('GTIN, rateio do desconto e hora do RN', () => {
  assert.strictEqual(X.gtin('7896006716112'), '7896006716112');
  assert.strictEqual(X.gtin('7896006716113'), 'SEM GTIN');
  assert.strictEqual(X.gtin('2001234000004'), 'SEM GTIN'); // código interno de balança
  assert.deepStrictEqual(X.ratearDesconto([10, 20, 30], 1), [0.16, 0.33, 0.51]);
  assert.strictEqual(X.dataHoraBR(new Date('2026-12-13T13:05:00Z')), '2026-12-13T10:05:00-03:00');
});

test('NFC-e: monta, assina, QR Code e confere com o esquema oficial', async () => {
  const t = sefaz((url, corpo) => retLote(chaveDe(corpo), 100));
  const e = novoEmissor(t);
  const n = await e.emitir(venda);
  assert.strictEqual(n.status, 'autorizada');
  assert.strictEqual(n.numero, 1);
  assert.strictEqual(n.protocolo, '324260000012345');
  assert.match(n.chave, /^2426121234567800019565001000000001112345678\d$/);
  assert.strictEqual(n.qr_code, `http://hom.nfce.set.rn.gov.br/consultarNFCe.aspx?p=${n.chave}|3|2`);
  assert.strictEqual(n.total, 57.0); // 12,98 + 18,27 + 26,97 − 1,22
  assert.strictEqual(n.troco, 3);
  const pedido = t.pedidos[0];
  assert.match(pedido.url, /^https:\/\/nfce-homologacao\.svrs\.rs\.gov\.br\/ws\/NfeAutorizacao\/NFeAutorizacao4\.asmx$/);
  const enviNFe = pedido.corpo.match(/<enviNFe[\s\S]*<\/enviNFe>/)[0];
  valida(enviNFe, 'enviNFe_v4.00.xsd');
  const nfe = enviNFe.match(/<NFe[\s\S]*<\/NFe>/)[0];
  assert.ok(assinaturaValida(nfe, cert), 'assinatura confere');
  assert.match(nfe, /<xProd>NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL<\/xProd>/);
  assert.match(nfe, /<cEAN>SEM GTIN<\/cEAN>/);
  assert.match(nfe, /Queijo coalho &amp; manteiga/);
  assert.match(nfe, /<qCom>0\.4567<\/qCom>/);
  assert.match(nfe, /<vDesc>1\.22<\/vDesc><vII>/);
  assert.match(nfe, /<tPag>17<\/tPag><vPag>20\.00<\/vPag><card><tpIntegra>2<\/tpIntegra><\/card>/);
  assert.match(nfe, /<vTroco>3\.00<\/vTroco>/);
  assert.match(nfe, /<dest><CPF>12345678909<\/CPF><indIEDest>9<\/indIEDest><\/dest>/);
  assert.match(nfe, /<ICMSSN500><orig>0<\/orig><CSOSN>500<\/CSOSN><\/ICMSSN500>/);
  assert.match(n.xml, /^<nfeProc[\s\S]*<protNFe/);
  // soma dos itens com desconto = total
  const vDescs = [...nfe.matchAll(/<det [\s\S]*?<vDesc>([\d.]+)<\/vDesc>/g)].map((m) => Number(m[1]));
  assert.strictEqual(Math.round(vDescs.reduce((a, b) => a + b, 0) * 100), 122);
});

test('cartão da maquininha: bandeira e autorização na nota, no esquema oficial', async () => {
  const t = sefaz((url, corpo) => retLote(chaveDe(corpo), 100));
  await novoEmissor(t).emitir({
    ...venda,
    pagamentos: [
      { forma: 'credito', valor: 30, bandeira: '01', autorizacao: ' 12<34 ' },
      { forma: 'debito', valor: 27, bandeira: 'Visa' }, // código inválido fica de fora
    ],
  });
  const enviNFe = t.pedidos[0].corpo.match(/<enviNFe[\s\S]*<\/enviNFe>/)[0];
  valida(enviNFe, 'enviNFe_v4.00.xsd');
  assert.match(enviNFe, /<tPag>03<\/tPag><vPag>30\.00<\/vPag><card><tpIntegra>2<\/tpIntegra><tBand>01<\/tBand><cAut>12&lt;34<\/cAut><\/card>/);
  assert.match(enviNFe, /<tPag>04<\/tPag><vPag>27\.00<\/vPag><card><tpIntegra>2<\/tpIntegra><\/card>/);
});

test('rejeição: guarda o motivo e reemite com o mesmo número depois de corrigir', async () => {
  let rejeitar = true;
  const t = sefaz((url, corpo) => retLote(chaveDe(corpo), rejeitar ? 778 : 100, rejeitar ? 'Informado NCM inexistente' : 'Autorizado'));
  const e = novoEmissor(t);
  const r = await e.emitir(venda);
  assert.strictEqual(r.status, 'rejeitada');
  assert.match(r.motivo, /^778 - Informado NCM inexistente/);
  rejeitar = false;
  relogio = new Date(relogio.getTime() + 60e3);
  const ok = await e.reemitir(r.chave, { itens: venda.itens.map((i) => ({ ...i, ncm: '10063021' })) });
  assert.strictEqual(ok.status, 'autorizada');
  assert.strictEqual(ok.numero, r.numero);
  assert.strictEqual(e.listar().length, 1);
  assert.strictEqual(e.ultimoNumero(), 1);
});

test('rejeição 539 (número já usado por outro sistema): troca a série e emite de novo com número novo', async () => {
  let usado = true;
  const t = sefaz((url, corpo) => retLote(chaveDe(corpo), usado ? 539 : 100, usado ? 'Duplicidade de NF-e, com diferenca na Chave de Acesso' : 'Autorizado'));
  const e = novoEmissor(t);
  const r = await e.emitir(venda);
  assert.strictEqual(r.status, 'rejeitada');
  usado = false;
  e.config.serie = 2;
  const ok = await e.reemitir(r.chave, {});
  assert.strictEqual(ok.status, 'autorizada');
  assert.strictEqual(ok.serie, 2);
  assert.strictEqual(ok.numero, 1);
  assert.strictEqual(ok.chave.slice(22, 25), '002');
  assert.deepStrictEqual(e.listar().map((n) => n.chave), [ok.chave], 'a rejeitada some da lista');
  e.config.ambiente = 1;
  await assert.rejects(() => e.reemitir(ok.chave, {}), /Só dá para emitir de novo uma nota rejeitada/);
});

// tabela do IBPT de mentira, no formato do arquivo oficial (guaraná com os % que dão os valores de uma nota real da loja)
function csvIbpt() {
  const linhas = ['codigo;ex;tipo;descricao;nacionalfederal;importadosfederal;estadual;municipal;vigenciainicio;vigenciafim;chave;versao;fonte'];
  for (let i = 0; i < 120; i++) linhas.push(`${String(1012100 + i).padStart(8, '0')};;0;Item ${i};10.00;20.00;18.00;0.00;01/12/2026;31/01/2027;ABC123;26.2.A;IBPT/empresometro.com.br`);
  linhas.push('22021000;;0;Refrigerantes;34.74;41.00;25.05;0.00;01/12/2026;31/01/2027;ABC123;26.2.A;IBPT/empresometro.com.br');
  linhas.push('10063021;;0;Arroz;7.00;13.00;12.00;0.00;01/12/2026;31/01/2027;ABC123;26.2.A;IBPT/empresometro.com.br');
  linhas.push('1401;;1;Servico de manutencao;13.45;15.00;0.00;5.00;01/12/2026;31/01/2027;ABC123;26.2.A;IBPT/empresometro.com.br');
  return linhas.join('\r\n');
}

test('Lei 12.741: lê a tabela do IBPT e calcula como a nota real da loja', () => {
  const t = lerIbpt(`\uFEFF${csvIbpt()}`);
  assert.strictEqual(t.total, 122, 'só produtos (tipo 0)');
  assert.strictEqual(t.versao, '26.2.A');
  assert.deepStrictEqual(percentuais(t, '2202.10.00', 0), [34.74, 25.05, 0]);
  assert.deepStrictEqual(percentuais(t, '22021000', 2), [41, 25.05, 0], 'importado usa o federal de importados');
  assert.strictEqual(percentuais(t, '99999999', 0), null);
  assert.strictEqual(vencida(t, '2027-01-31'), false);
  assert.strictEqual(vencida(t, '2027-02-01'), true);
  assert.throws(() => lerIbpt('a;b;c\n1;2;3'), /não é a tabela do IBPT/);
  // nota real: guaraná R$ 4,75 → "Fed. R$1,65 Est. R$1,19 Mun. R$0,00"
  const m = X.montarNFCe(
    {
      ambiente: 1, serie: 2, numero: 9, emissao: relogio, emitente, fonteTributos: 'IBPT 26.2.A',
      itens: [{ codigo: '675', ean: '7891991002561', nome: 'GUARANA ANTARTICA 1LT', ncm: '22021000', csosn: '500', unidade: 'UN', quantidade: 1, total: 4.75, tributos: percentuais(t, '22021000', 0) }],
      pagamentos: [{ forma: 'dinheiro', valor: 4.75 }],
    },
    () => 0.5,
  );
  assert.match(m.xml, /<imposto><vTotTrib>2\.84<\/vTotTrib><ICMS>/);
  assert.match(m.xml, /<vNF>4\.75<\/vNF><vTotTrib>2\.84<\/vTotTrib><\/ICMSTot>/);
  assert.match(m.xml, /<infCpl>Trib aprox R\$: 1,65 Federal, 1,19 Estadual e 0,00 Municipal\. Fonte: IBPT 26\.2\.A Documento emitido por ME ou EPP/);
});

test('Lei 12.741: com a tabela importada, a nota sai com os tributos e passa no esquema oficial', async () => {
  const t = sefaz((url, corpo) => retLote(chaveDe(corpo), 100));
  const e = novoEmissor(t);
  fs.writeFileSync(path.join(e.pasta, 'ibpt.json'), JSON.stringify(lerIbpt(csvIbpt())));
  const n = await e.emitir(venda);
  assert.strictEqual(n.status, 'autorizada');
  const enviNFe = t.pedidos[0].corpo.match(/<enviNFe[\s\S]*<\/enviNFe>/)[0];
  valida(enviNFe, 'enviNFe_v4.00.xsd');
  const dets = enviNFe.match(/<det [\s\S]*?<\/det>/g);
  // desconto de 1,22 rateado: arroz 12,98 − 0,27 = 12,71 → 7% + 12% = 2,42; queijo sem NCM na tabela; refri 26,97 − 0,57 = 26,40 → 34,74% + 25,05% = 15,78
  assert.match(dets[0], /<vTotTrib>2\.42<\/vTotTrib>/);
  assert.doesNotMatch(dets[1], /vTotTrib/);
  assert.match(dets[2], /<vTotTrib>15\.78<\/vTotTrib>/);
  assert.match(enviNFe, /<vTotTrib>18\.20<\/vTotTrib><\/ICMSTot>/);
  assert.match(enviNFe, /Fonte: IBPT\/empresometro\.com\.br 26\.2\.A/);
});

test('contador autorizado a baixar o XML (autXML), como no outro sistema da loja', async () => {
  const t = sefaz((url, corpo) => retLote(chaveDe(corpo), 100));
  const e = novoEmissor(t, { autXml: ['86.534.401/0001-47', '123'] });
  await e.emitir(venda);
  const enviNFe = t.pedidos[0].corpo.match(/<enviNFe[\s\S]*<\/enviNFe>/)[0];
  valida(enviNFe, 'enviNFe_v4.00.xsd');
  assert.match(enviNFe, /<\/dest><autXML><CNPJ>86534401000147<\/CNPJ><\/autXML><det nItem="1">/);
  assert.strictEqual(enviNFe.match(/<autXML>/g).length, 1, 'número inválido fica de fora');
});

test('QR Code versão 2 com o CSC da loja (o formato que o site da SEFAZ-RN lê)', async () => {
  const t = sefaz((url, corpo) => retLote(chaveDe(corpo), 100));
  const e = novoEmissor(t, { csc: { id: 1, token: 'ABC123TOKEN' } });
  const n = await e.emitir(venda);
  const sha = (x) => crypto.createHash('sha1').update(x).digest('hex').toUpperCase();
  assert.strictEqual(n.qr_code, `http://hom.nfce.set.rn.gov.br/consultarNFCe.aspx?p=${n.chave}|2|2|1|${sha(`${n.chave}|2|2|1ABC123TOKEN`)}`);
  valida(t.pedidos[0].corpo.match(/<enviNFe[\s\S]*<\/enviNFe>/)[0], 'enviNFe_v4.00.xsd');
  // produção usa o mesmo endereço do QR que já abre no outro sistema da loja
  assert.strictEqual(urlsDaUF('RN', 1, {}, true).qr, 'http://nfce.set.rn.gov.br/consultarNFCe.aspx');
  assert.strictEqual(urlsDaUF('RN', 1, {}, false).qr, 'https://nfce.sefaz.rn.gov.br/consultarNFCe.aspx');
  // contingência: dia, valor e o DigestValue em hexadecimal
  const ch = '24261212345678000195650010000000019123456780';
  const off = qrCode({ url: 'http://x/c.aspx', chave: ch, tpAmb: 1, tpEmis: 9, dhEmi: '2026-12-13T10:05:00-03:00', vNF: 57, csc: { id: 1, token: 'T' }, digest: 'ab=' }, cert);
  const corpo = `${ch}|2|1|13|57.00|61623D|1`;
  assert.strictEqual(off, `http://x/c.aspx?p=${corpo}|${sha(`${corpo}T`)}`);
});

test('sem internet: contingência offline e transmissão depois', async () => {
  let online = false;
  const t = sefaz((url, corpo) => {
    if (!online) throw new S.SemConexao('getaddrinfo ENOTFOUND');
    return retLote(chaveDe(corpo), 150, 'Autorizado o uso da NF-e, autorizacao fora de prazo');
  });
  const e = novoEmissor(t);
  const n = await e.emitir({ ...venda, cpf: undefined });
  assert.strictEqual(n.status, 'contingencia');
  assert.strictEqual(n.tp_emis, 9);
  assert.strictEqual(n.chave[34], '9');
  assert.strictEqual(t.pedidos.length, 1, 'sem consulta: o pedido nem saiu');
  // QR Code v3 de contingência: dia, valor, sem destinatário e assinatura que confere
  const m = n.qr_code.match(/\?p=(\d{44})\|3\|2\|13\|57\.00\|\|\|(.+)$/);
  assert.ok(m, n.qr_code);
  const assinatura = m[2];
  assert.ok(require('node:crypto').createVerify('RSA-SHA1').update(`${n.chave}|3|2|13|57.00||`).verify(cert.certPem, assinatura, 'base64'));
  assert.match(n.xml, /<tpEmis>9<\/tpEmis>[\s\S]*<dhCont>2026-12-13T10:0\d:00-03:00<\/dhCont><xJust>Sem conexao com a SEFAZ no momento da venda<\/xJust>/);
  valida(X.lote(n.xml, 1), 'enviNFe_v4.00.xsd');
  // ainda sem internet: nada muda
  assert.deepStrictEqual(await e.transmitirPendentes(), []);
  online = true;
  const [t1] = await e.transmitirPendentes();
  assert.strictEqual(t1.status, 'autorizada');
  assert.strictEqual(e.obter(n.chave).status, 'autorizada');
  assert.strictEqual(e.naoSincronizadas().length, 1);
  e.marcarSincronizadas([n.chave]);
  assert.strictEqual(e.naoSincronizadas().length, 0);
});

test('SEFAZ demorou (pode ter chegado): consulta antes; se não chegou, contingência', async () => {
  const t = sefaz((url, corpo) => {
    if (url.includes('Autorizacao')) throw Object.assign(new Error('A SEFAZ não respondeu a tempo'), { code: 'ETIMEDOUT' });
    return retConsulta(chaveDe(corpo), false);
  });
  const n = await novoEmissor(t).emitir(venda);
  assert.strictEqual(n.status, 'contingencia');
  assert.strictEqual(n.original, undefined, '217: sem dúvida');
  assert.match(t.pedidos[1].url, /NfeConsulta4/);
});

test('demorou e na verdade foi autorizada: fica a original', async () => {
  const t = sefaz((url, corpo) => {
    if (url.includes('Autorizacao')) throw Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' });
    return retConsulta(chaveDe(corpo), true);
  });
  const n = await novoEmissor(t).emitir(venda);
  assert.strictEqual(n.status, 'autorizada');
  assert.strictEqual(n.tp_emis, 1);
});

test('dúvida até o fim: contingência transmitida e a original autorizada é cancelada por substituição', async () => {
  let fase = 'venda';
  const t = sefaz((url, corpo) => {
    if (fase === 'venda') throw Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' });
    if (url.includes('Autorizacao')) return retLote(chaveDe(corpo), 100);
    if (url.includes('NfeConsulta')) return retConsulta(chaveDe(corpo), true);
    return `<retEnvEvento versao="1.00"><cStat>128</cStat><xMotivo>Lote de evento processado</xMotivo><retEvento versao="1.00"><infEvento><cStat>135</cStat><xMotivo>Evento registrado e vinculado a NF-e</xMotivo><nProt>324260000099999</nProt></infEvento></retEvento></retEnvEvento>`;
  });
  const e = novoEmissor(t);
  const n = await e.emitir(venda);
  assert.strictEqual(n.status, 'contingencia');
  assert.ok(n.original);
  fase = 'depois';
  const [r] = await e.transmitirPendentes();
  assert.strictEqual(r.status, 'autorizada');
  const ev = t.pedidos.find((p) => p.url.includes('recepcaoevento'));
  assert.ok(ev, 'mandou o evento');
  assert.match(ev.corpo, /<tpEvento>110112<\/tpEvento>/);
  assert.match(ev.corpo, new RegExp(`<chNFe>${n.original}</chNFe>[\\s\\S]*<chNFeRef>${n.chave}</chNFeRef>`));
  valida(ev.corpo.match(/<envEvento[\s\S]*<\/envEvento>/)[0], 'envEventoCancSubst_v1.00.xsd');
  const orig = e.obter(n.original);
  assert.strictEqual(orig.status, 'cancelada');
  assert.match(orig.xml, /^<nfeProc[\s\S]*<tpEmis>1<\/tpEmis>/);
  assert.match(orig.evento_xml, /<procEventoNFe/);
});

test('cancelar, inutilizar e status', async () => {
  const t = sefaz((url, corpo) => {
    if (url.includes('Autorizacao')) return retLote(chaveDe(corpo), 100);
    if (url.includes('recepcaoevento'))
      return `<retEnvEvento versao="1.00"><cStat>128</cStat><xMotivo>ok</xMotivo><retEvento versao="1.00"><infEvento><cStat>135</cStat><xMotivo>Evento registrado</xMotivo></infEvento></retEvento></retEnvEvento>`;
    if (url.includes('inutilizacao')) return `<retInutNFe versao="4.00"><infInut><cStat>102</cStat><xMotivo>Inutilizacao homologada</xMotivo><nProt>324260000077777</nProt></infInut></retInutNFe>`;
    return `<retConsStatServ versao="4.00"><cStat>107</cStat><xMotivo>Servico em Operacao</xMotivo></retConsStatServ>`;
  });
  const e = novoEmissor(t);
  const n = await e.emitir(venda);
  await assert.rejects(() => e.cancelar(n.chave, 'curta'), /15 a 255/);
  const c = await e.cancelar(n.chave, 'Cliente desistiu da compra');
  assert.strictEqual(c.status, 'cancelada');
  const evento = t.pedidos.at(-1).corpo.match(/<envEvento[\s\S]*<\/envEvento>/)[0];
  valida(evento, 'envEventoCancNFe_v1.00.xsd');
  assert.ok(assinaturaValida(evento, cert));
  const i = await e.inutilizar(5, 9, 'Numeracao pulada por falha no sistema');
  assert.strictEqual(i.protocolo, '324260000077777');
  assert.match(i.xml, /^<ProcInutNFe[\s\S]*<infInut[\s\S]*<\/ProcInutNFe>$/, 'devolve o XML para ir ao banco');
  valida(t.pedidos.at(-1).corpo.match(/<inutNFe[\s\S]*<\/inutNFe>/)[0], 'inutNFe_v4.00.xsd');
  assert.match(t.pedidos.at(-1).corpo, /Id="ID24261234567800019565001000000005000000009"/);
  assert.strictEqual(e.ultimoNumero(), 9, 'pula os inutilizados');
  assert.strictEqual((await e.emitir(venda)).numero, 10);
  assert.deepStrictEqual(await e.status(), { cStat: 107, motivo: 'Servico em Operacao' });
  valida(require('./xml.cjs').consStatus(2), 'consStatServ_v4.00.xsd');
  valida(require('./xml.cjs').consSituacao(2, n.chave), 'consSitNFe_v4.00.xsd');
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'xmls-'));
  assert.strictEqual(e.exportar(pasta, '2026-12'), 3, 'nota, cancelamento junto e a inutilização');
  assert.ok(fs.existsSync(path.join(pasta, `${n.chave}-cancelamento.xml`)));
  const inut = fs.readFileSync(path.join(pasta, 'inutilizacao-serie1_5-9.xml'), 'utf8');
  assert.match(inut, /^<ProcInutNFe [\s\S]*<inutNFe[\s\S]*<Signature[\s\S]*<retInutNFe[\s\S]*<nProt>324260000077777<\/nProt>/);
  // nota de teste não vai para o contador quando o ambiente é produção
  e.config.ambiente = 1;
  const pasta2 = fs.mkdtempSync(path.join(os.tmpdir(), 'xmls-'));
  assert.strictEqual(e.exportar(pasta2, '2026-12'), 0);
});

test('dado faltando não gasta número', async () => {
  const e = novoEmissor(sefaz(() => assert.fail('não devia chamar a SEFAZ')));
  await assert.rejects(() => e.emitir({ ...venda, itens: [{ ...venda.itens[0], ncm: '' }] }), /NCM/);
  assert.strictEqual(e.ultimoNumero(), 0);
});

test('dados faltando: avisa o que falta', () => {
  assert.throws(
    () => X.montarNFCe({ ambiente: 2, serie: 1, numero: 1, emissao: relogio, emitente: { ...emitente, ie: '' }, itens: [{ nome: 'Pão', ncm: '', quantidade: 1, total: 1 }], pagamentos: [{ forma: 'dinheiro', valor: 1 }] }),
    /inscrição estadual da loja, NCM de "Pão"/,
  );
  assert.throws(() => X.montarNFCe({ ...venda, ambiente: 2, serie: 1, numero: 1, emissao: relogio, emitente, pagamentos: [{ forma: 'pix', valor: 1 }] }), /não cobrem/);
});

test('HTTPS de verdade com o certificado da loja; porta fechada = sem conexão', async () => {
  const srv = certificado('localhost');
  const serverPem = { key: forge.pki.privateKeyToPem(srv.keys.privateKey), cert: forge.pki.certificateToPem(srv.cert) };
  let cnCliente;
  const server = https.createServer({ ...serverPem, requestCert: true, rejectUnauthorized: true, ca: [cert.certPem] }, (req, res) => {
    cnCliente = req.socket.getPeerCertificate().subject.CN;
    res.setHeader('Content-Type', 'application/soap+xml');
    res.end('<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><nfeResultMsg><retConsStatServ><cStat>107</cStat><xMotivo>Servico em Operacao</xMotivo></retConsStatServ></nfeResultMsg></soap:Body></soap:Envelope>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const porta = server.address().port;
  const transporte = S.transporteHttps(cert, { ca: [serverPem.cert] });
  const r = await transporte(`https://localhost:${porta}/ws`, '<x/>', 'acao');
  assert.match(r, /<cStat>107<\/cStat>/);
  assert.strictEqual(cnCliente, 'MERCADINHO TESTE LTDA:12345678000195');
  server.close();
  await assert.rejects(() => transporte(`https://localhost:${porta}/ws`, '<x/>', 'acao'), (e) => e instanceof S.SemConexao);
});
