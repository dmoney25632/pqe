/**
 * Regressions from the real-world precision/recall review: each block is a false-positive or
 * false-negative class seen when scanning real projects, site-packages and node_modules.
 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { scan, scanFiles } from "../../src/scanner";
import { composeTitle } from "../../src/scanner/engine";
import { sanitizeSnippet } from "../../src/scanner/text";
import { toCBOM, toMarkdown, toSARIF } from "../../src/report";
import type { Finding } from "../../src/types";

const run = (path: string, content: string) => scanFiles([{ path, content }]).findings;
const by = (fs: Finding[], id: string) => fs.filter((f) => f.algorithmId === id);
const CERT = readFileSync(join(__dirname, "../../../../fixtures/vulnerable-app/certs/server.crt"), "utf8");

describe("titles and messages read as English", () => {
  const repeated = (s: string) => /\b(\w+)\s+\1\b/i.test(s) || /certificate\b.*\bcertificate\b/i.test(s);

  it("composes algorithm names and operations without doubled words", () => {
    expect(composeTitle("SSH RSA key", "SSH public key")).toBe("SSH RSA public key");
    expect(composeTitle("SSH RSA key", "key generation")).toBe("SSH RSA key generation");
    expect(composeTitle("X.509 certificate (EC key)", "certificate")).toBe("X.509 certificate (EC key)");
    expect(composeTitle("X.509 certificate (RSA-2048 key)", "certificate")).toBe("X.509 certificate (RSA-2048 key)");
    expect(composeTitle("SSH Ed25519 key", "OpenSSH private key")).toBe("SSH Ed25519 private key");
    expect(composeTitle("JWT RSA signature (RS*/PS*)", "JWT signing")).toBe("JWT RSA signature (RS*/PS*)");
    expect(composeTitle("RSA-2048", "key generation")).toBe("RSA-2048 key generation");
    expect(composeTitle("HMAC-SHA-256", "MAC")).toBe("HMAC-SHA-256 MAC");
  });

  it("never repeats words in real findings (keys, certificates, SSH, JWT)", () => {
    const files = [
      { path: "certs/server.crt", content: CERT },
      { path: "keys/id.pub", content: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl user@host\n" },
      { path: "sshd_config", content: "HostKey /etc/ssh/ssh_host_rsa_key\nHostKeyAlgorithms ssh-ed25519,rsa-sha2-512\n" },
      { path: "a.py", content: "import paramiko\nk = paramiko.RSAKey.generate(bits=4096)\nj = paramiko.ECDSAKey.generate()\n" },
      { path: "a.go", content: 'package main\nimport "golang.org/x/crypto/ssh"\nvar a = ssh.KeyAlgoRSA\n' },
      { path: "jwt.js", content: 'const jwt = require("jsonwebtoken");\njwt.sign(p, k, { algorithm: "RS256" });\n' },
    ];
    const fs = scanFiles(files).findings;
    expect(fs.length).toBeGreaterThan(5);
    for (const f of fs) {
      expect(repeated(f.title), f.title).toBe(false);
      expect(/\bkey key\b|\bkeys keys\b/i.test(f.message), f.message).toBe(false);
    }
    const cert = fs.find((f) => f.file === "certs/server.crt" && f.primitive === "certificate")!;
    expect(cert.title).toMatch(/^X\.509 certificate \(RSA-\d+ key\)$/);
    expect(cert.keyBits).toBeGreaterThanOrEqual(2048);
  });
});

