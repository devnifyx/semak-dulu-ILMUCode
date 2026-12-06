import "server-only";
import { createHash } from "node:crypto";
import { cacheGet, cacheSet } from "../redis";

// Links an outside service called dangerous, remembered 7 days so the next person is warned at once.
// Only a hash of the link is stored (links can carry phone or IC numbers), and only outside
// verdicts, never ours, or anyone could get a real shop's link flagged for everyone.
const KEEP_SECONDS = 7 * 24 * 60 * 60;
const REMEMBERED = new Set(["safe_browsing", "urlhaus_listed", "vt_malicious"]);

const keyFor = (url: string) => `bad:${createHash("sha256").update(url).digest("hex")}`;

function rememberedFlags(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((f): f is string => typeof f === "string" && REMEMBERED.has(f)) : [];
}

export async function knownBadLinks(urls: string[]): Promise<Map<string, string[]>> {
  const found = new Map<string, string[]>();
  await Promise.all(
    urls.map(async (url) => {
      const cached = await cacheGet(keyFor(url));
      if (cached === null) return;
      try {
        const flags = rememberedFlags(JSON.parse(cached));
        if (flags.length) found.set(url, flags);
      } catch {
        // A damaged entry is ignored; the link is simply checked fresh.
      }
    }),
  );
  return found;
}

export async function rememberBadLinks(flagsByUrl: Map<string, string[]>): Promise<void> {
  await Promise.all(
    [...flagsByUrl].map(async ([url, flags]) => {
      const keep = rememberedFlags(flags);
      if (keep.length) await cacheSet(keyFor(url), JSON.stringify(keep), KEEP_SECONDS);
    }),
  );
}
