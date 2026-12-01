import { describe, expect, it } from "vitest";
import { claimsSafe } from "@/lib/llm/explain";
import { pickVoice, shareText, speechParts } from "@/lib/resultText";
import type { Lang, Verdict } from "@/lib/types";

const result = {
  verdict: "bahaya" as Verdict,
  explanation: "Mesej ini menyamar sebagai Maybank. Ia minta kod TAC anda di https://maybank2u-sahkan.xyz!",
  tips: ["Jangan beri kod TAC", "Telefon bank anda"],
  reasons: [
    { ruleId: "otp_request", title: "Minta kod TAC atau OTP", detail: "d" },
    { ruleId: "impersonation", title: "Mengaku daripada bank, agensi atau syarikat", detail: "d" },
    { ruleId: "urgency", title: "Tekanan masa", detail: "d" },
    { ruleId: "secrecy", title: "Minta rahsiakan", detail: "d" },
  ],
};

describe("speechParts (read aloud)", () => {
  it("speaks the verdict as a word, then the explanation and numbered tips as sentences", () => {
    const parts = speechParts(result, "ms");
    expect(parts[0]).toBe("Bahaya."); // not "B-A-H-A-Y-A"
    expect(parts).toContain("Mesej ini menyamar sebagai Maybank.");
    expect(parts.slice(-3)).toEqual(["Apa perlu dibuat.", "Jangan beri kod TAC.", "Telefon bank anda."]);
  });

  it("keeps mixed-case labels and skips the tips heading when there are no tips", () => {
    const parts = speechParts({ ...result, verdict: "tiada_tanda", tips: [] }, "en");
    expect(parts[0]).toBe("No red flags found.");
    expect(parts).not.toContain("What to do.");
  });
});

describe("shareText (ask your family)", () => {
  const text = shareText(result, "ms", "https://semakdulu.example/");

  it("shares the verdict, up to 3 of our reason titles and the app link", () => {
    expect(text).toContain("Keputusan: BAHAYA");
    expect(text).toContain("- Minta kod TAC atau OTP");
    expect(text).not.toContain("Minta rahsiakan"); // 4th reason left out
    expect(text.trim().endsWith("https://semakdulu.example/")).toBe(true);
  });

  it("asks for a call and labels the link, so it isn't mistaken for the suspicious message", () => {
    expect(text).toContain("Boleh telefon saya sekejap? Saya nak tanya dulu sebelum buat apa-apa.\n\nSemakDulu (untuk semak mesej penipuan): https://semakdulu.example/");
    expect(shareText(result, "en", "https://x/")).toContain("SemakDulu (to check scam messages): https://x/");
  });

  it("never includes the explanation or anything taken from the message", () => {
    expect(text).not.toContain("maybank2u-sahkan");
    expect(text).not.toContain(result.explanation);
  });

  it.each(["ms", "en"] as Lang[])("never says “safe” for any verdict (%s)", (lang) => {
    for (const verdict of ["bahaya", "berhati_hati", "tiada_tanda"] as Verdict[]) {
      expect(claimsSafe(shareText({ ...result, verdict, reasons: [] }, lang, "https://x/"))).toBe(false);
    }
  });
});

describe("pickVoice", () => {
  const v = (lang: string, localService = false) => ({ lang, localService });

  it("prefers a Malay voice for BM, then Indonesian, and an on-device voice over a network one", () => {
    expect(pickVoice([v("id-ID"), v("ms-MY"), v("en-US")], "ms")?.lang).toBe("ms-MY");
    expect(pickVoice([v("en-GB"), v("id-ID")], "ms")?.lang).toBe("id-ID");
    expect(pickVoice([v("ms_MY")], "ms")?.lang).toBe("ms_MY"); // Android's spelling
    const local = v("en-GB", true);
    expect(pickVoice([v("en-US"), local], "en")).toBe(local);
  });

  it("returns null when no voice fits, so the button is hidden", () => {
    expect(pickVoice([v("en-US"), v("zh-CN")], "ms")).toBeNull();
    expect(pickVoice([], "en")).toBeNull();
  });
});
