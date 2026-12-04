import "server-only";
import { createHash } from "node:crypto";
import net from "node:net";
import { env } from "../env";
import { cacheGet, cacheSet } from "../redis";

// Reputation lookups (SECURITY.md §3.3). Each returns null on missing key, timeout or error:
// a failed lookup never fails the check (NFR-04).
const TIMEOUT_MS = 3_000;

// Google Safe Browsing v4 Lookup API: returns the subset of URLs it lists as threats.
export async function safeBrowsingMatches(urls: string[]): Promise<Set<string> | null> {
  if (urls.length === 0) return new Set();
  let key: string;
  try {
    key = env("safeBrowsing").GOOGLE_SAFE_BROWSING_KEY;
  } catch {
    return null;
  }
  try {
    const res = await fetch(`https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client: { clientId: "semakdulu", clientVersion: "0.1.0" },
        threatInfo: {
          threatTypes: ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE", "POTENTIALLY_HARMFUL_APPLICATION"],
          platformTypes: ["ANY_PLATFORM"],
          threatEntryTypes: ["URL"],
          threatEntries: urls.map((url) => ({ url })),
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { matches?: { threat?: { url?: string } }[] };
    return new Set((body.matches ?? []).map((m) => m.threat?.url).filter((u): u is string => Boolean(u)));
  } catch {
    return null;
  }
}

// VirusTotal v3 URL report LOOKUP only (GET /urls/{id}); we never submit URLs for scanning, because
// submissions are shared with the VirusTotal community. Cached by URL hash (free tier: 4/min):
// a flag for 6 h, but "nothing found" for only 15 min, so a scammer who checks a brand-new link
// first can't keep it looking clean for hours after VirusTotal lists it (security audit, 3 Dec).
const VT_FLAGGED_SECONDS = 6 * 60 * 60;
const CLEAN_CACHE_SECONDS = 15 * 60;

export async function virusTotalMalicious(url: string): Promise<number | null> {
  let key: string;
  try {
    key = env("virusTotal").VIRUSTOTAL_API_KEY;
  } catch {
    return null;
  }
  const cacheKey = `vt:${createHash("sha256").update(url).digest("hex")}`;
  const cached = await cacheGet(cacheKey);
  if (cached !== null) return Number(cached);

  try {
    const id = Buffer.from(url).toString("base64url");
    const res = await fetch(`https://www.virustotal.com/api/v3/urls/${id}`, {
      headers: { "x-apikey": key },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    let malicious: number;
    if (res.status === 404) malicious = 0; // no existing report
    else if (res.ok) {
      const body = (await res.json()) as { data?: { attributes?: { last_analysis_stats?: { malicious?: number } } } };
      malicious = body.data?.attributes?.last_analysis_stats?.malicious ?? 0;
    } else return null; // 429 (free-tier limit) or other error: skip
    await cacheSet(cacheKey, String(malicious), malicious > 0 ? VT_FLAGGED_SECONDS : CLEAN_CACHE_SECONDS);
    return malicious;
  } catch {
    return null;
  }
}

// RDAP domain age via the IANA bootstrap. `.my` isn't in the bootstrap, so it returns null there.
let bootstrap: { services: [string[], string[]][]; fetchedAt: number } | null = null;

async function rdapBaseFor(tld: string): Promise<string | null> {
  if (!bootstrap || Date.now() - bootstrap.fetchedAt > 24 * 60 * 60 * 1000) {
    const res = await fetch("https://data.iana.org/rdap/dns.json", { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    const body = (await res.json()) as { services: [string[], string[]][] };
    bootstrap = { services: body.services, fetchedAt: Date.now() };
  }
  const service = bootstrap.services.find(([tlds]) => tlds.includes(tld));
  return service?.[1][0] ?? null;
}

export async function domainAgeDays(domain: string): Promise<number | null> {
  try {
    const base = await rdapBaseFor(domain.split(".").pop() ?? "");
    if (base) {
      const res = await fetch(`${base.replace(/\/$/, "")}/domain/${encodeURIComponent(domain)}`, {
        headers: { Accept: "application/rdap+json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) {
        const body = (await res.json()) as { events?: { eventAction?: string; eventDate?: string }[] };
        const registered = body.events?.find((e) => e.eventAction === "registration")?.eventDate;
        if (registered) return Math.floor((Date.now() - new Date(registered).getTime()) / 86_400_000);
      }
    }
    // `.my` has no RDAP in the IANA bootstrap; MYNIC's RDAP/whois web form needs a captcha, but its
    // classic whois server (whois.mynic.my, port 43) answers plain text (checked 4 Dec). Only the
    // creation date is read, so no registrant details are ever touched.
    const tld = domain.split(".").pop() ?? "";
    if (["my", "com.my", "net.my", "org.my", "gov.my", "edu.my", "name.my"].includes(tld)) {
      const created = await whoisCreatedDate(domain, "whois.mynic.my");
      if (created) return Math.floor((Date.now() - created.getTime()) / 86_400_000);
    }
    return null;
  } catch {
    return null;
  }
}

// One whois-protocol query: "domain\r\n" to port 43, read until the server closes. Returns the
// Creation Date only, or null on any failure — a failed lookup never fails the check.
function whoisCreatedDate(domain: string, server: string): Promise<Date | null> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: server, port: 43 });
    let text = "";
    const done = (value: Date | null) => {
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(TIMEOUT_MS);
    socket.on("connect", () => socket.write(`${domain}\r\n`));
    socket.on("data", (chunk) => {
      text += String(chunk);
      if (text.length > 32_000) done(null); // never the response we're after
    });
    socket.on("timeout", () => done(null));
    socket.on("error", () => done(null));
    socket.on("close", () => {
      const date = /Creation Date:\s*(\S+)/i.exec(text)?.[1];
      const parsed = date ? new Date(date) : null;
      done(parsed && !Number.isNaN(parsed.getTime()) ? parsed : null);
    });
  });
}
