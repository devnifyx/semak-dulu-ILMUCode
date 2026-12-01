import "server-only";
import { headRequest, isAllowedTarget, type HeadResult } from "./ssrf-guard";

// Known public link shorteners. We only ever contact these hosts; the first non-shortener URL
// in the redirect chain is the destination, and it is analysed by string/reputation only.
export const SHORTENERS = new Set([
  "bit.ly",
  "tinyurl.com",
  "s.id",
  "shorturl.at",
  "cutt.ly",
  "t.co",
  "is.gd",
  "rb.gy",
  "ow.ly",
  "buff.ly",
  "rebrand.ly",
  "tiny.cc",
  "t.ly",
  "shorturl.asia",
]);

const MAX_HOPS = 5;
const HOP_TIMEOUT_MS = 3_000;

export function toUrl(raw: string): URL | null {
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `http://${raw}`);
  } catch {
    return null;
  }
}

export function isShortener(url: URL): boolean {
  return SHORTENERS.has(url.hostname.toLowerCase().replace(/^www\./, ""));
}

// Returns the destination URL, or undefined when the link is not a shortener or can't be followed.
export async function unshorten(
  raw: string,
  head: (url: URL, timeoutMs: number) => Promise<HeadResult> = headRequest,
): Promise<string | undefined> {
  let current = toUrl(raw);
  if (!current || !isShortener(current)) return undefined;

  for (let hop = 0; hop < MAX_HOPS; hop += 1) {
    if (!isAllowedTarget(current)) return undefined;
    let res: HeadResult;
    try {
      res = await head(current, HOP_TIMEOUT_MS);
    } catch {
      return undefined; // timeout, blocked address or network error: no destination
    }
    if (res.status < 300 || res.status >= 400 || !res.location) return undefined;

    let next: URL;
    try {
      next = new URL(res.location, current);
    } catch {
      return undefined; // malformed Location header
    }
    if (!isAllowedTarget(next)) return undefined;
    if (!isShortener(next)) return next.toString();
    current = next;
  }
  return undefined; // too many hops
}
