import type { Extracted } from "./extract";

// Masks personal numbers before text leaves our server (SECURITY.md §3.2).
// IC numbers are masked fully; phone and account numbers keep a few edge digits for context.

function maskDigits(value: string, keepStart: number, keepEnd: number, mask = "X"): string {
  const total = value.replace(/\D/g, "").length;
  let seen = 0;
  return value.replace(/\d/g, (digit) => {
    seen += 1;
    return seen <= keepStart || seen > total - keepEnd ? digit : mask;
  });
}

export function redact(text: string, found: Extracted): string {
  let out = text;
  for (const ic of found.ics) out = out.split(ic).join(maskDigits(ic, 0, 0));
  for (const phone of found.phones) out = out.split(phone).join(maskDigits(phone, 3, 2));
  for (const account of found.accounts) out = out.replace(digitsPattern(account), (m) => maskDigits(m, 4, 4));

  // Second pass (audit, 4 Dec): a number in a grouping extract's tighter patterns don't cover
  // ("01 1234 5678", an IC written with slashes) must not leave the server either. Masking is
  // same-length, so spans don't shift. URL tokens are skipped — a link's digits aren't personal
  // data and the link checks need the real text.
  out = out.replace(LEFTOVER_RUN, (run, offset: number) =>
    URL_TOKEN.test(tokenAround(out, offset, run.length)) ? run : maskLeftover(run),
  );
  return out;
}

const LEFTOVER_RUN = /(?<![\d-])\d(?:[ -/]?\d){9,15}(?![\d-])/g;
// Something URL-shaped in the same whitespace-delimited token: "http://…", "bit.ly/3xPosMY".
const URL_TOKEN = /(?:https?:\/\/|www\.)|\.[a-z]{2,}(?=\/|\s|$)/i;

function tokenAround(text: string, offset: number, length: number): string {
  const before = text.slice(Math.max(0, offset - 60), offset).match(/\S*$/)?.[0] ?? "";
  const after = text.slice(offset + length, offset + length + 60).match(/^\S*/)?.[0] ?? "";
  return before + text.slice(offset, offset + length) + after;
}

// IC-shaped (12 digits, valid birth date) → full mask; 10–11 digits → phone edges; else account edges.
function maskLeftover(run: string): string {
  const digits = run.replace(/\D/g, "");
  if (/^\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{6}$/.test(digits)) return maskDigits(run, 0, 0);
  return maskDigits(run, digits.length <= 11 ? 3 : 4, digits.length <= 11 ? 2 : 4);
}

// For the result screen: "8604 •••• 5590".
export function maskAccountForDisplay(digits: string): string {
  return `${digits.slice(0, 4)} •••• ${digits.slice(-4)}`;
}

// "+60 12-345 6789" → "0123456789": digits only, in the local form the police check page takes.
export function phoneForCheck(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.startsWith("60") ? `0${digits.slice(2)}` : digits;
}

export function maskPhoneForDisplay(digits: string): string {
  return `${digits.slice(0, 3)} •••• ${digits.slice(-3)}`;
}

// Matches the account's digits even when the message groups them with spaces or dashes.
function digitsPattern(digits: string): RegExp {
  return new RegExp(`(?<!\\d)${digits.split("").join("[ -]?")}(?!\\d)`, "g");
}
