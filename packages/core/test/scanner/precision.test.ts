import { describe, expect, it } from "vitest";
import { scanFiles } from "../../src/scanner";
import type { Finding } from "../../src/types";

const run = (path: string, content: string) => scanFiles([{ path, content }]).findings;
const actionable = (fs: Finding[]) => fs.filter((f) => f.severity !== "info");
const ids = (fs: Finding[]) => fs.map((f) => f.algorithmId).sort();

describe("comments, docs and look-alike words are not findings", () => {
  const cases: [string, string][] = [
    ["a.js", `// crypto.generateKeyPairSync('rsa', { modulusLength: 1024 })\n/* crypto.createHash('md5') */\nconst x = 1;`],
    ["a.ts", `/**\n * Example: jwt.sign(p, k, { algorithm: 'RS256' })\n * crypto.createECDH('prime256v1')\n */\nexport const rsaDocs = "see RSA docs";`],
    ["a.py", `"""Use rsa.generate_private_key(public_exponent=65537, key_size=1024)."""\n# hashlib.md5(password)\nimport os\n`],
    ["a.go", `package main\n// rsa.GenerateKey(rand.Reader, 1024)\n/* md5.Sum(b) */\nfunc main() {}\n`],
    ["A.java", `class A {\n  // KeyPairGenerator.getInstance("RSA")\n  /* Cipher.getInstance("AES/ECB/PKCS5Padding") */\n}\n`],
    ["A.cs", `// RSA.Create(1024)\n/* MD5.Create() */\nclass A {}\n`],
    ["a.rs", `// RsaPrivateKey::new(&mut rng, 1024)\n/* outer /* nested */ Oaep::new::<Sha256>() */\nfn main() {}\n`],
    ["a.php", `<?php\n# openssl_pkey_new()\n// md5($password)\n/* openssl_public_encrypt() */\n`],
    ["a.rb", `# OpenSSL::PKey::RSA.new(1024)\n=begin\nOpenSSL::Cipher.new("des-ede3-cbc")\n=end\nputs 1\n`],
    ["a.sh", `#!/bin/sh\n# ssh-keygen -t rsa -b 1024\necho done\n`],
    ["nginx.conf", `# ssl_protocols TLSv1 TLSv1.1;\nssl_protocols TLSv1.2 TLSv1.3;\n`],
    ["README.md", "We use `crypto.generateKeyPairSync('rsa')` and MD5.\n-----BEGIN RSA PRIVATE KEY-----\nMIIBOgIBAAJBAKj34GkxFhD90vcNLYLInFEX6Ppy1tPf9Cnzj4p4WGeKLs1Pt8Qu\n-----END RSA PRIVATE KEY-----\n"],
    ["notes.txt", `RSA_generate_key_ex(rsa, 1024, e, NULL)`],
  ];
  for (const [path, content] of cases) {
    it(`ignores crypto mentioned only in comments/docs: ${path}`, () => {
      expect(run(path, content)).toEqual([]);
    });
  }

  it("does not match 'rsa' / 'des' / 'ec' inside other words or identifiers", () => {
    const js = `const parsable = universal.traversal(rehearsal);\nconst rsa = 3; const desc = "describes ecosystem"; const ecdsaLike = rsa + 1;\nfunction design(des) { return des; }\n`;
    expect(run("w.js", js)).toEqual([]);
    const py = `universal = "parsable"\nrsa = None\ndes = describe()\n`;
    expect(run("w.py", py)).toEqual([]);
  });

  it("is not confused by quotes inside JS regex literals", () => {
    const js = `const crypto = require("crypto");\nconst re = /'"/g;\nconst k = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });\n`;
    expect(ids(run("r.js", js))).toEqual(["rsa"]);
  });

  it("ignores PEM header strings in parsers (no key body)", () => {
    const js = `if (pem.startsWith("-----BEGIN RSA PRIVATE KEY-----")) { parse(pem); }\nconst H = '-----BEGIN CERTIFICATE-----';\n`;
    expect(run("p.js", js)).toEqual([]);
  });

  it("does not flag Math.random / random for non-secret uses", () => {
    expect(run("m.js", `const color = Math.floor(Math.random() * 360);\nconst items = list.sort(() => Math.random() - 0.5);\n`)).toEqual([]);
    expect(run("m.py", `import random\nshard = random.randint(0, 15)\nrandom.shuffle(rows)\n`)).toEqual([]);
  });

  it("flags Math.random / random used for secrets", () => {
    expect(ids(run("t.js", `const sessionToken = Math.random().toString(36);\n`))).toEqual(["insecure-random"]);
    expect(ids(run("t.py", `import random\napi_key = "".join(random.choice(ALPHABET) for _ in range(32))\n`))).toEqual(["insecure-random"]);
  });

  it("does not report Python random when the secrets module is used", () => {
    expect(run("s.py", `import secrets\ntoken = secrets.token_hex(32)\n`)).toEqual([]);
  });
});

