"""Integrity helpers.

Historical note: this module used to call
    rsa.generate_private_key(public_exponent=65537, key_size=1024)
and hashlib.md5(password). Both are gone.
"""
import hashlib
import random
import secrets

# hashlib.md5 is never used here; see SECURITY.md
def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha3(data: bytes) -> str:
    return hashlib.sha3_256(data).hexdigest()


def new_token() -> str:
    return secrets.token_urlsafe(32)


def sample_rows(rows):
    return random.sample(rows, k=min(10, len(rows)))
