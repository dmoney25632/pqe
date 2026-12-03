"""Crypto helpers for the billing service.

Example (do not copy):
    rsa.generate_private_key(public_exponent=65537, key_size=512)
"""
import hashlib
import random
import ssl

import jwt
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, padding, rsa
from Crypto.Cipher import AES, DES

KEY_SIZE = 2048


def make_signing_key():
    return rsa.generate_private_key(public_exponent=65537, key_size=KEY_SIZE)  # pqe-expect: rsa@high


def make_legacy_key():
    return rsa.generate_private_key(65537, 1024)  # pqe-expect: rsa-1024@high


def agree(private_key, peer_public_key):
    return private_key.exchange(ec.ECDH(), peer_public_key)  # pqe-expect: ecdh@critical


def make_ec_key():
    return ec.generate_private_key(ec.SECP256R1())  # pqe-expect: ecdsa@high


def encrypt_for(public_key, message: bytes) -> bytes:
    return public_key.encrypt(
        message,
        padding.OAEP(  # pqe-expect: rsa@critical
            mgf=padding.MGF1(algorithm=hashes.SHA256()),
            algorithm=hashes.SHA256(),
            label=None,
        ),
    )


def password_digest(password: str) -> str:
    return hashlib.md5(password.encode()).hexdigest()  # pqe-expect: md5@high


def file_checksum(data: bytes) -> str:
    return hashlib.md5(data, usedforsecurity=False).hexdigest()  # pqe-expect: md5@low


def legacy_encrypt(key: bytes, data: bytes) -> bytes:
    return DES.new(key, DES.MODE_CBC).encrypt(data)  # pqe-expect: des@high


def table_encrypt(key: bytes, data: bytes) -> bytes:
    cipher = AES.new(key, AES.MODE_ECB)  # pqe-expect: aes-ecb@high
    return cipher.encrypt(data)


def api_token() -> str:
    return "".join(random.choice("abcdef0123456789") for _ in range(32))  # pqe-expect: insecure-random@high


def legacy_context():
    return ssl.SSLContext(ssl.PROTOCOL_TLSv1)  # pqe-expect: tls-legacy@critical


def issue_token(payload: dict, key: str) -> str:
    return jwt.encode(payload, key, algorithm="RS256")  # pqe-expect: jwt-rs256@high


def safe_digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()  # pqe-expect: sha-256@info


def pick_shard(user_id: int) -> int:
    return random.randint(0, 15)
