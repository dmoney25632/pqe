/** Rules that apply across several languages: JWT algorithms and post-quantum TLS group names. */
import type { Language } from "../../types";
import { jwtPick, rule, type Pick, type Rule } from "./types";

const CODE: Language[] = ["javascript", "typescript", "python", "go", "java", "kotlin", "csharp", "rust", "c", "cpp", "php", "ruby", "swift"];
const JWT_FILE = /jwt|jose|jws|jwk/i;

function algList(s: string): Pick[] {
  const out: Pick[] = [];
  for (const m of s.matchAll(/['"`]([\w-]+)['"`]/g)) {
    const p = jwtPick(m[1]!);
    if (p) out.push(p);
  }
  return out;
}

export const crossRules: Rule[] = [
  rule({
    id: "jwt.alg.option",
    languages: ["javascript", "typescript", "python", "ruby", "php"],
    hints: ["alg"],
    pattern: /\b(?:algorithm|algorithms|alg)['"]?\s{0,20}(?:[:=]|=>)\s{0,20}(\[[^\]]{0,300}\]|['"`][\w-]{1,40}['"`])/g,
    fileRequires: JWT_FILE,
    inStrings: true, // {"alg": "RS256"} / 'algorithm' => 'RS256'
    resolve: (ctx) => algList(ctx.m[1]!),
  }),
  rule({
    id: "jwt.alg.positional",
    languages: ["python", "ruby", "php"],
    hints: ["jwt", "JWT", "Key("],
    pattern: /\b(?:JWT(?:::|\.)(?:encode|decode)|jwt\.(?:encode|decode)|new\s+Key)\s*\(/g,
    fileRequires: JWT_FILE,
    priority: -1,
    resolve: (ctx) => {
      const a = ctx.args();
      if (/\balgorithms?\s*=/.test(a)) return null;
      return algList(a);
    },
  }),
  rule({
    id: "jwt.alg.go",
    languages: ["go"],
    hints: ["SigningMethod"],
    pattern: /\bjwt\.SigningMethod(RS|PS|ES|HS)(256|384|512)\b|\bjwt\.SigningMethod(EdDSA)\b/g,
    resolve: (ctx) => jwtPick(ctx.m[3] ?? `${ctx.m[1]}${ctx.m[2]}`),
  }),
  rule({
    id: "jwt.alg.enum",
    languages: ["java", "kotlin", "rust", "csharp"],
    hints: ["Algorithm", "SIG"],
    pattern: /\b(?:SignatureAlgorithm|JWSAlgorithm|SIG|Algorithm)(?:\.|::)(RS|PS|ES|HS)(256|384|512)\b/g,
    fileRequires: JWT_FILE,
    resolve: (ctx) => jwtPick(`${ctx.m[1]}${ctx.m[2]}`),
  }),
  rule({
    id: "jwt.alg.auth0",
    languages: ["java", "kotlin"],
    hints: ["Algorithm."],
    pattern: /\bAlgorithm\.(RSA|ECDSA|HMAC)(256|384|512)\s*\(/g,
    fileRequires: JWT_FILE,
    resolve: (ctx) => jwtPick(`${{ RSA: "RS", ECDSA: "ES", HMAC: "HS" }[ctx.m[1]!]}${ctx.m[2]}`),
  }),
  rule({
    id: "jwt.alg.dotnet",
    languages: ["csharp"],
    hints: ["SecurityAlgorithms"],
    pattern: /\bSecurityAlgorithms\.(RsaSha|RsaSsaPssSha|EcdsaSha|HmacSha)(256|384|512)\b/g,
    resolve: (ctx) => jwtPick(`${{ RsaSha: "RS", RsaSsaPssSha: "PS", EcdsaSha: "ES", HmacSha: "HS" }[ctx.m[1]!]}${ctx.m[2]}`),
  }),
  rule({
    id: "pq.tls.group",
    languages: [...CODE, "config"],
    hints: ["MLKEM", "mlkem", "Kyber", "kyber"],
    pattern: /\b(X25519MLKEM768|SecP256r1MLKEM768|SecP384r1MLKEM1024|X25519Kyber768Draft00|x25519_kyber768|X25519Kyber768|mlkem768x25519-sha256)\b/g,
    priority: -2,
    inStrings: true,
    resolve: (ctx): Pick => ({ algorithmId: /^mlkem768x25519/.test(ctx.m[1]!) ? "ssh-mlkem768x25519" : "x25519mlkem768", op: "key exchange", detail: `${ctx.m[1]} referenced` }),
  }),
];
