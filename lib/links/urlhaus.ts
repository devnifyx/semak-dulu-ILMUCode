import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { env } from "../env";
import { cacheGet, cacheSet } from "../redis";

// URLhaus (abuse.ch) URL lookup: known malware-download links, e.g. fake "wedding card" APKs.
// Exact-URL lookup only, never the host lookup: big shared hosts (Google Drive, GitHub) have
// reported files on them, so a host match would flag every link to them.
// Returns the subset of URLs that URLhaus lists, or null when there's no key or every lookup failed.
const ENDPOINT = "https://urlhaus-api.abuse.ch/v1/url/";
const TIMEOUT_MS = 3_000;
// Listed for 1 h; "not listed" for only 15 min, like VirusTotal (lib/links/reputation.ts), so an
// early clean answer doesn't hide a link URLhaus lists soon after.
const LISTED_SECONDS = 60 * 60;
const NOT_LISTED_SECONDS = 15 * 60;

const Reply = z.object({ query_status: z.string() });

async function lookup(url: string, key: string): Promise<boolean | null> {
  const cacheKey = `uh:${createHash("sha256").update(url).digest("hex")}`;
  const cached = await cacheGet(cacheKey);
  if (cached !== null) return cached === "1";
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Auth-Key": key },
      body: new URLSearchParams({ url }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const reply = Reply.safeParse(await res.json());
    if (!reply.success) return null;
    // "ok" = listed; "no_results" / "invalid_url" = not listed; anything else is an error.
    const status = reply.data.query_status;
    if (status !== "ok" && status !== "no_results" && status !== "invalid_url") return null;
    const listed = status === "ok";
    await cacheSet(cacheKey, listed ? "1" : "0", listed ? LISTED_SECONDS : NOT_LISTED_SECONDS);
    return listed;
  } catch {
    return null;
  }
}

export async function urlhausMatches(urls: string[]): Promise<Set<string> | null> {
  if (urls.length === 0) return new Set();
  let key: string;
  try {
    key = env("urlhaus").URLHAUS_AUTH_KEY;
  } catch {
    return null;
  }
  const results = await Promise.all(urls.map(async (u) => [u, await lookup(u, key)] as const));
  if (results.every(([, listed]) => listed === null)) return null;
  return new Set(results.filter(([, listed]) => listed === true).map(([u]) => u));
}
