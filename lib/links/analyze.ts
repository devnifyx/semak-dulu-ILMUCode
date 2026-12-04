import "server-only";
import { knownBadLinks, rememberBadLinks } from "./known-bad";
import { type Brand, brandMismatches, localSignals, lookalikeBrand, registrableDomain } from "./local";
import { officialSites } from "./official-sites";
import { domainAgeDays, safeBrowsingMatches, virusTotalMalicious } from "./reputation";
import { isShortener, toUrl, unshorten } from "./unshorten";
import { urlhausMatches } from "./urlhaus";

// official: the real website of the brand a lookalike link copies, from the official_sites table
// (never from the message), so the result screen can say where the real site is.
export type LinkAnalysis = { url: string; finalUrl?: string; flags: string[]; official?: { name: string; site: string } };

const MAX_LINKS = 5;
const MAX_VT_LOOKUPS = 3; // VirusTotal free tier allows 4 requests a minute
const YOUNG_DOMAIN_DAYS = 30;

export type LinkDeps = {
  unshorten: (raw: string) => Promise<string | undefined>;
  safeBrowsing: (urls: string[]) => Promise<Set<string> | null>;
  urlhaus: (urls: string[]) => Promise<Set<string> | null>;
  virusTotal: (url: string) => Promise<number | null>;
  domainAge: (domain: string) => Promise<number | null>;
  officialSites: () => Promise<Brand[] | null>;
  knownBad: (urls: string[]) => Promise<Map<string, string[]>>;
  rememberBad: (flagsByUrl: Map<string, string[]>) => Promise<void>;
};

const realDeps: LinkDeps = {
  unshorten: (raw) => unshorten(raw),
  safeBrowsing: safeBrowsingMatches,
  urlhaus: urlhausMatches,
  virusTotal: virusTotalMalicious,
  domainAge: domainAgeDays,
  officialSites,
  knownBad: knownBadLinks,
  rememberBad: rememberBadLinks,
};

export async function analyzeLinks(
  rawUrls: string[],
  deps: LinkDeps = realDeps,
  // The message text, for the claimed-brand check (brand_mismatch). QR-sourced text is a message
  // too; without it the check is skipped and every other signal still runs.
  messageText = "",
): Promise<LinkAnalysis[]> {
  const links = rawUrls
    .slice(0, MAX_LINKS)
    .map((raw) => ({ raw, url: toUrl(raw) }))
    .filter((l): l is { raw: string; url: URL } => l.url !== null);

  // 1. Follow shorteners (only shortener hosts are ever contacted), and get the brand list.
  // No list (Supabase not set up or down) only skips the lookalike check.
  const [finals, brandList] = await Promise.all([
    Promise.all(links.map((l) => (isShortener(l.url) ? deps.unshorten(l.raw) : undefined))),
    links.length ? deps.officialSites() : null,
  ]);
  const brands = brandList ?? [];
  const targets = links.map((l, i) => {
    const final = finals[i] ? toUrl(finals[i]) : null;
    return { ...l, final, effective: final ?? l.url };
  });

  // 2. Reputation lookups in parallel; any failure just means "no signal". Links an outside
  // service flagged in the last 7 days (lib/links/known-bad.ts) aren't looked up again.
  const checkUrls = [...new Set(targets.flatMap((t) => [t.url.toString(), ...(t.final ? [t.final.toString()] : [])]))];
  const known = checkUrls.length ? await deps.knownBad(checkUrls) : new Map<string, string[]>();
  const fresh = checkUrls.filter((u) => !known.has(u));
  const domains = [...new Set(targets.map((t) => registrableDomain(t.effective.hostname)))];
  const [sb, uh, vt, ages] = await Promise.all([
    deps.safeBrowsing(fresh),
    deps.urlhaus(fresh),
    Promise.all(fresh.slice(0, MAX_VT_LOOKUPS).map(async (u) => [u, await deps.virusTotal(u)] as const)),
    Promise.all(domains.map(async (d) => [d, await deps.domainAge(d)] as const)),
  ]);
  const vtByUrl = new Map(vt);
  const ageByDomain = new Map(ages);

  // Outside flags per URL: remembered ones, plus this check's lookups (then remembered in turn).
  const outside = new Map<string, string[]>(known);
  for (const u of fresh) {
    const flags: string[] = [];
    if (sb?.has(u)) flags.push("safe_browsing");
    if (uh?.has(u)) flags.push("urlhaus_listed");
    const vtCount = vtByUrl.get(u) ?? 0;
    if (vtCount >= 2) flags.push("vt_malicious");
    else if (vtCount === 1) flags.push("vt_flagged");
    outside.set(u, flags);
  }
  await deps.rememberBad(new Map(fresh.map((u) => [u, outside.get(u) ?? []])));

  // 3. Flags per link (original and destination).
  const mismatchBrands = brandMismatches(messageText, targets.map((t) => t.effective), brands);
  return targets.map((t) => {
    const flags = new Set<string>([...localSignals(t.url, brands), ...(t.final ? localSignals(t.final, brands) : [])]);
    if (isShortener(t.url)) flags.add("shortener");
    const urls = [t.url.toString(), ...(t.final ? [t.final.toString()] : [])];
    for (const u of urls) for (const f of outside.get(u) ?? []) flags.add(f);
    if (flags.has("vt_malicious")) flags.delete("vt_flagged"); // the stronger VirusTotal signal wins
    const age = ageByDomain.get(registrableDomain(t.effective.hostname));
    if (age !== null && age !== undefined && age < YOUNG_DOMAIN_DAYS) flags.add("young_domain");
    const brand =
      lookalikeBrand(t.url.hostname, brands) ?? (t.final ? lookalikeBrand(t.final.hostname, brands) : null) ?? mismatchBrands[0];
    if (mismatchBrands.length) flags.add("brand_mismatch");
    return {
      url: t.raw,
      ...(t.final ? { finalUrl: t.final.toString() } : {}),
      flags: [...flags],
      ...(brand ? { official: { name: brand.name, site: brand.domains[0] } } : {}),
    };
  });
}
