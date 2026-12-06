export const POLICE_CHECK_URL = "https://semakmule.rmp.gov.my/";

export type NumberKind = "phone" | "account";

export function readNumber(input: string): { kind: NumberKind; digits: string } | null {
  const trimmed = input.trim();
  if (!/^\+?[\d\s-]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  const local = /^60(?:1\d{8,9}|[3-9]\d{7,8})$/.test(digits) ? `0${digits.slice(2)}` : digits;
  if (/^0(?:1\d{8,9}|[3-9]\d{7,8})$/.test(local)) return { kind: "phone", digits: local };
  if (digits.length >= 10 && digits.length <= 16) return { kind: "account", digits };
  return null;
}
