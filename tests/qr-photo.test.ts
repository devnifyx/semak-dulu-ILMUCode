import { describe, expect, it } from "vitest";
import { parseQrPhoto } from "@/lib/llm/qrPhoto";

// What ilmu-vision says about a QR photo ("Imbas kod QR"): the words around the code and whether
// it looks like a stuck-on sticker. Untrusted model output, so it is checked strictly.
describe("parseQrPhoto", () => {
  it("reads the words near the code and the sticker flag", () => {
    expect(parseQrPhoto('{"text": "Imbas untuk tuntut RM500", "sticker": false}')).toEqual({ text: "Imbas untuk tuntut RM500", sticker: false });
    expect(parseQrPhoto('```json\n{"text": "", "sticker": true}\n```')).toEqual({ text: "", sticker: true });
  });

  it("rejects anything that isn't the expected JSON", () => {
    expect(parseQrPhoto("This QR code is safe.")).toBeNull();
    expect(parseQrPhoto('{"text": "x", "sticker": "yes"}')).toBeNull();
    expect(parseQrPhoto('{"text": "x"}')).toBeNull();
  });

  it("drops an echo of our own prompt and caps the text", () => {
    expect(parseQrPhoto('{"text": "Describe the QR code photo as instructed.", "sticker": false}')).toEqual({ text: "", sticker: false });
    expect(parseQrPhoto(JSON.stringify({ text: "a".repeat(1_500), sticker: false }))?.text).toHaveLength(600);
  });
});
