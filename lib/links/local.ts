// Link signals that need no network (ARCHITECTURE.md §5, link signals). The brand list comes from
// the official_sites table (lib/links/official-sites.ts) and is passed in, so this stays pure.

export type Brand = { name: string; keywords: string[]; domains: string[] };

// shortcut: a small second-level list instead of the full Public Suffix List; upgrade if
// lookalike checks misfire on other countries' domains.
const SECOND_LEVEL = new Set(["com.my", "net.my", "org.my", "gov.my", "edu.my", "name.my", "co.uk", "com.sg", "com.au"]);

export const RISKY_TLDS = new Set([
  "xyz", "top", "icu", "click", "cyou", "buzz", "rest", "vip", "lol", "monster", "quest", "sbs", "cfd",
  "bond", "tk", "ml", "ga", "cf", "gq", "work", "support", "online", "site",
]);

export function registrableDomain(hostname: string): string {
  const labels = hostname.toLowerCase().replace(/\.$/, "").split(".");
  const lastTwo = labels.slice(-2).join(".");
  return SECOND_LEVEL.has(lastTwo) && labels.length >= 3 ? labels.slice(-3).join(".") : lastTwo;
}

// Long keywords match anywhere ("maybank2u-sahkan"); short ones (≤ 5 letters, e.g. "bsn", "polis")
// must be a whole token, so "positive.com" or "metropolis.com" don't count as Pos or PDRM.
function mentions(text: string, keyword: string): boolean {
  if (keyword.length > 5) return text.includes(keyword);
  return text.split(/[^a-z]+/).includes(keyword);
}

// Scammers swap letters for look-alike numbers or letter pairs: "rnaybank", "m4ybank", "cimbc1icks".
// Undo the common swaps so the brand keywords still match. "1" can stand for l or i, so try both.
// Short keywords still need a whole word, so joining words can't create them.
function spellings(text: string): string[] {
  const swapped = text
    .replace(/0/g, "o")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/7/g, "t")
    .replace(/rn/g, "m")
    .replace(/vv/g, "w");
  const variants = [text, swapped.replace(/1/g, "l"), swapped.replace(/1/g, "i")];
  // "pos-laju", "may-bank": hyphens dropped too (long keywords match anywhere in the result).
  return [...new Set([...variants, ...variants.map((v) => v.replace(/-/g, ""))])];
}

// A brand's own domain (or a subdomain of it), or any *.gov.my site.
export function isOfficialHost(hostname: string, brands: readonly Brand[]): boolean {
  const host = hostname.toLowerCase().replace(/^www\./, "");
  if (registrableDomain(host).endsWith(".gov.my")) return true;
  return brands.some((brand) => brand.domains.some((d) => host === d || host.endsWith(`.${d}`)));
}

// Checks the whole host, so a brand hidden in a subdomain ("maybank2u.com.my.evil.xyz") is caught.
export function lookalikeBrand(hostname: string, brands: readonly Brand[]): Brand | null {
  const host = hostname.toLowerCase().replace(/^www\./, "");
  if (isOfficialHost(host, brands)) return null;
  const variants = spellings(host.replace(/\.[^.]+$/, ""));
  for (const brand of brands) {
    if (brand.keywords.some((k) => variants.some((v) => mentions(v, k)))) return brand;
  }
  return null;
}

// The message names a bank/agency but a link in it isn't on that brand's official domains
// (4 Dec). Unlike `brand_lookalike` (which only looks at the link's own address), this catches
// "Maybank: sahkan di hadiah-anda.site" — no brand word in the link itself, yet the text and the
// link disagree. Needs the whole message (rules already ran on it) and every link, so it is
// applied to the link list, not per-link. Official hosts never match.
export function brandMismatches(text: string, urls: URL[], brands: readonly Brand[]): Brand[] {
  const hostnames = [...new Set(urls.map((u) => u.hostname.toLowerCase()))];
  const flagged: Brand[] = [];
  for (const brand of brands) {
    if (!brand.keywords.some((k) => mentions(text.toLowerCase(), k))) continue;
    const allOfficial = hostnames.every((h) =>
      brand.domains.some((d) => h.replace(/^www\./, "") === d || h.replace(/^www\./, "").endsWith(`.${d}`)),
    );
    if (!allOfficial) flagged.push(brand);
  }
  return flagged;
}

