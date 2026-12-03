import {
  EMPTY_CELL,
  KEY_COLORS,
  type KeyColor,
  keyColorCode,
  type LevelMap,
} from "../level/level-map";
import type { RgbaImage } from "./image";

/** Cells along the level map's long edge (docs/spec.md, Level format). */
export const LEVEL_MAP_LONG_EDGE = 512;

/** An RGB shade, 0 to 255 per channel, on a page whose paper is white. */
export type Shade = readonly [number, number, number];

/** The reference shade for each key color (its anchor). Teach taps move these. */
export type ColorKey = Readonly<Record<KeyColor, Shade>>;

/**
 * Marker shades measured on the fixtures after `normalizeLight`, so on white
 * paper. Purple is the blue-violet these markers draw, which sits close to
 * blue in hue but has much more red in it.
 */
export const DEFAULT_COLOR_KEY: ColorKey = {
  black: [55, 52, 48],
  green: [60, 140, 65],
  blue: [35, 155, 215],
  red: [210, 70, 70],
  purple: [118, 118, 208],
};

const PAPER: Shade = [255, 255, 255];

/**
 * How far a pixel must be from paper toward a key color's anchor to count as
 * ink: 0 is paper, 1 is the anchor. Below this the pixel is paper, a faint
 * pencil line, or the soft edge of a stroke.
 */
const MIN_INK = 0.5;
/**
 * How far a pixel may sit off the line from paper to an anchor, as a share
 * of that line's length, and still count as that color.
 */
const MAX_OFF_LINE = 0.45;
/** A cell takes an ink color when at least this share of its pixels are ink. */
const MIN_INK_SHARE = 0.3;

/**
 * Reads a light-normalized page (see `normalizeLight`) into a level map with
 * `LEVEL_MAP_LONG_EDGE` cells on its long edge.
 *
 * Each pixel is compared with the line from white paper to each anchor, so a
 * stroke's soft edge (ink mixed with paper) still reads as that ink, not as
 * whichever key color its washed-out shade happens to be closest to. Each
 * cell then takes the color most of its ink pixels have.
 */
export function readColors(
  page: RgbaImage,
  colorKey: ColorKey = DEFAULT_COLOR_KEY,
  longEdge: number = LEVEL_MAP_LONG_EDGE,
): LevelMap {
  const scale = longEdge / Math.max(page.width, page.height);
  const width = Math.max(1, Math.round(page.width * scale));
  const height = Math.max(1, Math.round(page.height * scale));
  const inks = KEY_COLORS.map((color) => ink(color, colorKey[color]));

  // Each pixel's key color code, or EMPTY_CELL for paper.
  const { data } = page;
  const codes = new Uint8Array(page.width * page.height);
  for (let p = 0; p < codes.length; p++) {
    codes[p] = classifyPixel(data[p * 4] ?? 0, data[p * 4 + 1] ?? 0, data[p * 4 + 2] ?? 0, inks);
  }

  // Each cell votes over the pixels it covers, at least one even when the
  // page has fewer pixels than the map has cells.
  const xs = pixelRanges(width, page.width);
  const ys = pixelRanges(height, page.height);
  const cells = new Uint8Array(width * height);
  const votes = new Uint32Array(inks.length + 1);
  for (let cy = 0; cy < height; cy++) {
    for (let cx = 0; cx < width; cx++) {
      votes.fill(0);
      let total = 0;
      for (let y = ys[cy * 2] ?? 0; y < (ys[cy * 2 + 1] ?? 0); y++) {
        for (let x = xs[cx * 2] ?? 0; x < (xs[cx * 2 + 1] ?? 0); x++) {
          const code = codes[y * page.width + x] ?? EMPTY_CELL;
          votes[code] = (votes[code] ?? 0) + 1;
          total++;
        }
      }
      let best = EMPTY_CELL;
      let bestVotes = 0;
      let inkVotes = 0;
      for (const { code } of inks) {
        const count = votes[code] ?? 0;
        inkVotes += count;
        if (count > bestVotes) {
          best = code;
          bestVotes = count;
        }
      }
      if (inkVotes >= MIN_INK_SHARE * total) cells[cy * width + cx] = best;
    }
  }
  return { width, height, cells };
}

/**
 * For each of `cells` cells along one axis, the pixel range [start, end) it
 * covers, as pairs. Every range holds at least one pixel.
 */
function pixelRanges(cells: number, pixels: number): Uint32Array {
  const ranges = new Uint32Array(cells * 2);
  for (let c = 0; c < cells; c++) {
    const start = Math.min(pixels - 1, Math.floor((c * pixels) / cells));
    ranges[c * 2] = start;
    ranges[c * 2 + 1] = Math.max(start + 1, Math.floor(((c + 1) * pixels) / cells));
  }
  return ranges;
}

interface Ink {
  readonly code: number;
  /** From paper to the anchor. */
  readonly dr: number;
  readonly dg: number;
  readonly db: number;
  /** Squared length of that line. */
  readonly length2: number;
}

function ink(color: KeyColor, [r, g, b]: Shade): Ink {
  const dr = r - PAPER[0];
  const dg = g - PAPER[1];
  const db = b - PAPER[2];
  return {
    code: keyColorCode(color),
    dr,
    dg,
    db,
    length2: Math.max(1, dr * dr + dg * dg + db * db),
  };
}

/**
 * The key color code of one pixel, or `EMPTY_CELL` for paper. The pixel
 * takes the key color whose line from paper passes closest to it, then
 * counts as ink only if it is far enough along that line.
 */
function classifyPixel(r: number, g: number, b: number, inks: readonly Ink[]): number {
  const pr = r - PAPER[0];
  const pg = g - PAPER[1];
  const pb = b - PAPER[2];
  let best: Ink | undefined;
  let bestAlong = 0;
  let bestOff = Infinity;
  for (const line of inks) {
    // How far along the line from paper to this anchor, 0 to 1 and beyond.
    const along = (pr * line.dr + pg * line.dg + pb * line.db) / line.length2;
    if (along <= 0) continue;
    const or = pr - along * line.dr;
    const og = pg - along * line.dg;
    const ob = pb - along * line.db;
    const off = or * or + og * og + ob * ob;
    if (off < bestOff) {
      best = line;
      bestAlong = along;
      bestOff = off;
    }
  }
  if (!best || bestAlong < MIN_INK) return EMPTY_CELL;
  return bestOff <= MAX_OFF_LINE * MAX_OFF_LINE * best.length2 ? best.code : EMPTY_CELL;
}
