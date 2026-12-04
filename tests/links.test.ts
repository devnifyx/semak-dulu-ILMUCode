import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyzeLinks, type LinkDeps } from "@/lib/links/analyze";
import { brandMismatches, localSignals, lookalikeBrand, registrableDomain } from "@/lib/links/local";
import { guardedLookup, isAllowedTarget, isBlockedAddress } from "@/lib/links/ssrf-guard";
import { unshorten } from "@/lib/links/unshorten";
import { urlhausMatches } from "@/lib/links/urlhaus";
import { virusTotalMalicious, domainAgeDays } from "@/lib/links/reputation";
import net from "node:net";
import { runCheck } from "@/lib/pipeline";
import { seedBrands } from "./helpers/official-sites-seed";
import { checkRateLimit, consumeIlmuBudget, ILMU_DAILY_BUDGET, resetMemoryLimits } from "@/lib/ratelimit";

describe("SSRF guard: blocked addresses (SECURITY.md §5.3)", () => {
  it.each([
    "0.0.0.0", "10.0.0.1", "100.64.0.1", "127.0.0.1", "169.254.169.254", "172.16.0.1", "172.31.255.255",
    "192.168.1.1", "224.0.0.1", "255.255.255.255", "::", "::1", "fc00::1", "fd12:3456::1", "fe80::1", "ff02::1",
    "::ffff:127.0.0.1", "::ffff:10.0.0.1", "::ffff:169.254.169.254", "64:ff9b::a00:1", "not-an-ip",
  ])("blocks %s", (address) => expect(isBlockedAddress(address)).toBe(true));

  it.each(["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700:4700::1111"])("allows public %s", (address) =>
    expect(isBlockedAddress(address)).toBe(false),
  );
});

describe("SSRF guard: allowed targets", () => {
  it.each([
    ["https://bit.ly/abc", true],
    ["http://bit.ly:80/abc", true],
    ["ftp://bit.ly/abc", false],
    ["file:///etc/passwd", false],
    ["http://bit.ly:8080/abc", false],
    ["http://user:pass@bit.ly/abc", false],
    ["http://127.0.0.1/", false],
    ["http://[::1]/", false],
    ["http://169.254.169.254/latest/meta-data", false],
  ])("%s → %s", (url, allowed) => expect(isAllowedTarget(new URL(url))).toBe(allowed));

  it("refuses to connect when a name resolves to a private address", async () => {
    const err = await new Promise<NodeJS.ErrnoException | null>((resolve) =>
      guardedLookup("localhost", {}, (e) => resolve(e)),
    );
    expect(err?.code).toBe("EBLOCKED");
  });
});

describe("unshorten", () => {
  const redirect = (location: string) => ({ status: 301, location });

  it("follows shortener hops and stops at the first non-shortener", async () => {
    const head = vi
      .fn()
      .mockResolvedValueOnce(redirect("https://tinyurl.com/x"))
      .mockResolvedValueOnce(redirect("https://maybank2u-sahkan.xyz/login"));
    expect(await unshorten("bit.ly/abc", head)).toBe("https://maybank2u-sahkan.xyz/login");
    expect(head).toHaveBeenCalledTimes(2); // the destination itself is never contacted
  });

  it("never contacts non-shortener links", async () => {
    const head = vi.fn();
    expect(await unshorten("https://example.com/x", head)).toBeUndefined();
    expect(head).not.toHaveBeenCalled();
  });

  it("stops on a redirect into a private address", async () => {
    const head = vi.fn().mockResolvedValueOnce(redirect("http://169.254.169.254/latest/meta-data"));
    expect(await unshorten("bit.ly/abc", head)).toBeUndefined();
  });

  it("stops after 5 hops, on errors and on non-redirects", async () => {
    expect(await unshorten("bit.ly/a", vi.fn().mockResolvedValue(redirect("https://bit.ly/again")))).toBeUndefined();
    expect(await unshorten("bit.ly/a", vi.fn().mockRejectedValue(new Error("timeout")))).toBeUndefined();
    expect(await unshorten("bit.ly/a", vi.fn().mockResolvedValue({ status: 200, location: null }))).toBeUndefined();
  });
});

