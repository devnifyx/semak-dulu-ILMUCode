import "server-only";
import { cacheGet, cacheSet } from "../redis";
import { readPagePhoto, type PagePhoto } from "../llm/pagePhoto";
import type { CheckResponse, CompareResult } from "../types";
import { type Brand, isOfficialHost } from "./local";
import { officialSites } from "./official-sites";
import { type Screenshot, takeScreenshot } from "./screenshot";
import { isAllowedTarget } from "./ssrf-guard";
import { toUrl } from "./unshorten";

// "Bandingkan laman" (POST /api/compare, docs/API.md): a picture of the page a suspicious link
// opens next to the brand's real website, with both addresses. The verdict never changes here
// (AGENTS.md rule 4).

// The link to compare: the first with a warning sign of its own (a shortener alone doesn't count),
// never for "tiada tanda". One link per check keeps the Firecrawl credit predictable. site: the
// matched official domain, or "".
export function pickCompareLink(response: Pick<CheckResponse, "verdict" | "links">): { url: string; site: string } | null {
  if (response.verdict === "tiada_tanda") return null;
  for (const link of response.links) {
    if (!link.flags.some((flag) => flag !== "shortener")) continue;
    const url = withoutTracking(link.finalUrl ?? toUrl(link.url)?.toString() ?? "");
    if (url) return { url, site: link.official?.site ?? "" };
  }
  return null;
}

// Drops ?query and #fragment: scam links carry a per-victim ID, and opening one could tell the
// scammer this number is live. Private and local addresses are refused. Never stored or logged.
export function withoutTracking(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!isAllowedTarget(url)) return null;
  url.search = "";
  url.hash = "";
  return url.toString();
}

export type CompareDeps = {
  screenshot: (url: string) => Promise<Screenshot>;
  officialShot: (site: string) => Promise<string | null>;
  brands: () => Promise<Brand[] | null>;
  visionAllowed: () => Promise<boolean>;
  readPage: (dataUrl: string, brandNames: string[]) => Promise<PagePhoto | null>;
};

export async function compareLink(url: string, site: string, deps: CompareDeps): Promise<CompareResult> {
  const host = new URL(url).hostname.replace(/^www\./, "");
  // Started at once, beside the slow page screenshot.
  const officialFromCheck = site ? deps.officialShot(site) : null;
  const [shot, brandList] = await Promise.all([deps.screenshot(url), deps.brands()]);
  const brands = brandList ?? [];

  if (!shot.ok) {
    return { page: { host, image: null, gone: shot.reason === "gone", official: false }, official: null, ilmuBrand: null, asksDetails: false, aiUsed: false };
  }
  // A link that ends up on a real brand site (a shortener to maybank2u.com.my) isn't compared.
  const finalHost = toUrl(shot.finalUrl)?.hostname ?? host;
  if (isOfficialHost(finalHost, brands)) {
    return { page: { host, image: shot.dataUrl, gone: false, official: true }, official: null, ilmuBrand: null, asksDetails: false, aiUsed: false };
  }

  const names = brands.map((b) => b.name);
  const photo = names.length && (await deps.visionAllowed()) ? await deps.readPage(shot.dataUrl, names) : null;
  const ilmuBrand = photo?.brand ?? null;

  // The check's own match wins; otherwise the brand ilmu-vision recognised on the page.
  const brand = site
    ? (brands.find((b) => b.domains.includes(site)) ?? { name: site, keywords: [], domains: [site] })
    : (brands.find((b) => b.name === ilmuBrand) ?? null);
  const officialSite = brand?.domains[0] ?? null;
  const officialImage = officialFromCheck ?? (officialSite ? deps.officialShot(officialSite) : null);

  return {
    page: { host, image: shot.dataUrl, gone: false, official: false },
    official: brand && officialSite ? { name: brand.name, site: site || officialSite, image: await officialImage } : null,
    ilmuBrand,
    asksDetails: photo?.asksDetails ?? false,
    aiUsed: photo !== null,
  };
}

// Official home pages change rarely: one picture a day each, shared by every check.
const OFFICIAL_TTL_SECONDS = 86_400;

export async function cachedOfficialShot(
  site: string,
  allowed: () => Promise<boolean>,
  shoot: (url: string) => Promise<Screenshot> = takeScreenshot,
): Promise<string | null> {
  const key = `shot:site:v2:${site}`; // v2 (4 Dec): v1 could hold a robot-check picture
  const cached = await cacheGet(key);
  if (cached) return cached;
  if (!(await allowed())) return null;
  const shot = await shoot(`https://${site}/`);
  if (!shot.ok) return null;
  await cacheSet(key, shot.dataUrl, OFFICIAL_TTL_SECONDS);
  return shot.dataUrl;
}

export const realCompareDeps = (visionAllowed: () => Promise<boolean>, screenshotAllowed: () => Promise<boolean>): CompareDeps => ({
  screenshot: (url) => takeScreenshot(url),
  officialShot: (site) => cachedOfficialShot(site, screenshotAllowed),
  brands: officialSites,
  visionAllowed,
  readPage: readPagePhoto,
});
