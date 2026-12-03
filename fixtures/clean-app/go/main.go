package main

import (
	"crypto/sha256"
	"crypto/tls"
	"fmt"
	"net/http"
)

// Previously: CurvePreferences: []tls.CurveID{tls.X25519} and MinVersion: tls.VersionTLS10.
func main() {
	cfg := &tls.Config{
		MinVersion:       tls.VersionTLS13,
		CurvePreferences: []tls.CurveID{tls.X25519MLKEM768, tls.X25519},
	}
	sum := sha256.Sum256([]byte("hello"))
	fmt.Printf("%x\n", sum)
	srv := &http.Server{Addr: ":8443", TLSConfig: cfg}
	_ = srv
}
