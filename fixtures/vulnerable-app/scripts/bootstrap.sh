#!/usr/bin/env bash
set -euo pipefail
# Generate a device key for the HSM-less fallback path
openssl genrsa -out device.key 1024 # pqe-expect: rsa-1024@high
ssh-keygen -t ecdsa -b 256 -N "" -f deploy_key # pqe-expect: ssh-ecdsa@high
