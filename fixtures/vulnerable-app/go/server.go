package main

import (
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/md5"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/tls"
	"encoding/hex"
	"log"
	"net/http"
)

const rsaBits = 2048

func newIdentity() (*rsa.PrivateKey, error) {
	return rsa.GenerateKey(rand.Reader, rsaBits) // pqe-expect: rsa@high
}

func newSigner() (*ecdsa.PrivateKey, error) {
	return ecdsa.GenerateKey(elliptic.P256(), rand.Reader) // pqe-expect: ecdsa@high
}

func newSessionKey() (*ecdh.PrivateKey, error) {
	return ecdh.X25519().GenerateKey(rand.Reader) // pqe-expect: x25519@critical
}

func sealKey(pub *rsa.PublicKey, key []byte) ([]byte, error) {
	return rsa.EncryptOAEP(sha256.New(), rand.Reader, pub, key, nil) // pqe-expect: rsa@critical
}

func legacyID(b []byte) string {
	sum := md5.Sum(b) // pqe-expect: md5@high
	return hex.EncodeToString(sum[:])
}

func main() {
	cfg := &tls.Config{
		MinVersion: tls.VersionTLS10, // pqe-expect: tls-legacy@critical
		CurvePreferences: []tls.CurveID{tls.X25519, tls.CurveP256}, // pqe-expect: x25519@critical
	}
	srv := &http.Server{Addr: ":8443", TLSConfig: cfg}
	log.Fatal(srv.ListenAndServeTLS("certs/server.crt", "certs/server.key"))
}
