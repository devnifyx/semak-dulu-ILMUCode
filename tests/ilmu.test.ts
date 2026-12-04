import { afterEach, describe, expect, it, vi } from "vitest";
import { chat, speech, type ChatMessage } from "@/lib/llm/ilmu";

// Mocked ILMU (AGENTS.md §7): stub the env vars and global fetch; never a real call.
const KEY = "sk-test-key-0000000000000000";

function stubEnv() {
  vi.stubEnv("ILMU_API_KEY", KEY);
  vi.stubEnv("ILMU_BASE_URL", "https://api.ilmu.test/v1");
}

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

const CHAT_BODY: { messages: ChatMessage[] } = { messages: [{ role: "user", content: "hello" }] };
const CHAT_OK = { choices: [{ message: { content: '{"ai_risk":"high"}' } }] };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("ilmu chat", () => {
  it("posts to the chat endpoint with the bearer key and returns the content", async () => {
    stubEnv();
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, CHAT_OK));
    vi.stubGlobal("fetch", fetchMock);

    const result = await chat({ model: "m", ...CHAT_BODY, maxTokens: 100, timeoutMs: 1000, json: true });
    expect(result).toEqual({ ok: true, content: '{"ai_risk":"high"}' });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.ilmu.test/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body).toMatchObject({ model: "m", max_tokens: 100, response_format: { type: "json_object" } });
  });

  it("maps failure reasons without throwing", async () => {
    stubEnv();
    const cases: [number, Record<string, string>, string][] = [
      [429, { "x-ilmu-error-code": "billing.token_quota_exhausted" }, "quota"],
      [429, {}, "rate_limited"],
      [402, {}, "no_credit"],
      [500, {}, "http"],
    ];
    for (const [status, headers, reason] of cases) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(status, {}, headers)));
      expect(await chat({ model: "m", ...CHAT_BODY, maxTokens: 100, timeoutMs: 1000 })).toEqual({ ok: false, reason });
    }
  });

  it("returns no_key when the env vars are missing, without calling fetch", async () => {
    vi.stubEnv("ILMU_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await chat({ model: "m", ...CHAT_BODY, maxTokens: 100, timeoutMs: 1000 })).toEqual({ ok: false, reason: "no_key" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps network errors and timeouts", async () => {
    stubEnv();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(Object.assign(new Error("boom"), { name: "TimeoutError" })));
    expect(await chat({ model: "m", ...CHAT_BODY, maxTokens: 100, timeoutMs: 1000 })).toEqual({ ok: false, reason: "timeout" });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("boom")));
    expect(await chat({ model: "m", ...CHAT_BODY, maxTokens: 100, timeoutMs: 1000 })).toEqual({ ok: false, reason: "network" });
  });

  it("rejects a 200 whose body has no message content", async () => {
    stubEnv();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(200, { choices: [] })));
    expect(await chat({ model: "m", ...CHAT_BODY, maxTokens: 100, timeoutMs: 1000 })).toEqual({ ok: false, reason: "http" });
  });
});

describe("ilmu speech", () => {
  it("returns the audio bytes on success", async () => {
    stubEnv();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(new Uint8Array([1, 2, 3]).buffer, { status: 200 })));
    const result = await speech({ text: "Hai", lang: "ms", timeoutMs: 1000 });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.audio.byteLength).toBe(3);
  });

  it("maps failures like chat does", async () => {
    stubEnv();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(402, {})));
    expect(await speech({ text: "Hai", lang: "ms", timeoutMs: 1000 })).toEqual({ ok: false, reason: "no_credit" });
  });
});

describe("ilmu logging", () => {
  it("never logs message or transcript content, only status and balance headers", async () => {
    stubEnv();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse(200, CHAT_OK, { "x-ilmu-payg-balance-myr": "18.40" })),
    );
    await chat({ model: "m", messages: [{ role: "user", content: "SECRET-CONTENT-12345" }], maxTokens: 100, timeoutMs: 1000 });
    expect(info).toHaveBeenCalledTimes(1);
    expect(String(info.mock.calls[0])).not.toContain("SECRET-CONTENT-12345");
    expect(String(info.mock.calls[0])).toContain("18.40");
    info.mockRestore();
  });
});
