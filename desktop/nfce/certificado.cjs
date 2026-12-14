// Lê o certificado digital A1 (.pfx) da loja: chave, certificado, CNPJ e validade.
'use strict';
const forge = require('node-forge');

function lerCertificado(pfx, senha) {
  let p12;
  try {
    const asn1 = forge.asn1.fromDer(forge.util.createBuffer(Buffer.from(pfx).toString('binary')));
    p12 = forge.pkcs12.pkcs12FromAsn1(asn1, false, senha);
  } catch {
    throw new Error('Não foi possível abrir o certificado: confira o arquivo e a senha');
  }
  const chaves = [
    ...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? []),
    ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? []),
  ];
  const certs = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [];
  const chave = chaves[0]?.key;
  if (!chave) throw new Error('O arquivo não tem a chave privada do certificado');
  // o certificado da loja é o que combina com a chave (o resto é a cadeia da certificadora)
  const meu = certs.find((c) => c.cert && c.cert.publicKey.n?.equals?.(chave.n)) ?? certs[0];
  if (!meu) throw new Error('O arquivo não tem o certificado');
  const cert = meu.cert;
  const cn = cert.subject.getField('CN')?.value ?? '';
  // e-CNPJ: o CNPJ vem depois de ":" no nome (padrão ICP-Brasil) ou no OID 2.16.76.1.3.3
  let cnpj = (cn.match(/:(\d{14})\b/) ?? [])[1];
  if (!cnpj) {
    const ext = cert.getExtension('subjectAltName');
    const m = ext && JSON.stringify(ext).match(/2\.16\.76\.1\.3\.3[^0-9]*(\d{14})/);
    cnpj = m?.[1];
  }
  return {
    keyPem: forge.pki.privateKeyToPem(chave),
    certPem: forge.pki.certificateToPem(cert),
    nome: cn.split(':')[0],
    cnpj: cnpj ?? null,
    validoAte: cert.validity.notAfter,
  };
}

module.exports = { lerCertificado };
