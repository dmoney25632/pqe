/**
 * Copy-paste fixes for site owners, shown under a website check when post-quantum key exchange
 * is missing ("No") or not preferred ("Partly").
 *
 * Every claim here was checked against official documentation or release notes (see `sources`).
 * If a platform's behaviour can't be confirmed, it isn't listed. Keep it that way when editing.
 */

export type FixSource = { label: string; url: string };

export type ServerFix = {
  id: string;
  name: string;
  /** One line: what must be true before the snippet works. */
  requires: string;
  /** Short plain-English instruction shown above the snippet. */
  intro: string;
  /** Copy-paste config or command. */
  code: string;
  /** Shiki language for highlighting (falls back to plain text). */
  lang: string;
  /** Where the snippet goes, e.g. "server { … } block". */
  where?: string;
  /** Extra caveats, one sentence each. */
  notes?: string[];
  /** How to confirm the fix, after deploying. */
  verify: string;
  /** What "put the hybrid first" means on this platform, for the "Partly" result. */
  partly: string;
  sources: FixSource[];
};

export const PQ_GROUP = "X25519MLKEM768";

/** The command people can run to confirm the server accepts the hybrid group. */
export function opensslVerify(host: string, port = 443): string {
  return `openssl s_client -groups ${PQ_GROUP} -connect ${host}:${port} </dev/null 2>/dev/null | grep "Negotiated TLS1.3 group"`;
}

