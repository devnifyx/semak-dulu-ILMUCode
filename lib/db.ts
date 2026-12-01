import "server-only";
import { createHash } from "node:crypto";
import { env } from "./env";
import type { Lang, Source, Verdict } from "./types";

// Supabase via its REST API (PostgREST) with the service role key; RLS is on with no public
// policies (docs/DATABASE.md). No message content is ever written (SECURITY.md §3.1).

export type CheckRow = {
  id: string;
  device_hash: string | null;
  source: Source;
  lang: Lang;
  verdict: Verdict;
  score: number;
  rule_ids: string[];
  domains: string[];
  ai_used: boolean;
  latency_ms: number;
};

export type FeedbackInput = { check_id: string; helpful?: boolean; actually_scam?: boolean };

let warnedMissingConfig = false;

// Returns null when Supabase isn't configured (logged once), otherwise the fetch Response.
async function supabase(
  path: string,
  init: RequestInit & { headers?: Record<string, string> },
  timeoutMs = 3_000,
): Promise<Response | null> {
  let config: ReturnType<typeof env<"supabase">>;
  try {
    config = env("supabase");
  } catch {
    if (!warnedMissingConfig) console.warn("[db] Supabase not configured; nothing is stored and the lookalike check is off");
    warnedMissingConfig = true;
    return null;
  }
  return fetch(`${config.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: config.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${config.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
}

// Logging must never break a check: failures are logged and ignored.
export async function logCheck(row: CheckRow): Promise<void> {
  try {
    const res = await supabase("checks", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(row),
    });
    if (res && !res.ok) console.warn(`[db] insert failed: HTTP ${res.status}`);
  } catch (err) {
    console.warn(`[db] insert failed: ${err instanceof Error ? err.name : "unknown error"}`);
  }
}

// One feedback row per check (unique check_id): an upsert, so the latest answer wins.
export async function saveFeedback(input: FeedbackInput): Promise<"saved" | "not_found" | "skipped" | "error"> {
  try {
    const res = await supabase("feedback?on_conflict=check_id", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(input),
    });
    if (!res) return "skipped";
    if (res.ok) return "saved";
    // 23503 = foreign key violation: no check with that ID.
    const body = (await res.json().catch(() => null)) as { code?: string } | null;
    if (body?.code === "23503") return "not_found";
    console.warn(`[db] feedback failed: HTTP ${res.status}`);
    return "error";
  } catch (err) {
    console.warn(`[db] feedback failed: ${err instanceof Error ? err.name : "unknown error"}`);
    return "error";
  }
}

export type StatsCheckRow = { id: string; created_at: string; verdict: Verdict; device_hash: string | null };
export type StatsFeedbackRow = { check_id: string; helpful: boolean | null };

// shortcut: one page of up to 1,000 rows each (Supabase's default cap); family-scale usage stays
// far below it. Upgrade to SQL aggregates or paging if checks pass ~1,000.
export async function fetchStatsRows(
  sinceIso: string,
): Promise<{ checks: StatsCheckRow[]; feedback: StatsFeedbackRow[] } | "not_configured" | "error"> {
  try {
    const [checks, feedback] = await Promise.all([
      supabase(`checks?select=id,created_at,verdict,device_hash&created_at=gte.${encodeURIComponent(sinceIso)}&limit=1000`, { method: "GET" }),
      supabase("feedback?select=check_id,helpful&limit=1000", { method: "GET" }),
    ]);
    if (!checks || !feedback) return "not_configured";
    if (!checks.ok || !feedback.ok) return "error";
    return { checks: (await checks.json()) as StatsCheckRow[], feedback: (await feedback.json()) as StatsFeedbackRow[] };
  } catch {
    return "error";
  }
}

// The official_sites table (migration 0002): raw rows, validated by lib/links/official-sites.ts.
export async function fetchOfficialSiteRows(): Promise<unknown[] | "not_configured" | "error"> {
  try {
    // Longer than the 3 s for logging: it runs once per 10 minutes, and a slow first connection
    // (a new server, a sleepy free-tier database) shouldn't switch the lookalike check off.
    const res = await supabase("official_sites?select=name,keywords,domains&limit=1000", { method: "GET" }, 8_000);
    if (!res) return "not_configured";
    if (!res.ok) {
      console.warn(`[db] official_sites read failed: HTTP ${res.status}`);
      return "error";
    }
    const rows: unknown = await res.json();
    return Array.isArray(rows) ? rows : "error";
  } catch (err) {
    console.warn(`[db] official_sites read failed: ${err instanceof Error ? err.name : "unknown error"}`);
    return "error";
  }
}

// sha256(deviceId + salt): counts unique devices without storing the raw ID (SECURITY.md §2.1).
export function hashDevice(deviceId: string | undefined): string | null {
  if (!deviceId) return null;
  try {
    const { DEVICE_HASH_SALT } = env("deviceHash");
    return createHash("sha256").update(deviceId + DEVICE_HASH_SALT).digest("hex");
  } catch {
    return null;
  }
}
