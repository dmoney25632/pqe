<?php

function make_keypair(): OpenSSLAsymmetricKey {
    return openssl_pkey_new([ // pqe-expect: rsa@high
        'private_key_bits' => 2048,
        'private_key_type' => OPENSSL_KEYTYPE_RSA,
    ]);
}

function legacy_encrypt(string $data, string $key, string $iv): string {
    return openssl_encrypt($data, 'des-ede3-cbc', $key, 0, $iv); // pqe-expect: 3des@high
}

function remember_me_hash(string $password): string {
    return md5($password); // pqe-expect: md5@high
}
