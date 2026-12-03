/** Small, realistic snippets so people can see the scanner work in one click. */
export const SAMPLES: Record<string, string> = {
  typescript: `import { generateKeyPairSync, createSign, createHash } from "node:crypto";

// Generate an RSA key pair for signing invoices
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});

export function signInvoice(data: string) {
  const signer = createSign("RSA-SHA256");
  signer.update(data);
  return signer.sign(privateKey, "base64");
}

// Legacy checksum, kept for compatibility
export const checksum = (s: string) => createHash("md5").update(s).digest("hex");

// Session key agreement
const ecdh = crypto.createECDH("prime256v1");
`,
  python: `from cryptography.hazmat.primitives.asymmetric import rsa, ec, padding
from cryptography.hazmat.primitives import hashes
import hashlib

# Long-term signing key
private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)

# ECDH for session keys
peer_key = ec.generate_private_key(ec.SECP256R1())

def fingerprint(data: bytes) -> str:
    return hashlib.sha1(data).hexdigest()
`,
  go: `package main

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/tls"
)

func main() {
	key, _ := rsa.GenerateKey(rand.Reader, 2048)
	_ = key
	sig, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	_ = sig

	cfg := &tls.Config{
		MinVersion:       tls.VersionTLS12,
		CurvePreferences: []tls.CurveID{tls.CurveP256, tls.X25519},
	}
	_ = cfg
}
`,
  java: `import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import javax.crypto.Cipher;

public class Crypto {
  public static void main(String[] args) throws Exception {
    KeyPairGenerator kpg = KeyPairGenerator.getInstance("RSA");
    kpg.initialize(2048);
    var pair = kpg.generateKeyPair();

    Cipher des = Cipher.getInstance("DES/ECB/PKCS5Padding");
    MessageDigest md = MessageDigest.getInstance("SHA-1");
  }
}
`,
  nginx: `server {
    listen 443 ssl;
    server_name example.com;

    ssl_protocols TLSv1 TLSv1.1 TLSv1.2;
    ssl_ciphers HIGH:!aNULL:!MD5;
    ssl_ecdh_curve prime256v1;
    ssl_certificate /etc/ssl/example.crt;
}
`,
};
