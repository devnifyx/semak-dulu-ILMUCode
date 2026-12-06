const SHARE_CACHE = "semakdulu-share";
const MAX_AGE_MS = 10 * 60 * 1000;

export type Shared = { kind: "text"; text: string } | { kind: "image"; file: File };

export function registerServiceWorker(): void {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
  });
}

export async function takeShared(): Promise<Shared | null> {
  if (!("caches" in window)) return null;
  try {
    const cache = await caches.open(SHARE_CACHE);
    const metaResponse = await cache.match("/__shared/meta");
    if (!metaResponse) return null;
    const meta = (await metaResponse.json()) as { kind: "text" | "image"; text?: string; at: number };
    const imageResponse = meta.kind === "image" ? await cache.match("/__shared/image") : undefined;
    await Promise.all([cache.delete("/__shared/meta"), cache.delete("/__shared/image")]);

    if (Date.now() - meta.at > MAX_AGE_MS) return null;
    if (meta.kind === "text" && meta.text) return { kind: "text", text: meta.text };
    if (meta.kind === "image" && imageResponse) {
      const blob = await imageResponse.blob();
      return { kind: "image", file: new File([blob], "shared-screenshot", { type: blob.type }) };
    }
  } catch {
  }
  return null;
}