const BRANDS = seedBrands();

describe("local link signals", () => {
  it("reads every brand row seeded by migration 0002", () => {
    expect(BRANDS).toHaveLength(20);
    expect(BRANDS.find((b) => b.name === "Touch 'n Go")?.domains[0]).toBe("touchngo.com.my");
  });

  it.each([
    ["maybank2u-sahkan.xyz", "Maybank"],
    ["maybank2u.com.my.evil.xyz", "Maybank"],
    ["secure-cimbclicks.com", "CIMB"],
    ["pdrm-siasatan.top", "PDRM"],
    ["www.maybank2u.com.my", null],
    ["m2u.maybank2u.com.my", null],
    ["hasil.gov.my", null],
    ["www.hongleong.com", null],
    ["www.pbebank.com", null],
    ["metropolis.com", null],
    ["positive.com", null],
    // Look-alike spellings and hyphens
    ["rnaybank2u.com", "Maybank"],
    ["m4ybank-verify.com", "Maybank"],
    ["cimbc1icks.com.my.login.xyz", "CIMB"],
    ["pos-laju-delivery.com", "Pos Malaysia"],
    ["sh0pee-hadiah.com", "Shopee"],
    ["b5n.example", "BSN"],
    ["modern-learning.com", null],
    ["web1.example.com", null],
  ])("lookalike %s → %s", (host, brand) => expect(lookalikeBrand(host, BRANDS)?.name ?? null).toBe(brand));

  const flagsOf = (raw: string) => localSignals(new URL(raw), BRANDS);

  it.each([
    ["https://maybank2u.com.my@evil.example/login", true],
    ["https://user:pass@evil.example/", true],
    ["https://www.maybank2u.com.my/", false],
  ])("@ trick: %s → %s", (raw, expected) => expect(flagsOf(raw).includes("userinfo_trick")).toBe(expected));

  it.each([
    ["https://hadiah-tng.weebly.com/tebus", true],
    ["https://parcel-confirm.pages.dev/verify", true],
    ["https://sites.google.com/view/sekolah/sukan", true],
    ["https://abc.ngrok-free.app/", true],
    ["https://weebly.com/pricing", false], // the platform's own site, not a page on it
    ["https://www.google.com/", false],
    ["https://shopee.com.my/", false],
  ])("free host: %s → %s", (raw, expected) => expect(flagsOf(raw).includes("free_host")).toBe(expected));

  it.each([
    ["http://example.net/login", true],
    ["https://secure-akaun.example/sahkan", true],
    ["https://example.net/kemas-kini/akaun", true],
    ["https://example.net/?step=verify", true],
    ["https://www.maybank2u.com.my/home/m2u/common/login.do", false], // official
    ["https://mytax.hasil.gov.my/login", false], // government
    ["https://example.net/updated-menu", false], // "updated" isn't the word "update"
    ["https://www.youtube.com/watch?v=abc", false],
  ])("login words: %s → %s", (raw, expected) => expect(flagsOf(raw).includes("login_words")).toBe(expected));

  it.each([
    ["https://pos-laju-delivery-update.com/", true],
    ["https://a.b.c.example.com/", true],
    ["https://averyveryverylongdomainnamethatgoeson.com/", true],
    ["https://kursus-memasak.com/", false],
    ["https://www.bharian.com.my/", false],
    ["https://pibg-smk-seri-indah-kuala-lumpur.blogspot.com/", false], // a free-host site name isn't counted twice
  ])("busy address: %s → %s", (raw, expected) => expect(flagsOf(raw).includes("busy_address")).toBe(expected));

  it.each([
    ["http://docs-share.net:8080/view", true],
    ["https://example.net/r?next=https://evil.example/", true],
    ["https://example.net/go?u=https%3A%2F%2Fevil.example", true],
    ["https://example.net/%6c%6f%67%69%6e", true], // "login" spelled in codes
    ["https://example.net/search?q=nasi%20lemak", false], // an encoded space is normal
    ["https://www.bharian.com.my/berita/2026/11/banjir", false],
  ])("hidden tricks: %s → %s", (raw, expected) => expect(flagsOf(raw).includes("hidden_tricks")).toBe(expected));

  it("skips the lookalike check when there is no brand list", () => {
    expect(lookalikeBrand("maybank2u-sahkan.xyz", [])).toBeNull();
    expect(localSignals(new URL("http://maybank2u-sahkan.xyz/"), [])).toEqual(["risky_tld", "login_words"]);
  });

  it.each([
    // Message names the brand, link goes elsewhere → mismatch. Official link → none.
    ["Maybank: sahkan akaun anda di https://hadiah-anda.site/login", ["https://hadiah-anda.site/login"], ["Maybank"]],
    ["Maybank: sahkan akaun anda di https://www.maybank2u.com.my/login", ["https://www.maybank2u.com.my/login"], []],
    // Any one of several links off-brand is enough; every link official passes.
    ["LHDN: tuntut di https://refunda.my atau https://lain.site", ["https://refunda.my", "https://lain.site"], ["LHDN"]],
    ["LHDN: borang di https://mytax.hasil.gov.my", ["https://mytax.hasil.gov.my"], []],
    // Brand not mentioned in the message → no claim, no mismatch.
    ["Tahniah menang! Klik https://hadiah-anda.site", ["https://hadiah-anda.site"], []],
    // Off-brand message but no links at all → nothing to mismatch.
    ["Maybank: hubungi kami di cawangan terdekat.", [], []],
  ])("brand mismatch: %s", (text, urls, expected) =>
    expect(brandMismatches(text, urls.map((u) => new URL(u)), BRANDS).map((b) => b.name)).toEqual(expected),
  );

  it("finds the registrable domain, including .com.my", () => {
    expect(registrableDomain("a.b.example.com")).toBe("example.com");
    expect(registrableDomain("www.maybank2u.com.my")).toBe("maybank2u.com.my");
  });

  it("flags risky TLDs, raw IPs, punycode and .apk links", () => {
    expect(localSignals(new URL("http://pdrm-siasatan.top/semak.apk"), BRANDS)).toEqual(
      expect.arrayContaining(["brand_lookalike", "risky_tld", "apk_link"]),
    );
    expect(localSignals(new URL("http://203.0.114.5/login"), BRANDS)).toContain("ip_or_punycode");
    expect(localSignals(new URL("http://xn--mybnk-qta.com/"), BRANDS)).toContain("ip_or_punycode");
    // A Cyrillic look-alike ("аpple.com"): new URL() normalises it to punycode, so the xn-- check sees it.
    expect(localSignals(new URL("http://аpple.com/"), BRANDS)).toContain("ip_or_punycode");
    expect(localSignals(new URL("https://www.pos.com.my/track"), BRANDS)).toEqual([]);
  });
});

