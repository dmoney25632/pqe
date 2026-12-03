"use strict";
const crypto = require("node:crypto");
const fs = require("node:fs");

const LEGACY_KEY_BITS = 1024;

// Service identity keys. TODO: rotate to something stronger.
function createServiceKeys() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { // pqe-expect: rsa-1024@high
    modulusLength: LEGACY_KEY_BITS,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  return { publicKey, privateKey };
}

function createSigningKeys() {
  return crypto.generateKeyPairSync("rsa", { modulusLength: 4096 }); // pqe-expect: rsa@high
}

function createEcKeys() {
  return crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }); // pqe-expect: ecdsa@high
}

function createSessionKeyPair() {
  return crypto.generateKeyPairSync("x25519"); // pqe-expect: x25519@critical
}

function deriveSharedSecret(peerPublicKey) {
  const ecdh = crypto.createECDH("prime256v1"); // pqe-expect: ecdh@critical
  ecdh.generateKeys();
  return ecdh.computeSecret(peerPublicKey);
}

function wrapDataKey(recipientPem, dataKey) {
  return crypto.publicEncrypt( // pqe-expect: rsa@critical
    { key: recipientPem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
    dataKey,
  );
}

function encryptRecord(key, plaintext) {
  const cipher = crypto.createCipheriv("aes-128-ecb", key, null); // pqe-expect: aes-ecb@high
  return Buffer.concat([cipher.update(plaintext), cipher.final()]);
}

function encryptLegacy(key, iv, plaintext) {
  const cipher = crypto.createCipheriv("des-ede3-cbc", key, iv); // pqe-expect: 3des@high
  return Buffer.concat([cipher.update(plaintext), cipher.final()]);
}

function encryptBackup(key, iv, plaintext) {
  const cipher = crypto.createCipheriv("aes-128-gcm", key, iv); // pqe-expect: aes-128@low
  return Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
}

function hashPassword(password, salt) {
  return crypto.createHash("md5").update(salt + password).digest("hex"); // pqe-expect: md5@high
}

function signReceipt(privateKey, receipt) {
  const signer = crypto.createSign("RSA-SHA1"); // pqe-expect: rsa@high sha1@high
  signer.update(receipt);
  return signer.sign(privateKey, "base64");
}

function makeResetToken() {
  const resetToken = Math.random().toString(36).slice(2); // pqe-expect: insecure-random@high
  return resetToken;
}

module.exports = { createServiceKeys, createSigningKeys, createEcKeys, createSessionKeyPair, deriveSharedSecret, wrapDataKey, encryptRecord, encryptLegacy, encryptBackup, hashPassword, signReceipt, makeResetToken, fs };
