import "server-only";
import { createHash } from "node:crypto";
import { redisPipeline } from "./redis";

// Per-IP limits and the global daily ILMU budget (docs/API.md §3, docs/DATABASE.md §2).
// Fixed windows via INCR + EXPIRE NX on Upstash; per-instance memory when Upstash isn't set up.
// If Upstash fails we fail open (allow): availability over strictness for a family-scale app.

export const CHECK_LIMITS = [
  { name: "m", limit: 10, windowSeconds: 60 },
  { name: "d", limit: 100, windowSeconds: 86_400 },
] as const;
export const FEEDBACK_LIMITS = [{ name: "m", limit: 20, windowSeconds: 60 }] as const;
export const SPEAK_LIMITS = [
  { name: "m", limit: 6, windowSeconds: 60 },
  { name: "d", limit: 30, windowSeconds: 86_400 },
] as const;
// Each IP's own share of the global vision budget, checked before it is spent: without it one client
// could use all 100 vision calls in a day and switch screenshot checks off for everyone (audit, 3 Dec).
export const VISION_LIMITS = [{ name: "d", limit: 20, windowSeconds: 86_400 }] as const;
// "Bandingkan laman" (POST /api/compare): each one costs Firecrawl credit, so far fewer than checks.
export const COMPARE_LIMITS = [
  { name: "m", limit: 4, windowSeconds: 60 },
  { name: "d", limit: 20, windowSeconds: 86_400 },
] as const;
const LIMITS = {
  check: CHECK_LIMITS,
  feedback: FEEDBACK_LIMITS,
  speak: SPEAK_LIMITS,
  vision: VISION_LIMITS,
  compare: COMPARE_LIMITS,
};
// speech: ~RM 0.03–0.05 per readout (RM 0.08 per 1,000 characters), so at most ~RM 2 a day.
export const ILMU_DAILY_BUDGET = { text: 300, vision: 100, speech: 40 } as const;

const memory = new Map<string, { count: number; resetAt: number }>();

async function increment(key: string, windowSeconds: number): Promise<{ count: number; ttl: number }> {
  const remote = await redisPipeline([["INCR", key], ["EXPIRE", key, windowSeconds, "NX"], ["TTL", key]]);
  if (remote) return { count: Number(remote[0]), ttl: Math.max(1, Number(remote[2])) };

  const now = Date.now();
  const entry = memory.get(key);
  const current = entry && entry.resetAt > now ? entry : { count: 0, resetAt: now + windowSeconds * 1000 };
  current.count += 1;
  memory.set(key, current);
  return { count: current.count, ttl: Math.ceil((current.resetAt - now) / 1000) };
}

export function hashIp(ip: string): string {
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

// Returns null when allowed, or the seconds to wait before retrying.
export async function checkRateLimit(ip: string, scope: keyof typeof LIMITS = "check"): Promise<number | null> {
  const id = hashIp(ip);
  for (const { name, limit, windowSeconds } of LIMITS[scope]) {
    const { count, ttl } = await increment(`rl:${scope}:${name}:${id}`, windowSeconds);
    if (count > limit) return ttl;
  }
  return null;
}

// Malaysia-time date, so the budget resets at midnight MYT.
function todayMyt(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(new Date());
}

// True if an ILMU call of this kind is still within today's global budget.
export async function consumeIlmuBudget(kind: keyof typeof ILMU_DAILY_BUDGET): Promise<boolean> {
  const { count } = await increment(`budget:ilmu:${kind}:${todayMyt()}`, 2 * 86_400);
  return count <= ILMU_DAILY_BUDGET[kind];
}

// Firecrawl's free plan gives 1,000 credits a month (one per screenshot). 80 a day leaves room for
// a busy judging day while one bad day can't use up the month.
export const SCREENSHOT_DAILY_BUDGET = 80;

export async function consumeScreenshotBudget(): Promise<boolean> {
  const { count } = await increment(`budget:firecrawl:${todayMyt()}`, 2 * 86_400);
  return count <= SCREENSHOT_DAILY_BUDGET;
}

// Test helper: clears the in-memory counters.
export function resetMemoryLimits(): void {
  memory.clear();
}