const quietDeps: LinkDeps = {
  unshorten: async () => undefined,
  safeBrowsing: async () => new Set(),
  urlhaus: async () => new Set(),
  virusTotal: async () => 0,
  domainAge: async () => 3650,
  officialSites: async () => BRANDS,
  knownBad: async () => new Map(),
  rememberBad: async () => {},
};

describe("analyzeLinks", () => {
  it("checks a shortened link's destination", async () => {
    const [link] = await analyzeLinks(["bit.ly/abc"], { ...quietDeps, unshorten: async () => "https://maybank2u-sahkan.xyz/" });
    expect(link.finalUrl).toBe("https://maybank2u-sahkan.xyz/");
    expect(link.flags).toEqual(expect.arrayContaining(["shortener", "brand_lookalike", "risky_tld"]));
  });

  it("names the real site of the brand a lookalike copies, from the official_sites list", async () => {
    const [fake, shortened, plain] = await analyzeLinks(
      ["https://maybank-secure-verify.example.com", "bit.ly/x", "https://example.com/"],
      { ...quietDeps, unshorten: async () => "https://secure-cimbclicks.com/" },
    );
    expect(fake.official).toEqual({ name: "Maybank", site: "maybank2u.com.my" });
    expect(shortened.official).toEqual({ name: "CIMB", site: "cimbclicks.com.my" });
    expect(plain.official).toBeUndefined();
  });

  it("adds reputation signals", async () => {
    const [sb] = await analyzeLinks(["https://bad.example/"], { ...quietDeps, safeBrowsing: async () => new Set(["https://bad.example/"]) });
    expect(sb.flags).toContain("safe_browsing");
    const [vt2] = await analyzeLinks(["https://bad.example/"], { ...quietDeps, virusTotal: async () => 2 });
    expect(vt2.flags).toContain("vt_malicious");
    const [vt1] = await analyzeLinks(["https://bad.example/"], { ...quietDeps, virusTotal: async () => 1 });
    expect(vt1.flags).toContain("vt_flagged");
    const [uh] = await analyzeLinks(["bit.ly/x"], {
      ...quietDeps,
      unshorten: async () => "https://cdn.example/kad-kahwin.apk",
      urlhaus: async () => new Set(["https://cdn.example/kad-kahwin.apk"]),
    });
    expect(uh.flags).toContain("urlhaus_listed"); // matched on the shortened link's destination
    const [young] = await analyzeLinks(["https://new.example/"], { ...quietDeps, domainAge: async () => 5 });
    expect(young.flags).toContain("young_domain");
  });

  it("flags a claimed brand whose link goes elsewhere (brand_mismatch)", async () => {
    const [link] = await analyzeLinks(["https://hadiah-anda.site/login"], quietDeps, "Maybank: sahkan akaun anda segera.");
    expect(link.flags).toContain("brand_mismatch");
    expect(link.official).toEqual({ name: "Maybank", site: "maybank2u.com.my" });
    // Same link without the brand claim: no mismatch.
    const [plain] = await analyzeLinks(["https://hadiah-anda.site/login"], quietDeps, "Tahniah! Klik untuk hadiah.");
    expect(plain.flags).not.toContain("brand_mismatch");
    // An official link with the brand claim stays clean.
    const [official] = await analyzeLinks(["https://www.maybank2u.com.my/login"], quietDeps, "Maybank: sahkan akaun anda.");
    expect(official.flags).not.toContain("brand_mismatch");
    // Without message text (e.g. a QR content check with no text) the check is skipped.
    const [noText] = await analyzeLinks(["https://hadiah-anda.site/login"], quietDeps);
    expect(noText.flags).not.toContain("brand_mismatch");
  });

  it("treats failed lookups as no signal", async () => {
    const failing: LinkDeps = { unshorten: async () => undefined, safeBrowsing: async () => null, urlhaus: async () => null, virusTotal: async () => null, domainAge: async () => null, officialSites: async () => null, knownBad: async () => new Map(), rememberBad: async () => {} };
    expect((await analyzeLinks(["https://example.com/"], failing))[0].flags).toEqual([]);
    // No brand list: a fake bank link still gets its other flags, just not the lookalike one.
    const [fake] = await analyzeLinks(["https://maybank2u-sahkan.xyz/"], failing);
    expect(fake.flags).toEqual(["risky_tld", "login_words"]);
    expect(fake.official).toBeUndefined();
  });
});

