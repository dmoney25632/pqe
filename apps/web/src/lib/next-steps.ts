import "server-only";
import { ALGORITHMS } from "@pqe/core/knowledge";
import type { NextStep } from "@/components/check/result-card";
import { getArticles } from "./learn";

function article(re: RegExp): { slug: string; title: string; description: string } | undefined {
  return getArticles().find((a) => re.test(a.slug) || re.test(a.title));
}

/** Links shown under a website check. Built from whatever Learn content and algorithms exist. */
export function checkNextSteps(): NextStep[] {
  const steps: NextStep[] = [];
  const tls = article(/tls|https|web ?server|website/i);
  if (tls) steps.push({ href: `/learn/${tls.slug}`, title: tls.title, description: tls.description });
  const hndl = article(/harvest/i);
  if (hndl && hndl.slug !== tls?.slug) steps.push({ href: `/learn/${hndl.slug}`, title: hndl.title, description: hndl.description });
  const hybrid = ALGORITHMS.find((a) => /x25519.?ml.?kem/i.test(a.id)) ?? ALGORITHMS.find((a) => a.id.startsWith("ml-kem"));
  if (hybrid) {
    steps.push({ href: `/learn/algorithms/${hybrid.id}`, title: `About ${hybrid.name}`, description: hybrid.summary });
  }
  steps.push({
    href: "/install",
    title: "Ask your AI to fix it",
    description: "Add pqe to Claude, Cursor or VS Code and ask it to upgrade your server config.",
  });
  if (steps.length < 4) {
    steps.push({ href: "/learn", title: "Learn the basics", description: "What post-quantum cryptography is, in plain English." });
  }
  return steps.slice(0, 4);
}