// Free website builders and hosting: anyone can make a page there in minutes, and banks or
// agencies never use them. Only pages on them count (a subdomain, or a path on sites.google.com).
const FREE_HOSTS = [
  "weebly.com", "weeblysite.com", "wixsite.com", "wix.com", "blogspot.com", "webflow.io", "square.site",
  "mystrikingly.com", "carrd.co", "yolasite.com", "godaddysites.com", "my.canva.site", "framer.website",
  "web.app", "firebaseapp.com", "pages.dev", "workers.dev", "netlify.app", "vercel.app", "github.io",
  "glitch.me", "onrender.com", "herokuapp.com", "surge.sh", "000webhostapp.com", "repl.co", "replit.app",
  "ngrok.io", "ngrok.app", "ngrok-free.app", "trycloudflare.com", "firebasestorage.googleapis.com",
];

function onFreeHost(host: string): boolean {
  if (host === "sites.google.com") return true;
  return FREE_HOSTS.some((h) => host.endsWith(`.${h}`));
}

// Words that ask you to log in, verify or claim something. Matched as whole words in the address
// (host and path), and only on sites that aren't official.
const LOGIN_WORDS = new Set([
  "login", "log-in", "signin", "sign-in", "logon", "auth", "verify", "verification", "validate", "secure",
  "update", "confirm", "account", "unlock", "suspend", "suspended", "password", "reset", "otp", "tac",
  "ekyc", "kyc", "wallet", "banking", "claim", "redeem", "refund",
  "sahkan", "pengesahan", "kemaskini", "kemas-kini", "akaun", "tebus", "tuntut", "katalaluan", "kata-laluan",
  "aktifkan", "sekat", "disekat",
]);

function asksToLogIn(url: URL, host: string): boolean {
  const words = `${host} ${decodeSafely(url.pathname)} ${decodeSafely(url.search)}`
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .flatMap((w) => [w, ...w.split("-")]);
  return words.some((w) => LOGIN_WORDS.has(w));
}

// A long or hyphen-heavy address built to look official: "secure-login-maybank-update.verify.com".
function looksBusy(host: string): boolean {
  const site = registrableDomain(host);
  const subdomainLevels = host === site ? 0 : host.slice(0, -site.length - 1).split(".").length;
  const hyphens = (host.match(/-/g) ?? []).length;
  return hyphens >= 3 || subdomainLevels >= 3 || host.length > 40;
}

// An unusual port, encoded letters (%61 for "a") that hide words, or another web address tucked
// inside this one (a redirect).
function hidesSomething(url: URL): boolean {
  if (url.port) return true; // URL drops the default 80/443, so any port left is unusual
  const rest = url.pathname + url.search;
  if (/%(?:4[1-9a-f]|5[0-9a]|6[1-9a-f]|7[0-9a])/i.test(rest)) return true;
  return /[?&=/](?:https?(?::|%3a)(?:\/\/|%2f%2f)|www\.)/i.test(rest);
}

function decodeSafely(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function localSignals(url: URL, brands: readonly Brand[]): string[] {
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const flags: string[] = [];
  // "https://maybank2u.com.my@evil.example": everything before @ is ignored, the link goes to evil.example.
  if (url.username || url.password) flags.push("userinfo_trick");
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) flags.push("ip_or_punycode");
  else if (host.split(".").some((label) => label.startsWith("xn--"))) flags.push("ip_or_punycode");
  if (lookalikeBrand(host, brands)) flags.push("brand_lookalike");
  if (RISKY_TLDS.has(host.split(".").pop() ?? "")) flags.push("risky_tld");
  if (/\.apk(\?|#|$)/i.test(url.pathname + url.search)) flags.push("apk_link");
  const freeHost = onFreeHost(host);
  if (freeHost) flags.push("free_host");
  if (!isOfficialHost(host, brands)) {
    if (asksToLogIn(url, host)) flags.push("login_words");
    // On a free host the long part is just the site name someone picked ("pibg-smk-seri-indah…"),
    // so it isn't counted twice.
    if (!freeHost && looksBusy(host)) flags.push("busy_address");
    if (hidesSomething(url)) flags.push("hidden_tricks");
  }
  return flags;
}
