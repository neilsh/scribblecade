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
