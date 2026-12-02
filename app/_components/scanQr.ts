import jsQR from "jsqr";

// Reads a QR code from a photo or screenshot, on the phone: the picture never leaves the device
// for this. jsQR is used because the browser's own BarcodeDetector doesn't exist in iPhone Safari.
// Large photos are scaled down first (faster, and phone photos are far bigger than a QR needs);
// if that misses, a smaller size is tried, which helps with blurry or noisy pictures.
const SIZES = [1200, 800];

export async function readQrFromImage(file: File): Promise<string | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  try {
    for (const size of SIZES) {
      const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return null;
      context.drawImage(bitmap, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height);
      const code = jsQR(pixels.data, width, height, { inversionAttempts: "attemptBoth" });
      if (code?.data) return code.data;
    }
    return null;
  } finally {
    bitmap.close();
  }
}
