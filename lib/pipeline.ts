import "server-only";
import { randomUUID } from "node:crypto";
import type { CheckRow } from "./db";
import { domainOf, extract } from "./extract";
import type { Explanation } from "./llm/explain";
import { maskAccountForDisplay, maskPhoneForDisplay, phoneForCheck, redact } from "./redact";
import type { LinkAnalysis } from "./links/analyze";
import { evaluateRules, linkHits, matchedPhrases, reasonsFor } from "./rules";
import { QR_STICKER } from "./qr";
import { escalate, scoreHits } from "./score";
import type { CheckResponse, Lang, Source, Verdict } from "./types";

// ARCHITECTURE.md §4, steps 4–10 for text input.
const MAX_PHONES = 3;
// qrPhoto: what ilmu-vision saw in the photo of a scanned QR code (lib/llm/qrPhoto.ts), if anything.
export type CheckInput = { text: string; lang: Lang; source: Source; deviceId?: string; qrPhoto?: { sticker: boolean } };

export type PipelineDeps = {
  explain: (input: { redactedText: string; signals: string[]; verdict: Verdict; lang: Lang; source?: Source }) => Promise<Explanation>;
  analyzeLinks: (urls: string[], text?: string) => Promise<LinkAnalysis[]>;
  hashDevice: (deviceId: string | undefined) => string | null;
  now?: () => number;
  newId?: () => string;
};

export async function runCheck(
  input: CheckInput,
  deps: PipelineDeps,
): Promise<{ response: CheckResponse; row: CheckRow }> {
  const now = deps.now ?? Date.now;
  const started = now();

  const found = extract(input.text);
  // The text goes along for the claimed-brand check (brand_mismatch): "Maybank: sahkan di …"
  // with a link to a non-Maybank site.
  const links = await deps.analyzeLinks(found.urls, input.text);
  // A stuck-on QR sticker is an AI finding: weight 0 (it doesn't move the rules' score) but it is
  // shown as a reason and raises the verdict one level, like the explainer's ai_risk "high".
  const sticker = input.qrPhoto?.sticker === true;
  const hits = [...evaluateRules(input.text, found), ...linkHits(links), ...(sticker ? [{ id: QR_STICKER, weight: 0, hard: false }] : [])];
  const { score, verdict: ruleVerdict } = scoreHits(hits);
  const reasons = reasonsFor(hits, input.lang);

  // Only redacted text goes to ILMU (SECURITY.md §3.2). After a sticker raise the explainer is
  // given the raised verdict, so its words match the banner (live QR test, 2 Dec).
  const explained = await deps.explain({
    redactedText: redact(input.text, found),
    signals: reasons.map((r) => r.title),
    verdict: sticker ? escalate(ruleVerdict, "high") : ruleVerdict,
    lang: input.lang,
    source: input.source,
  });
  const verdict = escalate(ruleVerdict, sticker ? "high" : explained.aiRisk);

  const id = (deps.newId ?? randomUUID)();
  const response: CheckResponse = {
    id,
    verdict,
    score,
    reasons,
    links,
    accounts: found.accounts.map((raw) => ({ masked: maskAccountForDisplay(raw), raw })),
    // Same rule as accounts: back to this phone only, for the check button; never logged or stored.
    // The user's own words that set off a rule, for marking in their message on screen.
    highlights: matchedPhrases(input.text, hits),
    phones: [...new Set(found.phones.map(phoneForCheck))]
      .slice(0, MAX_PHONES)
      .map((raw) => ({ masked: maskPhoneForDisplay(raw), raw })),
    explanation: explained.explanation,
    tips: explained.tips,
    aiUsed: explained.aiUsed,
  };

  const row: CheckRow = {
    id,
    device_hash: deps.hashDevice(input.deviceId),
    source: input.source,
    lang: input.lang,
    verdict,
    score,
    rule_ids: hits.map((h) => h.id),
    domains: [
      ...new Set(
        links.flatMap((l) => [l.url, ...(l.finalUrl ? [l.finalUrl] : [])]).map(domainOf).filter((d): d is string => d !== null),
      ),
    ],
    ai_used: explained.aiUsed,
    latency_ms: Math.max(0, Math.round(now() - started)),
  };

  return { response, row };
}