export const SERVER_FIXES: ServerFix[] = [
  {
    id: "nginx",
    name: "nginx",
    requires: "nginx built against OpenSSL 3.5 or later. Check with: nginx -V 2>&1 | grep -i openssl",
    intro:
      "Allow TLS 1.3 and list the hybrid group first. Deleting ssl_ecdh_curve also works on OpenSSL 3.5+, because the default (auto) already prefers it.",
    where: "http { … } or each server { … } block",
    lang: "nginx",
    code: `ssl_protocols TLSv1.2 TLSv1.3;
ssl_ecdh_curve X25519MLKEM768:X25519:prime256v1;`,
    notes: [
      "On an OpenSSL older than 3.5, nginx -t fails with an SSL_CTX_set1_curves_list error. That's your sign to upgrade the build first.",
      "Reload with: nginx -t && nginx -s reload",
    ],
    verify: "Re-run this check, or use the openssl command below.",
    partly: "An ssl_ecdh_curve line is probably listing a classical group (X25519 or prime256v1) before X25519MLKEM768. Move X25519MLKEM768 to the front.",
    sources: [
      { label: "NGINX blog: PQC support in NGINX", url: "https://blog.nginx.org/blog/pqc-nginx" },
      { label: "NGINX docs: Enable post-quantum cryptography", url: "https://docs.nginx.com/nginxaas/aws/quickstart/pqc/" },
    ],
  },
  {
    id: "apache",
    name: "Apache httpd",
    requires: "httpd 2.4.8+ with mod_ssl linked against OpenSSL 3.5 or later.",
    intro:
      "SSLOpenSSLConfCmd passes settings straight to OpenSSL. Groups sets the key-exchange groups in order; Curves is an older name for the same setting.",
    where: "<VirtualHost *:443> or the global SSL config",
    lang: "apache",
    code: `SSLProtocol -all +TLSv1.2 +TLSv1.3
SSLOpenSSLConfCmd Groups X25519MLKEM768:X25519:prime256v1`,
    notes: ["Test and reload with: apachectl configtest && apachectl graceful"],
    verify: "Re-run this check, or use the openssl command below.",
    partly: "Look for an existing SSLOpenSSLConfCmd Groups or Curves line and put X25519MLKEM768 first in it.",
    sources: [
      { label: "Apache mod_ssl: SSLOpenSSLConfCmd", url: "https://httpd.apache.org/docs/2.4/mod/mod_ssl.html#sslopensslconfcmd" },
      { label: "OpenSSL: SSL_CONF_cmd (Groups, Curves)", url: "https://docs.openssl.org/3.5/man3/SSL_CONF_cmd/" },
    ],
  },
  {
    id: "caddy",
    name: "Caddy",
    requires: "Caddy 2.10.0 or later. Check with: caddy version",
    intro:
      "Caddy 2.10+ uses X25519MLKEM768 by default. Nothing to add: upgrade, and remove any curves override that leaves it out.",
    where: "Caddyfile (or the \"curves\" field in JSON config)",
    lang: "text",
    code: `example.com {
	# Best: no "curves" line at all, so Caddy's defaults apply.
	# If you must list curves, include the hybrid:
	tls {
		curves x25519mlkem768 x25519 secp256r1
	}
}`,
    notes: ["Custom builds made with xcaddy get their TLS defaults from the Go version used to build them."],
    verify: "Re-run this check after reloading Caddy.",
    partly: "A tls { curves … } override is the usual cause. Delete it, or include x25519mlkem768.",
    sources: [
      { label: "Caddy v2.10.0 release notes", url: "https://github.com/caddyserver/caddy/releases/tag/v2.10.0" },
    ],
  },
  {
    id: "haproxy",
    name: "HAProxy",
    requires: "HAProxy linked against OpenSSL 3.5+ or AWS-LC. Check the library line in: haproxy -vv",
    intro: "Set the curve list for every bind line in the global section, hybrid first. Hybrid groups need TLS 1.3.",
    where: "global section (or curves … on a single bind line)",
    lang: "text",
    code: `global
    ssl-default-bind-curves X25519MLKEM768:X25519:P-256`,
    verify: "Re-run this check after reloading HAProxy.",
    partly: "Put X25519MLKEM768 first in ssl-default-bind-curves, and in any per-bind curves setting that overrides it.",
    sources: [
      { label: "HAProxy: What is post-quantum cryptography", url: "https://www.haproxy.com/glossary/what-is-post-quantum-cryptography-pqc" },
      {
        label: "HAProxy blog: Enable PQC with HAProxy",
        url: "https://www.haproxy.com/blog/how-to-enable-post-quantum-cryptography-and-tls-termination-with-haproxy",
      },
    ],
  },
  {
    id: "node",
    name: "Node.js",
    requires: "Node.js 24.5.0+ or 22.20.0+ (official builds bundle OpenSSL 3.5). Check: node -p process.versions.openssl",
    intro:
      "On those versions the default (ecdhCurve: 'auto') already prefers the hybrid. Remove any ecdhCurve pin, or list the hybrid first.",
    where: "tls.createServer / https.createServer options",
    lang: "javascript",
    code: `import https from "node:https";

https.createServer(
  {
    key,
    cert,
    minVersion: "TLSv1.2",
    // Best: omit ecdhCurve. If you must set it, hybrid first:
    ecdhCurve: "X25519MLKEM768:X25519:P-256",
  },
  app,
);`,
    notes: [
      "Node builds that link a system OpenSSL (some distro packages) follow that library instead, so check the version.",
      "Often Node sits behind nginx, a load balancer or a CDN. In that case fix that layer, because it's the one visitors talk to.",
    ],
    verify: "Re-run this check after restarting the server.",
    partly: "Put X25519MLKEM768 first in ecdhCurve, or delete the option.",
    sources: [
      { label: "Node.js v24.5.0 release (OpenSSL 3.5)", url: "https://nodejs.org/en/blog/release/v24.5.0" },
      { label: "Node.js v22.20.0 release (OpenSSL 3.5)", url: "https://nodejs.org/en/blog/release/v22.20.0" },
      { label: "Node.js tls docs", url: "https://nodejs.org/api/tls.html" },
    ],
  },
  {
    id: "go",
    name: "Go",
    requires: "Go 1.24 or later. Check with: go version (and the go line in go.mod and your build images).",
    intro:
      "crypto/tls enables X25519MLKEM768 by default since Go 1.24, as long as Config.CurvePreferences is nil. An explicit list replaces the defaults.",
    where: "your tls.Config",
    lang: "go",
    code: `cfg := &tls.Config{
	MinVersion: tls.VersionTLS12,
	// Best: leave CurvePreferences unset.
	// If you must set it, include the hybrid:
	CurvePreferences: []tls.CurveID{tls.X25519MLKEM768, tls.X25519, tls.CurveP256},
}`,
    notes: ["Also check for GODEBUG=tlsmlkem=0, which turns the hybrid off."],
    verify: "Re-run this check after deploying the new build.",
    partly: "Go picks the order itself, so make sure tls.X25519MLKEM768 is in CurvePreferences (or that the list is unset) and that nothing sets GODEBUG=tlsmlkem=0.",
    sources: [
      { label: "Go 1.24 release notes", url: "https://go.dev/doc/go1.24" },
      { label: "crypto/tls defaults", url: "https://go.googlesource.com/go/+/HEAD/src/crypto/tls/defaults.go" },
    ],
  },
  {
    id: "java",
    name: "Java",
    requires: "JDK 27 or later (JEP 527). JDK 26 and earlier have no hybrid groups in the built-in TLS provider.",
    intro:
      "On JDK 27+ the hybrid is first in the default list, so remove any jdk.tls.namedGroups that leaves it out. On older JDKs, terminate TLS in front of Java (nginx, HAProxy or a load balancer from this list).",
    where: "JVM flags",
    lang: "bash",
    code: `# JDK 27+: simplest is no jdk.tls.namedGroups at all.
# If you must set it, hybrid first:
java -Djdk.tls.namedGroups="X25519MLKEM768,x25519,secp256r1" -jar app.jar`,
    verify: "Re-run this check after restarting the JVM.",
    partly: "Put X25519MLKEM768 first in jdk.tls.namedGroups (or SSLParameters.setNamedGroups), or remove the setting.",
    sources: [
      { label: "JEP 527: Post-Quantum Hybrid Key Exchange for TLS 1.3", url: "https://openjdk.org/jeps/527" },
    ],
  },
  {
    id: "cloudflare",
    name: "Cloudflare",
    requires: "The site proxied through Cloudflare (orange cloud).",
    intro:
      "Visitors get hybrid post-quantum key agreement with Cloudflare automatically over TLS 1.3. The leg from Cloudflare to your server is post-quantum only if your server supports it.",
    where: "Dashboard → SSL/TLS → Overview",
    lang: "text",
    code: `1. Proxy the hostname through Cloudflare (DNS record: Proxied).
2. SSL/TLS → Overview → "Origin connection & post-quantum encryption":
   keep Automatic key exchange on (the default).
3. Upgrade your origin server with one of the other tabs,
   so the Cloudflare-to-origin connection is post-quantum too.`,
    verify: "Re-run this check. To test the origin directly, use the openssl command with your origin's address.",
    partly: "Cloudflare's edge already prefers the hybrid, so a Partly result usually means traffic isn't going through Cloudflare's proxy. Check the DNS record is Proxied.",
    sources: [
      { label: "Cloudflare: Post-quantum cryptography", url: "https://developers.cloudflare.com/ssl/post-quantum-cryptography/" },
      {
        label: "Cloudflare: Automatic key exchange to origins",
        url: "https://developers.cloudflare.com/ssl/origin-configuration/automatic-key-exchange/",
      },
    ],
  },
  {
    id: "aws",
    name: "AWS",
    requires: "An HTTPS listener on an Application or Network Load Balancer, or a CloudFront distribution.",
    intro:
      "Load balancers: switch each HTTPS/TLS listener to a security policy with PQ in its name. CloudFront: hybrid key exchange is on automatically for TLS 1.3 viewers on every security policy.",
    where: "Each ALB/NLB listener (also update CloudFormation / Terraform, or the next deploy reverts it)",
    lang: "bash",
    code: `aws elbv2 modify-listener \\
  --listener-arn "$LISTENER_ARN" \\
  --ssl-policy ELBSecurityPolicy-TLS13-1-2-Res-PQ-2025-09`,
    notes: [
      "ELBSecurityPolicy-TLS13-1-2-FIPS-PQ-2025-09 is the FIPS version. The CLI, CloudFormation and CDK still default to an older policy without PQ.",
      "CloudFront's TLS1.3_2025 policy allows TLS 1.3 only, if you also want to drop TLS 1.2.",
    ],
    verify: "Re-run this check after the listener updates (it takes effect right away).",
    partly: "The listener is likely on an older policy. Move it to a policy with PQ in the name.",
    sources: [
      {
        label: "AWS: Security policies for your Application Load Balancer",
        url: "https://docs.aws.amazon.com/elasticloadbalancing/latest/application/describe-ssl-policies.html",
      },
      {
        label: "AWS: CloudFront TLS policy with post-quantum support",
        url: "https://aws.amazon.com/about-aws/whats-new/2025/09/amazon-cloudfront-TLS-policy-post-quantum-support",
      },
    ],
  },
  {
    id: "gcp",
    name: "Google Cloud",
    requires: "An Application Load Balancer or proxy Network Load Balancer.",
    intro:
      "Since October 2026, X25519MLKEM768 is on by default for these load balancers. If yours doesn't use it, its SSL policy probably has post-quantum key exchange set to DEFERRED. Set it to ENABLED.",
    where: "The SSL policy attached to the load balancer's target proxy",
    lang: "text",
    code: `SSL policy → post-quantum-key-exchange
  DEFERRED  →  ENABLED`,
    notes: ["This covers client-to-load-balancer connections only. Clients must support TLS 1.3 and X25519MLKEM768."],
    verify: "Re-run this check after the policy change rolls out.",
    partly: "Check that the SSL policy allows TLS 1.3 and doesn't defer post-quantum key exchange.",
    sources: [{ label: "Google Cloud: Post-quantum TLS", url: "https://docs.cloud.google.com/load-balancing/docs/post-quantum-tls" }],
  },
  {
    id: "azure",
    name: "Azure Front Door",
    requires: "Azure Front Door Standard or Premium.",
    intro:
      "The Standard TLS key exchange policy (the default) includes X25519MLKEM768. If a custom domain uses Enhanced or a Custom policy without it, switch back to Standard or add X25519MLKEM768.",
    where: "Custom domain → TLS key exchange policy",
    lang: "text",
    code: `Custom domain → TLS key exchange policy → Standard
  (or Custom, with X25519MLKEM768 selected
   plus a classical group if TLS 1.2 is allowed)`,
    notes: [
      "The Enhanced policy drops X25519-based groups, including X25519MLKEM768, which is the hybrid most browsers send.",
      "This covers client-to-Front Door connections only. The connection to your origin is separate.",
    ],
    verify: "Re-run this check after the domain update.",
    partly: "Use the Standard policy, or a Custom policy that includes X25519MLKEM768.",
    sources: [
      { label: "Azure Front Door: TLS key exchange policy", url: "https://learn.microsoft.com/en-us/azure/frontdoor/tls-key-exchange-policy" },
    ],
  },
];

/** Short fixes for turning off TLS 1.0 and 1.1. */
export const LEGACY_TLS_FIXES: { name: string; code: string }[] = [
  { name: "nginx", code: "ssl_protocols TLSv1.2 TLSv1.3;" },
  { name: "Apache", code: "SSLProtocol -all +TLSv1.2 +TLSv1.3" },
  { name: "HAProxy", code: "ssl-default-bind-options ssl-min-ver TLSv1.2" },
  { name: "Node.js", code: 'minVersion: "TLSv1.2"' },
  { name: "Go", code: "MinVersion: tls.VersionTLS12" },
];
