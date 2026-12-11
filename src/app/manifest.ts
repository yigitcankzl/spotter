import type { MetadataRoute } from "next";

// Installable app: opens standalone like a native log, on paper colours, with the notebook icons
// from scripts/make-icons.mjs. public/sw.js makes it work offline.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Spotter · training log",
    short_name: "Spotter",
    description: "A strength-training notebook: log sets, follow your progress, ask your log.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f8f9f4",
    theme_color: "#f8f9f4",
    categories: ["health", "fitness", "sports"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
