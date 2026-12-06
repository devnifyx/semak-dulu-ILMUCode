import "server-only";
import { z } from "zod";
import { fetchOfficialSiteRows } from "../db";
import type { Brand } from "./local";

const FRESH_MS = 10 * 60_000; // edits in the table show up within 10 minutes
const FIRST_RETRY_MS = 5_000;
const MAX_RETRY_MS = 60_000;

const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const Row = z.object({
  name: z.string().trim().min(1).max(60),
  keywords: z.array(z.string().trim().toLowerCase().min(2).max(40)).min(1),
  domains: z.array(z.string().trim().toLowerCase().regex(DOMAIN)).min(1),
});

let cache: { brands: Brand[] | null; until: number } | null = null;
let loading: Promise<Brand[] | null> | null = null;
let warnedBadRows = false;
let failures = 0;

export function parseOfficialSites(rows: unknown[]): Brand[] {
  const brands: Brand[] = [];
  for (const row of rows) {
    const parsed = Row.safeParse(row);
    if (parsed.success) brands.push(parsed.data);
    else if (!warnedBadRows) {
      warnedBadRows = true;
      console.warn("[official-sites] skipped a malformed row in official_sites");
    }
  }
  return brands;
}

async function load(): Promise<Brand[] | null> {
  const rows = await fetchOfficialSiteRows();
  if (rows === "not_configured") return null;
  if (rows === "error") {
    failures += 1;
    const brands = cache?.brands ?? null; // keep the last good list rather than dropping the check
    const wait = brands ? MAX_RETRY_MS : Math.min(FIRST_RETRY_MS * 2 ** (failures - 1), MAX_RETRY_MS);
    cache = { brands, until: Date.now() + wait };
    return brands;
  }
  failures = 0;
  const brands = parseOfficialSites(rows);
  cache = { brands, until: Date.now() + FRESH_MS };
  return brands;
}

export async function officialSites(): Promise<Brand[] | null> {
  if (cache && Date.now() < cache.until) return cache.brands;
  loading ??= load().finally(() => {
    loading = null;
  });
  return loading;
}

export function resetOfficialSitesCache() {
  cache = null;
  loading = null;
  warnedBadRows = false;
  failures = 0;
}
