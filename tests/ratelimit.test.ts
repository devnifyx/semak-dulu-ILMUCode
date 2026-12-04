import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHECK_LIMITS, consumeIlmuBudget, checkRateLimit, hashIp, ILMU_DAILY_BUDGET, resetMemoryLimits } from "@/lib/ratelimit";
import { redisPipeline } from "@/lib/redis";

// Mocked Redis (AGENTS.md §7): null = Upstash not set up, so the module falls back to memory.
vi.mock("@/lib/redis", () => ({ redisPipeline: vi.fn().mockResolvedValue(null) }));

const mockedPipeline = vi.mocked(redisPipeline);

describe("ratelimit", () => {
  beforeEach(() => {
    mockedPipeline.mockResolvedValue(null);
    resetMemoryLimits();
  });

  it("hashes an IP deterministically without keeping the raw value", () => {
    expect(hashIp("1.2.3.4")).toBe(hashIp("1.2.3.4"));
    expect(hashIp("1.2.3.4")).not.toBe(hashIp("1.2.3.5"));
    expect(hashIp("1.2.3.4")).toMatch(/^[0-9a-f]{32}$/);
    expect(hashIp("1.2.3.4")).not.toContain("1.2.3.4");
  });

  it("allows up to the check limit, then reports the wait", async () => {
    for (let i = 0; i < CHECK_LIMITS[0].limit; i += 1) {
      expect(await checkRateLimit("1.2.3.4")).toBeNull();
    }
    const retry = await checkRateLimit("1.2.3.4");
    expect(retry).toBeGreaterThan(0);
    expect(retry).toBeLessThanOrEqual(60);
  });

  it("counts each scope separately", async () => {
    for (let i = 0; i < CHECK_LIMITS[0].limit; i += 1) await checkRateLimit("1.2.3.4");
    expect(await checkRateLimit("1.2.3.4")).not.toBeNull(); // check window is full
    expect(await checkRateLimit("1.2.3.4", "feedback")).toBeNull(); // feedback is its own window
    expect(await checkRateLimit("5.6.7.8")).toBeNull(); // a different IP too
  });

  it("spends the ILMU budget until the daily cap, then refuses", async () => {
    for (let i = 0; i < ILMU_DAILY_BUDGET.text; i += 1) {
      expect(await consumeIlmuBudget("text")).toBe(true);
    }
    expect(await consumeIlmuBudget("text")).toBe(false);
    expect(await consumeIlmuBudget("vision")).toBe(true); // other kinds have their own budget
  });

  it("fails open when Upstash isn't configured or fails", async () => {
    // redisPipeline swallows config errors, HTTP errors and timeouts and returns null;
    // the module must fall back to per-instance memory and still allow the request.
    mockedPipeline.mockResolvedValue(null);
    expect(await checkRateLimit("1.2.3.4")).toBeNull();
    expect(await consumeIlmuBudget("text")).toBe(true);
  });
});

describe("ratelimit with Upstash", () => {
  afterEach(() => {
    mockedPipeline.mockReset();
  });

  it("uses the count Redis returns, so limits hold across instances", async () => {
    // INCR, EXPIRE NX, TTL — the count comes back from Redis, not from local memory.
    mockedPipeline.mockResolvedValue([String(CHECK_LIMITS[0].limit + 1), 1, 60]);
    expect(await checkRateLimit("1.2.3.4")).toBe(60);
  });
});
