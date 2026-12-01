import { describe, expect, it } from "vitest";
import { markSegments } from "@/lib/highlight";
import { matchedPhrases } from "@/lib/rules";
import { evaluateRules } from "@/lib/rules";
import { extract } from "@/lib/extract";

const marked = (message: string, phrases: string[]) =>
  markSegments(message, phrases).filter((s) => s.marked).map((s) => s.text);

describe("markSegments", () => {
  it("marks each phrase, ignoring case, and keeps the rest as plain text", () => {
    const segments = markSegments("Akaun anda DIBEKUKAN. Sahkan segera.", ["akaun anda dibekukan", "segera"]);
    expect(segments).toEqual([
      { text: "Akaun anda DIBEKUKAN", marked: true },
      { text: ". Sahkan ", marked: false },
      { text: "segera", marked: true },
      { text: ".", marked: false },
    ]);
    expect(segments.map((s) => s.text).join("")).toBe("Akaun anda DIBEKUKAN. Sahkan segera.");
  });

  it("matches across line breaks, as the server matched on flattened text", () => {
    expect(marked("Sila buka fail ini\ndi komputer", ["buka fail ini di komputer"])).toEqual(["buka fail ini\ndi komputer"]);
  });

  it("merges overlapping phrases and treats link characters literally", () => {
    expect(marked("Klik http://x.top/a?b=1 sekarang", ["http://x.top/a?b=1", "x.top"])).toEqual(["http://x.top/a?b=1"]);
  });

  it("returns the message unmarked when nothing matches, and nothing for an empty message", () => {
    expect(markSegments("Jom makan", ["bahaya"])).toEqual([{ text: "Jom makan", marked: false }]);
    expect(markSegments("", ["x"])).toEqual([]);
  });
});

describe("matchedPhrases", () => {
  const phrasesFor = (text: string) => matchedPhrases(text, evaluateRules(text, extract(text)));

  it("returns the words that set off each rule", () => {
    const phrases = phrasesFor("Akaun anda telah dibekukan. Sila buka Rekod.rar di komputer segera.");
    expect(phrases).toEqual(expect.arrayContaining(["Akaun anda telah dibekukan", "Rekod.rar", "segera"]));
    expect(phrases.some((p) => /buka/.test(p) && /komputer/.test(p))).toBe(true);
  });

  it("marks the topic of an `all` rule, not its common verbs", () => {
    const phrases = phrasesFor("Sila berikan kod TAC kepada pegawai kami");
    expect(phrases).toEqual(["kod TAC"]);
    expect(phrases).not.toContain("berikan");
  });

  it("returns nothing for an ordinary message", () => {
    expect(phrasesFor("Mak, nanti petang adik balik lambat sikit.")).toEqual([]);
  });
});
