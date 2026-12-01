import { z } from "zod";
import { apiError, clientIp, foreignOrigin } from "@/lib/http";
import { speech } from "@/lib/llm/ilmu";
import { checkRateLimit, consumeIlmuBudget } from "@/lib/ratelimit";
import { verifySpeech } from "@/lib/speechToken";

// POST /api/speak (docs/API.md): reads a result aloud with ILMU text-to-speech (ilmu-tts-v2.1).
// Only text signed by /api/check is accepted. Any failure here is fine: the browser falls back to
// the phone's own voice. Nothing is stored or logged.

const MAX_TEXT = 2_000;
const MAX_BODY_BYTES = 10_000;

const Body = z.strictObject({
  text: z.string().min(1).max(MAX_TEXT),
  lang: z.enum(["ms", "en"]),
  token: z.string().max(100),
});

export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return apiError(413, "payload_too_large", "Text too long.");
  if (foreignOrigin(request)) return apiError(403, "forbidden_origin", "Request not allowed.");

  const retryAfter = await checkRateLimit(clientIp(request), "speak");
  if (retryAfter !== null) {
    return apiError(429, "rate_limited", "Too many requests.", { "Retry-After": String(retryAfter) });
  }

  let parsed;
  try {
    parsed = Body.safeParse(JSON.parse(raw));
  } catch {
    return apiError(400, "invalid_input", "Invalid request.");
  }
  if (!parsed.success) return apiError(400, "invalid_input", "Invalid request.");
  const { text, lang, token } = parsed.data;
  if (!verifySpeech(text, lang, token)) return apiError(403, "invalid_token", "Request not allowed.");

  if (!(await consumeIlmuBudget("speech"))) return apiError(503, "speech_unavailable", "Voice not available.");
  const result = await speech({ text, lang, timeoutMs: 15_000 });
  if (!result.ok) return apiError(503, "speech_unavailable", "Voice not available.");

  return new Response(result.audio, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
}
