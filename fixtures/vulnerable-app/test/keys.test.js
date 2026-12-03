const crypto = require("node:crypto");
const assert = require("node:assert");

// Small keys keep the test suite fast.
const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 1024 }); // pqe-expect: rsa-1024@medium
assert.ok(privateKey);
