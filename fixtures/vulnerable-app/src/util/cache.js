const crypto = require("node:crypto");

/** Weak ETag for static assets. Not a security control. */
function etagFor(body) {
  const etag = crypto.createHash("md5").update(body).digest("hex"); // pqe-expect: md5@low
  return `W/"${etag}"`;
}

function cacheKey(url) {
  return crypto.createHash("sha1").update(url).digest("hex"); // pqe-expect: sha1@low
}

function contentDigest(body) {
  return crypto.createHash("sha256").update(body).digest("base64"); // pqe-expect: sha-256@info
}

module.exports = { etagFor, cacheKey, contentDigest };
