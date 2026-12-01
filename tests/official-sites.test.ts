import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Loading the brand list from the official_sites table (Supabase is mocked).
const mocks = vi.hoisted(() => ({ fetchOfficialSiteRows: vi.fn() }));
vi.mock("@/lib/db", () => ({ fetchOfficialSiteRows: mocks.fetchOfficialSiteRows }));

import { officialSites, parseOfficialSites, resetOfficialSitesCache } from "@/lib/links/official-sites";

const MAYBANK = { name: "Maybank", keywords: ["maybank"], domains: ["maybank2u.com.my"] };

beforeEach(() => {
  resetOfficialSitesCache();
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.useRealTimers());

describe("official sites from the database", () => {
  it("reads the table once and reuses it for 10 minutes", async () => {
    vi.useFakeTimers();
    mocks.fetchOfficialSiteRows.mockResolvedValue([MAYBANK]);
    expect(await officialSites()).toEqual([MAYBANK]);
    await officialSites();
    expect(mocks.fetchOfficialSiteRows).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(10 * 60_000 + 1);
    await officialSites();
    expect(mocks.fetchOfficialSiteRows).toHaveBeenCalledTimes(2);
  });

  it("shares one read between checks that arrive together", async () => {
    mocks.fetchOfficialSiteRows.mockResolvedValue([MAYBANK]);
    await Promise.all([officialSites(), officialSites(), officialSites()]);
    expect(mocks.fetchOfficialSiteRows).toHaveBeenCalledOnce();
  });

  it("returns no list when Supabase isn't set up", async () => {
    mocks.fetchOfficialSiteRows.mockResolvedValue("not_configured");
    expect(await officialSites()).toBeNull();
  });

  it("keeps the last good list when a later read fails, and waits a minute before retrying", async () => {
    vi.useFakeTimers();
    mocks.fetchOfficialSiteRows.mockResolvedValueOnce([MAYBANK]).mockResolvedValue("error");
    await officialSites();
    vi.advanceTimersByTime(10 * 60_000 + 1);
    expect(await officialSites()).toEqual([MAYBANK]);
    await officialSites();
    expect(mocks.fetchOfficialSiteRows).toHaveBeenCalledTimes(2); // no retry within the minute
  });

  it("returns no list when the first read fails", async () => {
    mocks.fetchOfficialSiteRows.mockResolvedValue("error");
    expect(await officialSites()).toBeNull();
  });

  it("retries 5 seconds after a failed first read, not a minute (live eval, 29 Nov)", async () => {
    vi.useFakeTimers();
    mocks.fetchOfficialSiteRows.mockResolvedValueOnce("error").mockResolvedValue([MAYBANK]);
    expect(await officialSites()).toBeNull();
    vi.advanceTimersByTime(4_000);
    expect(await officialSites()).toBeNull(); // still waiting
    vi.advanceTimersByTime(1_001);
    expect(await officialSites()).toEqual([MAYBANK]);
    expect(mocks.fetchOfficialSiteRows).toHaveBeenCalledTimes(2);
  });

  it("backs off when the database stays down: 5, 10, 20 … at most 60 seconds", async () => {
    vi.useFakeTimers();
    mocks.fetchOfficialSiteRows.mockResolvedValue("error");
    const callsAfter = async (ms: number) => {
      vi.advanceTimersByTime(ms);
      await officialSites();
      return mocks.fetchOfficialSiteRows.mock.calls.length;
    };
    await officialSites(); // 1st read fails → wait 5 s
    expect(await callsAfter(5_001)).toBe(2); // → wait 10 s
    expect(await callsAfter(9_000)).toBe(2);
    expect(await callsAfter(1_001)).toBe(3); // → wait 20 s
    expect(await callsAfter(19_000)).toBe(3);
    expect(await callsAfter(1_001)).toBe(4);
  });

  it("skips malformed rows edited by hand and lower-cases the rest", () => {
    const brands = parseOfficialSites([
      { name: "CIMB", keywords: [" CIMB "], domains: ["CIMBClicks.com.my"] },
      { name: "No domains", keywords: ["x1"], domains: [] },
      { name: "Bad domain", keywords: ["bad"], domains: ["https://evil.example/login"] },
      { name: "", keywords: ["empty"], domains: ["empty.example"] },
      "not a row",
    ]);
    expect(brands).toEqual([{ name: "CIMB", keywords: ["cimb"], domains: ["cimbclicks.com.my"] }]);
  });
});
