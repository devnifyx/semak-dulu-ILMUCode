import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// "Bandingkan laman": picking the link, Firecrawl screenshots, ilmu-vision's brand answer and the
// comparison itself. Firecrawl, ILMU and Redis are all faked: no credit is spent.
const store = vi.hoisted(() => new Map<string, string>());
vi.mock("@/lib/redis", () => ({
  cacheGet: async (key: string) => store.get(key) ?? null,
  cacheSet: async (key: string, value: string) => void store.set(key, value),
}));

const { pickCompareLink, withoutTracking, compareLink, cachedOfficialShot } = await import("@/lib/links/compare");
const { isRobotCheck, takeScreenshot } = await import("@/lib/links/screenshot");
const { parsePagePhoto } = await import("@/lib/llm/pagePhoto");
const { signCompare, verifyCompare } = await import("@/lib/signedToken");

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const PNG = `data:image/png;base64,${Buffer.from(PNG_BYTES).toString("base64")}`;
const MAYBANK = { name: "Maybank", keywords: ["maybank", "maybank2u"], domains: ["maybank2u.com.my", "maybank.com.my"] };
const CIMB = { name: "CIMB", keywords: ["cimb", "cimbclicks"], domains: ["cimbclicks.com.my", "cimb.com"] };

beforeEach(() => {
  store.clear();
  vi.stubEnv("DEVICE_HASH_SALT", "test-salt-that-is-at-least-32-characters-long");
  vi.stubEnv("FIRECRAWL_API_KEY", "fc-test");
});
afterEach(() => vi.unstubAllEnvs());

describe("pickCompareLink", () => {
  const link = (url: string, flags: string[], extra = {}) => ({ url, flags, ...extra });

  it("offers nothing for 'tiada tanda' or links with no sign of their own", () => {
    expect(pickCompareLink({ verdict: "tiada_tanda", links: [link("https://evil.xyz", ["risky_tld"])] })).toBeNull();
    expect(pickCompareLink({ verdict: "bahaya", links: [link("https://bit.ly/abc", ["shortener"])] })).toBeNull();
    expect(pickCompareLink({ verdict: "bahaya", links: [] })).toBeNull();
  });

  it("takes the first flagged link, its destination and the official site the check matched", () => {
    const picked = pickCompareLink({
      verdict: "bahaya",
      links: [
        link("https://bit.ly/abc", ["shortener"]),
        link("https://bit.ly/xyz", ["shortener", "brand_lookalike"], {
          finalUrl: "https://maybank2u-sahkan.xyz/login?id=0123456789#top",
          official: { name: "Maybank", site: "maybank2u.com.my" },
        }),
      ],
    });
    expect(picked).toEqual({ url: "https://maybank2u-sahkan.xyz/login", site: "maybank2u.com.my" });
  });

  it("adds a scheme to a bare address and has no site when no brand was matched", () => {
    const picked = pickCompareLink({ verdict: "berhati_hati", links: [link("hadiah-anda.site/tuntut?ref=abc", ["risky_tld"])] });
    expect(picked).toEqual({ url: "http://hadiah-anda.site/tuntut", site: "" });
  });

  it("never offers a private or local address", () => {
    expect(pickCompareLink({ verdict: "bahaya", links: [link("http://192.168.1.1/admin", ["ip_or_punycode"])] })).toBeNull();
    expect(withoutTracking("http://127.0.0.1/x")).toBeNull();
    expect(withoutTracking("javascript:alert(1)")).toBeNull();
    expect(withoutTracking("https://user:pass@evil.xyz/a?b=1")).toBeNull();
  });
});

describe("signCompare", () => {
  it("only accepts the exact link and site it signed", () => {
    const token = signCompare("https://evil.xyz/", "maybank2u.com.my")!;
    expect(verifyCompare("https://evil.xyz/", "maybank2u.com.my", token)).toBe(true);
    expect(verifyCompare("https://other.xyz/", "maybank2u.com.my", token)).toBe(false);
    expect(verifyCompare("https://evil.xyz/", "", token)).toBe(false);
    expect(verifyCompare("https://evil.xyz/", "maybank2u.com.my", "")).toBe(false);
  });
});