describe("hash context", () => {
  it("lowers MD5 used for ETags and cache keys", () => {
    const fs = run("c.js", `const crypto = require("crypto");\nconst etag = crypto.createHash("md5").update(body).digest("hex");\n`);
    expect(fs).toHaveLength(1);
    expect(fs[0]!.severity).toBe("low");
    expect(fs[0]!.confidence).toBe("low");
  });

  it("keeps MD5 for passwords high even next to cache words", () => {
    const fs = run("c.js", `const crypto = require("crypto");\n// cache the password hash\nconst h = crypto.createHash("md5").update(password).digest("hex");\n`);
    expect(fs[0]!.severity).toBe("high");
  });

  it("lowers hashlib.md5(usedforsecurity=False)", () => {
    const fs = run("h.py", `import hashlib\nd = hashlib.md5(data, usedforsecurity=False).hexdigest()\n`);
    expect(fs[0]!.severity).toBe("low");
  });
});

describe("algorithm decoding", () => {
  it("Java: 'AES' alone means ECB; RSA/ECB is RSA, not AES-ECB", () => {
    expect(ids(run("A.java", `Cipher a = Cipher.getInstance("AES");\n`))).toEqual(["aes-ecb"]);
    expect(ids(run("B.java", `Cipher b = Cipher.getInstance("RSA/ECB/PKCS1Padding");\n`))).toEqual(["rsa"]);
    expect(ids(run("C.java", `Cipher c = Cipher.getInstance("AES/GCM/NoPadding");\n`))).toEqual([]);
  });

  it("JWT: HS256 is safe info, RS256/ES256 are flagged", () => {
    const fs = run("j.js", `const jwt = require("jsonwebtoken");\njwt.sign(p, s, { algorithm: "HS256" });\njwt.verify(t, k, { algorithms: ["RS256", "ES384"] });\n`);
    expect(ids(fs)).toEqual(["jwt-es256", "jwt-hs256", "jwt-rs256"]);
    expect(fs.find((f) => f.algorithmId === "jwt-hs256")!.severity).toBe("info");
  });

  it("Go: CurvePreferences with X25519MLKEM768 is pq-safe; without it is critical", () => {
    const good = run("g.go", `package main\nimport "crypto/tls"\nvar c = &tls.Config{CurvePreferences: []tls.CurveID{tls.X25519MLKEM768, tls.X25519}}\n`);
    expect(actionable(good)).toEqual([]);
    expect(ids(good)).toEqual(["x25519mlkem768"]);
    const bad = run("g.go", `package main\nimport "crypto/tls"\nvar c = &tls.Config{CurvePreferences: []tls.CurveID{tls.X25519}}\n`);
    expect(bad[0]!.severity).toBe("critical");
    expect(bad[0]!.message).toMatch(/turns off Go's default post-quantum/);
  });

  it("nginx: PQ group list is pq-safe, classical list is critical", () => {
    expect(ids(run("nginx.conf", "ssl_ecdh_curve X25519MLKEM768:X25519;\n"))).toEqual(["x25519mlkem768"]);
    expect(run("nginx.conf", "ssl_ecdh_curve X25519:prime256v1;\n")[0]!.severity).toBe("critical");
    expect(run("nginx.conf", "ssl_ecdh_curve auto;\n")).toEqual([]);
  });

  it("an import alone is low confidence and dropped when a call site exists", () => {
    const onlyImport = run("i.py", `from cryptography.hazmat.primitives.asymmetric import rsa\n`);
    expect(onlyImport).toHaveLength(1);
    expect(onlyImport[0]!.confidence).toBe("low");
    expect(onlyImport[0]!.severity).toBe("medium");
    const withCall = run("i.py", `from cryptography.hazmat.primitives.asymmetric import rsa\nk = rsa.generate_private_key(public_exponent=65537, key_size=3072)\n`);
    expect(withCall.map((f) => `${f.line}:${f.algorithmId}`)).toEqual(["2:rsa"]);
  });

  it("one call is one finding (no import + call + option duplicates)", () => {
    const fs = run("d.js", `const crypto = require("node:crypto");\nconst { publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });\n`);
    expect(fs).toHaveLength(1);
  });

  it("detects PQ usage as pq-safe info", () => {
    const fs = run("k.ts", `import { ml_kem1024 } from "@noble/post-quantum/ml-kem.js";\nconst { publicKey } = ml_kem1024.keygen();\n`);
    expect(fs.map((f) => [f.algorithmId, f.quantumRisk, f.severity])).toEqual([["ml-kem-1024", "pq-safe", "info"]]);
    const java = run("P.java", `KeyPairGenerator g = KeyPairGenerator.getInstance("ML-KEM-768");\n`);
    expect(ids(java)).toEqual(["ml-kem-768"]);
    const py = run("o.py", `import oqs\nkem = oqs.KeyEncapsulation("Kyber768")\n`);
    expect(ids(py)).toEqual(["ml-kem-768"]);
  });
});
