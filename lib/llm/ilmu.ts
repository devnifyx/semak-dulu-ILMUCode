import "server-only";
import { env } from "../env";

// Minimal OpenAI-compatible chat call to ILMU (docs.ilmu.ai). Plain fetch keeps the rate-limit and
// error headers visible; failures are returned, never thrown, so callers can fall back to templates.

export type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
export type ChatMessage = { role: "system" | "user"; content: string | ContentPart[] };

type Failure = "no_key" | "timeout" | "rate_limited" | "quota" | "no_credit" | "http" | "network";
export type ChatResult = { ok: true; content: string } | { ok: false; reason: Failure };
export type SpeechResult = { ok: true; audio: ArrayBuffer } | { ok: false; reason: Failure };

// Logs the shared RM 20 credit (never any content, SECURITY.md §3.4) and maps ILMU errors.
function checkResponse(res: Response): Failure | null {
  const remaining = res.headers.get("x-ratelimit-remaining-requests");
  const balance = res.headers.get("x-ilmu-payg-balance-myr") ?? res.headers.get("x-ilmu-token-balance");
  if (remaining || balance) console.info(`[ilmu] ${res.status} remaining=${remaining ?? "?"} balance=${balance ?? "?"}`);
  if (res.ok) return null;
  const code = res.headers.get("x-ilmu-error-code");
  if (res.status === 429 && code === "billing.token_quota_exhausted") return "quota";
  if (res.status === 429) return "rate_limited";
  if (res.status === 402) return "no_credit";
  return "http";
}

const fetchFailure = (err: unknown): Failure =>
  err instanceof Error && err.name === "TimeoutError" ? "timeout" : "network";

export async function chat(options: {
  model: string;
  messages: ChatMessage[];
  maxTokens: number;
  timeoutMs: number;
  json?: boolean;
  temperature?: number;
}): Promise<ChatResult> {
  let config: ReturnType<typeof env<"ilmu">>;
  try {
    config = env("ilmu");
  } catch {
    return { ok: false, reason: "no_key" };
  }

  let res: Response;
  try {
    res = await fetch(`${config.ILMU_BASE_URL.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.ILMU_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: options.model,
        messages: options.messages,
        max_tokens: options.maxTokens,
        temperature: options.temperature ?? 0.2,
        ...(options.json ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: AbortSignal.timeout(options.timeoutMs),
    });
  } catch (err) {
    return { ok: false, reason: fetchFailure(err) };
  }

  const failure = checkResponse(res);
  if (failure) return { ok: false, reason: failure };

  try {
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = body.choices?.[0]?.message?.content;
    return typeof content === "string" ? { ok: true, content } : { ok: false, reason: "http" };
  } catch {
    return { ok: false, reason: "http" };
  }
}

// Text-to-speech (POST /audio/speech, docs.ilmu.ai): returns MP3 bytes. Billed per input character.
export async function speech(options: { text: string; lang: "ms" | "en"; timeoutMs: number }): Promise<SpeechResult> {
  let config: ReturnType<typeof env<"ilmu">>;
  try {
    config = env("ilmu");
  } catch {
    return { ok: false, reason: "no_key" };
  }
  let res: Response;
  try {
    res = await fetch(`${config.ILMU_BASE_URL.replace(/\/$/, "")}/audio/speech`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.ILMU_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "ilmu-tts-v2.1",
        input: options.text,
        voice: "voice_1",
        language: options.lang,
        speed: 0.9, // a little slower, for older listeners
        response_format: "mp3",
        sample_rate: 24000, // half the native rate: smaller download, still clear speech
      }),
      signal: AbortSignal.timeout(options.timeoutMs),
    });
  } catch (err) {
    return { ok: false, reason: fetchFailure(err) };
  }
  const failure = checkResponse(res);
  if (failure) return { ok: false, reason: failure };
  try {
    return { ok: true, audio: await res.arrayBuffer() };
  } catch {
    return { ok: false, reason: "network" };
  }
}
