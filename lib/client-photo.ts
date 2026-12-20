import { MAX_SITE_PHOTO_BYTES } from "./site-photo";

/** Resize selected photos in the browser so routine phone images upload in one step. */
export async function preparePhoto(file: File): Promise<Blob> {
  if (file.size > 15 * 1024 * 1024) throw new Error("Choose a photo under 15 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    if (!bitmap.width || !bitmap.height) throw new Error("This photo could not be opened.");
    let scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height), Math.sqrt(8_000_000 / (bitmap.width * bitmap.height)));
    for (let attempt = 0; attempt < 5; attempt++) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("This browser could not prepare the photo.");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const quality = Math.max(.56, .84 - attempt * .07);
      const output = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
      if (output && output.size <= MAX_SITE_PHOTO_BYTES) return output;
      scale *= .8;
    }
    throw new Error("This photo is still too large. Choose a smaller image.");
  } finally { bitmap.close(); }
}
