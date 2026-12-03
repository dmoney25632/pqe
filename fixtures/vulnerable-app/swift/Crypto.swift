import CryptoKit
import Foundation

struct SessionCrypto {
    let agreementKey = P256.KeyAgreement.PrivateKey() // pqe-expect: ecdh@critical
    let signingKey = Curve25519.Signing.PrivateKey() // pqe-expect: ed25519@high

    func legacyDigest(_ data: Data) -> String {
        Insecure.MD5.hash(data: data).map { String(format: "%02x", $0) }.joined() // pqe-expect: md5@high
    }
}
