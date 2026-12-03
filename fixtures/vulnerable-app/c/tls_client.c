#include <openssl/evp.h>
#include <openssl/rsa.h>
#include <openssl/ssl.h>

/* Legacy device bootstrap. */
RSA *make_device_key(void) {
    RSA *rsa = RSA_new();
    BIGNUM *e = BN_new();
    BN_set_word(e, RSA_F4);
    RSA_generate_key_ex(rsa, 1024, e, NULL); // pqe-expect: rsa-1024@high
    return rsa;
}

const EVP_CIPHER *stream_cipher(void) {
    return EVP_rc4(); // pqe-expect: rc4@high
}

SSL_CTX *make_ctx(void) {
    SSL_CTX *ctx = SSL_CTX_new(TLS_client_method());
    SSL_CTX_set_min_proto_version(ctx, TLS1_VERSION); // pqe-expect: tls-legacy@critical
    SSL_CTX_set1_groups_list(ctx, "X25519:P-256"); // pqe-expect: x25519@critical
    return ctx;
}
