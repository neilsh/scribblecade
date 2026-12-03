import { fitLongEdge, PHOTO_LONG_EDGE, type RgbaImage } from "../vision/image";

/**
 * Decodes a photo file upright and downscaled to `maxLongEdge`.
 *
 * Browsers apply the EXIF orientation when they draw an <img> to a canvas
 * (CSS `image-orientation: from-image` is the default, in Safari since 13.1
 * and Chrome since 81), and `naturalWidth`/`naturalHeight` are the upright
 * size, so the pixels come out the way the camera was held. Rejects if the
 * browser can't decode the file.
 */
export async function loadPhoto(
  file: Blob,
  maxLongEdge: number = PHOTO_LONG_EDGE,
): Promise<RgbaImage> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const { width, height } = fitLongEdge(img.naturalWidth, img.naturalHeight, maxLongEdge);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("No 2D canvas");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, width, height);
    const { data } = ctx.getImageData(0, 0, width, height);
    return { width, height, data };
  } finally {
    URL.revokeObjectURL(url);
  }
}
