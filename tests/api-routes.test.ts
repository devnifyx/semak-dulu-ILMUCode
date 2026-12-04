import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Route-level request rules for POST /api/check and POST /api/feedback (docs/API.md, audit #5).
// The limiter, ILMU (explain + OCR), link services and Supabase are all mocked.
const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  consumeIlmuBudget: vi.fn(),
  readScreenshot: vi.fn(),
  readQrPhoto: vi.fn(),
  explain: vi.fn(),
  logCheck: vi.fn(),
  saveFeedback: vi.fn(),
  speech: vi.fn(),
  consumeScreenshotBudget: vi.fn(),
  compareLink: vi.fn(),
}));

vi.mock("next/server", () => ({ after: (task: () => unknown) => task() }));
vi.mock("@/lib/ratelimit", () => ({
  checkRateLimit: mocks.checkRateLimit,
  consumeIlmuBudget: mocks.consumeIlmuBudget,
  consumeScreenshotBudget: mocks.consumeScreenshotBudget,
}));
vi.mock("@/lib/links/compare", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/links/compare")>()),
  compareLink: mocks.compareLink,
}));
vi.mock("@/lib/llm/ocr", () => ({ readScreenshot: mocks.readScreenshot }));
vi.mock("@/lib/llm/qrPhoto", () => ({ readQrPhoto: mocks.readQrPhoto }));
vi.mock("@/lib/llm/explain", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/llm/explain")>()),
  explain: mocks.explain,
}));
vi.mock("@/lib/links/analyze", () => ({
  analyzeLinks: async (urls: string[]) => urls.map((url) => ({ url, flags: [] })),
}));
vi.mock("@/lib/llm/ilmu", () => ({ speech: mocks.speech, chat: vi.fn() }));
vi.mock("@/lib/db", () => ({ logCheck: mocks.logCheck, saveFeedback: mocks.saveFeedback, hashDevice: () => null }));

const { POST: check } = await import("@/app/api/check/route");
const { POST: feedback } = await import("@/app/api/feedback/route");
const { POST: speak } = await import("@/app/api/speak/route");
const { POST: compare } = await import("@/app/api/compare/route");
const { speechText } = await import("@/lib/resultText");
const { signCompare, signSpeech } = await import("@/lib/signedToken");