describe("SSH key exchange ids", () => {
  it("reports mlkem768x25519-sha256 as the SSH hybrid, not the TLS group", () => {
    const fs = run("sshd_config", "KexAlgorithms mlkem768x25519-sha256,sntrup761x25519-sha512@openssh.com,curve25519-sha256\n");
    expect(fs.map((f) => f.algorithmId)).toEqual(["ssh-mlkem768x25519"]);
    expect(fs[0]!.quantumRisk).toBe("pq-safe");
    expect(run("ssh.go", 'package main\nvar kex = []string{"mlkem768x25519-sha256"}\n').map((f) => f.algorithmId)).toEqual(["ssh-mlkem768x25519"]);
  });

  it("keeps SSH Ed25519 / ECDSA / RSA public keys at the same (medium) severity", () => {
    const pub = [
      "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl a",
      "ecdsa-sha2-nistp256 AAAAE2VjZHNhLXNoYTItbmlzdHAyNTYAAAAIbmlzdHAyNTYAAABBBEmKSENjQEezOmxkZMy7opKgwFB9nkt5YRrYMjNuG5N87uRgg6CLrbo5wAdT/y6v0mKV0U2w0WZ2YB/++Tpockg= b",
    ].join("\n");
    const fs = run("authorized_keys", pub);
    expect(fs.map((f) => f.severity)).toEqual(["medium", "medium"]);
  });
});

describe("non-security hashes are lowered", () => {
  it("lowers SHA-1 in the etag library (multi-line chain, truncated digest)", () => {
    const etag = `'use strict'\nvar crypto = require('crypto')\nfunction entitytag (entity) {\n  var hash = crypto\n    .createHash('sha1')\n    .update(entity, 'utf8')\n    .digest('base64')\n    .substring(0, 27)\n  return hash\n}\n`;
    const [f] = by(run("index.js", etag), "sha1");
    expect(f!.severity).toBe("low");
    expect(f!.confidence).toBe("low");
  });

  it("lowers truncated digests used as ids and version stamps", () => {
    const cases: [string, string][] = [
      ["v.ts", `import { createHash } from "node:crypto";\nconst V = Object.fromEntries(L.map((l) => [l, createHash("sha1").update(JSON.stringify(D[l])).digest("hex").slice(0, 12)]));\n`],
      ["s.mts", `import { createHash } from "node:crypto";\nfunction seedId(key: string): string {\n  const h = createHash("sha1").update(\`demo:\${key}\`).digest("hex");\n  return \`\${h.slice(0, 8)}-\${h.slice(8, 12)}\`;\n}\n`],
      ["k.py", `import hashlib\ndef finding_key(path, rule, text):\n    return hashlib.sha1(f"{path}{rule}{text}".encode()).hexdigest()[:16]\n`],
      ["g.py", `import hashlib\ndef lock_hash(tree):\n    path = tree / "package-lock.json"\n    return hashlib.sha1(path.read_bytes()).hexdigest()\n`],
      ["c.py", `import hashlib\nclass C:\n    def _generate_cache_key(self, start_url, session_name):\n        input_str = start_url\n        if session_name is not None:\n            input_str = session_name\n        return hashlib.sha1(input_str.encode('utf-8')).hexdigest()\n`],
      ["R.cs", `class R {\n    public static string LineFingerprint(Row line)\n    {\n        var text = line.A + "|" + line.B;\n        var hash = MD5.HashData(Encoding.UTF8.GetBytes(text));\n        return Convert.ToHexStringLower(hash.AsSpan(0, 6));\n    }\n}\n`],
    ];
    for (const [path, content] of cases) {
      const fs = run(path, content).filter((f) => f.algorithmId === "sha1" || f.algorithmId === "md5");
      expect(fs.length, path).toBe(1);
      expect(fs[0]!.severity, path).toBe("low");
    }
  });

  it("does not lower a hash keyed on a secret even inside a cache helper", () => {
    const fs = run("t.py", `import hashlib\ndef cache_token(token):\n    return hashlib.md5(token.encode()).hexdigest()[:16]\n`);
    expect(by(fs, "md5")[0]!.severity).toBe("high");
  });
});

