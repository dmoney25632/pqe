import type { MetadataRoute } from "next";
import { SITE_DESCRIPTION } from "@/lib/site";

/** Lets phones install the site as an app (Add to Home Screen / Install app), opening full-screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "pqe: post-quantum readiness",
    short_name: "pqe",
    description: SITE_DESCRIPTION,
    id: "/",
    start_url: "/?source=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f5f4eb",
    theme_color: "#f5f4eb",
    categories: ["developer", "security", "education", "utilities"],
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/app-icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app-icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app-icon/maskable-512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Check a website", short_name: "Check", url: "/check", description: "Is a site quantum-safe?" },
      { name: "Scan code", short_name: "Scan", url: "/scan", description: "Paste code and see what breaks" },
      { name: "Get started", short_name: "Start", url: "/start" },
      { name: "Learn", short_name: "Learn", url: "/learn" },
    ],
  };
}