describe("step 1.3 gate", () => {
  it("flags an innocent-looking message whose only red flag is a fake Maybank link", async () => {
    const { response, row } = await runCheck(
      { text: "Hai, sila tengok ini: https://maybank2u-sahkan.xyz/login", lang: "ms", source: "paste" },
      {
        explain: async () => ({ explanation: "e", tips: [], aiRisk: null, aiUsed: false }),
        analyzeLinks: (urls) => analyzeLinks(urls, quietDeps),
        hashDevice: () => null,
      },
    );
    expect(response.verdict).toBe("berhati_hati");
    expect(response.reasons.map((r) => r.ruleId)).toEqual(expect.arrayContaining(["brand_lookalike", "risky_tld"]));
    expect(row.rule_ids).toEqual(expect.arrayContaining(["brand_lookalike", "risky_tld"]));
  });

  it("forces Bahaya when Safe Browsing lists the link", async () => {
    const { response } = await runCheck(
      { text: "Tengok ini https://bad.example/", lang: "ms", source: "paste" },
      {
        explain: async () => ({ explanation: "e", tips: [], aiRisk: null, aiUsed: false }),
        analyzeLinks: (urls) => analyzeLinks(urls, { ...quietDeps, safeBrowsing: async () => new Set(["https://bad.example/"]) }),
        hashDevice: () => null,
      },
    );
    expect(response.verdict).toBe("bahaya");
  });

  it("forces Bahaya when URLhaus lists the link", async () => {
    const { response } = await runCheck(
      { text: "Jemputan kahwin https://cdn.example/kad-jemputan", lang: "ms", source: "paste" },
      {
        explain: async () => ({ explanation: "e", tips: [], aiRisk: null, aiUsed: false }),
        analyzeLinks: (urls) => analyzeLinks(urls, { ...quietDeps, urlhaus: async () => new Set(["https://cdn.example/kad-jemputan"]) }),
        hashDevice: () => null,
      },
    );
    expect(response.verdict).toBe("bahaya");
    expect(response.reasons.map((r) => r.ruleId)).toContain("urlhaus_listed");
  });
});

