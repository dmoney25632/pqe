/**
 * ReDoS / worst-case performance: the website runs scanFiles on pasted code (up to 200 KB), so every rule must
 * stay fast on hostile input. Each case must finish well under a second.
 */
import { describe, expect, it } from "vitest";
import { scanFiles } from "../../src/scanner";
import { ALL_RULES } from "../../src/scanner/rules";

const N = 200_000;
const LIMIT_MS = 1000;
/** Repeat `unit` to N chars, with a newline every ~900 chars so the minified-file skip does not hide the work. */
const fill = (unit: string, prefix = "", nl = true) => {
  const parts: string[] = [prefix];
  let len = prefix.length, line = 0;
  while (len < N) {
    parts.push(unit);
    len += unit.length;
    line += unit.length;
    if (nl && line > 900) { parts.push("\n"); len++; line = 0; }
  }
  return parts.join("").slice(0, N);
};
const time = (path: string, content: string) => {
  const t = performance.now();
  scanFiles([{ path, content }]);
  return performance.now() - t;
};

describe("hostile 200 KB inputs", () => {
  const cases: [string, string, string][] = [
    ["EVP_PKEY_Q_keygen with huge whitespace between commas", "a.c", `#include <openssl/evp.h>\nEVP_PKEY_Q_keygen(${fill(" \n", "", false).slice(0, N / 2)},${" \n".repeat(N / 4)}`],
    ["many openssl req on one line", "build.sh", "openssl req ".repeat(160) + "\n" + fill("openssl req -x ")],
    ["openssl req with long args", "build.sh", fill("openssl req " + "-a ".repeat(40))],
    ["unterminated SecretKeySpec", "A.java", fill("new SecretKeySpec(")],
    ["unterminated setEnabledProtocols", "A.java", fill("s.setEnabledProtocols(")],
    ["JWT alg arrays without closing bracket", "jwt.js", `const jwt = require("jsonwebtoken");\n` + fill("alg: [")],
    ["pyca AES without closing paren", "a.py", "from cryptography.hazmat.primitives.ciphers import algorithms\n" + fill("algorithms.AES(")],
    ["Go CurvePreferences without closing brace", "a.go", `package main\nimport "crypto/tls"\n` + fill("CurvePreferences: []tls.CurveID{")],
    ["Node createHash flood", "a.js", `const crypto = require("crypto");\nconst ALG = "md5";\n` + fill("crypto.createHash(ALG);")],
    ["Node one-shot sign flood", "a.js", `const crypto = require("crypto");\n` + fill("crypto.sign('sha256', d, k);")],
    ["publicEncrypt flood", "a.js", `const crypto = require("crypto");\n` + fill("publicEncrypt(")],
    ["hashlib md5 flood with context lookups", "a.py", "import hashlib\n" + fill("x = hashlib.md5(cache_key).hexdigest()[:8]\n", "", false)],
    ["Go md5 flood", "a.go", `package main\nimport "crypto/md5"\n` + fill("md5.Sum(b);")],
    ["unterminated string quotes", "a.js", fill("'\"`")],
    ["nested parens", "a.js", `const crypto = require("crypto");\ncrypto.createSign(` + fill("((")],
    ["long run of spaces", "a.ts", "crypto.subtle.generateKey({ name: 'ECDSA'" + fill(" ")],
    ["unterminated block comment", "a.go", "/*" + fill("rsa.GenerateKey(rand.Reader, 1024) ")],
    ["python triple quotes", "a.py", fill("'''")],
    ["PEM headers without bodies", "k.pem", fill("-----BEGIN RSA PRIVATE KEY-----\n", "", false)],
    ["PEM header with long label", "k.pem", "-----BEGIN " + "A".repeat(N)],
    ["single very long line in a manifest", "package.json", `{"dependencies": {` + `"x": "1",`.repeat(N / 9)],
    ["sshd_config long KexAlgorithms", "sshd_config", "KexAlgorithms " + "curve25519-sha256,".repeat(100) + "\n" + fill("KexAlgorithms a,b,c\n", "", false)],
    ["nginx long lines", "nginx.conf", fill("ssl_protocols TLSv1 TLSv1.1;\nssl_ciphers RC4:DES;\n", "", false)],
    ["ssh public keys", "authorized_keys", fill("ssh-rsa AAAA" + "B".repeat(200) + " x\n", "", false)],
    ["hash with password-ish neighbours", "a.js", `const crypto = require("crypto");\n` + fill("crypto.createHash('sha256').update(password)\n", "", false)],
  ];
  for (const [name, path, content] of cases) {
    it(name, () => {
      expect(time(path, content)).toBeLessThan(LIMIT_MS);
    });
  }
});

describe("every rule on its own trigger words", () => {
  const EXT: Record<string, string> = {
    javascript: "a.js", typescript: "a.ts", python: "a.py", go: "a.go", java: "A.java", kotlin: "a.kt", csharp: "a.cs",
    rust: "a.rs", c: "a.c", cpp: "a.cpp", php: "a.php", ruby: "a.rb", swift: "a.swift", config: "nginx.conf", dependency: "go.mod",
  };
  it("stays under the limit for repeated triggers, spaces and open parens", () => {
    const slow: string[] = [];
    for (const r of ALL_RULES) {
      const path = EXT[r.languages[0]!];
      if (!path) continue;
      const word = r.hints?.[0] ?? r.pattern.source.match(/[A-Za-z_][\w.]{3,}/)?.[0] ?? "x";
      for (const content of [fill(`${word}(  ,  `), fill(`${word}("`), `${word}(` + fill(" a, ")]) {
        const ms = time(path, content);
        if (ms > LIMIT_MS) slow.push(`${r.id}: ${Math.round(ms)} ms`);
      }
    }
    expect(slow).toEqual([]);
  }, 120_000);
});
