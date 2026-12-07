import type { CellRect } from "./cell-rects";
import { findEntities } from "./entities";
import { EMPTY_CELL, KEY_COLORS, type KeyColor, keyColorCode, type LevelMap } from "./level-map";

/** A thing needs at least this many cells to be a sticker: smaller ones are marks, not things. */
const MIN_STICKER_CELLS = 500;
/** A sticker is at most this share of the page wide and tall; bigger ink is a level's frame or floor. */
const MAX_STICKER_SHARE = 0.4;

/**
 * A drawn thing kept to use again: one non-black entity, cut out of its
 * level map.
 */
export interface Sticker {
  readonly color: KeyColor;
  /** Where it was, in the level map's cells. */
  readonly box: CellRect;
  /**
   * Its cells, `box.width` by `box.height` row by row: its key color where
   * the entity is, empty elsewhere, even where other ink was.
   */
  readonly cells: Uint8Array;
  /** Its longer side as a share of the page's long edge. */
  readonly size: number;
  /** A purple thing set to "stay put until touched": stamping it sets that on the stamp. */
  readonly staysPut?: true;
  /**
   * Its box cropped from the flattened page, about 128 px on the long side,
   * as a JPEG data URL; missing when there was no photo (the shelf then draws
   * its cells).
   */
  readonly picture?: string;
  /**
   * Its own ink in its real colors, cut out with clear paper around it, as
   * a PNG data URL: drawn where it is stamped, so a stamp keeps the colors it
   * was drawn in whatever type it plays as. Missing for stickers from before.
   */
  readonly ink?: string;
  /** The color it was drawn in, once the kid gave it another type; repeats are found by it. */
  readonly drawnAs?: KeyColor;
}

/** The color `sticker` was drawn in, whatever type it is now. */
export function readAs(sticker: Sticker): KeyColor {
  return sticker.drawnAs ?? sticker.color;
}

/** The types a sticker can be saved as: every key color but black, which is always terrain. */
const STICKER_TYPES = KEY_COLORS.filter((color) => color !== "black");

/** The type after `color`: Hero, Goal, Danger, Box, then Hero again. */
export function nextType(color: KeyColor): KeyColor {
  const types: readonly KeyColor[] = STICKER_TYPES;
  return types[(types.indexOf(color) + 1) % types.length] ?? "green";
}

/**
 * `sticker` saved as another type: the same drawing and ink, playing as
 * `color`. Its cells take that color's code; "stay put" goes unless it stays purple.
 */
export function retypeSticker(sticker: Sticker, color: KeyColor): Sticker {
  const code = keyColorCode(color);
  const { staysPut, drawnAs: _drawnAs, ...rest } = sticker;
  return {
    ...rest,
    color,
    ...(readAs(sticker) === color ? {} : { drawnAs: readAs(sticker) }),
    cells: sticker.cells.map((value) => (value === EMPTY_CELL ? EMPTY_CELL : code)),
    ...(staysPut && color === "purple" ? { staysPut } : {}),
  };
}

/** The level map cells, in a map `mapWidth` wide, where `sticker` was inked. */
export function stickerCells(sticker: Sticker, mapWidth: number): number[] {
  const { box, cells } = sticker;
  const out: number[] = [];
  cells.forEach((value, i) => {
    if (value === EMPTY_CELL) return;
    const x = i % box.width;
    out.push((box.y + (i - x) / box.width) * mapWidth + box.x + x);
  });
  return out;
}

/**
 * The stickers in a level map, with the kid's edits already applied: each
 * non-black entity of at least `MIN_STICKER_CELLS` cells that doesn't touch
 * the page's edge and is at most `MAX_STICKER_SHARE` of the page wide and
 * tall. Black is always terrain, so it is never a sticker and never part of
 * one. Stickers come color by color, each color's in reading order.
 */
export function collectStickers(map: LevelMap): Sticker[] {
  const stickers: Sticker[] = [];
  for (const color of KEY_COLORS) {
    if (color === "black") continue;
    for (const { bounds: box, cells: members } of findEntities(map, color)) {
      if (!stickerSized(map, box, members.length)) continue;
      stickers.push(cutSticker(map, { color, bounds: box, cells: members }));
    }
  }
  return stickers;
}

/**
 * Whether ink of `count` cells in `box` is a thing: at least
 * `MIN_STICKER_CELLS` cells, clear of the page's edge, and at most
 * `MAX_STICKER_SHARE` of the page wide and tall.
 */
export function stickerSized(
  { width, height }: Pick<LevelMap, "width" | "height">,
  box: CellRect,
  count: number,
): boolean {
  if (count < MIN_STICKER_CELLS) return false;
  const touchesEdge =
    box.x === 0 || box.y === 0 || box.x + box.width === width || box.y + box.height === height;
  const tooBig = box.width > MAX_STICKER_SHARE * width || box.height > MAX_STICKER_SHARE * height;
  return !touchesEdge && !tooBig;
}

/**
 * One thing cut out of `map` as a sticker, whatever its size: how
 * `collectStickers` cuts each, and how the kid keeps a small thing by hand.
 */
export function cutSticker(
  map: LevelMap,
  thing: { readonly color: KeyColor; readonly bounds: CellRect; readonly cells: readonly number[] },
): Sticker {
  const { width, height } = map;
  const { color, bounds: box } = thing;
  const code = keyColorCode(color);
  const cells = new Uint8Array(box.width * box.height).fill(EMPTY_CELL);
  for (const i of thing.cells) {
    const x = i % width;
    const y = (i - x) / width;
    cells[(y - box.y) * box.width + (x - box.x)] = code;
  }
  return { color, box, cells, size: Math.max(box.width, box.height) / Math.max(width, height) };
}
