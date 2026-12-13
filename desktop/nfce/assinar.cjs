// Assinatura digital do XML (padrão da SEFAZ: XMLDSig envelopado, C14N, RSA-SHA1) e a do QR Code.
'use strict';
const crypto = require('node:crypto');
const { SignedXml } = require('xml-crypto');

const C14N = 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315';

// assina o elemento <grupo Id="..."> e põe a <Signature> logo depois dele
function assinar(xml, grupo, cert) {
  const sig = new SignedXml({
    privateKey: cert.keyPem,
    publicCert: cert.certPem,
    canonicalizationAlgorithm: C14N,
    signatureAlgorithm: 'http://www.w3.org/2000/09/xmldsig#rsa-sha1',
  });
  sig.addReference({
    xpath: `//*[local-name(.)='${grupo}']`,
    transforms: ['http://www.w3.org/2000/09/xmldsig#enveloped-signature', C14N],
    digestAlgorithm: 'http://www.w3.org/2000/09/xmldsig#sha1',
  });
  sig.getKeyInfoContent = () =>
    `<X509Data><X509Certificate>${cert.certPem.replace(/-----[^-]+-----|\s/g, '')}</X509Certificate></X509Data>`;
  sig.computeSignature(xml, { location: { reference: `//*[local-name(.)='${grupo}']`, action: 'after' } });
  return sig.getSignedXml();
}

// QR Code v3 em contingência: o texto assinado com a chave do certificado (RSA-SHA1, base64)
function assinarTexto(texto, cert) {
  return crypto.createSign('RSA-SHA1').update(texto).sign(cert.keyPem, 'base64');
}

module.exports = { assinar, assinarTexto };
