import { after } from "next/server";
import { z } from "zod";
import { hashDevice, logCheck } from "@/lib/db";
import { apiError, clientIp, foreignOrigin } from "@/lib/http";
import { checkImageDataUrl } from "@/lib/image";
import { analyzeLinks } from "@/lib/links/analyze";
import { explain, templateExplanation } from "@/lib/llm/explain";
import { readScreenshot } from "@/lib/llm/ocr";
import { runCheck } from "@/lib/pipeline";
import { checkRateLimit, consumeIlmuBudget } from "@/lib/ratelimit";
import { speechText } from "@/lib/resultText";
import { signSpeech } from "@/lib/speechToken";
import type { Lang } from "@/lib/types";

// POST /api/check (docs/API.md): message text, or a screenshot read by ilmu-vision.
// Runs on the Node.js runtime, the default under Cache Components (no `runtime` export allowed).

const MAX_TEXT = 5_000;
const MAX_BODY_BYTES = 3_000_000; // a 2 MB image is ~2.7 MB as base64

const Body = z
  .strictObject({
    text: z.string().optional(),
    image: z.string().optional(),
    source: z.enum(["paste", "share", "screenshot"]),
    lang: z.enum(["ms", "en"]),
    deviceId: z.uuid().optional(),
    // The same message again in the other language (BM/EN switch on the result screen): already
    // counted once, so it isn't logged again.
    recheck: z.literal(true).optional(),
    // A device the developer marked with ?pembangun=1: their own tests, not real use, so not logged.
    // Trusting the client is fine here: the flag can only remove the sender's own check.
    developer: z.literal(true).optional(),
  })
  .refine((b) => (b.text === undefined) !== (b.image === undefined), "exactly one of text or image")
  .refine((b) => (b.source === "screenshot") === (b.image !== undefined), "screenshot source requires image");

const MESSAGES = {
  invalid_input: { ms: "Permintaan tidak sah. Sila cuba lagi.", en: "Invalid request. Please try again." },
  empty: {
    ms: "Kotak mesej masih kosong. Tampal mesej dahulu, kemudian tekan SEMAK.",
    en: "The message box is empty. Paste a message first, then tap CHECK.",
  },
  payload_too_large: {
    ms: "Mesej terlalu panjang (had 5,000 huruf).",
    en: "This message is too long (limit 5,000 characters).",
  },
  image_too_large: { ms: "Gambar terlalu besar (had 2 MB).", en: "The picture is too large (limit 2 MB)." },
  unsupported_media_type: {
    ms: "Fail ini bukan gambar. Sila pilih tangkapan skrin mesej (PNG atau JPG).",
    en: "This file is not a picture. Please choose a screenshot of the message (PNG or JPG).",
  },
  unreadable_image: {
    ms: "Kami tidak jumpa tulisan yang jelas dalam gambar ini.",
    en: "We couldn’t find clear text in this picture.",
  },
  vision_unavailable: {
    ms: "Semakan gambar tidak tersedia sekarang. Sila tampal teks mesej sebagai ganti.",
    en: "Picture checks aren’t available right now. Please paste the message text instead.",
  },
  rate_limited: {
    ms: "Terlalu banyak semakan. Sila tunggu seminit, kemudian cuba lagi.",
    en: "Too many checks. Please wait a minute, then try again.",
  },
  forbidden_origin: { ms: "Permintaan tidak dibenarkan.", en: "Request not allowed." },
  internal_error: {
    ms: "Ada masalah di pihak kami. Sila cuba lagi sebentar lagi.",
    en: "Something went wrong on our side. Please try again in a moment.",
  },
} as const;

function error(status: number, code: string, message: keyof typeof MESSAGES, lang: Lang, headers?: HeadersInit) {
  return apiError(status, code, MESSAGES[message][lang], headers);
}

// Past the global daily budget, checks still work with the template explanation.
async function explainWithinBudget(input: Parameters<typeof explain>[0]) {
  return (await consumeIlmuBudget("text")) ? explain(input) : templateExplanation(input.verdict, input.lang);
}

export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return error(413, "payload_too_large", "image_too_large", "ms");

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return error(400, "invalid_input", "invalid_input", "ms");
  }
  const lang: Lang = (json as { lang?: unknown })?.lang === "en" ? "en" : "ms";

  if (foreignOrigin(request)) return error(403, "forbidden_origin", "forbidden_origin", lang);
  const retryAfter = await checkRateLimit(clientIp(request));
  if (retryAfter !== null) return error(429, "rate_limited", "rate_limited", lang, { "Retry-After": String(retryAfter) });

  const parsed = Body.safeParse(json);
  if (!parsed.success) return error(400, "invalid_input", "invalid_input", lang);
  const { source, deviceId, recheck, developer } = parsed.data;

  // Screenshot: check the bytes, then read the text. The image is never stored.
  let text: string;
  let extractedText: string | undefined;
  if (parsed.data.image !== undefined) {
    const image = checkImageDataUrl(parsed.data.image);
    if (!image.ok) {
      if (image.reason === "too_large") return error(413, "payload_too_large", "image_too_large", lang);
      return error(415, "unsupported_media_type", "unsupported_media_type", lang);
    }
    if (!(await consumeIlmuBudget("vision"))) return error(503, "vision_unavailable", "vision_unavailable", lang);
    const ocr = await readScreenshot(image.dataUrl);
    if (!ocr.ok) {
      return ocr.reason === "unreadable"
        ? error(422, "unreadable_image", "unreadable_image", lang)
        : error(503, "vision_unavailable", "vision_unavailable", lang);
    }
    text = ocr.text.slice(0, MAX_TEXT);
    extractedText = text;
  } else {
    text = (parsed.data.text ?? "").trim();
    if (!text) return error(400, "invalid_input", "empty", lang);
    if (text.length > MAX_TEXT) return error(413, "payload_too_large", "payload_too_large", lang);
  }

  try {
    const { response, row } = await runCheck(
      { text, lang, source, deviceId },
      { explain: explainWithinBudget, analyzeLinks, hashDevice },
    );
    if (!recheck && !developer) after(() => logCheck(row));
    const speechToken = signSpeech(speechText(response, lang), lang) ?? undefined;
    return Response.json({ ...response, ...(extractedText ? { extractedText } : {}), ...(speechToken ? { speechToken } : {}) });
  } catch (err) {
    console.error(`[check] failed: ${err instanceof Error ? err.name : "unknown error"}`);
    return error(500, "internal_error", "internal_error", lang);
  }
}
