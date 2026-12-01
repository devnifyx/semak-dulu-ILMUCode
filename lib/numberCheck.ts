// The "check a number" button: PDRM's police check page for reported bank accounts and phone
// numbers (Semak Mule; URL confirmed 29 Nov, PLAN §13 #14). It has a typed picture code and no API,
// so the app only copies the number and opens the page. The UI calls it "the police check page".
// Pure, so the result screen and the home screen share it and it's unit-tested.
export const POLICE_CHECK_URL = "https://semakmule.rmp.gov.my/";

export type NumberKind = "phone" | "account";

// What someone typed into "Semak nombor": a Malaysian phone number (put in the local 0… form the
// police page takes) or a bank account number (10–16 digits). Anything else is null.
export function readNumber(input: string): { kind: NumberKind; digits: string } | null {
  const trimmed = input.trim();
  if (!/^\+?[\d\s-]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  // +60 / 60 in front of a mobile (1x) or landline (3–9) number.
  const local = /^60(?:1\d{8,9}|[3-9]\d{7,8})$/.test(digits) ? `0${digits.slice(2)}` : digits;
  if (/^0(?:1\d{8,9}|[3-9]\d{7,8})$/.test(local)) return { kind: "phone", digits: local };
  if (digits.length >= 10 && digits.length <= 16) return { kind: "account", digits };
  return null;
}