describe("URLhaus lookup", () => {
  beforeEach(() => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("URLHAUS_AUTH_KEY", "test-key");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  const reply = (query_status: string) => Response.json({ query_status });

  it("asks about each exact URL with the Auth-Key header and returns the listed ones", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) =>
      reply(new URLSearchParams(String(init.body)).get("url")!.includes("bad") ? "ok" : "no_results"),
    );
    vi.stubGlobal("fetch", fetchMock);
    const listed = await urlhausMatches(["https://bad.uh-test/a.apk", "https://fine.uh-test/"]);
    expect(listed).toEqual(new Set(["https://bad.uh-test/a.apk"]));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [endpoint, init] = fetchMock.mock.calls[0];
    expect(endpoint).toBe("https://urlhaus-api.abuse.ch/v1/url/");
    expect(new Headers(init.headers).get("Auth-Key")).toBe("test-key");
  });

  it("caches answers, so the same link isn't looked up twice", async () => {
    const fetchMock = vi.fn(async () => reply("ok"));
    vi.stubGlobal("fetch", fetchMock);
    await urlhausMatches(["https://cached.uh-test/"]);
    expect(await urlhausMatches(["https://cached.uh-test/"])).toEqual(new Set(["https://cached.uh-test/"]));
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("forgets 'not listed' after 15 minutes but keeps 'listed' for an hour", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn(async (_url: string, init: RequestInit) =>
        reply(new URLSearchParams(String(init.body)).get("url")!.includes("bad") ? "ok" : "no_results"),
      );
      vi.stubGlobal("fetch", fetchMock);
      await urlhausMatches(["https://fresh.uh-test/", "https://bad.uh-ttl/"]);
      vi.advanceTimersByTime(16 * 60_000);
      await urlhausMatches(["https://fresh.uh-test/", "https://bad.uh-ttl/"]);
      const asked = fetchMock.mock.calls.map(([, init]) => new URLSearchParams(String(init.body)).get("url"));
      expect(asked.filter((u) => u === "https://fresh.uh-test/")).toHaveLength(2); // asked again
      expect(asked.filter((u) => u === "https://bad.uh-ttl/")).toHaveLength(1); // still cached
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives no signal without a key, on errors, timeouts or odd replies", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("URLHAUS_AUTH_KEY", "");
    expect(await urlhausMatches(["https://nokey.uh-test/"])).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubEnv("URLHAUS_AUTH_KEY", "test-key");
    fetchMock.mockResolvedValueOnce(new Response("unauthorized", { status: 401 }));
    expect(await urlhausMatches(["https://e1.uh-test/"])).toBeNull();
    fetchMock.mockRejectedValueOnce(new Error("timeout"));
    expect(await urlhausMatches(["https://e2.uh-test/"])).toBeNull();
    fetchMock.mockResolvedValueOnce(Response.json({ unexpected: true }));
    expect(await urlhausMatches(["https://e3.uh-test/"])).toBeNull();
    fetchMock.mockResolvedValueOnce(reply("unknown_auth_key"));
    expect(await urlhausMatches(["https://e4.uh-test/"])).toBeNull();
  });
});

