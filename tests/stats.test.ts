import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchStatsRows, type StatsCheckRow } from "@/lib/db";
import { checkRateLimit, resetMemoryLimits } from "@/lib/ratelimit";
import { computeStats, mytDate } from "@/lib/stats";

const check = (id: string, created_at: string, verdict: StatsCheckRow["verdict"], device_hash: string | null): StatsCheckRow => ({
  id,
  created_at,
  verdict,
  device_hash,
});

const checks = [
  check("a", "2026-12-01T01:00:00Z", "bahaya", "mum"),
  check("b", "2026-12-01T03:00:00Z", "tiada_tanda", "mum"),
  check("c", "2026-12-02T15:30:00Z", "berhati_hati", "dad"), // 23:30 MYT on 2 Dec
  check("d", "2026-12-02T16:30:00Z", "bahaya", "dad"), // 00:30 MYT on 3 Dec
  check("e", "2026-12-02T05:00:00Z", "bahaya", "developer"), // excluded device
  check("f", "2026-11-30T10:00:00Z", "bahaya", "mum"), // before 1 Dec MYT: testing, not counted
  check("g", "2026-12-03T02:00:00Z", "bahaya", null), // private browsing: no device ID, still real
];

describe("computeStats", () => {
  const stats = computeStats(
    checks,
    [
      { check_id: "a", helpful: true },
      { check_id: "c", helpful: false },
      { check_id: "d", helpful: true },
      { check_id: "e", helpful: true }, // developer's feedback is excluded too
      { check_id: "b", helpful: null }, // answered only "was it a scam?"
    ],
    new Set(["developer"]),
    "2026-12-03",
  );

  it("counts only real checks from 1 Dec, excluding developer devices", () => {
    expect(stats.total).toBe(5);
    expect(stats.byVerdict).toEqual({ bahaya: 3, berhati_hati: 1, tiada_tanda: 1 });
    expect(stats.devices).toBe(2); // mum + dad; null device hashes aren't counted as devices
  });

  it("computes the helpful rate from real users' answers only", () => {
    expect(stats.feedbackCount).toBe(3);
    expect(stats.helpfulPct).toBe(67);
  });

  it("buckets by Malaysia-time day and always shows the whole build week", () => {
    expect(stats.days.map((d) => d.date)).toEqual([
      "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07",
    ]);
    expect(stats.days[0]).toMatchObject({ bahaya: 1, tiada_tanda: 1, total: 2 });
    expect(stats.days[1]).toMatchObject({ berhati_hati: 1, total: 1 });
    expect(stats.days[2]).toMatchObject({ bahaya: 2, total: 2 });
    expect(stats.days[6].total).toBe(0);
  });

  it("extends past 7 Dec during judging, up to 21 days", () => {
    expect(computeStats([], [], new Set(), "2026-12-10").days.at(-1)?.date).toBe("2026-12-10");
    expect(computeStats([], [], new Set(), "2027-01-31").days).toHaveLength(21);
  });

  it("reports no helpful rate when nobody has answered", () => {
    expect(computeStats(checks, [], new Set(), "2026-12-03").helpfulPct).toBeNull();
  });

  it("converts to Malaysia time", () => {
    expect(mytDate("2026-11-30T16:00:00Z")).toBe("2026-12-01");
    expect(mytDate("2026-11-30T15:59:59Z")).toBe("2026-11-30");
  });
});

describe("feedback rate limit", () => {
  beforeEach(() => resetMemoryLimits());

  it("allows 20 feedback requests a minute, separate from the check limit", async () => {
    for (let i = 0; i < 20; i += 1) expect(await checkRateLimit("198.51.100.5", "feedback")).toBeNull();
    expect(await checkRateLimit("198.51.100.5", "feedback")).toBeGreaterThan(0);
    expect(await checkRateLimit("198.51.100.5", "check")).toBeNull();
  });
});

describe("fetchStatsRows (audit #7)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("tells 'not set up yet' apart from 'Supabase is failing'", async () => {
    vi.stubEnv("SUPABASE_URL", "");
    expect(await fetchStatsRows("2026-12-01")).toBe("not_configured");

    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("down", { status: 503 })));
    expect(await fetchStatsRows("2026-12-01")).toBe("error");

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));
    expect(await fetchStatsRows("2026-12-01")).toBe("error");

    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => Response.json([])));
    expect(await fetchStatsRows("2026-12-01")).toEqual({ checks: [], feedback: [] });
  });
});
