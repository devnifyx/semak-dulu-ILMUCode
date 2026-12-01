import { beforeEach, describe, expect, it, vi } from "vitest";

// The 7-day "known bad link" memory (lib/links/known-bad.ts), with the cache mocked as a Map.
const store = vi.hoisted(() => new Map<string, { value: string; ttl: number }>());
vi.mock("@/lib/redis", () => ({
  cacheGet: async (key: string) => store.get(key)?.value ?? null,
  cacheSet: async (key: string, value: string, ttl: number) => void store.set(key, { value, ttl }),
}));

import { analyzeLinks, type LinkDeps } from "@/lib/links/analyze";
import { knownBadLinks, rememberBadLinks } from "@/lib/links/known-bad";

const BAD = "https://phish.example/login?phone=0123456789";
const OK = "https://example.com/";

beforeEach(() => store.clear());

describe("known bad links", () => {
  it("remembers outside verdicts for 7 days under a hash, never the link itself", async () => {
    await rememberBadLinks(new Map([[BAD, ["safe_browsing", "vt_malicious"]]]));
    const [[key, entry]] = [...store];
    expect(key).toMatch(/^bad:[0-9a-f]{64}$/);
    expect(key + entry.value).not.toContain("phish");
    expect(key + entry.value).not.toContain("0123456789");
    expect(entry.ttl).toBe(7 * 24 * 60 * 60);
    expect(await knownBadLinks([BAD, OK])).toEqual(new Map([[BAD, ["safe_browsing", "vt_malicious"]]]));
  });

  it("never stores our own signals or a single VirusTotal engine", async () => {
    await rememberBadLinks(new Map([[BAD, ["vt_flagged", "brand_lookalike", "risky_tld"]], [OK, []]]));
    expect(store.size).toBe(0);
  });

  it("ignores damaged or foreign entries", async () => {
    store.set("bad:x", { value: "x", ttl: 1 });
    await rememberBadLinks(new Map([[BAD, ["urlhaus_listed"]]]));
    const [key] = [...store.keys()].filter((k) => k !== "bad:x");
    store.set(key, { value: '["brand_lookalike","nonsense"]', ttl: 1 });
    expect(await knownBadLinks([BAD])).toEqual(new Map());
  });
});

describe("analyzeLinks with the known-bad memory", () => {
  const deps = (): LinkDeps => ({
    unshorten: async () => undefined,
    safeBrowsing: vi.fn(async (urls: string[]) => new Set(urls.filter((u) => u === BAD))),
    urlhaus: vi.fn(async () => new Set<string>()),
    virusTotal: vi.fn(async () => 0),
    domainAge: async () => 3650,
    officialSites: async () => [],
    knownBad: knownBadLinks,
    rememberBad: rememberBadLinks,
  });

  it("asks the outside services once, then answers the next person from memory", async () => {
    const first = deps();
    const [firstBad] = await analyzeLinks([BAD], first);
    expect(firstBad.flags).toContain("safe_browsing");
    expect(first.safeBrowsing).toHaveBeenCalledWith([BAD]);

    const second = deps();
    const [again, other] = await analyzeLinks([BAD, OK], second);
    expect(again.flags).toContain("safe_browsing");
    expect(other.flags).not.toContain("safe_browsing");
    // Only the unknown link is looked up again.
    expect(second.safeBrowsing).toHaveBeenCalledWith([OK]);
    expect(second.urlhaus).toHaveBeenCalledWith([OK]);
    expect(second.virusTotal).toHaveBeenCalledTimes(1);
    expect(second.virusTotal).toHaveBeenCalledWith(OK);
  });

  it("keeps the stronger VirusTotal signal when a link and its destination disagree", async () => {
    const d = deps();
    d.unshorten = async () => "https://dest.example/";
    d.virusTotal = vi.fn(async (u: string) => (u === "https://dest.example/" ? 3 : 1));
    const [link] = await analyzeLinks(["bit.ly/abc"], d);
    expect(link.flags).toContain("vt_malicious");
    expect(link.flags).not.toContain("vt_flagged");
  });
});
