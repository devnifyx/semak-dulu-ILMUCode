// SemakDulu service worker. One job only: receive Android "Share → SemakDulu" (Web Share Target,
// FR-17). The shared text or screenshot is kept on this phone in Cache Storage and the page picks
// it up; it never appears in a URL and never reaches our server's logs (docs/SECURITY.md §7.2).
// No page caching here, so a stale app can never be stuck on the phone.

const SHARE_CACHE = "semakdulu-share";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method === "POST" && url.origin === self.location.origin && url.pathname === "/share") {
    event.respondWith(receiveShare(event.request));
  }
});

async function receiveShare(request) {
  try {
    const form = await request.formData();
    const image = form.getAll("image").find((f) => f instanceof File && f.type.startsWith("image/"));
    // WhatsApp shares the message as "text". "title" is often just the app's name, so it's used
    // only when there is no text; a shared URL is added unless the text already contains it.
    const field = (k) => String(form.get(k) ?? "").trim();
    let text = field("text") || field("title");
    const url = field("url");
    if (url && !text.includes(url)) text = text ? `${text}\n${url}` : url;

    const cache = await caches.open(SHARE_CACHE);
    await cache.delete("/__shared/image");
    if (image) {
      await cache.put("/__shared/image", new Response(image, { headers: { "Content-Type": image.type } }));
      await cache.put("/__shared/meta", Response.json({ kind: "image", at: Date.now() }));
    } else if (text) {
      await cache.put("/__shared/meta", Response.json({ kind: "text", text, at: Date.now() }));
    }
  } catch {
    // Unreadable share: open the app normally.
  }
  return Response.redirect("/?shared=1", 303);
}
