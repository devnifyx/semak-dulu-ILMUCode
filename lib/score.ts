import type { AiRisk, Verdict } from "./types";

// ARCHITECTURE.md §5: weights summed (capped at 100), hard overrides win, thresholds map to a verdict.
// Thresholds are tuned with scripts/eval.ts on Day 6.
export const THRESHOLD_BAHAYA = 60;
export const THRESHOLD_BERHATI = 25;

export function scoreHits(hits: { weight: number; hard: boolean }[]): { score: number; verdict: Verdict } {
  const score = Math.min(100, hits.reduce((sum, hit) => sum + hit.weight, 0));
  if (hits.some((hit) => hit.hard) || score >= THRESHOLD_BAHAYA) return { score, verdict: "bahaya" };
  if (score >= THRESHOLD_BERHATI) return { score, verdict: "berhati_hati" };
  return { score, verdict: "tiada_tanda" };
}

// The AI may raise the verdict one level, never lower it (ARCHITECTURE.md §1, principle 1).
export function escalate(verdict: Verdict, aiRisk: AiRisk | null): Verdict {
  if (aiRisk !== "high") return verdict;
  if (verdict === "tiada_tanda") return "berhati_hati";
  return "bahaya";
}