const UUID = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString("base64")}`;
const SCAM = "MAYBANK: Akaun anda DIBEKUKAN. Sila beri kod TAC segera.";

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function errorOf(response: Response) {
  return ((await response.json()) as { error: { code: string; message: string } }).error;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("DEVICE_HASH_SALT", "test-salt-that-is-at-least-32-characters-long");
  mocks.speech.mockResolvedValue({ ok: true, audio: new Uint8Array([0xff, 0xfb, 0x90]).buffer });
  mocks.checkRateLimit.mockResolvedValue(null);
  mocks.consumeIlmuBudget.mockResolvedValue(true);
  mocks.explain.mockResolvedValue({ explanation: "Ini penipuan.", tips: ["Jangan klik"], aiRisk: "medium", aiUsed: true });
  mocks.readScreenshot.mockResolvedValue({ ok: true, text: SCAM });
  mocks.readQrPhoto.mockResolvedValue({ text: "", sticker: false });
  mocks.saveFeedback.mockResolvedValue("saved");
  mocks.consumeScreenshotBudget.mockResolvedValue(true);
  mocks.compareLink.mockResolvedValue({ page: { host: "evil.xyz", image: null, gone: true, official: false } });
});

afterEach(() => vi.unstubAllEnvs());

describe("POST /api/check", () => {
  it("checks a pasted message and logs a row after responding", async () => {
    const response = await check(post("/api/check", { text: SCAM, source: "paste", lang: "ms", deviceId: UUID }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ verdict: "bahaya", aiUsed: true });
    expect(body.extractedText).toBeUndefined();
    expect(mocks.logCheck).toHaveBeenCalledOnce();
  });

  it("answers a language-switch recheck without logging it again", async () => {
    const response = await check(post("/api/check", { text: SCAM, source: "paste", lang: "en", recheck: true }));
    expect(response.status).toBe(200);
    expect(mocks.logCheck).not.toHaveBeenCalled();
  });

  it("answers a check from a developer device (?pembangun=1) without logging it", async () => {
    const response = await check(post("/api/check", { text: SCAM, source: "paste", lang: "ms", developer: true }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ verdict: "bahaya" });
    expect(mocks.logCheck).not.toHaveBeenCalled();
  });

  it.each([
    ["recheck: false", { text: "hai", source: "paste", lang: "ms", recheck: false }],
    ["developer: false", { text: "hai", source: "paste", lang: "ms", developer: false }],
    ["not JSON", "{oops"],
    ["neither text nor image", { source: "paste", lang: "ms" }],
    ["both text and image", { text: "hai", image: PNG, source: "screenshot", lang: "ms" }],
    ["an image without source screenshot", { image: PNG, source: "paste", lang: "ms" }],
    ["text with source screenshot", { text: "hai", source: "screenshot", lang: "ms" }],
    ["a QR's content without a screenshot", { text: "hai", source: "paste", lang: "ms", qr: "https://x.example" }],
    ["an empty QR content", { image: PNG, source: "screenshot", lang: "ms", qr: "  " }],
    ["a QR source without text", { image: PNG, source: "qr", lang: "ms" }],
    ["qrSticker outside a QR check", { text: "hai", source: "paste", lang: "ms", qrSticker: true }],
    ["an unknown field", { text: "hai", source: "paste", lang: "ms", extra: 1 }],
    ["a bad source", { text: "hai", source: "email", lang: "ms" }],
    ["a bad language", { text: "hai", source: "paste", lang: "zh" }],
    ["a non-UUID device ID", { text: "hai", source: "paste", lang: "ms", deviceId: "abc" }],
  ])("rejects %s with 400", async (_name, body) => {
    const response = await check(post("/api/check", body));
    expect(response.status).toBe(400);
    expect((await errorOf(response)).code).toBe("invalid_input");
    expect(mocks.readScreenshot).not.toHaveBeenCalled();
    expect(mocks.explain).not.toHaveBeenCalled();
  });

  it("explains an empty message in the chosen language", async () => {
    const response = await check(post("/api/check", { text: "   ", source: "paste", lang: "en" }));
    expect(response.status).toBe(400);
    expect((await errorOf(response)).message).toMatch(/message box is empty/);
  });

  it("rejects text over 5,000 characters and bodies over 3 MB with 413", async () => {
    const long = await check(post("/api/check", { text: "a".repeat(5_001), source: "paste", lang: "ms" }));
    expect(long.status).toBe(413);
    const huge = await check(post("/api/check", "x".repeat(3_000_001)));
    expect(huge.status).toBe(413);
  });

  it("rejects other sites' pages with 403", async () => {
    const response = await check(
      post("/api/check", { text: SCAM, source: "paste", lang: "ms" }, { origin: "https://evil.example" }),
    );
    expect(response.status).toBe(403);
  });

  it("returns 429 with Retry-After when the IP is over its limit", async () => {
    mocks.checkRateLimit.mockResolvedValue(42);
    const response = await check(post("/api/check", { text: SCAM, source: "paste", lang: "ms" }));
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("42");
    expect(mocks.explain).not.toHaveBeenCalled();
  });

  it("falls back to the template explanation when the daily ILMU budget is used up", async () => {
    mocks.consumeIlmuBudget.mockResolvedValue(false);
    const response = await check(post("/api/check", { text: SCAM, source: "paste", lang: "ms" }));
    expect(response.status).toBe(200);
    expect((await response.json()).aiUsed).toBe(false);
    expect(mocks.explain).not.toHaveBeenCalled();
  });

  it("reads a screenshot and returns the extracted text", async () => {
    const response = await check(post("/api/check", { image: PNG, source: "screenshot", lang: "ms" }));
    expect(response.status).toBe(200);
    expect((await response.json()).extractedText).toBe(SCAM);
  });

  it("rejects a file that isn't really a picture with 415, before any OCR", async () => {
    const fake = `data:image/png;base64,${Buffer.from("not a png at all").toString("base64")}`;
    const response = await check(post("/api/check", { image: fake, source: "screenshot", lang: "ms" }));
    expect(response.status).toBe(415);
    expect(mocks.readScreenshot).not.toHaveBeenCalled();
  });

  it("returns 503 when the vision budget is used up, and 422 / 503 for OCR failures", async () => {
    const body = { image: PNG, source: "screenshot", lang: "ms" };
    mocks.consumeIlmuBudget.mockResolvedValueOnce(false);
    expect((await check(post("/api/check", body))).status).toBe(503);
    expect(mocks.readScreenshot).not.toHaveBeenCalled();

    mocks.readScreenshot.mockResolvedValueOnce({ ok: false, reason: "unreadable" });
    expect((await check(post("/api/check", body))).status).toBe(422);
    mocks.readScreenshot.mockResolvedValueOnce({ ok: false, reason: "unavailable" });
    expect((await check(post("/api/check", body))).status).toBe(503);
  });

  it("gives an IP over its daily vision share 503 without spending the global vision budget", async () => {
    mocks.checkRateLimit.mockImplementation(async (_ip: string, scope?: string) => (scope === "vision" ? 3600 : null));
    const screenshot = await check(post("/api/check", { image: PNG, source: "screenshot", lang: "ms" }, { "x-forwarded-for": "203.0.113.1" }));
    expect(screenshot.status).toBe(503);
    expect((await errorOf(screenshot)).code).toBe("vision_unavailable");
    expect(mocks.checkRateLimit).toHaveBeenCalledWith("203.0.113.1", "vision");

    // A QR check still runs on the code's own content; only the photo is skipped.
    const qr = await check(post("/api/check", { text: "https://parkir.example/bayar", source: "qr", lang: "ms", image: PNG }));
    expect(qr.status).toBe(200);
    expect(mocks.readScreenshot).not.toHaveBeenCalled();
    expect(mocks.readQrPhoto).not.toHaveBeenCalled();
    expect(mocks.consumeIlmuBudget).not.toHaveBeenCalledWith("vision");
  });
});

describe("POST /api/check: QR codes", () => {
  const QR_LINK = "http://maybank2u-sahkan.xyz/login";

  it("checks a scanned QR code's content as text (source qr) and logs it as qr", async () => {
    const response = await check(post("/api/check", { text: QR_LINK, source: "qr", lang: "ms" }));
    expect(response.status).toBe(200);
    expect((await response.json()).links).toEqual([expect.objectContaining({ url: QR_LINK })]);
    expect(mocks.logCheck).toHaveBeenCalledWith(expect.objectContaining({ source: "qr" }));
  });

  it("adds a QR code found in a screenshot to the text read from it, so its link is checked", async () => {
    const response = await check(post("/api/check", { image: PNG, source: "screenshot", lang: "ms", qr: QR_LINK }));
    const body = await response.json();
    expect(body.extractedText).toBe(`${SCAM}\n${QR_LINK}`);
    expect(body.links).toEqual([expect.objectContaining({ url: QR_LINK })]);
  });

  it("keeps a screenshot's QR link whole when the picture's text is very long", async () => {
    mocks.readScreenshot.mockResolvedValueOnce({ ok: true, text: "Baca terma dan syarat. ".repeat(300) });
    const body = await (await check(post("/api/check", { image: PNG, source: "screenshot", lang: "ms", qr: QR_LINK }))).json();
    expect(body.extractedText.length).toBeLessThanOrEqual(5_000);
    expect(body.extractedText.endsWith(`\n${QR_LINK}`)).toBe(true);
    expect(body.links).toEqual([expect.objectContaining({ url: QR_LINK })]);
  });

  it("reads the QR photo with ilmu-vision: words near the code are checked, a sticker raises the verdict", async () => {
    mocks.readQrPhoto.mockResolvedValueOnce({ text: "Bayar parkir di sini", sticker: true });
    const response = await check(post("/api/check", { text: "https://parkir.example/bayar", source: "qr", lang: "ms", image: PNG }));
    const body = await response.json();
    expect(mocks.readQrPhoto).toHaveBeenCalledOnce();
    expect(body.extractedText).toBe("https://parkir.example/bayar\nBayar parkir di sini");
    expect(body.reasons).toEqual(expect.arrayContaining([expect.objectContaining({ ruleId: "qr_sticker" })]));
    expect(body.verdict).not.toBe("tiada_tanda");
    expect(mocks.logCheck).toHaveBeenCalledWith(expect.objectContaining({ source: "qr", rule_ids: expect.arrayContaining(["qr_sticker"]) }));
  });

  it("checks the QR content alone when the photo can't be used (bad file, no budget, vision down)", async () => {
    const qr = { text: "https://parkir.example/bayar", source: "qr", lang: "ms" };
    const fake = `data:image/png;base64,${Buffer.from("not a png").toString("base64")}`;
    expect((await check(post("/api/check", { ...qr, image: fake }))).status).toBe(200);
    expect(mocks.readQrPhoto).not.toHaveBeenCalled();

    mocks.consumeIlmuBudget.mockResolvedValueOnce(false);
    expect((await check(post("/api/check", { ...qr, image: PNG }))).status).toBe(200);
    expect(mocks.readQrPhoto).not.toHaveBeenCalled();

    mocks.readQrPhoto.mockResolvedValueOnce(null);
    const down = await (await check(post("/api/check", { ...qr, image: PNG }))).json();
    expect(down.extractedText).toBeUndefined();
    expect(down.verdict).toBe("tiada_tanda");
  });

  it("keeps a sticker finding on a language-switch recheck (qrSticker, raises only)", async () => {
    const body = await (await check(post("/api/check", { text: "https://parkir.example/bayar", source: "qr", lang: "en", recheck: true, qrSticker: true }))).json();
    expect(body.reasons).toEqual([expect.objectContaining({ ruleId: "qr_sticker", title: "The QR code looks like a stuck-on sticker" })]);
    expect(body.verdict).toBe("berhati_hati");
    expect(mocks.readQrPhoto).not.toHaveBeenCalled();
  });

  it("still checks the QR when the picture has no readable text or vision is unavailable", async () => {
    const body = { image: PNG, source: "screenshot", lang: "ms", qr: QR_LINK };
    mocks.readScreenshot.mockResolvedValueOnce({ ok: false, reason: "unreadable" });
    expect((await (await check(post("/api/check", body))).json()).extractedText).toBe(QR_LINK);

    mocks.consumeIlmuBudget.mockResolvedValueOnce(false);
    const overBudget = await check(post("/api/check", body));
    expect(overBudget.status).toBe(200);
    expect((await overBudget.json()).extractedText).toBe(QR_LINK);
  });
});

describe("POST /api/check: read-aloud token", () => {
  it("signs exactly the text the browser will send to /api/speak", async () => {
    const body = await (await check(post("/api/check", { text: SCAM, source: "paste", lang: "ms" }))).json();
    expect(body.speechToken).toBe(signSpeech(speechText(body, "ms"), "ms"));
  });

  it("leaves the token out when DEVICE_HASH_SALT isn't set (phone voice only)", async () => {
    vi.stubEnv("DEVICE_HASH_SALT", "");
    const body = await (await check(post("/api/check", { text: SCAM, source: "paste", lang: "ms" }))).json();
    expect(body.speechToken).toBeUndefined();
  });
});

describe("POST /api/speak", () => {
  const text = "Bahaya. Jangan beri kod TAC.";
  const signed = () => ({ text, lang: "ms", token: signSpeech(text, "ms")! });

  it("returns MP3 audio for text signed by /api/check", async () => {
    const response = await speak(post("/api/speak", signed()));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("audio/mpeg");
    expect(mocks.speech).toHaveBeenCalledWith(expect.objectContaining({ text, lang: "ms" }));
  });

  it.each([
    ["changed text", { text: "Any text I like, on your credit." }],
    ["another language", { lang: "en" }],
    ["a made-up token", { token: "abc" }],
  ])("refuses %s with 403, without calling ILMU", async (_name, change) => {
    expect((await speak(post("/api/speak", { ...signed(), ...change }))).status).toBe(403);
    expect(mocks.speech).not.toHaveBeenCalled();
    expect(mocks.consumeIlmuBudget).not.toHaveBeenCalled();
  });

  it("rejects bad bodies, big bodies, other sites and fast repeats", async () => {
    expect((await speak(post("/api/speak", "{oops"))).status).toBe(400);
    expect((await speak(post("/api/speak", { ...signed(), extra: 1 }))).status).toBe(400);
    expect((await speak(post("/api/speak", "x".repeat(10_001)))).status).toBe(413);
    expect((await speak(post("/api/speak", signed(), { origin: "https://evil.example" }))).status).toBe(403);
    mocks.checkRateLimit.mockResolvedValueOnce(20);
    const limited = await speak(post("/api/speak", signed()));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe("20");
    expect(mocks.speech).not.toHaveBeenCalled();
  });

  it("returns 503 when the daily voice budget is used up or ILMU fails, so the phone voice takes over", async () => {
    mocks.consumeIlmuBudget.mockResolvedValueOnce(false);
    expect((await speak(post("/api/speak", signed()))).status).toBe(503);
    expect(mocks.speech).not.toHaveBeenCalled();
    mocks.speech.mockResolvedValueOnce({ ok: false, reason: "timeout" });
    expect((await speak(post("/api/speak", signed()))).status).toBe(503);
  });
});

describe("POST /api/compare", () => {
  const url = "https://maybank2u-sahkan.xyz/login";
  const signed = () => ({ url, site: "maybank2u.com.my", token: signCompare(url, "maybank2u.com.my")! });

  it("compares the link and site /api/check signed", async () => {
    const response = await compare(post("/api/compare", signed()));
    expect(response.status).toBe(200);
    expect(mocks.compareLink).toHaveBeenCalledWith(url, "maybank2u.com.my", expect.any(Object));
    expect(mocks.consumeScreenshotBudget).toHaveBeenCalledOnce();
  });

  it.each([
    ["another link", { url: "https://any-site-i-like.com/" }],
    ["another official site", { site: "cimbclicks.com.my" }],
    ["a made-up token", { token: "abc" }],
  ])("refuses %s with 403, without spending a screenshot", async (_name, change) => {
    expect((await compare(post("/api/compare", { ...signed(), ...change }))).status).toBe(403);
    expect(mocks.consumeScreenshotBudget).not.toHaveBeenCalled();
    expect(mocks.compareLink).not.toHaveBeenCalled();
  });

  it("says unavailable once the day's screenshot budget is spent", async () => {
    mocks.consumeScreenshotBudget.mockResolvedValueOnce(false);
    const response = await compare(post("/api/compare", signed()));
    expect(response.status).toBe(503);
    expect((await errorOf(response)).code).toBe("compare_unavailable");
    expect(mocks.compareLink).not.toHaveBeenCalled();
  });

  it("rejects bad bodies, other schemes, big bodies, other sites and fast repeats", async () => {
    expect((await compare(post("/api/compare", "{oops"))).status).toBe(400);
    expect((await compare(post("/api/compare", { ...signed(), extra: 1 }))).status).toBe(400);
    const file = "file:///etc/passwd";
    expect((await compare(post("/api/compare", { url: file, site: "", token: signCompare(file, "")! }))).status).toBe(400);
    expect((await compare(post("/api/compare", "x".repeat(5_001)))).status).toBe(413);
    expect((await compare(post("/api/compare", signed(), { origin: "https://evil.example" }))).status).toBe(403);
    mocks.checkRateLimit.mockResolvedValueOnce(30);
    const limited = await compare(post("/api/compare", signed()));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("30");
  });
});

describe("POST /api/feedback", () => {
  it("saves feedback and returns 204", async () => {
    const response = await feedback(post("/api/feedback", { checkId: UUID, helpful: true }));
    expect(response.status).toBe(204);
    expect(mocks.saveFeedback).toHaveBeenCalledWith({ check_id: UUID, helpful: true });
  });

  it.each([
    ["not JSON", "{oops"],
    ["a non-UUID check ID", { checkId: "abc", helpful: true }],
    ["nothing to record", { checkId: UUID }],
    ["an unknown field", { checkId: UUID, helpful: true, note: "hi" }],
    ["a non-boolean answer", { checkId: UUID, helpful: "yes" }],
  ])("rejects %s with 400", async (_name, body) => {
    const response = await feedback(post("/api/feedback", body));
    expect(response.status).toBe(400);
    expect(mocks.saveFeedback).not.toHaveBeenCalled();
  });

  it("returns 413, 403, 429 and 404 for the other error cases", async () => {
    expect((await feedback(post("/api/feedback", "x".repeat(1_001)))).status).toBe(413);
    expect(
      (await feedback(post("/api/feedback", { checkId: UUID, helpful: true }, { origin: "https://evil.example" }))).status,
    ).toBe(403);

    mocks.checkRateLimit.mockResolvedValueOnce(30);
    const limited = await feedback(post("/api/feedback", { checkId: UUID, helpful: true }));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe("30");

    mocks.saveFeedback.mockResolvedValueOnce("not_found");
    expect((await feedback(post("/api/feedback", { checkId: UUID, actuallyScam: false }))).status).toBe(404);
  });
});
