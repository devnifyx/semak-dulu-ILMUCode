// What a scanned QR code contains, so the app knows how to check it. Pure and string-only: the
// code is read on the phone (app/_components/scanQr.ts) and its content is untrusted, like a message.

export type QrContent =
  | { kind: "link"; text: string } // a web address: checked like a message with a link in it
  | { kind: "payment" } // a payment QR (EMV / DuitNow style): we can't check who gets paid
  | { kind: "wifi" } // joins a Wi-Fi network
  | { kind: "text"; text: string } // anything else readable: checked like a message
  | { kind: "empty" };

const MAX_TEXT = 2_000;

export function classifyQr(raw: string | null | undefined): QrContent {
  const text = (raw ?? "").trim().slice(0, MAX_TEXT);
  if (!text) return { kind: "empty" };
  // EMV merchant-presented QR (the format behind DuitNow and most shop payment QRs) starts with
  // the payload format indicator "000201".
  if (text.startsWith("000201")) return { kind: "payment" };
  if (/^WIFI:/i.test(text)) return { kind: "wifi" };
  if (/^(https?:\/\/|www\.)\S+$/i.test(text)) return { kind: "link", text };
  return { kind: "text", text };
}

// Signals from looking at the QR photo with ilmu-vision (lib/llm/qrPhoto.ts). The ID is stored
// with the rule IDs: never rename it. Weight 0: it doesn't add to the rules' score; as an AI
// finding it can only raise the verdict by one level (lib/pipeline.ts, AGENTS.md rule 4).
export const QR_STICKER = "qr_sticker";
export const QR_SIGNALS = new Map([
  [
    QR_STICKER,
    {
      title: { ms: "Kod QR kelihatan seperti pelekat yang ditampal", en: "The QR code looks like a stuck-on sticker" },
      detail: {
        ms: "Penipu menampal kod QR palsu di atas kod asal, contohnya di tempat letak kereta atau kaunter kedai. Tanya pekedai atau guna aplikasi rasmi.",
        en: "Scammers stick fake QR codes over the real ones, for example at car parks or shop counters. Ask the shop, or use the official app.",
      },
    },
  ],
]);
