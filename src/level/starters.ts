import type { Background } from "./backgrounds";
import { EMPTY_CELL, keyColorCode, type KeyColor, type LevelMap } from "./level-map";
import type { ShelfSticker } from "./repeat-stickers";

/**
 * Starter worlds and things that ship with the app, so From my things has
 * something to build with on day one. All are drawn here from simple
 * shapes (original art, no outside assets). They are never stored: the app
 * shows them after the kid's own, and they can't be starred or hidden.
 */

/** The `level` every starter carries, which marks it as a starter. */
const STARTER = "starter";

/** Whether a world or thing ships with the app rather than being the kid's own. */
export function isStarter(item: { readonly level: string }): boolean {
  return item.level === STARTER;
}

/** A starter world's map: a landscape sheet, 512 cells on its long edge like a read page. */
const WIDTH = 512;
const HEIGHT = 362;
/** How thick a starter world's lines are, in cells. */
const LINE = 10;

/** A bar of black, as shares of the page: left, top, width, height (height 0 means one line). */
type Bar = readonly [x: number, y: number, w: number, h?: number];

/** A starter world's map from its bars of black. */
function worldMap(bars: readonly Bar[]): LevelMap {
  const cells = new Uint8Array(WIDTH * HEIGHT);
  const black = keyColorCode("black");
  for (const [x, y, w, h] of bars) {
    const left = Math.round(x * WIDTH);
    const top = Math.round(y * HEIGHT);
    const right = Math.min(WIDTH, left + Math.max(LINE, Math.round(w * WIDTH)));
    const bottom = Math.min(HEIGHT, top + Math.max(LINE, Math.round((h ?? 0) * HEIGHT)));
    for (let row = top; row < bottom; row++)
      cells.fill(black, row * WIDTH + left, row * WIDTH + right);
  }
  return { width: WIDTH, height: HEIGHT, cells };
}

function background(id: string, bars: readonly Bar[]): Background {
  return { id: `starter-${id}`, level: STARTER, savedAt: 0, starred: false, map: worldMap(bars) };
}

/** The starter worlds: open hills to jump on, towers to climb, and a walled room. */
export const STARTER_BACKGROUNDS: readonly Background[] = [
  background("hills", [
    [0, 0.93, 1],
    [0.18, 0.75, 0.16],
    [0.42, 0.58, 0.16],
    [0.66, 0.42, 0.16],
    [0.84, 0.25, 0.16],
  ]),
  background("towers", [
    [0, 0.93, 0.4],
    [0.6, 0.93, 0.4],
    [0.25, 0.55, 0.03, 0.4],
    [0.72, 0.45, 0.03, 0.5],
    [0.06, 0.7, 0.14],
    [0.3, 0.5, 0.22],
    [0.48, 0.3, 0.24],
    [0.8, 0.6, 0.14],
  ]),
  background("room", [
    [0, 0, 1],
    [0, 0.97, 1],
    [0, 0, 0.02, 1],
    [0.98, 0, 0.02, 1],
    [0.25, 0.25, 0.02, 0.5],
    [0.5, 0.0, 0.02, 0.45],
    [0.5, 0.65, 0.02, 0.35],
    [0.75, 0.25, 0.02, 0.5],
    [0.25, 0.5, 0.2],
  ]),
];

/** A starter thing's cells, `side` by `side`, inked where `inside(x, y)` holds for x, y in 0..1. */
function shape(
  color: KeyColor,
  size: number,
  side: number,
  inside: (x: number, y: number) => boolean,
): ShelfSticker {
  const code = keyColorCode(color);
  const cells = new Uint8Array(side * side).fill(EMPTY_CELL);
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++)
      if (inside((x + 0.5) / side, (y + 0.5) / side)) cells[y * side + x] = code;
  return {
    color,
    box: { x: 0, y: 0, width: side, height: side },
    cells,
    size,
    level: STARTER,
    savedAt: 0,
    starred: false,
  };
}

/** Distance from (x, y) to (cx, cy). */
const dist = (x: number, y: number, cx: number, cy: number): number => Math.hypot(x - cx, y - cy);

/** Whether (x, y) is inside a five-pointed star in the unit square. */
function inStar(x: number, y: number): boolean {
  const angle = Math.atan2(y - 0.55, x - 0.5) + Math.PI / 2;
  const r = dist(x, y, 0.5, 0.55);
  // The star's edge swings between 0.22 and 0.5 from its middle, five times round.
  const turn = ((((angle / (2 * Math.PI)) * 5) % 1) + 1) % 1;
  const t = Math.abs(turn - 0.5) * 2;
  return r < 0.22 + 0.26 * t ** 2;
}

/**
 * The starter things: a hero with eyes, a star goal, spiky danger and a
 * box. Each plays as its color; the kid can stamp it at any size.
 */
export const STARTER_THINGS: readonly ShelfSticker[] = [
  // A round hero; its eyes are holes, as a kid draws details in the shape's own color.
  shape("green", 0.08, 48, (x, y) => {
    const body = dist(x, y, 0.5, 0.55) < 0.45;
    const eye = dist(x, y, 0.35, 0.45) < 0.08 || dist(x, y, 0.65, 0.45) < 0.08;
    return body && !eye;
  }),
  shape("blue", 0.07, 48, inStar),
  // Three spikes on a base.
  shape("red", 0.1, 48, (x, y) => {
    if (y > 0.8) return true;
    const off = Math.abs(((x * 3) % 1) - 0.5) * 2;
    return y > 0.2 + 0.6 * off;
  }),
  // A solid box with rounded corners.
  shape(
    "purple",
    0.08,
    48,
    (x, y) =>
      dist(x, y, Math.min(0.85, Math.max(0.15, x)), Math.min(0.85, Math.max(0.15, y))) < 0.12,
  ),
];
