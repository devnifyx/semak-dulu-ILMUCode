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
  return out;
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
