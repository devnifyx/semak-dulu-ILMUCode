import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "./env";
import type { Lang } from "./types";

// /api/check signs what the result screen may later send back, so the endpoints that spend credit
// only act on things this server produced:
// - /api/speak voices only text /api/check wrote (not a free text-to-speech service on our ILMU credit);
// - /api/compare screenshots only the link (and official site) a check picked (not a free
//   screenshot service on our Firecrawl credit).
// Nothing is stored. Keyed from DEVICE_HASH_SALT; a purpose label per use keeps the uses apart.
function mac(label: string, parts: string[]): Buffer | null {
  let salt: string;
  try {
    salt = env("deviceHash").DEVICE_HASH_SALT;
  } catch {
    return null; // not configured: the feature is off (phone voice, no comparison card)
  }
  return createHmac("sha256", salt).update(`semakdulu:${label}\n${parts.join("\n")}`).digest();
}

function sign(label: string, parts: string[]): string | null {
  return mac(label, parts)?.toString("base64url") ?? null;
}

function verify(label: string, parts: string[], token: string): boolean {
  const expected = mac(label, parts);
  const given = Buffer.from(token, "base64url");
  return expected !== null && given.length === expected.length && timingSafeEqual(given, expected);
}

export const signSpeech = (text: string, lang: Lang) => sign("speak:v1", [lang, text]);
export const verifySpeech = (text: string, lang: Lang, token: string) => verify("speak:v1", [lang, text], token);

// site: the official domain to compare with, or "" when the check found no brand.
export const signCompare = (url: string, site: string) => sign("compare:v1", [url, site]);
export const verifyCompare = (url: string, site: string, token: string) => verify("compare:v1", [url, site], token);
