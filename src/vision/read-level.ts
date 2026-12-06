import { KEY_COLORS, type KeyColor, type LevelMap } from "../level/level-map";
import { cleanUp } from "./clean-up";
import { type Corners, flattenPage } from "./flatten";
import type { Point, RgbaImage } from "./image";
import { normalizeLight } from "./light";
import { colorKeyOf, findColorKey, findInkGroups, hueBetween, sameMarker } from "./find-color-key";
import { type Doubt, inkDoubts } from "./doubts";
import { anchorOf, type ColorKey, readColors, type Shade } from "./read-colors";

/*
 * The vision pipeline's three phases, split where the kid checks the
 * result (docs/spec.md, Architecture):
 *
 * 1. find the page (`findCorners` in doubts.ts), then the kid drags
 *    the corners;
 * 2. `readPageColors`: flatten, even out the light, find the page's markers
 *    (`findColorKey`) and read colors, then the kid checks them and teaches
 *    (`teachColor`, then `readColors` again on the same light);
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
  /** The color key found for the page's own markers (see `findColorKey`). */
  readonly colorKey: ColorKey;
  /** The colors read with it, before clean-up. */
  readonly colors: LevelMap;
  /**
   * Why the colors may be read wrong (see `inkDoubts`); empty when sure.
   * Read before any teach tap, which may settle them.
   */
  readonly doubts: readonly Doubt[];
}

/**
 * Phase 2: flattens the page inside `corners`, evens out its light, finds
 * its markers and reads its colors.
 */
export function readPageColors(photo: RgbaImage, corners: Corners): PageColors {
  const page = flattenPage(photo, corners);
  const light = normalizeLight(page);
  const groups = findInkGroups(light);
  const colorKey = colorKeyOf(groups);
  return { page, light, colorKey, colors: readColors(light, colorKey), doubts: inkDoubts(groups) };
}

/** Phase 3: cleans the read colors up into the level map (see `cleanUp`). */
export function buildLevel(colors: LevelMap): LevelMap {
  return cleanUp(colors);
}

/**
 * Reads a flattened page into a level map: phases 2 and 3 without the
 * kid's check in between.
 */
export function readLevelMap(page: RgbaImage): LevelMap {
  const light = normalizeLight(page);
  return buildLevel(readColors(light, findColorKey(light)));
}

/**
 * A teach tap: `colorKey` changed so the ink at `at` on the evened-out page
 * reads as `color`. When that ink is one of the key's markers (the anchor
 * it read as is the nearest of all in hue, and near enough to be the same
 * marker) and reads as another key color, that anchor moves to `color`, so
 * everything drawn with the marker follows. Otherwise the ink's shade joins
 * `color` as a new anchor: gray ink, ink between two markers, and ink that
 * already reads as `color` but sits in a cell that doesn't. The same
 * `colorKey` comes back when that shade is an anchor of `color` already,
 * and `null` when there is no ink there, only paper.
 */
export function teachColor(
  colorKey: ColorKey,
  light: RgbaImage,
  at: Point,
  color: KeyColor,
): ColorKey | null {
  const shade = inkShadeAt(light, at);
  if (!shade) return null;
  const read = anchorOf(colorKey, shade);
  const anchor = read && colorKey[read.color][read.index];
  if (read && anchor && read.color !== color && isMarkerOf(colorKey, anchor, shade)) {
    return {
      ...colorKey,
      [read.color]: colorKey[read.color].filter((_, index) => index !== read.index),
      [color]: [...colorKey[color], anchor],
    };
  }
  const known = colorKey[color].some((have) => have.every((channel, c) => channel === shade[c]));
  return known ? colorKey : { ...colorKey, [color]: [...colorKey[color], shade] };
}

/**
 * Whether `shade` is ink of the marker `anchor` stands for: the same marker
 * by hue, with no other anchor of the key nearer in hue. Black's default
 * anchor is too gray to be anyone's marker, so it never moves.
 */
function isMarkerOf(colorKey: ColorKey, anchor: Shade, shade: Shade): boolean {
  if (!sameMarker(anchor, shade)) return false;
  const gap = hueBetween(anchor, shade) ?? Infinity;
  return KEY_COLORS.every((color) =>
    colorKey[color].every((other) => (hueBetween(other, shade) ?? Infinity) >= gap),
  );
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
