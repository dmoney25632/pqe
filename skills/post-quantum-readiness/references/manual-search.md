# Manual search (when pqe can't run)

Results are best-effort: say so. Exclude `node_modules`, `vendor`, `dist`, `build`, `.git`.

```bash
# Public-key algorithms (quantum-vulnerable)
rg -n -i --glob '!{node_modules,vendor,dist,build,.git}/**' \
  -e 'generateKeyPair(Sync)?\(\s*["'"'"'](rsa|ec|dsa|dh|ed25519|x25519)' \
  -e 'createECDH|createDiffieHellman|getDiffieHellman|publicEncrypt|privateDecrypt' \
  -e 'rsa\.(generate|GenerateKey)|ecdsa\.GenerateKey|ecdh\.|elliptic\.P(256|384|521)' \
  -e 'KeyPairGenerator\.getInstance\(\s*"(RSA|EC|DSA|DH)' -e 'Cipher\.getInstance\(\s*"RSA' \
  -e 'RSA\.Create|ECDsa\.Create|ECDiffieHellman' \
  -e 'rsa\.generate_private_key|ec\.generate_private_key|from Crypto\.PublicKey import (RSA|ECC|DSA)' \
  -e 'BEGIN (RSA |EC |DSA )?PRIVATE KEY|BEGIN CERTIFICATE'

# Already-weak algorithms
rg -n -i --glob '!{node_modules,vendor,dist,build,.git}/**' \
  -e '\b(md5|sha1|sha-1)\b' -e '\b(des|3des|des-ede3|rc4|arcfour|blowfish)\b' -e 'AES/ECB|MODE_ECB|aes-128-ecb'

# TLS configuration
rg -n -i -e 'ssl_protocols|ssl_ecdh_curve|CurvePreferences|ecdhCurve|MinVersion|TLSv1(\.0|\.1)?\b'
```

Then triage each hit as in SKILL.md step 2. Dependency manifests (package.json, requirements.txt, go.mod,
pom.xml) can reveal crypto libraries (`node-rsa`, `jsrsasign`, `pycryptodome`, `bouncycastle`, `elliptic`).
