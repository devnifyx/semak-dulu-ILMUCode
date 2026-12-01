import { UI, VERDICT_TEXT } from "./i18n";
import type { CheckResponse, Lang } from "./types";

// Plain text for the result screen's "Dengar" (read aloud) and "Tanya keluarga" (share) buttons.
// Pure, so it's unit-tested without a browser.

type ResultForText = Pick<CheckResponse, "verdict" | "explanation" | "tips" | "reasons">;

// "BAHAYA" in capitals is spelled out letter by letter by some voices; speak it as a word.
function spokenLabel(label: string): string {
  return label === label.toUpperCase() ? label.charAt(0) + label.slice(1).toLowerCase() : label;
}

const endWithStop = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

// What the read-aloud button says, as sentences. Speaking them one by one avoids Chrome cutting off
// long utterances after ~15 s. Links and account numbers are left out: read aloud they are just noise.
export function speechParts(result: ResultForText, lang: Lang): string[] {
  const t = UI[lang];
  const v = VERDICT_TEXT[lang][result.verdict];
  const sentences = (text: string) => text.match(/[^.!?]+[.!?]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  return [
    endWithStop(spokenLabel(v.label)),
    ...sentences(v.sub),
    ...sentences(result.explanation),
    ...(result.tips.length ? [endWithStop(t.whatToDo), ...result.tips.map(endWithStop)] : []),
  ];
}

// The single string sent to the ILMU voice. /api/check signs exactly this, so it must stay in step
// with what the browser computes from the same result (both call this function).
export const speechText = (result: ResultForText, lang: Lang) => speechParts(result, lang).join(" ");

// What "Tanya keluarga" shares: the verdict and our own reason titles only. Never the message, the
// explanation (the AI may quote the message) or any link or number from it (SECURITY.md §3).
export function shareText(result: ResultForText, lang: Lang, appUrl: string): string {
  const t = UI[lang];
  const v = VERDICT_TEXT[lang][result.verdict];
  const reasons = result.reasons.slice(0, 3).map((r) => `- ${r.title}`);
  return [
    t.shareIntro,
    `${t.shareVerdict} ${v.label}`,
    v.sub,
    ...(reasons.length ? ["", t.signsFound + ":", ...reasons] : []),
    "",
    t.shareAsk,
    "",
    t.shareLink(appUrl),
  ].join("\n");
}

type VoiceLike = { lang: string; localService?: boolean };

// Malay voice first. Many phones (most iPhones) have none, but an Indonesian voice reads BM well
// enough to follow. Returns null when nothing fits, and the button is then hidden.
export function pickVoice<V extends VoiceLike>(voices: readonly V[], lang: Lang): V | null {
  const prefixes = lang === "ms" ? ["ms", "id"] : ["en"];
  for (const prefix of prefixes) {
    const matches = voices.filter((v) => v.lang.toLowerCase().replace("_", "-").split("-")[0] === prefix);
    if (matches.length) return matches.find((v) => v.localService) ?? matches[0];
  }
  return null;
}
