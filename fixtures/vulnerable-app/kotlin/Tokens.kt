package com.acme.auth

import io.jsonwebtoken.Jwts
import io.jsonwebtoken.SignatureAlgorithm
import java.security.KeyPairGenerator

fun signingKeys() = KeyPairGenerator.getInstance("EC").apply { initialize(256) }.generateKeyPair() // pqe-expect: ecdsa@high

fun token(subject: String, key: java.security.PrivateKey): String =
    Jwts.builder().setSubject(subject).signWith(key, SignatureAlgorithm.ES256).compact() // pqe-expect: jwt-es256@high
