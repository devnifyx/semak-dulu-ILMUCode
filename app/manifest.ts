import type { MetadataRoute } from "next";

// PWA manifest (FR-06): lets both phones "Add to Home Screen" and open SemakDulu like an app.
// share_target (FR-17, Android only): WhatsApp → Share → SemakDulu. POST, so the message never
// appears in a URL; public/sw.js receives it.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SemakDulu",
    short_name: "SemakDulu",
    description: "Semak mesej WhatsApp yang mencurigakan sebelum percaya.",
    lang: "ms",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f4f7fa",
    theme_color: "#0369a1",
    share_target: {
      action: "/share",
      method: "POST",
      enctype: "multipart/form-data",
      params: {
        title: "title",
        text: "text",
        url: "url",
        files: [{ name: "image", accept: ["image/png", "image/jpeg", "image/webp", "image/*"] }],
      },
    },
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
