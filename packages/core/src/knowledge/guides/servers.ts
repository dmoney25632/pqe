// OWNER: knowledge agent. Contract: see ../../types.ts
// Migration guide bodies are Markdown in template literals (escape backticks as \`).

import type { MigrationGuide } from "../../types";

export const SERVERS_GUIDES: MigrationGuide[] = [
  {
    id: "nginx-hybrid-tls",
    from: ["ecdh", "x25519", "dh", "tls-legacy"],
    to: ["x25519mlkem768", "secp256r1mlkem768"],
    language: "config",
    library: "nginx (with OpenSSL 3.5+)",
    title: "nginx: enable hybrid post-quantum TLS (X25519MLKEM768)",
    maturity: "ready",
    body: `## Why

nginx delegates key exchange to the TLS library it is built with. Built against **OpenSSL 3.5+** (or BoringSSL / AWS-LC), nginx negotiates X25519MLKEM768 with modern browsers out of the box, because \`ssl_ecdh_curve\` defaults to \`auto\`, which uses the library's default list. The usual blockers are an old OpenSSL and an \`ssl_ecdh_curve\` line copied from an old hardening guide.

## Steps

1. Find the library nginx uses: \`nginx -V 2>&1 | grep -i "built with"\` (look for \`OpenSSL 3.5\` or later; "running with" may also be printed if it differs).
2. If it is older, install an nginx build linked to OpenSSL 3.5+ (newer distro release, official nginx packages on a newer base, or a container image), or build with \`--with-openssl=/path/to/openssl-3.5.x\`.
3. Remove or fix \`ssl_ecdh_curve\`.
4. Ensure \`ssl_protocols\` includes \`TLSv1.3\`.
5. Reload: \`nginx -t && nginx -s reload\`.

## Before

\`\`\`nginx
ssl_protocols TLSv1.2;
ssl_ecdh_curve secp384r1:prime256v1;
\`\`\`

## After

\`\`\`nginx
ssl_protocols TLSv1.2 TLSv1.3;
# Either delete ssl_ecdh_curve (default "auto" = OpenSSL 3.5+ defaults, hybrid preferred) or:
ssl_ecdh_curve X25519MLKEM768:X25519:prime256v1:secp384r1;
\`\`\`

## Gotchas

- **Unknown group name**: with an OpenSSL older than 3.5, \`nginx -t\` fails on \`X25519MLKEM768\`. That is a useful check.
- **Upstream (proxy_pass) connections** are separate: nginx acting as a client uses \`proxy_ssl_conf_command Groups ...\` (nginx 1.19.4+) if you need to set groups for upstream TLS.
- **Stream module** (\`stream { ... }\`) has its own \`ssl_ecdh_curve\`.
- **Middleboxes** between clients and nginx may mishandle the larger ClientHello; monitor handshake errors after rollout.

## Verify

\`\`\`bash
echo | openssl s_client -connect your-host:443 2>/dev/null | grep "Negotiated TLS1.3 group"
# Negotiated TLS1.3 group: X25519MLKEM768
npx -y pqe-cli check your-host.example
\`\`\`

In browser DevTools (Chrome: Security panel), the connection's key exchange shows X25519MLKEM768.
`,
  },
  {
    id: "caddy-hybrid-tls",
    from: ["ecdh", "x25519", "tls-legacy"],
    to: ["x25519mlkem768"],
    language: "config",
    library: "Caddy 2.10+",
    title: "Caddy: hybrid post-quantum TLS is the default since 2.10; keep it that way",
    maturity: "ready",
    body: `## Why

Caddy is written in Go and uses \`crypto/tls\`, which enables X25519MLKEM768 by default since Go 1.24. Caddy **2.10.0+** ships with it on by default. Caddy's documentation recommends not changing the \`curves\` defaults.

## Steps

1. \`caddy version\` → 2.10.0 or later; upgrade if not.
2. Search your Caddyfile / JSON config for \`curves\` (Caddyfile \`tls { curves ... }\`, JSON \`"curves"\`). Remove it, or include \`x25519mlkem768\`.
3. Do not restrict \`protocols\` to TLS 1.2.

## Before

\`\`\`caddyfile
example.com {
	tls {
		protocols tls1.2 tls1.2
		curves x25519 secp256r1
	}
}
\`\`\`

## After

\`\`\`caddyfile
example.com {
	# Simplest: no tls curves override at all.
	# If you must list them, include the hybrid:
	tls {
		curves x25519mlkem768 x25519 secp256r1
	}
}
\`\`\`

## Gotchas

- **Custom Caddy builds** (xcaddy) inherit the Go version used to build them; build with Go 1.24+.
- **\`reverse_proxy\` to HTTPS upstreams** uses Caddy as a TLS client; it also gets the Go defaults unless the transport's TLS settings override curves.
- **Certificates** (automatic ACME RSA/ECDSA) are unaffected.

## Verify

\`\`\`bash
echo | openssl s_client -connect example.com:443 2>/dev/null | grep "Negotiated TLS1.3 group"
npx -y pqe-cli check example.com
\`\`\`
`,
  },
  {
    id: "cloudflare-hybrid-tls",
    from: ["ecdh", "x25519", "tls-legacy"],
    to: ["x25519mlkem768"],
    language: "config",
    library: "Cloudflare (edge and origin)",
    title: "Cloudflare: hybrid post-quantum TLS to visitors is automatic; check the origin leg too",
    maturity: "ready",
    body: `## Why

If your site is proxied through Cloudflare, connections from browsers that support X25519MLKEM768 (Chrome/Edge 131+, Firefox 132+ desktop, Safari 26+) to Cloudflare's edge already use hybrid post-quantum key agreement; there is nothing to enable. The remaining leg is **Cloudflare → your origin**, which is protected only if your origin server supports the hybrid.

## Steps

1. **Edge**: nothing to do. Confirm with \`npx -y pqe-cli check yourdomain.com\` or Cloudflare Radar's post-quantum browser check.
2. **Origin**: Cloudflare's *Automatic key exchange* (on by default for existing and new zones) probes your origin and prefers post-quantum key agreement when the origin supports it. Make your origin support it: OpenSSL 3.5+ / BoringSSL / AWS-LC, Go 1.24+, rustls with aws-lc-rs, Caddy 2.10+, and so on (see the server guides).
3. Optionally set the **Post-quantum hybrid** compliance requirement in the zone's Automatic key exchange settings if every origin supports it. Origins that don't will then fail with HTTP 525, including \`fetch()\` from Workers in that zone, so roll out carefully.
4. Using **Cloudflare Tunnel** (\`cloudflared\`)? Its connection to Cloudflare uses post-quantum key agreement.

## Before

Origin on OpenSSL 3.0 (or Go < 1.24): visitor ↔ edge is post-quantum, edge ↔ origin is classical X25519/P-256.

## After

Origin upgraded (for example nginx linked against OpenSSL 3.5+ with default \`ssl_ecdh_curve\`), so both legs negotiate X25519MLKEM768.

## Gotchas

- **The older Origin Post-Quantum Encryption API is now a no-op**, according to Cloudflare's docs; use Automatic key exchange settings instead.
- **Split ClientHello**: Cloudflare's ClientHello to your origin spans two packets with ML-KEM. Some origin-side load balancers or firewalls mishandle this; Automatic key exchange falls back gracefully unless you enforce the compliance requirement.
- **Post-quantum signatures to origin**: since mid-2026 Cloudflare supports ML-DSA certificates for Authenticated Origin Pulls and Custom Origin Trust Store; this requires TLS 1.3 and an ML-DSA-capable origin (for example OpenSSL 3.5+), and ML-DSA keys uploaded in seed-only encoding.
- **Other providers** (CDNs, WAFs, load balancers) in front of or behind Cloudflare each need their own check.

## Verify

\`\`\`bash
# Edge
echo | openssl s_client -connect yourdomain.com:443 -servername yourdomain.com 2>/dev/null | grep "Negotiated TLS1.3 group"
# Origin (directly, bypassing Cloudflare)
echo | openssl s_client -connect ORIGIN_IP:443 -servername yourdomain.com 2>/dev/null | grep "Negotiated TLS1.3 group"
\`\`\`
`,
  },
  {
    id: "aws-elb-hybrid-tls",
    from: ["ecdh", "x25519", "tls-legacy"],
    to: ["x25519mlkem768", "secp256r1mlkem768"],
    language: "config",
    library: "AWS Application / Network Load Balancer",
    title: "AWS ALB/NLB: switch HTTPS/TLS listeners to a PQ security policy",
    maturity: "ready",
    body: `## Why

Since November 2025, AWS Application Load Balancers and Network Load Balancers offer TLS security policies with hybrid post-quantum key exchange. Policies with **PQ** in their name support \`X25519MLKEM768\`, \`SecP256r1MLKEM768\` and \`SecP384r1MLKEM1024\` (TLS 1.3 only) alongside classical groups. Existing listeners keep their old policy until you change it.

At the time of writing the PQ policies include:

| Policy | Notes |
|---|---|
| \`ELBSecurityPolicy-TLS13-1-2-Res-PQ-2025-09\` | Recommended by AWS; console default for new listeners |
| \`ELBSecurityPolicy-TLS13-1-2-PQ-2025-09\` | TLS 1.2 + 1.3, broader cipher list |
| \`ELBSecurityPolicy-TLS13-1-3-PQ-2025-09\` | TLS 1.3 only |
| \`...-FIPS-PQ-2025-09\` variants | FIPS |

Check the "Security policies" page of the ELB documentation for the current list before applying.

## Steps

1. List listeners and their policies:

   \`\`\`bash
   aws elbv2 describe-listeners --load-balancer-arn "$LB_ARN" \\
     --query 'Listeners[].{Port:Port,Protocol:Protocol,Policy:SslPolicy,Arn:ListenerArn}'
   \`\`\`

2. Update each HTTPS/TLS listener:

   \`\`\`bash
   aws elbv2 modify-listener --listener-arn "$LISTENER_ARN" \\
     --ssl-policy ELBSecurityPolicy-TLS13-1-2-Res-PQ-2025-09
   \`\`\`

3. Infrastructure as code: change the policy there too (CloudFormation \`SslPolicy\`, Terraform \`aws_lb_listener.ssl_policy\`), or the next deploy reverts it.
4. Watch ALB connection logs, which record the negotiated key exchange, to see what share of clients is post-quantum.

## Before

\`\`\`hcl
resource "aws_lb_listener" "https" {
  ssl_policy = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  # ...
}
\`\`\`

## After

\`\`\`hcl
resource "aws_lb_listener" "https" {
  ssl_policy = "ELBSecurityPolicy-TLS13-1-2-Res-PQ-2025-09"
  # ...
}
\`\`\`

## Gotchas

- **Clients must also support it.** Clients without ML-KEM (or on TLS 1.2) fall back to classical groups; nothing breaks.
- **ALB → target connections** are a separate TLS session; targets need their own PQ-capable stack if you re-encrypt.
- **CloudFront, API Gateway and other services** have their own settings and timelines; check each.
- **CNSA 2.0 policies** (\`...-CNSA2-...-FIPS-PQ-2026-07\`) use pure ML-KEM-1024 and secp384r1 only, which many ordinary clients won't support.

## Verify

\`\`\`bash
echo | openssl s_client -connect your-alb-hostname:443 2>/dev/null | grep "Negotiated TLS1.3 group"
npx -y pqe-cli check your-domain.example
\`\`\`
`,
  },
];
