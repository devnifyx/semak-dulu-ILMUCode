import { describe, expect, it } from "vitest";
import { domainOf, extract } from "@/lib/extract";
import { maskAccountForDisplay, maskPhoneForDisplay, phoneForCheck, redact } from "@/lib/redact";

describe("extract", () => {
  it("finds links with and without a scheme, trimming trailing punctuation", () => {
    const found = extract("Sahkan di http://maybank2u-sahkan.xyz/login. Atau pdrm-siasatan.top/semak.apk!");
    expect(found.urls).toEqual(["http://maybank2u-sahkan.xyz/login", "pdrm-siasatan.top/semak.apk"]);
  });

  it("does not treat email addresses as links", () => {
    expect(extract("Emel kami di bantuan@contoh.com").urls).toEqual([]);
  });

  it("finds Malaysian mobile and landline numbers", () => {
    const found = extract("Hubungi 011-2345 6789 atau +60 12-345 6789 atau 03-2345 6789");
    expect(found.phones).toHaveLength(3);
  });

  it("finds IC numbers in YYMMDD-PB-#### format", () => {
    expect(extract("No IC: 850101-14-5678").ics).toEqual(["850101-14-5678"]);
  });

  it("finds IC numbers without dashes, and never treats them as accounts (audit #1)", () => {
    expect(extract("No IC saya 850101145678").ics).toEqual(["850101145678"]);
    const nearBank = extract("Akaun Maybank, IC 850101145678");
    expect(nearBank.ics).toEqual(["850101145678"]);
    expect(nearBank.accounts).toEqual([]);
    // 12 digits that don't start with a valid date stay an account number.
    expect(extract("Akaun Maybank 1122 3344 5566").accounts).toEqual(["112233445566"]);
  });

  it("finds account numbers only near bank words", () => {
    expect(extract("Bank: CIMB\nNo. Akaun: 8604 1123 5590").accounts).toEqual(["860411235590"]);
    expect(extract("Kod rujukan 8604 1123 5590 untuk tiket anda").accounts).toEqual([]);
  });

  it("does not count a phone number as an account number", () => {
    const found = extract("Akaun bank? Telefon 011-2345 6789");
    expect(found.accounts).toEqual([]);
    expect(found.phones).toEqual(["011-2345 6789"]);
  });

  it("returns the domain without path, query or www", () => {
    expect(domainOf("http://www.Maybank2u-Sahkan.xyz/login?id=1")).toBe("maybank2u-sahkan.xyz");
    expect(domainOf("pdrm-siasatan.top/semak.apk")).toBe("pdrm-siasatan.top");
  });
});

describe("redact", () => {
  const text = "IC 850101-14-5678, telefon 011-2345 6789, akaun CIMB 8604 1123 5590.";
  const masked = redact(text, extract(text));

  it("masks IC numbers fully", () => {
    expect(masked).not.toMatch(/850101|5678/);
    expect(masked).toContain("XXXXXX-XX-XXXX");
  });

  it("keeps only the edges of phone and account numbers", () => {
    expect(masked).toContain("011-XXXX XX89");
    expect(masked).toContain("8604 XXXX 5590");
    expect(masked).not.toContain("1123");
  });

  it("masks an undashed IC completely", () => {
    const t = "No IC saya 850101145678, akaun Maybank 1122 3344 5566";
    const out = redact(t, extract(t));
    expect(out).toContain("XXXXXXXXXXXX");
    expect(out).not.toMatch(/8501|5678/);
    expect(out).toContain("1122 XXXX 5566");
  });

  // Second pass (audit, 4 Dec): groupings extract's tighter patterns don't cover are masked anyway.
  it("masks numbers in groupings extract misses", () => {
    const oddPhone = redact("Telefon anak saya 01 1234 5678, hubungi ye.", extract("Telefon anak saya 01 1234 5678, hubungi ye."));
    expect(oddPhone).toContain("01 1XXX XX78");
    expect(oddPhone).not.toContain("1234");

    const slashedIc = redact("IC: 850101/14/5678 sila semak", extract("IC: 850101/14/5678 sila semak"));
    expect(slashedIc).toContain("XXXXXX/XX/XXXX");
    expect(slashedIc).not.toMatch(/850101|5678/);
  });

  it("leaves a link's digits alone (the link checks need them)", () => {
    const t = "Semak di http://maybank2u-sahkan.xyz/login atau bit.ly/3xPosMY";
    expect(redact(t, extract(t))).toBe(t);
  });

  it("formats accounts for display", () => {
    expect(maskAccountForDisplay("860411235590")).toBe("8604 •••• 5590");
  });

  it.each([
    ["011-2345 6789", "01123456789"],
    ["+60 12-345 6789", "0123456789"],
    ["60123456789", "0123456789"],
    ["03-2345 6789", "0323456789"],
  ])("puts phone %s in the police page's local form: %s", (phone, local) => expect(phoneForCheck(phone)).toBe(local));

  it("formats phone numbers for display", () => {
    expect(maskPhoneForDisplay("0123456789")).toBe("012 •••• 789");
  });
});
