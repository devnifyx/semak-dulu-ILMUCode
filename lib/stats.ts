import "server-only";
import { cacheLife } from "next/cache";
import { fetchStatsRows, hashDevice, type StatsCheckRow, type StatsFeedbackRow } from "./db";
import { env } from "./env";
import type { Verdict } from "./types";

// /statistik numbers (FR-08). Only real users count: checks from 1 Dec 2026 (Malaysia time)
// onwards, excluding the developer's own devices (PLAN §13 #12).
export const STATS_START = "2026-12-01";
const STATS_START_ISO = "2026-11-30T16:00:00Z"; // 1 Dec 00:00 in Asia/Kuala_Lumpur
const MIN_LAST_DAY = "2026-12-07"; // always show the whole build week
const MAX_DAYS = 21;

export type DayCount = { date: string } & Record<Verdict, number> & { total: number };
export type Stats = {
  total: number;
  devices: number;
  byVerdict: Record<Verdict, number>;
  helpfulPct: number | null;
  feedbackCount: number;
  days: DayCount[];
};

export function mytDate(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(new Date(iso));
}

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const zero = (): Record<Verdict, number> => ({ bahaya: 0, berhati_hati: 0, tiada_tanda: 0 });

export function computeStats(
  checks: StatsCheckRow[],
  feedback: StatsFeedbackRow[],
  excludedHashes: Set<string>,
  today: string,
): Stats {
  const real = checks.filter(
    (c) => mytDate(c.created_at) >= STATS_START && !(c.device_hash && excludedHashes.has(c.device_hash)),
  );
  const realIds = new Set(real.map((c) => c.id));

  const byVerdict = zero();
  for (const c of real) byVerdict[c.verdict] += 1;

  const answered = feedback.filter((f) => realIds.has(f.check_id) && f.helpful !== null);
  const helpfulYes = answered.filter((f) => f.helpful).length;

  const lastDay = [today, MIN_LAST_DAY].sort().at(-1)!;
  const days: DayCount[] = [];
  for (let date = STATS_START; date <= lastDay && days.length < MAX_DAYS; date = addDays(date, 1)) {
    days.push({ date, ...zero(), total: 0 });
  }
  const byDate = new Map(days.map((d) => [d.date, d]));
  for (const c of real) {
    const day = byDate.get(mytDate(c.created_at));
    if (day) {
      day[c.verdict] += 1;
      day.total += 1;
    }
  }

  return {
    total: real.length,
    devices: new Set(real.map((c) => c.device_hash).filter(Boolean)).size,
    byVerdict,
    helpfulPct: answered.length ? Math.round((helpfulYes / answered.length) * 100) : null,
    feedbackCount: answered.length,
    days,
  };
}

// Cached for about a minute ("minutes" profile), so busy days cost one DB read a minute.
// "not_configured" until Supabase is set up; "error" when the read fails (cached for the same minute).
export async function getStats(): Promise<Stats | "not_configured" | "error"> {
  "use cache";
  cacheLife("minutes");
  const rows = await fetchStatsRows(STATS_START_ISO);
  if (typeof rows === "string") return rows;
  const excluded = new Set(
    env("stats")
      .STATS_EXCLUDED_DEVICE_IDS.split(",")
      .map((id) => hashDevice(id.trim()))
      .filter((h): h is string => h !== null),
  );
  return computeStats(rows.checks, rows.feedback, excluded, mytDate(new Date().toISOString()));
}
