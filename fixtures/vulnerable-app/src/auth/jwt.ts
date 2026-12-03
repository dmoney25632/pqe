import jwt from "jsonwebtoken";
import { readFileSync } from "node:fs";

const privateKey = readFileSync(process.env.JWT_PRIVATE_KEY_PATH ?? "keys/jwt.pem", "utf8");
const publicKey = readFileSync(process.env.JWT_PUBLIC_KEY_PATH ?? "keys/jwt.pub", "utf8");

export interface Claims {
  sub: string;
  roles: string[];
}

export function issueAccessToken(claims: Claims): string {
  return jwt.sign(claims, privateKey, {
    algorithm: "RS256", // pqe-expect: jwt-rs256@high
    expiresIn: "15m",
    issuer: "https://auth.acme.example",
  });
}

export function verifyAccessToken(token: string): Claims {
  return jwt.verify(token, publicKey, { algorithms: ["ES256"] }) as Claims; // pqe-expect: jwt-es256@high
}
