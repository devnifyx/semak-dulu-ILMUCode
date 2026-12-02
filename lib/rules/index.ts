import type { Extracted } from "../extract";
import { LINK_SIGNAL_BY_ID } from "../links/signals";
import { QR_SIGNALS } from "../qr";
import type { Lang, Reason } from "../types";
import { RULES, type Rule } from "./rules";

export type RuleHit = { id: string; weight: number; hard: boolean };

function matches(rule: Rule, text: string, found: Extracted): boolean {
  if (rule.needsAccount && found.accounts.length === 0) return false;
  if (rule.any && !rule.any.some((p) => p.test(text))) return false;
  if (rule.all && !rule.all.every((p) => p.test(text))) return false;
  return Boolean(rule.any || rule.all);
}

export function evaluateRules(text: string, found: Extracted): RuleHit[] {
  // Line breaks are often just wrapping (WhatsApp bubbles, OCR of screenshots), so
  // "akaun\nselamat" must match like "akaun selamat".
  const flat = text.replace(/\s+/g, " ");
  return RULES.filter((rule) => matches(rule, flat, found)).map((rule) => ({
    id: rule.id,
    weight: rule.weight,
    hard: Boolean(rule.hard),
  }));
}

// Wording for text rules and link signals alike (both are "warning signs" to the user).
export function reasonsFor(hits: RuleHit[], lang: Lang): Reason[] {
  return hits.flatMap((hit) => {
    const source = RULES.find((r) => r.id === hit.id) ?? LINK_SIGNAL_BY_ID.get(hit.id) ?? QR_SIGNALS.get(hit.id);
    return source ? [{ ruleId: hit.id, title: source.title[lang], detail: source.detail[lang] }] : [];
  });
}

const MAX_PHRASES = 12;
const MAX_PHRASE_LENGTH = 80;

// The words in the message that made each rule fire, so the result can mark them in the user's
// own message. For `all` rules only the first pattern counts (the topic, e.g. "TAC"), not the
// common verbs the later patterns look for ("beri", "send"). Returned to this user only; never
// logged or stored (SECURITY.md §3.1).
export function matchedPhrases(text: string, hits: RuleHit[]): string[] {
  const flat = text.replace(/\s+/g, " ");
  const phrases: string[] = [];
  for (const hit of hits) {
    const rule = RULES.find((r) => r.id === hit.id);
    if (!rule) continue; // link signals are marked from the link itself
    const patterns = [...(rule.any ?? []), ...(rule.all ? [rule.all[0]] : [])];
    for (const pattern of patterns) {
      const global = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`);
      for (const match of flat.matchAll(global)) {
        const phrase = match[0].trim();
        if (phrase.length >= 2 && phrase.length <= MAX_PHRASE_LENGTH) phrases.push(phrase);
      }
    }
  }
  return [...new Set(phrases)].slice(0, MAX_PHRASES);
}

// One hit per link-signal ID, however many links carry it.
export function linkHits(links: { flags: string[] }[]): RuleHit[] {
  const ids = [...new Set(links.flatMap((l) => l.flags))];
  return ids.flatMap((id) => {
    const signal = LINK_SIGNAL_BY_ID.get(id);
    return signal ? [{ id, weight: signal.weight, hard: Boolean(signal.hard) }] : [];
  });
}
