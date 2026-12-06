import type { Sticker } from "./stickers";

/** How big a stamp is next to the sticker as it was drawn. */
const STAMP_SCALES = { small: 0.5, drawn: 1, big: 1.5 } as const;

export type StampSize = keyof typeof STAMP_SCALES;

/** How a sticker is stamped: where its middle goes, in cells, how big, and whether mirrored. */
export interface Stamp {
  readonly x: number;
  readonly y: number;
  readonly size: StampSize;
  readonly flip: boolean;
}

/**
 * The cells of a `width` by `height` level map that stamping `sticker`
 * covers: only its inked cells, so a stamp never erases what is under it.
 * "As drawn" makes its longer side the same share of the page's long edge
 * as where it was drawn; each stamped cell copies the sticker cell under its
 * middle. Cells off the page are left out.
 */
export function stampCells(
  sticker: Sticker,
  width: number,
  height: number,
  stamp: Stamp,
): number[] {
  const { box, cells } = sticker;
  const { flip } = stamp;
  const { left, top, width: w, height: h } = stampPlace(sticker, width, height, stamp);
  const out: number[] = [];
  for (let j = 0; j < h; j++) {
    const my = top + j;
    if (my < 0 || my >= height) continue;
    const sy = Math.floor(((j + 0.5) * box.height) / h);
    for (let i = 0; i < w; i++) {
      const mx = left + i;
      if (mx < 0 || mx >= width) continue;
      const si = Math.floor(((i + 0.5) * box.width) / w);
      const sx = flip ? box.width - 1 - si : si;
      if (cells[sy * box.width + sx]) out.push(my * width + mx);
    }
  }
  return out;
}

/**
 * Where stamping `sticker` on a `width` by `height` level map puts its box,
 * in cells, before cutting it to the page.
 */
export function stampPlace(
  sticker: Sticker,
  width: number,
  height: number,
  { x, y, size }: Stamp,
): { left: number; top: number; width: number; height: number } {
  const { box } = sticker;
  const long = Math.max(box.width, box.height);
  const scale = (sticker.size * Math.max(width, height) * STAMP_SCALES[size]) / long;
  const w = Math.max(1, Math.round(box.width * scale));
  const h = Math.max(1, Math.round(box.height * scale));
  return { left: Math.round(x - w / 2), top: Math.round(y - h / 2), width: w, height: h };
}
