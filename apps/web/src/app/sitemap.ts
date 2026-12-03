import { ALGORITHMS } from "@pqe/core/knowledge";
import type { MetadataRoute } from "next";
import { getArticles } from "@/lib/learn";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const page = (path: string, priority: number): MetadataRoute.Sitemap[number] => ({
    url: `${SITE_URL}${path}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority,
  });
  return [
    page("", 1),
    page("/start", 0.9),
    page("/check", 0.9),
    page("/scan", 0.8),
    page("/install", 0.9),
    page("/learn", 0.9),
    page("/learn/algorithms", 0.8),
    page("/privacy", 0.3),
    ...getArticles().map((a) => page(`/learn/${a.slug}`, 0.7)),
    ...ALGORITHMS.map((a) => page(`/learn/algorithms/${a.id}`, 0.5)),
  ];
}
