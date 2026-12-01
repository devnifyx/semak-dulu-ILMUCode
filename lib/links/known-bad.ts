import "server-only";
import { createHash } from "node:crypto";
import { cacheGet, cacheSet } from "../redis";

// Links an outside service called dangerous, remembered for 7 days (docs/DATABASE.md §2), so the
// next person who gets the same link is warned straight away without asking those services again.
// - Only a hash of the link is stored, never the link: links can carry phone or IC numbers.
// - Only outside verdicts are kept (Google Safe Browsing, URLhaus, VirusTotal with 2+ engines),
//   never our own: otherwise anyone could get a real shop's link flagged for everyone.
// - After 7 days the link is checked fresh again: scam links change fast, cleaned sites recover.
const KEEP_SECONDS = 7 * 24 * 60 * 60;
const REMEMBERED = new Set(["safe_browsing", "urlhaus_listed", "vt_malicious"]);

const keyFor = (url: string) => `bad:${createHash("sha256").update(url).digest("hex")}`;

function rememberedFlags(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((f): f is string => typeof f === "string" && REMEMBERED.has(f)) : [];
}

// The URLs already known to be bad, with the outside flags that made them so.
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

// Keeps only the outside flags; links with none are not stored.
export async function rememberBadLinks(flagsByUrl: Map<string, string[]>): Promise<void> {
  await Promise.all(
    [...flagsByUrl].map(async ([url, flags]) => {
      const keep = rememberedFlags(flags);
      if (keep.length) await cacheSet(keyFor(url), JSON.stringify(keep), KEEP_SECONDS);
    }),
  );
}
