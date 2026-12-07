import type { RgbaImage } from "./image";
import { pixelRanges } from "./read-colors";

/** A pixel is ink, of any color, when its darkest channel is at least this far below white. */
const INK_DEPTH = 70;
/** A cell has ink when at least this share of its pixels do, as in `readColors`. */
const MIN_INK_SHARE = 0.3;

/**
 * Where a light-normalized page (see `normalizeLight`) has ink of any color,
 * on a `width` by `height` cell grid: 1 for ink, 0 for paper. Unlike
 * `readColors` it needs no color key, so orange, yellow and pink count too.
 */
export function inkCells(page: RgbaImage, width: number, height: number): Uint8Array {
  const xs = pixelRanges(width, page.width);
  const ys = pixelRanges(height, page.height);
  const { data } = page;
  const out = new Uint8Array(width * height);
  for (let cy = 0; cy < height; cy++) {
    for (let cx = 0; cx < width; cx++) {
      let ink = 0;
      let total = 0;
      for (let y = ys[cy * 2] ?? 0; y < (ys[cy * 2 + 1] ?? 0); y++) {
        for (let x = xs[cx * 2] ?? 0; x < (xs[cx * 2 + 1] ?? 0); x++) {
          const i = (y * page.width + x) * 4;
          const darkest = Math.min(data[i] ?? 255, data[i + 1] ?? 255, data[i + 2] ?? 255);
          if (255 - darkest >= INK_DEPTH) ink++;
          total++;
        }
      }
      if (total > 0 && ink >= MIN_INK_SHARE * total) out[cy * width + cx] = 1;
    }
  }
  return out;
}
