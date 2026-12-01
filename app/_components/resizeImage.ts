// Shrinks a screenshot on the phone before upload (FR-11): ≤ 1600 px on the long side and
// ≤ 2 MB as JPEG. Tested 28 Nov: 1600 px cuts OCR tokens ~40% with the same transcription.
const MAX_SIDE = 1600;
const MAX_BYTES = 2 * 1024 * 1024;

export class NotAnImageError extends Error {}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function toUploadDataUrl(file: File): Promise<string> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new NotAnImageError("cannot decode");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new NotAnImageError("no canvas");
  context.fillStyle = "#ffffff"; // transparent PNG areas become white, not black, in JPEG
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  for (const quality of [0.85, 0.7, 0.5]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= MAX_BYTES) return blobToDataUrl(blob);
  }
  throw new NotAnImageError("too large");
}
