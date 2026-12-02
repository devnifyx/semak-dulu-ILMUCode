import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatResult } from "@/lib/llm/ilmu";

const chatMock = vi.fn<() => Promise<ChatResult>>();
vi.mock("@/lib/llm/ilmu", () => ({ chat: () => chatMock() }));

const { checkImageDataUrl, MAX_IMAGE_BYTES, sniffImageType } = await import("@/lib/image");
const { readScreenshot } = await import("@/lib/llm/ocr");
const { checkRateLimit, consumeIlmuBudget, ILMU_DAILY_BUDGET, resetMemoryLimits, VISION_LIMITS } = await import("@/lib/ratelimit");

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
const GIF = [...Buffer.from("GIF89a")];

const dataUrl = (declared: string, bytes: number[], padTo = 32) =>
  `data:image/${declared};base64,${Buffer.from([...bytes, ...Array(Math.max(0, padTo - bytes.length)).fill(0)]).toString("base64")}`;

describe("image checks", () => {
  it("recognises PNG, JPEG and WebP by their first bytes", () => {
    expect(sniffImageType(Uint8Array.from(PNG))).toBe("image/png");
    expect(sniffImageType(Uint8Array.from(JPEG))).toBe("image/jpeg");
    expect(sniffImageType(Uint8Array.from(WEBP))).toBe("image/webp");
    expect(sniffImageType(Uint8Array.from(GIF))).toBeNull();
  });

  it("accepts a real image and relabels it with its true type", () => {
    const result = checkImageDataUrl(dataUrl("jpeg", PNG));
    expect(result).toMatchObject({ ok: true, mime: "image/png" });
    expect(result.ok && result.dataUrl.startsWith("data:image/png;base64,")).toBe(true);
  });

  it("rejects other file types, non-data URLs and oversized images", () => {
    expect(checkImageDataUrl(dataUrl("png", GIF))).toEqual({ ok: false, reason: "unsupported_type" });
    expect(checkImageDataUrl("https://example.com/x.png")).toEqual({ ok: false, reason: "not_data_url" });
    expect(checkImageDataUrl("data:image/svg+xml;base64,PHN2Zz4=")).toEqual({ ok: false, reason: "not_data_url" });
    expect(checkImageDataUrl(dataUrl("png", PNG, MAX_IMAGE_BYTES + 3))).toEqual({ ok: false, reason: "too_large" });
  });
});

describe("readScreenshot", () => {
  afterEach(() => chatMock.mockReset());

  it("returns the transcription", async () => {
    chatMock.mockResolvedValue({ ok: true, content: "  Akaun anda dibekukan. Sila klik pautan.  " });
    expect(await readScreenshot("data:image/png;base64,AA==")).toEqual({ ok: true, text: "Akaun anda dibekukan. Sila klik pautan." });
  });

  it("reports pictures without readable text", async () => {
    chatMock.mockResolvedValue({ ok: true, content: " 10:42 " });
    expect(await readScreenshot("data:image/png;base64,AA==")).toEqual({ ok: false, reason: "unreadable" });
  });

  it.each([["NO_TEXT"], ["Transcribe this screenshot."], ["transcribe this screenshot.\nNO_TEXT"]])(
    "treats the no-text marker or an echo of our prompt as unreadable (%j)",
    async (content) => {
      chatMock.mockResolvedValue({ ok: true, content });
      expect(await readScreenshot("data:image/png;base64,AA==")).toEqual({ ok: false, reason: "unreadable" });
    },
  );

  it("reports ILMU failures as unavailable", async () => {
    chatMock.mockResolvedValue({ ok: false, reason: "timeout" });
    expect(await readScreenshot("data:image/png;base64,AA==")).toEqual({ ok: false, reason: "unavailable" });
  });
});

describe("vision budget", () => {
  beforeEach(() => resetMemoryLimits());

  it("stops screenshot checks after the daily vision budget", async () => {
    for (let i = 0; i < ILMU_DAILY_BUDGET.vision; i += 1) expect(await consumeIlmuBudget("vision")).toBe(true);
    expect(await consumeIlmuBudget("vision")).toBe(false);
  });

  it("gives each IP a daily vision share well below the global budget", async () => {
    const share = VISION_LIMITS[0].limit;
    expect(share * 4).toBeLessThanOrEqual(ILMU_DAILY_BUDGET.vision);
    for (let i = 0; i < share; i += 1) expect(await checkRateLimit("203.0.113.1", "vision")).toBeNull();
    expect(await checkRateLimit("203.0.113.1", "vision")).toBeGreaterThan(0);
    expect(await checkRateLimit("203.0.113.2", "vision")).toBeNull(); // another IP keeps its own share
  });
});
