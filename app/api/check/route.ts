import { after } from "next/server";
import { z } from "zod";
import { hashDevice, logCheck } from "@/lib/db";
import { apiError, clientIp, foreignOrigin } from "@/lib/http";
import { checkImageDataUrl } from "@/lib/image";
import { analyzeLinks } from "@/lib/links/analyze";
import { pickCompareLink } from "@/lib/links/compare";
import { explain, templateExplanation } from "@/lib/llm/explain";
import { readScreenshot } from "@/lib/llm/ocr";
import { readQrPhoto } from "@/lib/llm/qrPhoto";
import { runCheck } from "@/lib/pipeline";
import { checkRateLimit, consumeIlmuBudget } from "@/lib/ratelimit";
import { speechText } from "@/lib/resultText";
import { signCompare, signSpeech } from "@/lib/signedToken";
import type { Lang } from "@/lib/types";

// POST /api/check (docs/API.md): message text, or a screenshot read by ilmu-vision.
// Runs on the Node.js runtime, the default under Cache Components (no `runtime` export allowed).

const MAX_TEXT = 5_000;
const MAX_BODY_BYTES = 3_000_000; // a 2 MB image is ~2.7 MB as base64

const Body = z
  .strictObject({
    text: z.string().optional(),
    image: z.string().optional(),
    source: z.enum(["paste", "share", "screenshot", "qr"]),
    lang: z.enum(["ms", "en"]),
    deviceId: z.uuid().optional(),
    // The same message again in the other language (BM/EN switch on the result screen): already
    // counted once, so it isn't logged again.
    recheck: z.literal(true).optional(),
    // A device the developer marked with ?pembangun=1: their own tests, not real use, so not logged.
    // Trusting the client is fine here: the flag can only remove the sender's own check.
    developer: z.literal(true).optional(),
    // The content of a QR code the phone found inside the screenshot (app/_components/scanQr.ts),
    // so a link hidden in a QR gets the same link checks. Untrusted, never stored, like the text.
    qr: z.string().trim().min(1).max(2_000).optional(),
    // A language-switch recheck of a QR result whose photo looked like a stuck-on sticker: the
    // photo isn't sent again, so the client says so. Trusting it is fine: it can only raise risk.
    qrSticker: z.literal(true).optional(),
  })
  // screenshot: an image, no text. qr: the code's text, plus optionally its photo for ilmu-vision.
  // paste / share: text only.
  .refine(
    (b) =>
      b.source === "screenshot"
        ? b.image !== undefined && b.text === undefined
        : b.text !== undefined && (b.image === undefined || b.source === "qr"),
    "text and image don't match the source",
  )
  .refine((b) => b.qr === undefined || b.source === "screenshot", "qr only comes with a screenshot")
  .refine((b) => b.qrSticker === undefined || b.source === "qr", "qrSticker only comes with a QR check");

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

// A vision call needs both this IP's daily vision share and the global budget. The IP share is
// checked first, so an IP over its share doesn't use up the global budget everyone relies on.
async function visionAllowed(ip: string): Promise<boolean> {
  return (await checkRateLimit(ip, "vision")) === null && (await consumeIlmuBudget("vision"));
}

// "Bandingkan laman": offered only when Firecrawl is set up, for the one link worth a picture.
function compareOffer(response: Parameters<typeof pickCompareLink>[0]) {
  if (!process.env.FIRECRAWL_API_KEY) return {};
  const link = pickCompareLink(response);
  const token = link ? signCompare(link.url, link.site) : null;
  return link && token ? { compare: { ...link, token } } : {};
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
  const ip = clientIp(request);
  const retryAfter = await checkRateLimit(ip);
  if (retryAfter !== null) return error(429, "rate_limited", "rate_limited", lang, { "Retry-After": String(retryAfter) });

  const parsed = Body.safeParse(json);
  if (!parsed.success) return error(400, "invalid_input", "invalid_input", lang);
  const { source, deviceId, recheck, developer } = parsed.data;

  // Screenshot: check the bytes, then read the text. The image is never stored.
  let text: string;
  let extractedText: string | undefined;
  let qrPhoto: { sticker: boolean } | undefined;
  if (source === "screenshot" && parsed.data.image !== undefined) {
    const image = checkImageDataUrl(parsed.data.image);
    if (!image.ok) {
      if (image.reason === "too_large") return error(413, "payload_too_large", "image_too_large", lang);
      return error(415, "unsupported_media_type", "unsupported_media_type", lang);
    }
    const qr = parsed.data.qr;
    const ocr = (await visionAllowed(ip))
      ? await readScreenshot(image.dataUrl)
      : ({ ok: false, reason: "unavailable" } as const);
    // The QR's content is kept whole and the transcription shortened to make room, so a long,
    // wordy picture can't push the QR's link past the text limit, where it would go unchecked.
    if (ocr.ok) text = qr ? `${ocr.text.slice(0, MAX_TEXT - qr.length - 1)}\n${qr}` : ocr.text;
    // A picture of just a QR code has no text to read, and vision may be down or over budget:
    // the QR's content alone is still worth checking.
    else if (qr) text = qr;
    else {
      return ocr.reason === "unreadable"
        ? error(422, "unreadable_image", "unreadable_image", lang)
        : error(503, "vision_unavailable", "vision_unavailable", lang);
    }
    text = text.slice(0, MAX_TEXT);
    extractedText = text;
  } else {
    text = (parsed.data.text ?? "").trim();
    if (!text) return error(400, "invalid_input", "empty", lang);
    if (text.length > MAX_TEXT) return error(413, "payload_too_large", "payload_too_large", lang);
    if (source === "qr") {
      if (parsed.data.qrSticker) qrPhoto = { sticker: true };
      // The QR's photo: ilmu-vision reads the words around the code and looks for a stuck-on
      // sticker (lib/llm/qrPhoto.ts). Never stored. A bad photo, a spent budget or a vision
      // failure doesn't block the check: the QR's own content is checked without it.
      const image = parsed.data.image === undefined ? null : checkImageDataUrl(parsed.data.image);
      if (image?.ok && (await visionAllowed(ip))) {
        const photo = await readQrPhoto(image.dataUrl);
        if (photo) {
          if (photo.sticker) qrPhoto = { sticker: true };
          if (photo.text) {
            text = `${text}\n${photo.text}`.slice(0, MAX_TEXT);
            extractedText = text;
          }
        }
      }
    }
  }

  try {
    const { response, row } = await runCheck(
      { text, lang, source, deviceId, ...(qrPhoto ? { qrPhoto } : {}) },
      { explain: explainWithinBudget, analyzeLinks: (urls, text) => analyzeLinks(urls, undefined, text), hashDevice },
    );
    if (!recheck && !developer) after(() => logCheck(row));
    const speechToken = signSpeech(speechText(response, lang), lang) ?? undefined;
    return Response.json({
      ...response,
      ...(extractedText ? { extractedText } : {}),
      ...(speechToken ? { speechToken } : {}),
      ...compareOffer(response),
    });
  } catch (err) {
    console.error(`[check] failed: ${err instanceof Error ? err.name : "unknown error"}`);
    return error(500, "internal_error", "internal_error", lang);
  }
}
