/**
 * Client-side image preprocessing: resize, rotate, and compress scoresheet photos
 * before sending to /api/transcribe.
 */

export interface PreparedPageImage {
  id: string;
  name: string;
  dataUrl: string;     // data:image/jpeg;base64,...
  base64: string;      // raw base64 without prefix
  mimeType: string;
  rotation: number;    // 0, 90, 180, 270
}

export async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Failed to read image file"));
    reader.readAsDataURL(file);
  });
}

export async function processImageDataUrl(
  srcDataUrl: string,
  rotationDeg = 0,
  maxDimension = 2048,
  quality = 0.86
): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const radians = ((rotationDeg % 360) * Math.PI) / 180;
      const swap = Math.abs(rotationDeg % 180) === 90;
      const origW = swap ? img.height : img.width;
      const origH = swap ? img.width : img.height;

      const scale = Math.min(1, maxDimension / Math.max(origW, origH));
      const targetW = Math.round(origW * scale);
      const targetH = Math.round(origH * scale);

      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas 2D context unavailable"));
        return;
      }

      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.translate(targetW / 2, targetH / 2);
      ctx.rotate(radians);
      ctx.drawImage(
        img,
        (-img.width * scale) / 2,
        (-img.height * scale) / 2,
        img.width * scale,
        img.height * scale
      );

      const mimeType = "image/jpeg";
      const dataUrl = canvas.toDataURL(mimeType, quality);
      const base64 = dataUrl.split(",")[1] || "";
      resolve({ dataUrl, base64, mimeType });
    };
    img.onerror = () => reject(new Error("Failed to decode image"));
    img.src = srcDataUrl;
  });
}
