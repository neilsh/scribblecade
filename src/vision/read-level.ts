import type { KeyColor, LevelMap } from "../level/level-map";
import { cleanUp } from "./clean-up";
import { type Corners, flattenPage } from "./flatten";
import type { Point, RgbaImage } from "./image";
import { normalizeLight } from "./light";
import { type ColorKey, DEFAULT_COLOR_KEY, readColors, type Shade } from "./read-colors";

/*
 * The vision pipeline's three phases, split where the kid checks the
 * result (docs/spec.md, Architecture):
 *
 * 1. find the page (`findPageCorners` in find-page.ts), then the kid drags
 *    the corners;
 * 2. `readPageColors`: flatten, even out the light and read colors, then
 *    the kid checks them and teaches (`teachColor`, then `readColors` again
 *    on the same light);
 * 3. `buildLevel`: clean up into the level map, then the editor.
 */

/** A teach tap can sample ink this far from the tap, as a share of the page's long edge. */
const TEACH_REACH = 0.006;
/** The darkest share of the sampled pixels is taken as the ink. */
const TEACH_INK_SHARE = 0.25;
/**
 * The ink must sit at least this far from white paper, summed over the
 * three channels, or the tap missed the ink.
 */
const TEACH_MIN_INK = 90;

/** The flattened page and the level map read from it, for the editor. */
export interface ReadPage {
  readonly page: RgbaImage;
  /**
   * The page with its light evened out (see `normalizeLight`): what the
   * colors were read from, and how the ink looks in the game.
   */
  readonly evenPage: RgbaImage;
  readonly map: LevelMap;
}

/** Phase 2's result: the page, its evened-out light, and the colors read from it. */
export interface PageColors {
  /** The flattened page as photographed, for showing under the colors. */
  readonly page: RgbaImage;
  /** The flattened page with its light evened out: what colors are read from. */
  readonly light: RgbaImage;
  /** The colors read, before clean-up. */
  readonly colors: LevelMap;
}

/** Phase 2: flattens the page inside `corners`, evens out its light and reads its colors. */
export function readPageColors(
  photo: RgbaImage,
  corners: Corners,
  colorKey: ColorKey = DEFAULT_COLOR_KEY,
): PageColors {
  const page = flattenPage(photo, corners);
  const light = normalizeLight(page);
  return { page, light, colors: readColors(light, colorKey) };
}

/** Phase 3: cleans the read colors up into the level map (see `cleanUp`). */
export function buildLevel(colors: LevelMap): LevelMap {
  return cleanUp(colors);
}

/**
 * Reads a flattened page into a level map: phases 2 and 3 without the
 * kid's check in between.
 */
export function readLevelMap(page: RgbaImage, colorKey: ColorKey = DEFAULT_COLOR_KEY): LevelMap {
  return buildLevel(readColors(normalizeLight(page), colorKey));
}

/**
 * A teach tap: `colorKey` with `color`'s anchor moved to the ink's shade
 * at `at` on the evened-out page, so ink of that shade reads as `color`.
 * `null` when there is no ink there, only paper.
 */
export function teachColor(
  colorKey: ColorKey,
  light: RgbaImage,
  at: Point,
  color: KeyColor,
): ColorKey | null {
  const shade = inkShadeAt(light, at);
  return shade ? { ...colorKey, [color]: shade } : null;
}

/**
 * The ink's shade near `at`: per channel, the middle of the darkest
 * pixels around it. `null` when they are close to white paper.
 */
function inkShadeAt(light: RgbaImage, at: Point): Shade | null {
  const { width, height, data } = light;
  const reach = Math.max(1, Math.round(TEACH_REACH * Math.max(width, height)));
  const cx = Math.floor(at.x);
  const cy = Math.floor(at.y);
  const pixels: { r: number; g: number; b: number; depth: number }[] = [];
  for (let y = Math.max(0, cy - reach); y <= Math.min(height - 1, cy + reach); y++) {
    for (let x = Math.max(0, cx - reach); x <= Math.min(width - 1, cx + reach); x++) {
      const i = (y * width + x) * 4;
      const r = data[i] ?? 255;
      const g = data[i + 1] ?? 255;
      const b = data[i + 2] ?? 255;
      pixels.push({ r, g, b, depth: 765 - r - g - b });
    }
  }
  if (pixels.length === 0) return null;
  pixels.sort((a, b) => b.depth - a.depth);
  const ink = pixels.slice(0, Math.max(1, Math.round(pixels.length * TEACH_INK_SHARE)));
  const shade: Shade = [
    middle(ink.map((p) => p.r)),
    middle(ink.map((p) => p.g)),
    middle(ink.map((p) => p.b)),
  ];
  return 765 - shade[0] - shade[1] - shade[2] >= TEACH_MIN_INK ? shade : null;
}

/** The middle of `values`, which it sorts. */
function middle(values: number[]): number {
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)] ?? 0;
}
