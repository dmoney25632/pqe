# Security

We no longer use RSA. Old code called `crypto.generateKeyPairSync('rsa', { modulusLength: 1024 })`
and `hashlib.md5(password)`. TLS 1.0 (`ssl_protocols TLSv1`) is disabled.

```
-----BEGIN RSA PRIVATE KEY-----
(example header only)
-----END RSA PRIVATE KEY-----
```
