import "server-only";
import { z } from "zod";
import { env } from "../env";
import { MAX_IMAGE_BYTES, sniffImageType } from "../image";

// "Bandingkan laman": a picture of a web page as a phone shows it, taken by Firecrawl
// (firecrawl.dev, POST /v2/scrape). Firecrawl's browser opens the page, not our server, so a
// scam page never runs anywhere near us (SECURITY.md §5). We only download the finished picture,
// and only from Firecrawl's own storage host. Tested 4 Dec: ~6 s and 1 credit for a 390×844 PNG.

const SCRAPE_URL = "https://api.firecrawl.dev/v2/scrape";
// Where Firecrawl keeps screenshots (seen 4 Dec). Anything else in the answer is refused.
const SCREENSHOT_HOST = "storage.googleapis.com";
const SCRAPE_TIMEOUT_MS = 30_000;
const DOWNLOAD_TIMEOUT_MS = 10_000;

export type Screenshot =
  | { ok: true; dataUrl: string; finalUrl: string }
  // gone: the page answered with an error (taken down, as scam pages often are within days).
  // blocked: the site showed a robot check instead of itself; that picture would only confuse.
  | { ok: false; reason: "no_key" | "gone" | "blocked" | "failed" };

const Answer = z.object({
  success: z.literal(true),
  data: z.object({
    screenshot: z.url(),
    metadata: z
      .object({ statusCode: z.number().optional(), url: z.string().optional(), title: z.string().optional() })
      .optional(),
  }),
});

// A robot check in place of the page: Shopee sends Firecrawl to /verify/captcha (seen 4 Dec), and
// Cloudflare-style walls are titled "Just a moment…" or "Access denied". The address is only looked
// at when the site moved us somewhere else, since scam links themselves often say "verify".
const WALL_TITLE = /just a moment|attention required|access denied|are you a robot|security check|captcha/i;
const WALL_PATH = /captcha|\/challenge|cdn-cgi|verify\/traffic/i;

export function isRobotCheck(requested: string, finalUrl: string | undefined, title: string | undefined): boolean {
  if (title && WALL_TITLE.test(title)) return true;
  if (!finalUrl || finalUrl === requested) return false;
  try {
    return WALL_PATH.test(new URL(finalUrl).pathname);
  } catch {
    return false;
  }
}

export async function takeScreenshot(pageUrl: string, fetcher: typeof fetch = fetch): Promise<Screenshot> {
  let key: string;
  try {
    key = env("firecrawl").FIRECRAWL_API_KEY;
  } catch {
    return { ok: false, reason: "no_key" };
  }

  let answer: z.infer<typeof Answer>;
  try {
    const res = await fetcher(SCRAPE_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        url: pageUrl,
        formats: [{ type: "screenshot", viewport: { width: 390, height: 844 } }],
        mobile: true, // the scam page as it looks on the phone the message came to
        location: { country: "MY", languages: ["ms-MY", "en-MY"] }, // some scam pages only show to Malaysia
        onlyMainContent: false,
        blockAds: true,
        storeInCache: false, // don't add the page to Firecrawl's index
        timeout: SCRAPE_TIMEOUT_MS - 2_000,
      }),
      signal: AbortSignal.timeout(SCRAPE_TIMEOUT_MS),
    });
    if (!res.ok) {
      console.warn(`[screenshot] Firecrawl answered ${res.status}`);
      return { ok: false, reason: "failed" };
    }
    const parsed = Answer.safeParse(await res.json());
    if (!parsed.success) return { ok: false, reason: "failed" };
    answer = parsed.data;
  } catch (err) {
    console.warn(`[screenshot] Firecrawl unavailable (${err instanceof Error ? err.name : "error"})`);
    return { ok: false, reason: "failed" };
  }

  const meta = answer.data.metadata;
  if (isRobotCheck(pageUrl, meta?.url, meta?.title)) return { ok: false, reason: "blocked" };
  if ((meta?.statusCode ?? 200) >= 400) return { ok: false, reason: "gone" };

  const dataUrl = await downloadPicture(answer.data.screenshot, fetcher);
  if (!dataUrl) return { ok: false, reason: "failed" };
  return { ok: true, dataUrl, finalUrl: answer.data.metadata?.url ?? pageUrl };
}

// The picture comes back as a short-lived link; it is fetched here and sent on as a data URL, so the
// page's CSP stays "images from ourselves only" and phones never contact Firecrawl's storage.
async function downloadPicture(link: string, fetcher: typeof fetch): Promise<string | null> {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== SCREENSHOT_HOST) return null;
  try {
    const res = await fetcher(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS), redirect: "error" });
    if (!res.ok) return null;
    if (Number(res.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MAX_IMAGE_BYTES) return null;
    const mime = sniffImageType(bytes);
    return mime ? `data:${mime};base64,${Buffer.from(bytes).toString("base64")}` : null;
  } catch {
    return null;
  }
}
