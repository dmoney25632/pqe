from cryptography.hazmat.primitives.asymmetric import x25519

alice = x25519.X25519PrivateKey.generate()  # pqe-expect: x25519@high
