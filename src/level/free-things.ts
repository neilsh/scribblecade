import { type Entity, findEntities } from "./entities";
import { EMPTY_CELL, KEY_COLORS, type KeyColor, keyColorCode, type LevelMap } from "./level-map";
import { cutSticker, type Sticker, stickerSized } from "./stickers";

/** The things on a Make things page, and the map they were cut from. */
export interface FreeThings {
  readonly things: Sticker[];
  /** Each thing's cells in its type's key color; everything else empty. */
  readonly map: LevelMap;
}

/**
 * The things drawn on a page in any colors (docs/spec.md, Make things):
 * every cell with ink, in a key color (`map`) or not (`ink`, 1 where there is
 * ink), joined into things as entities are, black outlines included. Each
 * thing is sized as the shelf's stickers are and typed by the key color most
 * of its colored cells read as, or Hero when none do.
 */
export function freeColorThings(map: LevelMap, ink: Uint8Array): FreeThings {
  const { width, height } = map;
  ink = withoutEdgeInk(map, ink);
  const all: LevelMap = {
    width,
    height,
    // Any one code: findEntities joins cells of one color.
    cells: map.cells.map((code, i) =>
      code !== EMPTY_CELL || ink[i] === 1 ? keyColorCode("green") : EMPTY_CELL,
    ),
  };
  const out = new Uint8Array(width * height).fill(EMPTY_CELL);
  const things: Entity[] = [];
  for (const blob of findEntities(all, "green")) {
    if (!stickerSized(map, blob.bounds, blob.cells.length)) continue;
    const color = typeOf(map, blob.cells);
    const code = keyColorCode(color);
    for (const i of blob.cells) out[i] = code;
    things.push({ ...blob, color });
  }
  const thingMap = { width, height, cells: out };
  return {
    map: thingMap,
    things: things.map((thing) => cutSticker(thingMap, thing)),
  };
}

/** The key color, black aside, most of `cells` read as; green when none. */
function typeOf(map: LevelMap, cells: readonly number[]): KeyColor {
  const votes = new Map<number, number>();
  const black = keyColorCode("black");
  for (const i of cells) {
    const code = map.cells[i] ?? EMPTY_CELL;
    if (code !== EMPTY_CELL && code !== black) votes.set(code, (votes.get(code) ?? 0) + 1);
  }
  let best: KeyColor = "green";
  let most = 0;
  for (const [code, count] of votes) {
    if (count > most) {
      most = count;
      best = KEY_COLORS[code - 1] ?? "green";
    }
  }
  return best;
}

/**
 * `ink` without off-key ink joined to the page's edge, such as a shadow or
 * the page's own edge left gray: joined to a drawing, it would make the
 * drawing touch the edge, and so be dropped.
 */
function withoutEdgeInk(map: LevelMap, ink: Uint8Array): Uint8Array {
  const { width, height } = map;
  const out = ink.slice();
  const offKey = (i: number): boolean => out[i] === 1 && map.cells[i] === EMPTY_CELL;
  const stack: number[] = [];
  for (let x = 0; x < width; x++) stack.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y++) stack.push(y * width, y * width + width - 1);
  for (let i = stack.pop(); i !== undefined; i = stack.pop()) {
    if (!offKey(i)) continue;
    out[i] = 0;
    const x = i % width;
    if (x > 0) stack.push(i - 1);
    if (x < width - 1) stack.push(i + 1);
    if (i >= width) stack.push(i - width);
    if (i + width < out.length) stack.push(i + width);
  }
  return out;
}
