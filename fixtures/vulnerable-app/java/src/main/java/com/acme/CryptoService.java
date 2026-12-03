package com.acme;

import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.Signature;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.net.ssl.SSLContext;

public class CryptoService {
    private static final int KEY_SIZE = 1024;

    public KeyPair generate() throws Exception {
        KeyPairGenerator kpg = KeyPairGenerator.getInstance("RSA"); // pqe-expect: rsa-1024@high
        kpg.initialize(KEY_SIZE);
        return kpg.generateKeyPair();
    }

    public byte[] encryptRecord(java.security.Key key, byte[] data) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/ECB/PKCS5Padding"); // pqe-expect: aes-ecb@high
        cipher.init(Cipher.ENCRYPT_MODE, key);
        return cipher.doFinal(data);
    }

    public byte[] wrapKey(java.security.PublicKey pub, byte[] key) throws Exception {
        Cipher rsa = Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding"); // pqe-expect: rsa@critical
        rsa.init(Cipher.WRAP_MODE, pub);
        return rsa.doFinal(key);
    }

    public byte[] sign(java.security.PrivateKey key, byte[] data) throws Exception {
        Signature sig = Signature.getInstance("SHA1withRSA"); // pqe-expect: rsa@high sha1@high
        sig.initSign(key);
        sig.update(data);
        return sig.sign();
    }

    public byte[] digest(byte[] password) throws Exception {
        return MessageDigest.getInstance("MD5").digest(password); // pqe-expect: md5@high
    }

    public KeyAgreement agreement() throws Exception {
        return KeyAgreement.getInstance("ECDH"); // pqe-expect: ecdh@critical
    }

    public SSLContext legacyTls() throws Exception {
        return SSLContext.getInstance("TLSv1"); // pqe-expect: tls-legacy@critical
    }
}