describe("VirusTotal lookup", () => {
  beforeEach(() => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("VIRUSTOTAL_API_KEY", "test-key");
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("forgets 'nothing found' after 15 minutes but keeps a flag for 6 hours", async () => {
    const report = (malicious: number) => Response.json({ data: { attributes: { last_analysis_stats: { malicious } } } });
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith(Buffer.from("https://new.vt-test/").toString("base64url")) ? new Response(null, { status: 404 }) : report(3),
    );
    vi.stubGlobal("fetch", fetchMock);
    expect(await virusTotalMalicious("https://new.vt-test/")).toBe(0);
    expect(await virusTotalMalicious("https://flagged.vt-test/")).toBe(3);

    vi.advanceTimersByTime(16 * 60_000);
    fetchMock.mockImplementation(async () => report(4)); // VirusTotal has listed the new link since
    expect(await virusTotalMalicious("https://new.vt-test/")).toBe(4);
    expect(await virusTotalMalicious("https://flagged.vt-test/")).toBe(3); // still the cached answer
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe(".my domain age via whois.mynic.my", () => {
  beforeEach(() => {
    // No RDAP bootstrap and no Upstash (reputation.ts imports redis via the real module here),
    // so RDAP returns null and the whois fallback runs.
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ services: [] }), { status: 200 })),
    );
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  function fakeWhoisSocket(reply: string) {
    return {
      setTimeout: vi.fn(),
      write: vi.fn(() => true),
      destroy: vi.fn(),
      on: vi.fn((event: string, handler: (arg?: unknown) => void) => {
        if (event === "connect") handler();
        else if (event === "data") handler(Buffer.from(reply));
        else if (event === "close") handler();
      }),
    };
  }

  it("reads the Creation Date from a whois reply and computes the age", async () => {
    const socket = fakeWhoisSocket(
      "Domain Name: maybank2u.com.my\r\nCreation Date: 2000-05-22T16:00:00.000Z\r\nRegistrar: CSC\r\n",
    );
    vi.spyOn(net, "connect").mockReturnValue(socket as unknown as net.Socket);
    const age = await domainAgeDays("maybank2u.com.my");
    expect(socket.write).toHaveBeenCalledWith("maybank2u.com.my\r\n");
    expect(age).toBeGreaterThan(9_000); // registered in 2000
  });

  it("returns null when the whois reply has no Creation Date (never fails the check)", async () => {
    vi.spyOn(net, "connect").mockReturnValue(fakeWhoisSocket("Domain not found\r\n") as unknown as net.Socket);
    expect(await domainAgeDays("tidak-wujud1234.com.my")).toBeNull();
  });
});

describe("rate limits (memory backend)", () => {
  beforeEach(() => resetMemoryLimits());

  it("allows 10 checks a minute per IP and refuses the 11th", async () => {
    for (let i = 0; i < 10; i += 1) expect(await checkRateLimit("203.0.113.7")).toBeNull();
    const retryAfter = await checkRateLimit("203.0.113.7");
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(60);
    expect(await checkRateLimit("198.51.100.9")).toBeNull(); // other IPs unaffected
  });

  it("stops ILMU calls after the daily text budget", async () => {
    for (let i = 0; i < ILMU_DAILY_BUDGET.text; i += 1) expect(await consumeIlmuBudget("text")).toBe(true);
    expect(await consumeIlmuBudget("text")).toBe(false);
  });
});