describe("password hashing", () => {
  it("flags SHA-256 / MD5 of a password as high with an Argon2id remediation", () => {
    const js = run("p.js", `const crypto = require("crypto");\nconst h = crypto.createHash("sha256").update(password).digest("hex");\n`);
    const f = by(js, "sha-256")[0]!;
    expect(f.severity).toBe("high");
    expect(f.remediation.summary).toMatch(/Argon2id/);
    expect(f.remediation.replaceWith).toContain("argon2");
    const py = run("p.py", `import hashlib\nstored = hashlib.md5(user_pwd.encode()).hexdigest()\n`);
    expect(by(py, "md5")[0]!.severity).toBe("high");
    expect(by(py, "md5")[0]!.remediation.summary).toMatch(/Argon2id/);
    const go = run("p.go", `package main\nimport "crypto/sha1"\nfunc f(passphrase []byte) { _ = sha1.Sum(passphrase) }\n`);
    expect(by(go, "sha1")[0]!.remediation.summary).toMatch(/Argon2id/);
  });

  it("does not treat ordinary data as a password", () => {
    const fs = run("d.js", `const crypto = require("crypto");\nconst h = crypto.createHash("sha256").update(body).digest("hex");\nconst bypass = 1; const compass = 2;\n`);
    expect(by(fs, "sha-256")[0]!.severity).toBe("info");
  });
});

describe("Python precision and recall", () => {
  it("ignores ssl protocol constants used as lookup-table keys or in comparisons", () => {
    const urllib3 = `import ssl\nimport OpenSSL.SSL\n_openssl_versions = {\n    ssl.PROTOCOL_TLSv1: OpenSSL.SSL.TLSv1_METHOD,\n}\n_openssl_versions[ssl.PROTOCOL_SSLv3] = OpenSSL.SSL.SSLv3_METHOD\n_map = {\n    ssl.TLSVersion.TLSv1: _OP_NO_SSLv2,\n}\nif version == ssl.PROTOCOL_TLSv1_1:\n    pass\n`;
    expect(by(run("urllib3/contrib/pyopenssl.py", urllib3), "tls-legacy")).toEqual([]);
  });

  it("still flags selecting a legacy protocol", () => {
    const fs = run("c.py", `import ssl\nctx = ssl.SSLContext(ssl.PROTOCOL_TLSv1)\nctx.minimum_version = ssl.TLSVersion.TLSv1_1\n`);
    expect(by(fs, "tls-legacy").length).toBe(2);
  });

  it("does not call timing jitter a secret", () => {
    const py = `import random\ndef refresh(self):\n    refresh_interval = self._config.get("ec2_credential_refresh_window", 600)\n    jitter = random.randint(120, 600)\n`;
    expect(run("u.py", py)).toEqual([]);
    expect(by(run("t.py", `import random\ntoken = random.getrandbits(64)\n`), "insecure-random").length).toBe(1);
  });

  it("finds python-rsa sign / verify / decrypt", () => {
    const py = `import rsa\nsig = rsa.sign(message, priv, 'SHA-1')\nrsa.verify(data, sig, pub)\nplain = rsa.decrypt(blob, priv)\n`;
    const fs = run("s.py", py);
    expect(by(fs, "rsa").length).toBe(3);
    expect(by(fs, "sha1").length).toBe(1);
  });
});

