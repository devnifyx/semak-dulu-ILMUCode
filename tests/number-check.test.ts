import { describe, expect, it } from "vitest";
import { readNumber } from "@/lib/numberCheck";

describe("readNumber (home screen number check)", () => {
  it.each([
    ["011-2345 6789", "phone", "01123456789"],
    ["012 345 6789", "phone", "0123456789"],
    ["+60 12-345 6789", "phone", "0123456789"],
    ["60123456789", "phone", "0123456789"],
    ["03-2345 6789", "phone", "0323456789"],
    ["8604 1123 5590", "account", "860411235590"],
    ["5140 1234 5678 9012", "account", "5140123456789012"],
    ["7012345678", "account", "7012345678"],
  ])("%s → %s %s", (input, kind, digits) => expect(readNumber(input)).toEqual({ kind, digits }));

  it.each(["", "abc", "12345", "0123", "1234567890123456789", "011-2345 6789 call me", "http://x.my/0123456789"])(
    "rejects %j",
    (input) => expect(readNumber(input)).toBeNull(),
  );
});
