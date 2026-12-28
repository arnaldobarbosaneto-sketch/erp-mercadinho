// Monta os XML da NFC-e (modelo 65, leiaute 4.00) e dos pedidos à SEFAZ. Só texto: assinar e enviar ficam em outros arquivos.
'use strict';

const NS = 'http://www.portalfiscal.inf.br/nfe';
const UF_CODIGO = { RN: 24 };
const HOMOLOGACAO_ITEM = 'NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL';
// forma de pagamento do sistema → código da SEFAZ
const TPAG = { dinheiro: '01', credito: '03', debito: '04', fiado: '05', pix: '17' };

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
const tag = (nome, valor) => (valor === undefined || valor === null || valor === '' ? '' : `<${nome}>${esc(valor)}</${nome}>`);
const n2 = (v) => (Math.round(Number(v) * 100) / 100).toFixed(2);
const so = (s) => String(s ?? '').replace(/\D/g, '');
const cent = (v) => Math.round(Number(v) * 100);

// data e hora no fuso do RN (sem horário de verão): 2026-12-13T10:05:00-03:00
function dataHoraBR(d) {
  return `${new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 19)}-03:00`;
}

// dígito verificador da chave (módulo 11, pesos 2 a 9 da direita para a esquerda)
function digito(chave43) {
  let soma = 0;
  let peso = 2;
  for (let i = chave43.length - 1; i >= 0; i--) {
    soma += Number(chave43[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

function montarChave({ cUF, aamm, cnpj, serie, numero, tpEmis, cNF }) {
  const base = `${cUF}${aamm}${cnpj}65${String(serie).padStart(3, '0')}${String(numero).padStart(9, '0')}${tpEmis}${cNF}`;
  if (base.length !== 43) throw new Error('Chave de acesso com tamanho errado');
  return base + digito(base);
}

// código numérico aleatório (não pode ser igual ao número da nota)
function codigoNumerico(numero, aleatorio = Math.random) {
  for (;;) {
    const c = String(Math.floor(aleatorio() * 1e8)).padStart(8, '0');
    if (Number(c) !== Number(numero) && !/^(\d)\1{7}$/.test(c)) return c;
  }
}

// GTIN válido de circulação geral; códigos internos (começam com 2) e inválidos viram "SEM GTIN"
function gtin(codigo) {
  const c = so(codigo);
  if (![8, 12, 13, 14].includes(c.length) || /^0*$/.test(c) || (c.length === 13 && c[0] === '2')) return 'SEM GTIN';
  const dig = c.split('').map(Number);
  const dv = dig.pop();
  const soma = dig.reverse().reduce((t, d, i) => t + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (soma % 10)) % 10 === dv ? c : 'SEM GTIN';
}

// divide o desconto da venda entre os itens, proporcional ao valor (o último leva a sobra dos centavos)
function ratearDesconto(totais, desconto) {
  const d = cent(desconto);
  const soma = totais.reduce((t, v) => t + cent(v), 0);
  if (d <= 0 || soma <= 0) return totais.map(() => 0);
  let usado = 0;
  return totais.map((v, i) => {
    const parte = i === totais.length - 1 ? d - usado : Math.floor((cent(v) * d) / soma);
    usado += parte;
    return parte / 100;
  });
}

function validar(n) {
  const erros = [];
  const e = n.emitente ?? {};
  const end = e.endereco ?? {};
  if (!UF_CODIGO[end.uf]) erros.push('Por enquanto a nota só sai para lojas do RN');
  if (!/^\d{14}$/.test(so(e.cnpj))) erros.push('CNPJ da loja');
  if (!/^\d{2,14}$/.test(so(e.ie))) erros.push('inscrição estadual da loja');
  if (!e.razao) erros.push('razão social');
  for (const [k, r] of [['logradouro', 'rua'], ['numero', 'número do endereço'], ['bairro', 'bairro'], ['municipio', 'município']]) if (!end[k]) erros.push(r);
  if (!/^\d{7}$/.test(so(end.codMunicipio))) erros.push('código IBGE do município (7 números)');
  if (!/^\d{8}$/.test(so(end.cep))) erros.push('CEP');
  if (!n.itens?.length) erros.push('nenhum item');
  n.itens?.forEach((it, i) => {
    if (!/^\d{8}$/.test(so(it.ncm))) erros.push(`NCM de "${it.nome}" (item ${i + 1})`);
    if (!(Number(it.quantidade) > 0) || !(Number(it.total) > 0)) erros.push(`quantidade/valor de "${it.nome}"`);
  });
  if (n.cpf && !/^\d{11}$/.test(so(n.cpf))) erros.push('CPF do cliente');
  if (erros.length) throw new Error(`Falta ou está errado: ${erros.join(', ')}`);
}

/**
 * Monta a NFC-e ainda sem assinatura.
 * n = { ambiente: 1|2, serie, numero, emissao: Date, contingencia?: { dhCont: Date, xJust },
 *       emitente: { cnpj, ie, razao, fantasia, crt, endereco: { logradouro, numero, bairro, codMunicipio, municipio, uf, cep, fone } },
 *       cpf?, itens: [{ codigo, ean, nome, ncm, cest, cfop, csosn, origem, unidade, quantidade, total }],
 *       desconto, pagamentos: [{ forma, valor, bandeira?, autorizacao? }], troco, respTec?: { cnpj, contato, email, fone }, cNF? }
 */
function montarNFCe(n, aleatorio) {
  validar(n);
  const e = n.emitente;
  const end = e.endereco;
  const cUF = UF_CODIGO[end.uf];
  const tpEmis = n.contingencia ? 9 : 1;
  const dhEmi = dataHoraBR(n.emissao);
  const cNF = n.cNF ?? codigoNumerico(n.numero, aleatorio);
  const chave = montarChave({ cUF, aamm: dhEmi.slice(2, 4) + dhEmi.slice(5, 7), cnpj: so(e.cnpj), serie: n.serie, numero: n.numero, tpEmis, cNF });
  const homolog = Number(n.ambiente) === 2;

  const descontos = ratearDesconto(n.itens.map((i) => i.total), n.desconto ?? 0);
  // Lei 12.741: valor aproximado dos tributos por item, sobre o valor líquido (it.tributos = % [federal, estadual, municipal])
  const trib = n.itens.map((it, i) => {
    if (!it.tributos) return null;
    const liquido = cent(it.total) - cent(descontos[i]);
    return it.tributos.map((p) => Math.round((liquido * Number(p)) / 100));
  });
  const soma = (k) => trib.reduce((t, v) => t + (v ? v[k] : 0), 0);
  const totTrib = [soma(0), soma(1), soma(2)];
  const temTrib = trib.some(Boolean);
  const det = n.itens
    .map((it, i) => {
      const unidade = String(it.unidade || 'UN').toUpperCase().slice(0, 6);
      const q = Math.round(Number(it.quantidade) * 1e4) / 1e4;
      const vProd = n2(it.total);
      const vUn = (Number(vProd) / q).toFixed(10);
      const ean = gtin(it.ean);
      const csosn = String(it.csosn || '102');
      const icms =
        csosn === '500'
          ? `<ICMSSN500><orig>${Number(it.origem ?? 0)}</orig><CSOSN>500</CSOSN></ICMSSN500>`
          : `<ICMSSN102><orig>${Number(it.origem ?? 0)}</orig><CSOSN>${csosn}</CSOSN></ICMSSN102>`;
      return (
        `<det nItem="${i + 1}"><prod>` +
        tag('cProd', it.codigo || String(i + 1)) +
        `<cEAN>${ean}</cEAN>` +
        tag('xProd', homolog && i === 0 ? HOMOLOGACAO_ITEM : String(it.nome).slice(0, 120)) +
        `<NCM>${so(it.ncm)}</NCM>` +
        tag('CEST', so(it.cest) || undefined) +
        `<CFOP>${so(it.cfop) || (csosn === '500' ? '5405' : '5102')}</CFOP>` +
        tag('uCom', unidade) +
        `<qCom>${q.toFixed(4)}</qCom><vUnCom>${vUn}</vUnCom><vProd>${vProd}</vProd>` +
        `<cEANTrib>${ean}</cEANTrib>` +
        tag('uTrib', unidade) +
        `<qTrib>${q.toFixed(4)}</qTrib><vUnTrib>${vUn}</vUnTrib>` +
        (descontos[i] > 0 ? `<vDesc>${n2(descontos[i])}</vDesc>` : '') +
        `<indTot>1</indTot></prod>` +
        `<imposto>` +
        (trib[i] ? `<vTotTrib>${n2((trib[i][0] + trib[i][1] + trib[i][2]) / 100)}</vTotTrib>` : '') +
        `<ICMS>${icms}</ICMS>` +
        `<PIS><PISOutr><CST>49</CST><vBC>0.00</vBC><pPIS>0.0000</pPIS><vPIS>0.00</vPIS></PISOutr></PIS>` +
        `<COFINS><COFINSOutr><CST>49</CST><vBC>0.00</vBC><pCOFINS>0.0000</pCOFINS><vCOFINS>0.00</vCOFINS></COFINSOutr></COFINS>` +
        `</imposto></det>`
      );
    })
    .join('');

  const vProd = n.itens.reduce((t, it) => t + cent(it.total), 0);
  const vDesc = descontos.reduce((t, d) => t + cent(d), 0);
  const vNF = vProd - vDesc;
  const pagos = (n.pagamentos ?? []).filter((p) => cent(p.valor) > 0);
  const somaPag = pagos.reduce((t, p) => t + cent(p.valor), 0);
  if (somaPag < vNF) throw new Error('Os pagamentos não cobrem o total da nota');
  const troco = somaPag - vNF;
  if (troco > 0 && !pagos.some((p) => p.forma === 'dinheiro')) throw new Error('Troco só com pagamento em dinheiro');

  const pag =
    pagos
      .map((p) => {
        const t = TPAG[p.forma] ?? '99';
        return (
          `<detPag><tPag>${t}</tPag>` +
          (t === '99' ? tag('xPag', p.forma === 'troca' ? 'Vale troca' : String(p.forma)) : '') +
          `<vPag>${n2(p.valor)}</vPag>` +
          (['03', '04', '17'].includes(t) ? `<card><tpIntegra>2</tpIntegra>${tag('tBand', /^\d{2}$/.test(p.bandeira) ? p.bandeira : '')}${tag('cAut', String(p.autorizacao ?? '').slice(0, 40))}</card>` : '') +
          `</detPag>`
        );
      })
      .join('') + (troco > 0 ? `<vTroco>${n2(troco / 100)}</vTroco>` : '');

  const zeros = (lista) => lista.map((t) => `<${t}>0.00</${t}>`).join('');
  const total =
    `<total><ICMSTot>` +
    zeros(['vBC', 'vICMS', 'vICMSDeson', 'vFCP', 'vBCST', 'vST', 'vFCPST', 'vFCPSTRet']) +
    `<vProd>${n2(vProd / 100)}</vProd>` +
    zeros(['vFrete', 'vSeg']) +
    `<vDesc>${n2(vDesc / 100)}</vDesc>` +
    zeros(['vII', 'vIPI', 'vIPIDevol', 'vPIS', 'vCOFINS', 'vOutro']) +
    `<vNF>${n2(vNF / 100)}</vNF>` +
    (temTrib ? `<vTotTrib>${n2((totTrib[0] + totTrib[1] + totTrib[2]) / 100)}</vTotTrib>` : '') +
    `</ICMSTot></total>`;
  const reais = (c) => (c / 100).toFixed(2).replace('.', ',');
  const cpl = [
    temTrib ? `Trib aprox R$: ${reais(totTrib[0])} Federal, ${reais(totTrib[1])} Estadual e ${reais(totTrib[2])} Municipal. Fonte: ${n.fonteTributos || 'IBPT'}` : '',
    [1, 4].includes(Number(e.crt || 1)) ? 'Documento emitido por ME ou EPP optante pelo Simples Nacional.' : '',
  ].filter(Boolean);

  const rt = n.respTec;
  const xml =
    `<NFe xmlns="${NS}"><infNFe versao="4.00" Id="NFe${chave}">` +
    `<ide><cUF>${cUF}</cUF><cNF>${cNF}</cNF><natOp>VENDA</natOp><mod>65</mod><serie>${Number(n.serie)}</serie><nNF>${Number(n.numero)}</nNF>` +
    `<dhEmi>${dhEmi}</dhEmi><tpNF>1</tpNF><idDest>1</idDest><cMunFG>${so(end.codMunicipio)}</cMunFG><tpImp>4</tpImp><tpEmis>${tpEmis}</tpEmis>` +
    `<cDV>${chave.slice(-1)}</cDV><tpAmb>${homolog ? 2 : 1}</tpAmb><finNFe>1</finNFe><indFinal>1</indFinal><indPres>1</indPres><procEmi>0</procEmi>` +
    tag('verProc', n.versaoSistema || 'Ecila Sistemas') +
    (n.contingencia ? `<dhCont>${dataHoraBR(n.contingencia.dhCont)}</dhCont>${tag('xJust', n.contingencia.xJust)}` : '') +
    `</ide>` +
    `<emit><CNPJ>${so(e.cnpj)}</CNPJ>` +
    tag('xNome', e.razao) +
    tag('xFant', e.fantasia) +
    `<enderEmit>` +
    tag('xLgr', end.logradouro) +
    tag('nro', end.numero) +
    tag('xBairro', end.bairro) +
    `<cMun>${so(end.codMunicipio)}</cMun>` +
    tag('xMun', end.municipio) +
    `<UF>${end.uf}</UF><CEP>${so(end.cep)}</CEP><cPais>1058</cPais><xPais>BRASIL</xPais>` +
    (so(end.fone).length >= 6 ? `<fone>${so(end.fone)}</fone>` : '') +
    `</enderEmit><IE>${so(e.ie)}</IE><CRT>${Number(e.crt || 1)}</CRT></emit>` +
    (n.cpf ? `<dest><CPF>${so(n.cpf)}</CPF><indIEDest>9</indIEDest></dest>` : '') +
    // quem pode baixar o XML na SEFAZ além da loja (o contador)
    (n.autXml ?? [])
      .map(so)
      .filter((d) => d.length === 14 || d.length === 11)
      .slice(0, 10)
      .map((d) => `<autXML>${d.length === 14 ? `<CNPJ>${d}</CNPJ>` : `<CPF>${d}</CPF>`}</autXML>`)
      .join('') +
    det +
    total +
    `<transp><modFrete>9</modFrete></transp>` +
    `<pag>${pag}</pag>` +
    (cpl.length ? `<infAdic>${tag('infCpl', cpl.join(' '))}</infAdic>` : '') +
    (rt?.cnpj ? `<infRespTec><CNPJ>${so(rt.cnpj)}</CNPJ>${tag('xContato', rt.contato)}${tag('email', rt.email)}<fone>${so(rt.fone)}</fone></infRespTec>` : '') +
    `</infNFe></NFe>`;

  return { xml, chave, cNF, tpEmis, dhEmi, vNF: vNF / 100, troco: troco / 100 };
}

// infNFeSupl vai entre a infNFe e a assinatura (fora do que é assinado)
function inserirSupl(nfeAssinada, qrCode, urlChave) {
  const supl = `<infNFeSupl><qrCode>${qrCode.replace(/&/g, '&amp;')}</qrCode><urlChave>${esc(urlChave)}</urlChave></infNFeSupl>`;
  return nfeAssinada.replace('</infNFe><Signature', `</infNFe>${supl}<Signature`);
}

const lote = (nfe, idLote) => `<enviNFe xmlns="${NS}" versao="4.00"><idLote>${idLote}</idLote><indSinc>1</indSinc>${nfe}</enviNFe>`;
const consStatus = (tpAmb, cUF = 24) => `<consStatServ xmlns="${NS}" versao="4.00"><tpAmb>${tpAmb}</tpAmb><cUF>${cUF}</cUF><xServ>STATUS</xServ></consStatServ>`;
const consSituacao = (tpAmb, chave) => `<consSitNFe xmlns="${NS}" versao="4.00"><tpAmb>${tpAmb}</tpAmb><xServ>CONSULTAR</xServ><chNFe>${chave}</chNFe></consSitNFe>`;

// evento de cancelamento (110111) ou cancelamento por substituição (110112), ainda sem assinatura
function eventoCancelamento({ tpAmb, cnpj, chave, protocolo, justificativa, quando, substituta, verAplic = 'Ecila Sistemas' }) {
  const j = esc(justificativa);
  if (j.length < 15 || j.length > 255) throw new Error('A justificativa precisa ter de 15 a 255 letras');
  const tp = substituta ? '110112' : '110111';
  const id = `ID${tp}${chave}01`;
  const det = substituta
    ? `<detEvento versao="1.00"><descEvento>Cancelamento por substituicao</descEvento><cOrgaoAutor>${chave.slice(0, 2)}</cOrgaoAutor><tpAutor>1</tpAutor>${tag('verAplic', verAplic)}<nProt>${protocolo}</nProt><xJust>${j}</xJust><chNFeRef>${substituta}</chNFeRef></detEvento>`
    : `<detEvento versao="1.00"><descEvento>Cancelamento</descEvento><nProt>${protocolo}</nProt><xJust>${j}</xJust></detEvento>`;
  return {
    id,
    xml:
      `<evento xmlns="${NS}" versao="1.00"><infEvento Id="${id}"><cOrgao>${chave.slice(0, 2)}</cOrgao><tpAmb>${tpAmb}</tpAmb><CNPJ>${so(cnpj)}</CNPJ>` +
      `<chNFe>${chave}</chNFe><dhEvento>${dataHoraBR(quando)}</dhEvento><tpEvento>${tp}</tpEvento><nSeqEvento>1</nSeqEvento><verEvento>1.00</verEvento>${det}</infEvento></evento>`,
  };
}
const loteEvento = (eventoAssinado, idLote) => `<envEvento xmlns="${NS}" versao="1.00"><idLote>${idLote}</idLote>${eventoAssinado}</envEvento>`;

// inutilização de uma faixa de números que não vai ser usada
function inutilizacao({ tpAmb, cnpj, ano, serie, inicio, fim, justificativa, cUF = 24 }) {
  const j = esc(justificativa);
  if (j.length < 15 || j.length > 255) throw new Error('A justificativa precisa ter de 15 a 255 letras');
  if (!(inicio >= 1 && fim >= inicio)) throw new Error('Faixa de números inválida');
  const id = `ID${cUF}${String(ano).padStart(2, '0')}${so(cnpj)}65${String(serie).padStart(3, '0')}${String(inicio).padStart(9, '0')}${String(fim).padStart(9, '0')}`;
  return {
    id,
    xml:
      `<inutNFe xmlns="${NS}" versao="4.00"><infInut Id="${id}"><tpAmb>${tpAmb}</tpAmb><xServ>INUTILIZAR</xServ><cUF>${cUF}</cUF><ano>${String(ano).padStart(2, '0')}</ano>` +
      `<CNPJ>${so(cnpj)}</CNPJ><mod>65</mod><serie>${Number(serie)}</serie><nNFIni>${inicio}</nNFIni><nNFFin>${fim}</nNFFin><xJust>${j}</xJust></infInut></inutNFe>`,
  };
}

module.exports = {
  NS,
  TPAG,
  HOMOLOGACAO_ITEM,
  dataHoraBR,
  digito,
  montarChave,
  codigoNumerico,
  gtin,
  ratearDesconto,
  montarNFCe,
  inserirSupl,
  lote,
  consStatus,
  consSituacao,
  eventoCancelamento,
  loteEvento,
  inutilizacao,
};