describe("takeScreenshot", () => {
  const firecrawl = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const storageUrl = "https://storage.googleapis.com/firecrawl-scrape-media/screenshot-1.png?sig=1";
  const answer = (screenshot = storageUrl, statusCode = 200) => ({
    success: true,
    data: { screenshot, metadata: { statusCode, url: "https://evil.xyz/login" } },
  });

  it("asks for a phone-sized picture from Malaysia, not cached in Firecrawl's index, and returns a data URL", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(firecrawl(answer()))
      .mockResolvedValueOnce(new Response(PNG_BYTES, { headers: { "content-type": "image/png" } }));
    const shot = await takeScreenshot("https://evil.xyz/", fetcher);
    expect(shot).toEqual({ ok: true, dataUrl: PNG, finalUrl: "https://evil.xyz/login" });
    const sent = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(sent).toMatchObject({ url: "https://evil.xyz/", mobile: true, storeInCache: false, location: { country: "MY" } });
    expect(fetcher.mock.calls[0][1].headers.Authorization).toBe("Bearer fc-test");
  });

  it("only downloads the picture from Firecrawl's storage host", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(firecrawl(answer("https://evil.example/shot.png")));
    expect(await takeScreenshot("https://evil.xyz/", fetcher)).toEqual({ ok: false, reason: "failed" });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("refuses a robot check in place of the page", async () => {
    const wall = { success: true, data: { screenshot: storageUrl, metadata: { statusCode: 200, url: "https://shopee.com.my/verify/captcha?x=1", title: "Shopee Malaysia" } } };
    const fetcher = vi.fn().mockResolvedValueOnce(firecrawl(wall));
    expect(await takeScreenshot("https://shopee.com.my/", fetcher)).toEqual({ ok: false, reason: "blocked" });
    expect(fetcher).toHaveBeenCalledOnce(); // the picture isn't even downloaded
  });

  it("tells robot checks from scam pages that merely say 'verify'", () => {
    expect(isRobotCheck("https://x.com/", "https://x.com/", "Just a moment...")).toBe(true);
    expect(isRobotCheck("https://x.com/", "https://x.com/cdn-cgi/challenge-platform/h/b", "x")).toBe(true);
    expect(isRobotCheck("https://evil.xyz/verify/captcha", "https://evil.xyz/verify/captcha", "Maybank2u")).toBe(false);
    expect(isRobotCheck("https://evil.xyz/", "https://evil.xyz/login", "Maybank2u | Login")).toBe(false);
  });

  it("reports a page that answered with an error as gone", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(firecrawl(answer(storageUrl, 404)));
    expect(await takeScreenshot("https://evil.xyz/", fetcher)).toEqual({ ok: false, reason: "gone" });
  });

  it("fails softly on a Firecrawl error, a bad answer, a network error or a picture that isn't one", async () => {
    expect(await takeScreenshot("https://evil.xyz/", vi.fn().mockResolvedValueOnce(firecrawl({}, 402)))).toEqual({ ok: false, reason: "failed" });
    expect(await takeScreenshot("https://evil.xyz/", vi.fn().mockResolvedValueOnce(firecrawl({ success: false })))).toEqual({ ok: false, reason: "failed" });
    expect(await takeScreenshot("https://evil.xyz/", vi.fn().mockRejectedValueOnce(new Error("down")))).toEqual({ ok: false, reason: "failed" });
    const notImage = vi.fn().mockResolvedValueOnce(firecrawl(answer())).mockResolvedValueOnce(new Response("<html>"));
    expect(await takeScreenshot("https://evil.xyz/", notImage)).toEqual({ ok: false, reason: "failed" });
  });

  it("does nothing without a key", async () => {
    vi.stubEnv("FIRECRAWL_API_KEY", "");
    const fetcher = vi.fn();
    expect(await takeScreenshot("https://evil.xyz/", fetcher)).toEqual({ ok: false, reason: "no_key" });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("parsePagePhoto", () => {
  const names = ["Maybank", "CIMB"];

  it("keeps a brand only when it is one of our names", () => {
    expect(parsePagePhoto('{"brand": "maybank", "asks_details": true}', names)).toEqual({ brand: "Maybank", asksDetails: true });
    expect(parsePagePhoto('```json\n{"brand": "", "asks_details": false}\n```', names)).toEqual({ brand: null, asksDetails: false });
    expect(parsePagePhoto('{"brand": "Bank Palsu Berhad", "asks_details": false}', names)).toEqual({ brand: null, asksDetails: false });
  });

  it("returns null for an answer that isn't the JSON asked for", () => {
    expect(parsePagePhoto("This page looks like Maybank.", names)).toBeNull();
    expect(parsePagePhoto('{"brand": "Maybank"}', names)).toBeNull();
  });
});

describe("compareLink", () => {
  const deps = (over: Partial<Parameters<typeof compareLink>[2]> = {}) => ({
    screenshot: vi.fn().mockResolvedValue({ ok: true, dataUrl: PNG, finalUrl: "https://maybank2u-sahkan.xyz/login" }),
    officialShot: vi.fn().mockResolvedValue("data:image/png;base64,official"),
    brands: vi.fn().mockResolvedValue([MAYBANK, CIMB]),
    visionAllowed: vi.fn().mockResolvedValue(true),
    readPage: vi.fn().mockResolvedValue({ brand: "Maybank", asksDetails: true }),
    ...over,
  });

  it("puts the page beside the official site the check matched, with what ILMU saw", async () => {
    const d = deps();
    const result = await compareLink("https://maybank2u-sahkan.xyz/login", "maybank2u.com.my", d);
    expect(result).toEqual({
      page: { host: "maybank2u-sahkan.xyz", image: PNG, gone: false, official: false },
      official: { name: "Maybank", site: "maybank2u.com.my", image: "data:image/png;base64,official" },
      ilmuBrand: "Maybank",
      asksDetails: true,
      aiUsed: true,
    });
    expect(d.officialShot).toHaveBeenCalledWith("maybank2u.com.my");
    expect(d.readPage).toHaveBeenCalledWith(PNG, ["Maybank", "CIMB"]);
  });

  it("finds the official site from the brand ILMU recognised when the check had none", async () => {
    const d = deps({ readPage: vi.fn().mockResolvedValue({ brand: "CIMB", asksDetails: false }) });
    const result = await compareLink("https://hadiah-anda.site/", "", d);
    expect(result.official).toMatchObject({ name: "CIMB", site: "cimbclicks.com.my" });
    expect(d.officialShot).toHaveBeenCalledWith("cimbclicks.com.my");
  });

  it("shows the page alone when no brand is known or vision is over budget", async () => {
    const d = deps({ visionAllowed: vi.fn().mockResolvedValue(false) });
    const result = await compareLink("https://hadiah-anda.site/", "", d);
    expect(result).toMatchObject({ official: null, ilmuBrand: null, aiUsed: false, page: { image: PNG } });
    expect(d.readPage).not.toHaveBeenCalled();
    expect(d.officialShot).not.toHaveBeenCalled();
  });

  it("reports a taken-down page without asking ILMU", async () => {
    const d = deps({ screenshot: vi.fn().mockResolvedValue({ ok: false, reason: "gone" }) });
    const result = await compareLink("https://maybank2u-sahkan.xyz/", "maybank2u.com.my", d);
    expect(result.page).toEqual({ host: "maybank2u-sahkan.xyz", image: null, gone: true, official: false });
    expect(d.readPage).not.toHaveBeenCalled();
  });

  it("doesn't call a link that lands on the real site a fake", async () => {
    const d = deps({ screenshot: vi.fn().mockResolvedValue({ ok: true, dataUrl: PNG, finalUrl: "https://www.maybank2u.com.my/home" }) });
    const result = await compareLink("https://bit.ly/real", "", d);
    expect(result).toMatchObject({ official: null, page: { official: true } });
    expect(d.readPage).not.toHaveBeenCalled();
  });
});

describe("cachedOfficialShot", () => {
  it("takes each official site's picture once a day and only within budget", async () => {
    const shoot = vi.fn().mockResolvedValue({ ok: true, dataUrl: PNG, finalUrl: "https://maybank2u.com.my/" });
    const allowed = vi.fn().mockResolvedValue(true);
    expect(await cachedOfficialShot("maybank2u.com.my", allowed, shoot)).toBe(PNG);
    expect(await cachedOfficialShot("maybank2u.com.my", allowed, shoot)).toBe(PNG);
    expect(shoot).toHaveBeenCalledOnce();
    expect(shoot).toHaveBeenCalledWith("https://maybank2u.com.my/");

    const spent = vi.fn().mockResolvedValue(false);
    expect(await cachedOfficialShot("cimbclicks.com.my", spent, shoot)).toBeNull();
    expect(shoot).toHaveBeenCalledOnce();
  });
});
