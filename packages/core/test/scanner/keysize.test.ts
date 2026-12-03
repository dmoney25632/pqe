import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { scanFiles } from "../../src/scanner";

const one = (path: string, content: string) => {
  const fs = scanFiles([{ path, content }]).findings.filter((f) => f.algorithmId === "rsa" || f.algorithmId === "rsa-1024" || f.algorithmId === "ssh-rsa" || f.algorithmId === "x509-rsa-cert");
  expect(fs.length, `${path}: ${JSON.stringify(scanFiles([{ path, content }]).findings.map((f) => f.algorithmId))}`).toBe(1);
  return fs[0]!;
};

describe("RSA key size extraction", () => {
  const cases: [string, string, string, number][] = [
    ["a.js", `const c = require("crypto");\nc.generateKeyPairSync("rsa", { modulusLength: 1024 });`, "rsa-1024", 1024],
    ["b.js", `const c = require("crypto");\nconst BITS = 3072;\nc.generateKeyPair("rsa", { modulusLength: BITS }, cb);`, "rsa", 3072],
    ["c.ts", `const subtle = crypto.subtle;\nsubtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 1024, hash: "SHA-256" }, true, ["sign"]);`, "rsa-1024", 1024],
    ["d.js", `const forge = require("node-forge");\nforge.pki.rsa.generateKeyPair(512);`, "rsa-1024", 512],
    ["e.py", `from cryptography.hazmat.primitives.asymmetric import rsa\nrsa.generate_private_key(public_exponent=65537, key_size=4096)`, "rsa", 4096],
    ["f.py", `from Crypto.PublicKey import RSA\nkey = RSA.generate(1024)`, "rsa-1024", 1024],
    ["g.go", `package main\nimport "crypto/rsa"\nconst bits = 1024\nfunc k() { rsa.GenerateKey(rand.Reader, bits) }`, "rsa-1024", 1024],
    ["H.java", `class H { static final int KEY_SIZE = 4096;\n void k() throws Exception { KeyPairGenerator g = KeyPairGenerator.getInstance("RSA");\n g.initialize(KEY_SIZE); } }`, "rsa", 4096],
    ["I.cs", `var r = new RSACryptoServiceProvider(1024);`, "rsa-1024", 1024],
    ["j.rs", `let k = RsaPrivateKey::new(&mut rng, 1024)?;`, "rsa-1024", 1024],
    ["k.c", `#include <openssl/rsa.h>\nRSA *r = RSA_generate_key(1024, RSA_F4, NULL, NULL);`, "rsa-1024", 1024],
    ["l.c", `#include <openssl/evp.h>\nEVP_PKEY_CTX_set_rsa_keygen_bits(ctx, 3072);`, "rsa", 3072],
    ["m.php", `<?php\n$k = openssl_pkey_new(['private_key_bits' => 1024]);`, "rsa-1024", 1024],
    ["n.rb", `k = OpenSSL::PKey::RSA.new(1024)`, "rsa-1024", 1024],
    ["o.sh", `openssl genrsa -out k.pem 4096`, "rsa", 4096],
    ["p.sh", `ssh-keygen -t rsa -b 1024 -f id`, "rsa-1024", 1024],
    ["main.tf", `resource "tls_private_key" "k" {\n  algorithm = "RSA"\n  rsa_bits  = 1024\n}`, "rsa-1024", 1024],
  ];
  for (const [path, content, alg, bits] of cases) {
    it(`${path} -> ${alg} ${bits}`, () => {
      const f = one(path, content);
      expect(f.algorithmId).toBe(alg);
      expect(f.title).toContain(`RSA-${bits}`);
      if (alg === "rsa-1024") expect(f.quantumRisk).toBe("classically-broken");
    });
  }

  it("does not guess a size it cannot see", () => {
    const f = one("q.js", `const c = require("crypto");\nc.generateKeyPairSync("rsa", { modulusLength: opts.bits });`);
    expect(f.algorithmId).toBe("rsa");
    expect(f.title).toBe("RSA key generation");
  });
});

describe("PEM key material", () => {
  it("parses an embedded PKCS#8 private key for type and size, without leaking it", () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 1024, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
    const r = scanFiles([{ path: "keys/dev.key", content: privateKey }]);
    expect(r.findings).toHaveLength(1);
    const f = r.findings[0]!;
    expect(f.algorithmId).toBe("rsa-1024");
    expect(f.primitive).toBe("key-material");
    expect(f.snippet).toBe("-----BEGIN PRIVATE KEY-----");
    expect(JSON.stringify(r)).not.toContain(privateKey.split("\n")[1]!);
  });

  it("parses a PEM embedded in a JS string with \\n escapes", () => {
    const { publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256", publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
    const js = `const PUB = "${publicKey.trim().replace(/\n/g, "\\n")}";\n`;
    const fs = scanFiles([{ path: "src/pub.js", content: js }]).findings;
    expect(fs.map((f) => [f.algorithmId, f.severity])).toEqual([["ecdsa", "medium"]]);
    expect(fs[0]!.snippet).toBe("-----BEGIN PUBLIC KEY-----");
  });

  it("reads OpenSSH public keys and reports RSA modulus size", () => {
    const { publicKey } = generateKeyPairSync("rsa", { modulusLength: 1024 });
    const jwk = publicKey.export({ format: "jwk" }) as { n: string; e: string };
    const mpint = (b64u: string) => {
      let b = Buffer.from(b64u, "base64url");
      if (b[0]! & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
      const len = Buffer.alloc(4);
      len.writeUInt32BE(b.length);
      return Buffer.concat([len, b]);
    };
    const str = (s: string) => { const l = Buffer.alloc(4); l.writeUInt32BE(s.length); return Buffer.concat([l, Buffer.from(s)]); };
    const blob = Buffer.concat([str("ssh-rsa"), mpint(jwk.e), mpint(jwk.n)]).toString("base64");
    const fs = scanFiles([{ path: "authorized_keys", content: `ssh-rsa ${blob} old@laptop\n` }]).findings;
    expect(fs.map((f) => f.algorithmId)).toEqual(["rsa-1024"]);
    expect(fs[0]!.snippet).toBe("ssh-rsa AAAA...");
  });
});
