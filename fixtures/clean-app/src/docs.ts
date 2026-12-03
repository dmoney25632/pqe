/*
 * Migration notes. The old implementation looked like this:
 *
 *   const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 1024 });
 *   const etag = crypto.createHash('md5').update(body).digest('hex');
 *   jwt.sign(payload, key, { algorithm: 'RS256' });
 *
 * None of that is used any more.
 */

// RSA, ECDSA, ECDH and DES are gone. Do not reintroduce crypto.createECDH().
export const rsaDocs = "https://docs.acme.example/security/rsa-retirement";
export const universal = true;
export const parsable = ["universal", "parsable", "traversal", "rehearsal", "Dsa", "ecdsaLike"];

export function describeMigration(): string {
  return "We replaced RSA and ECDH key exchange with ML-KEM-768. MD5 and SHA-1 were removed.";
}

export const pattern = /createHash\('md5'\)|"RS256"/g;

export function randomColor(): string {
  return `hsl(${Math.floor(Math.random() * 360)}, 70%, 50%)`;
}

export function shuffle<T>(items: T[]): T[] {
  return [...items].sort(() => Math.random() - 0.5);
}
