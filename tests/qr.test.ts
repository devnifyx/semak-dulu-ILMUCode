import { describe, expect, it } from "vitest";
import { classifyQr } from "@/lib/qr";

// What a scanned QR code holds decides how it is checked ("Imbas kod QR").
describe("classifyQr", () => {
  it("treats web addresses as links to check", () => {
    expect(classifyQr("https://bit.ly/3xPosMY")).toEqual({ kind: "link", text: "https://bit.ly/3xPosMY" });
    expect(classifyQr("  http://maybank2u-sahkan.xyz/login \n")).toEqual({ kind: "link", text: "http://maybank2u-sahkan.xyz/login" });
    expect(classifyQr("www.tng-verify.click")).toEqual({ kind: "link", text: "www.tng-verify.click" });
  });

  it("recognises payment QR codes (EMV payload, as used by DuitNow)", () => {
    expect(classifyQr("00020101021126580014A000000615000101068900000208123456785204000053034585802MY6304ABCD")).toEqual({ kind: "payment" });
  });

  it("recognises Wi-Fi QR codes", () => {
    expect(classifyQr("WIFI:T:WPA;S:CafeFree;P:12345678;;")).toEqual({ kind: "wifi" });
  });

  it("checks other text like a message, and caps its length", () => {
    expect(classifyQr("Tahniah! Anda menang RM5,000. Hubungi 011-2345 6789")).toEqual({
      kind: "text",
      text: "Tahniah! Anda menang RM5,000. Hubungi 011-2345 6789",
    });
    const long = classifyQr("a".repeat(5_000));
    expect(long.kind === "text" && long.text.length).toBe(2_000);
  });

  it("reports nothing found for an empty or missing result", () => {
    expect(classifyQr(null)).toEqual({ kind: "empty" });
    expect(classifyQr("   ")).toEqual({ kind: "empty" });
  });
});
