const forge = require("node-forge");

// Legacy partner integration (2014). Generates a keypair per partner.
function partnerKeys() {
  const keys = forge.pki.rsa.generateKeyPair({ bits: 1024, e: 0x10001 }); // pqe-expect: rsa-1024@high
  const cert = forge.pki.createCertificate(); // pqe-expect: x509-rsa-cert@high
  cert.publicKey = keys.publicKey;
  return { keys, cert };
}

function legacyChecksumForSignature(payload) {
  const md = forge.md.md5.create(); // pqe-expect: md5@high
  md.update(payload);
  return md.digest().toHex();
}

module.exports = { partnerKeys, legacyChecksumForSignature };