describe("Node one-shot crypto.sign / crypto.verify", () => {
  it("finds verify() with an RSA padding option", () => {
    const js = `import { createPublicKey, verify, constants } from "node:crypto";\nconst ok = verify("sha256", bytes, { key: createPublicKey(pem), padding: constants.RSA_PKCS1_PADDING }, sig);\n`;
    const fs = run("v.mjs", js);
    expect(by(fs, "rsa").map((f) => f.severity)).toEqual(["high"]);
  });

  it("infers ECDSA from the file and Ed25519 from a null algorithm", () => {
    const ec = `import { createPublicKey, verify } from "node:crypto";\nconst key = createPublicKey({ key: der, format: "der", type: "spki" }); // P-256 device key\nexport const ok = verify("sha256", payload, { key, dsaEncoding: "ieee-p1363" }, sig);\n`;
    expect(by(run("e.ts", ec), "ecdsa").length).toBe(1);
    const ed = `import { createPublicKey, verify } from 'node:crypto';\nexport function check(m, s) { return verify(null, m, getEd25519PublicKey(), s); }\n`;
    expect(by(run("t.ts", ed), "ed25519").length).toBe(1);
    const q = `const crypto = require("crypto");\nconst sig = crypto.sign("sha256", data, privateKey);\n`;
    expect(run("q.js", q).length).toBe(1);
  });

  it("ignores unrelated sign()/verify() functions", () => {
    expect(run("j.js", `const jwt = require("jsonwebtoken");\nconst t = jwt.sign(payload, secret);\nverify(token, secret, cb);\n`)).toEqual([]);
    expect(run("k.ts", `import { verify } from "./mine";\nverify("sha256", a, b, c);\n`)).toEqual([]);
  });
});

describe(".NET CNG keys", () => {
  it("finds CngKey.Create(CngAlgorithm.ECDsaP256, ...)", () => {
    const fs = run("D.cs", `class D {\n  Key Make() => new TpmKey(CngKey.Create(CngAlgorithm.ECDsaP256, Name, p));\n}\n`);
    expect(by(fs, "ecdsa").length).toBe(1);
  });
});

describe("CA trust bundles", () => {
  it("collapses a CA bundle into one low-severity inventory finding", () => {
    const bundle = Array.from({ length: 6 }, () => CERT.trim()).join("\n\n");
    const fs = run("certifi/cacert.pem", bundle);
    expect(fs.length).toBe(1);
    expect(fs[0]!.ruleId).toBe("key.pem.trust-bundle");
    expect(fs[0]!.severity).toBe("low");
    expect(fs[0]!.message).toMatch(/6 CA certificates/);
  });

  it("keeps a single certificate as its own finding", () => {
    const fs = run("certs/server.crt", CERT);
    expect(fs.some((f) => f.ruleId === "key.pem.certificate" && f.severity === "medium")).toBe(true);
  });
});

