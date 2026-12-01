import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "./env";
import type { Lang } from "./types";

// /api/check signs the exact text the read-aloud button will send to /api/speak, so /api/speak only
// voices text this server wrote, and can't be used as a free text-to-speech service on our ILMU credit.
// Nothing is stored. Keyed from DEVICE_HASH_SALT (a separate purpose label keeps the two uses apart).
function mac(text: string, lang: Lang): Buffer | null {
  let salt: string;
  try {
    salt = env("deviceHash").DEVICE_HASH_SALT;
  } catch {
    return null; // not configured: no ILMU voice, the phone's own voice is used
  }
  return createHmac("sha256", salt).update(`semakdulu:speak:v1\n${lang}\n${text}`).digest();
}

export function signSpeech(text: string, lang: Lang): string | null {
  return mac(text, lang)?.toString("base64url") ?? null;
}

export function verifySpeech(text: string, lang: Lang, token: string): boolean {
  const expected = mac(text, lang);
  const given = Buffer.from(token, "base64url");
  return expected !== null && given.length === expected.length && timingSafeEqual(given, expected);
}
