use rand::rngs::OsRng;
use ring::agreement;
use rsa::{Oaep, RsaPrivateKey, RsaPublicKey};
use sha2::Sha256;

fn identity() -> RsaPrivateKey {
    let mut rng = OsRng;
    RsaPrivateKey::new(&mut rng, 2048).expect("keygen") // pqe-expect: rsa@high
}

fn seal(public: &RsaPublicKey, key: &[u8]) -> Vec<u8> {
    let mut rng = OsRng;
    public.encrypt(&mut rng, Oaep::new::<Sha256>(), key).unwrap() // pqe-expect: rsa@critical
}

fn ephemeral() -> agreement::EphemeralPrivateKey {
    let rng = ring::rand::SystemRandom::new();
    agreement::EphemeralPrivateKey::generate(&agreement::X25519, &rng).unwrap() // pqe-expect: x25519@critical
}

fn main() {
    let _ = (identity(), ephemeral());
}