describe("dependency inventory is not a safety claim", () => {
  const r = scanFiles([
    { path: "package.json", content: `{\n  "dependencies": {\n    "jsonwebtoken": "^9",\n    "node-forge": "^1"\n  }\n}\n` },
    { path: "Cargo.toml", content: `[dependencies]\nring = "0.17"\n` },
    { path: "go.mod", content: `module x\n\ngo 1.21\n\nrequire golang.org/x/crypto v0.30.0\n` },
  ]);
  const libs = r.findings.filter((f) => f.algorithmId === "crypto-library");

  it("labels library findings as inventory everywhere", () => {
    expect(libs.length).toBe(4);
    for (const f of libs) {
      expect(f.severity).toBe("info");
      expect(f.message).not.toMatch(/is quantum-safe|quantum-resistant|stays secure/i);
      expect(f.message).toMatch(/inventory/i);
    }
    const md = toMarkdown(r);
    const invRow = md.split("\n").find((l) => l.startsWith("| Cryptography library"))!;
    expect(invRow).toMatch(/inventory only/);
    expect(invRow).not.toMatch(/\| quantum-safe \|/);
    const sarif = JSON.stringify(toSARIF(r));
    expect(sarif).not.toMatch(/Cryptography library[^"]*is quantum-safe/);
    expect(sarif).toMatch(/"inventory"/);
    const cbom = toCBOM(r) as { components: { type: string; name: string }[] };
    expect(cbom.components.filter((c) => c.type === "library").map((c) => c.name).sort()).toEqual(["golang.org/x/crypto", "jsonwebtoken", "node-forge", "ring"]);
  });
});

describe("key sizes travel on the finding", () => {
  it("sets keyBits and the CBOM uses it", () => {
    const r = scanFiles([{ path: "k.js", content: `const crypto = require("crypto");\ncrypto.generateKeyPairSync("rsa", { modulusLength: 3072 });\n` }]);
    expect(r.findings[0]!.keyBits).toBe(3072);
    const cbom = toCBOM(r) as { components: { name: string; cryptoProperties: { algorithmProperties?: { parameterSetIdentifier?: string } } }[] };
    expect(cbom.components[0]!.name).toBe("RSA-3072");
    expect(cbom.components[0]!.cryptoProperties.algorithmProperties?.parameterSetIdentifier).toBe("3072");
  });
});

describe("untrusted text in snippets and reports", () => {
  it("strips ANSI escapes, control characters and bidi overrides from snippets", () => {
    const s = sanitizeSnippet("\u001b[31mconst a\u0007 = 1;\u202e // \u2066x\u2069\u0085");
    expect(s).toBe("const a = 1; // x");
    const fs = run("b.js", `const crypto = require("crypto"); /* \u202e */ crypto.createHash("md5").update(x); // \u001b[2J\n`);
    expect(fs[0]!.snippet).not.toMatch(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/);
  });

  it("fences snippets with backticks safely in Markdown", () => {
    const r = scanFiles([{ path: "m.js", content: "const crypto = require(\"crypto\");\nconst h = crypto.createHash(`md5`).update(`a``b`); // ``` <img src=x>\n" }]);
    const md = toMarkdown(r);
    const line = md.split("\n").find((l) => l.includes("createHash"))!;
    // The fence is longer than any backtick run inside, so the snippet (and the <img> in it) stays inert code.
    expect(line).toMatch(/^ {2}- (`{4,}) .* \1$/);
  });
});

describe("file walker", () => {
  const dir = mkdtempSync(join(tmpdir(), "pqe-walk-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("never follows symlinks that leave the scan root", async () => {
    const root = join(dir, "repo");
    const outside = join(dir, "outside");
    mkdirSync(root);
    mkdirSync(outside);
    writeFileSync(join(outside, "secret.js"), `const crypto = require("crypto");\ncrypto.createHash("md5");\n`);
    writeFileSync(join(root, "ok.js"), `const crypto = require("crypto");\ncrypto.createHash("sha1").update(password);\n`);
    symlinkSync(join(outside, "secret.js"), join(root, "link.js"));
    symlinkSync(outside, join(root, "linkdir"));
    mkdirSync(join(root, "inside"));
    symlinkSync(join(root, "ok.js"), join(root, "inside", "ok-link.js"));
    const r = await scan({ root });
    const files = r.findings.map((f) => f.file).sort();
    expect(files).toEqual(["inside/ok-link.js", "ok.js"]);
    expect(r.warnings.filter((w) => /outside the scan root/.test(w)).length).toBe(2);
    expect(r.summary.filesSkipped).toBeGreaterThanOrEqual(2);
  });

  it("skips nested git worktrees (second checkouts of the same repo)", async () => {
    const root = join(dir, "wt");
    mkdirSync(join(root, ".claude", "worktrees", "feature"), { recursive: true });
    writeFileSync(join(root, "a.js"), `const crypto = require("crypto");\ncrypto.createHash("md5").update(password);\n`);
    writeFileSync(join(root, ".claude", "worktrees", "feature", ".git"), `gitdir: ${root}/.git/worktrees/feature\n`);
    writeFileSync(join(root, ".claude", "worktrees", "feature", "a.js"), `const crypto = require("crypto");\ncrypto.createHash("md5").update(password);\n`);
    const r = await scan({ root });
    expect(r.findings.map((f) => f.file)).toEqual(["a.js"]);
  });
});

describe("example payloads are not production config", () => {
  it("treats API example JSON as example code", () => {
    const fs = run("botocore/data/elbv2/2015-12-01/examples-1.json", `{"SslPolicy": "ELBSecurityPolicy-2015-05"}`);
    expect(fs[0]!.inTestOrVendor).toBe(true);
    expect(fs[0]!.severity).toBe("high");
  });
});
