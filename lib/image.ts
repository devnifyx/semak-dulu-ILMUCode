// Screenshot input checks (docs/API.md, SECURITY.md §6.1): data URL, ≤ 2 MB decoded, and the
// bytes must really be PNG, JPEG or WebP (magic bytes), whatever the declared type says.

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export type ImageCheck =
  | { ok: true; mime: "image/png" | "image/jpeg" | "image/webp"; dataUrl: string }
  | { ok: false; reason: "not_data_url" | "too_large" | "unsupported_type" };

export function sniffImageType(bytes: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50)
    return "image/webp";
  return null;
}

export function checkImageDataUrl(dataUrl: string): ImageCheck {
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) return { ok: false, reason: "not_data_url" };
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length > MAX_IMAGE_BYTES) return { ok: false, reason: "too_large" };
  const mime = sniffImageType(bytes);
  if (!mime) return { ok: false, reason: "unsupported_type" };
  // Rebuild the data URL with the real type, so a mislabelled file can't confuse the OCR call.
  return { ok: true, mime, dataUrl: `data:${mime};base64,${match[2]}` };
}
