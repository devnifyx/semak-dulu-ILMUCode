import { UI, VERDICT_TEXT } from "./i18n";
import type { CheckResponse, Lang } from "./types";

type ResultForText = Pick<CheckResponse, "verdict" | "explanation" | "tips" | "reasons">;

function spokenLabel(label: string): string {
  return label === label.toUpperCase() ? label.charAt(0) + label.slice(1).toLowerCase() : label;
}

const endWithStop = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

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

export const speechText = (result: ResultForText, lang: Lang) => speechParts(result, lang).join(" ");

// What "Tanya keluarga" shares: the verdict and our own reason titles only. Never the message, the
// explanation (the AI may quote the message) or any link or number from it (docs/SECURITY.md §3).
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

export function pickVoice<V extends VoiceLike>(voices: readonly V[], lang: Lang): V | null {
  const prefixes = lang === "ms" ? ["ms", "id"] : ["en"];
  for (const prefix of prefixes) {
    const matches = voices.filter((v) => v.lang.toLowerCase().replace("_", "-").split("-")[0] === prefix);
    if (matches.length) return matches.find((v) => v.localService) ?? matches[0];
  }
  return null;
}
