// Finds the pieces of a message that rules, link checks and redaction need.
// Runs on the original text, in memory, on the server (docs/SECURITY.md §3.2).

export type Extracted = {
  urls: string[];
  phones: string[];
  ics: string[];
  accounts: string[]; // digits only
};

type Span = { start: number; end: number };

const TRAILING_PUNCTUATION = /[.,;:!?'"”’)\]}>]+$/;

const URL_WITH_SCHEME = /\b(?:https?:\/\/|www\.)[^\s<>"“”]+/gi;
const BARE_DOMAIN =
  /(?<![@\w.-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|my|net|org|info|xyz|top|icu|click|site|online|link|live|shop|vip|cc|co|io|app|me|ly|buzz|cyou|lol|asia)(?:\/[^\s<>"“”]*)?(?![\w-])/gi;

const PHONE = /(?<![\d+])(?:\+?60[\s-]?|0)(?:1\d[\s-]?\d{3,4}[\s-]?\d{4}|[3-9][\s-]?\d{3,4}[\s-]?\d{4})(?!\d)/g;

const IC = /(?<![\d-])\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[- ]?\d{2}[- ]?\d{4}(?![\d-])/g;

const DIGIT_RUN = /(?<![\d-])\d(?:[ -]?\d){9,15}(?![\d-])/g;
const BANK_WORDS =
  /akaun|account|acc\b|a\/c|no\.? ?akaun|bank|maybank|cimb|public ?bank|rhb|hong leong|ambank|bank islam|bsn|rakyat|affin|alliance|ocbc|uob|hsbc|tng|touch ?'?n ?go/i;

function collect(text: string, pattern: RegExp): { value: string; span: Span }[] {
  return [...text.matchAll(pattern)].map((m) => ({
    value: m[0],
    span: { start: m.index ?? 0, end: (m.index ?? 0) + m[0].length },
  }));
}

const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

export function extract(text: string): Extracted {
  const withScheme = collect(text, URL_WITH_SCHEME);
  const bare = collect(text, BARE_DOMAIN).filter((b) => !withScheme.some((w) => overlaps(w.span, b.span)));
  const urlMatches = [...withScheme, ...bare].sort((a, b) => a.span.start - b.span.start);
  const urls = unique(urlMatches.map((u) => u.value.replace(TRAILING_PUNCTUATION, "")));

  const icMatches = collect(text, IC);
  const phoneMatches = collect(text, PHONE).filter(
    (p) => !urlMatches.some((u) => overlaps(u.span, p.span)) && !icMatches.some((i) => overlaps(i.span, p.span)),
  );

  const taken = [...urlMatches, ...icMatches, ...phoneMatches].map((m) => m.span);
  const accounts = collect(text, DIGIT_RUN)
    .filter((d) => !taken.some((span) => overlaps(span, d.span)))
    .filter((d) => BANK_WORDS.test(text.slice(Math.max(0, d.span.start - 60), d.span.start)))
    .map((d) => d.value.replace(/\D/g, ""));

  return {
    urls,
    phones: unique(phoneMatches.map((p) => p.value)),
    ics: unique(icMatches.map((i) => i.value)),
    accounts: unique(accounts),
  };
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

export function domainOf(url: string): string | null {
  try {
    const withScheme = /^https?:\/\//i.test(url) ? url : `http://${url}`;
    return new URL(withScheme).hostname.toLowerCase().replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}
