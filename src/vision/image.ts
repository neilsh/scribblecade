/** An RGBA image, 4 bytes per pixel, rows top to bottom. Same layout as ImageData. */
export interface RgbaImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray<ArrayBuffer>;
}

/** A point in image pixels. (0, 0) is the top-left edge of the top-left pixel. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Photos are downscaled to this long edge before any processing. */
export const PHOTO_LONG_EDGE = 2048;

/**
 * Size that fits `width` x `height` inside `maxLongEdge` on its long edge,
 * keeping the aspect ratio. Never scales up.
 */
export function fitLongEdge(
  width: number,
  height: number,
  maxLongEdge: number,
): { width: number; height: number } {
  const scale = Math.min(1, maxLongEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * The part of `image` in the box `x`, `y`, `width`, `height` (image pixels,
 * clamped to the image), shrunk to fit `maxLongEdge`: each output pixel is
 * the mean of the image pixels it covers.
 */
export function cropImage(
  image: RgbaImage,
  box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  maxLongEdge: number,
): RgbaImage {
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const x1 = Math.min(image.width, Math.max(x0 + 1, Math.ceil(box.x + box.width)));
  const y1 = Math.min(image.height, Math.max(y0 + 1, Math.ceil(box.y + box.height)));
  const { width, height } = fitLongEdge(x1 - x0, y1 - y0, maxLongEdge);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let j = 0; j < height; j++) {
    const sy0 = y0 + Math.floor((j * (y1 - y0)) / height);
    const sy1 = Math.max(sy0 + 1, y0 + Math.floor(((j + 1) * (y1 - y0)) / height));
    for (let i = 0; i < width; i++) {
      const sx0 = x0 + Math.floor((i * (x1 - x0)) / width);
      const sx1 = Math.max(sx0 + 1, x0 + Math.floor(((i + 1) * (x1 - x0)) / width));
      const sum = [0, 0, 0, 0];
      for (let y = sy0; y < sy1; y++) {
        for (let x = sx0; x < sx1; x++) {
          const at = (y * image.width + x) * 4;
          for (let c = 0; c < 4; c++) sum[c] = (sum[c] ?? 0) + (image.data[at + c] ?? 0);
        }
      }
      const n = (sx1 - sx0) * (sy1 - sy0);
      const out = (j * width + i) * 4;
      for (let c = 0; c < 4; c++) data[out + c] = Math.round((sum[c] ?? 0) / n);
    }
  }
  return { width, height, data };
}
