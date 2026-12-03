const tls = require("node:tls");
const fs = require("node:fs");

const server = tls.createServer({
  key: fs.readFileSync("certs/server.key"),
  cert: fs.readFileSync("certs/server.crt"),
  minVersion: "TLSv1", // pqe-expect: tls-legacy@critical
  ecdhCurve: "prime256v1:secp384r1", // pqe-expect: ecdh@critical
});

server.listen(8443);
