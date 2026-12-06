import { EMPTY_CELL, KEY_COLORS, type LevelMap } from "../level/level-map";
import type { RgbaImage } from "../vision/image";
import { INK_COLORS } from "./palette";

/**
 * How dark a photo pixel's darkest channel must be, below white, to draw it
 * fully opaque: 0 to 255. Paler pixels, such as the paper showing through a
 * scribbled fill or the soft edge of a stroke, are drawn see-through, so
 * they look the same over the paper but don't hide what moves behind them.
 * Every anchor in the default color key is darker than this.
 */
const OPAQUE_BELOW_WHITE = 128;

/**
 * A picture of the ink spread over the whole page, and the level map's cell
 * grid it was made over, so that pieces cut from it (see `cutLook`) split
 * pixels between cells exactly as it did.
 */
export interface Look {
  readonly image: RgbaImage;
  /** Cells across and down the level map. */
  readonly columns: number;
  readonly rows: number;
  /**
   * The cell each pixel's ink belongs to, by cell index, or -1 for none.
   * Usually the cell the pixel lies in, but ink spilling into a paper cell
   * belongs to the ink cell beside it (see `photoLook`). Without it, every
   * pixel belongs to the cell it lies in.
   */
  readonly owners?: Int32Array;
}

/**
 * How dark a pixel in a paper cell must be, as a share of
 * `OPAQUE_BELOW_WHITE`, to join the ink cell beside it: about as dark as
 * the vision pipeline needs to call a pixel ink.
 */
const MIN_SPILL = 0.5;

/** Neighbor offsets, sides before corners, so a side wins a tie. */
const NEIGHBORS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
] as const;

/**
 * How the ink looks, as the kid drew it: a picture of the whole page, the
 * same size as `page`, holding the marker's own pixels from the photo
 * wherever `map` has ink.
 *
 * - `page` is the flattened page with its light evened out (see
 *   `normalizeLight`), so paper is white and ink keeps its shades without a
 *   shadow or a flash glare.
 * - `read` is the level map the vision pipeline read from it, and `map` the
 *   one being played, with the kid's edits. Where they agree, the photo's
 *   pixels show; a cell the kid painted is drawn flat in its key color's
 *   ink, since the photo has no ink there; an empty cell stays clear.
 *
 * Photo pixels fade to clear as they get closer to white paper (see
 * `OPAQUE_BELOW_WHITE`), keeping exactly the photo's shade over white.
 *
 * Shapes follow the marker's own edge, not the cell grid: a dark enough
 * pixel in a cell read as paper (see `MIN_SPILL`) joins the nearest ink cell among
 * the eight beside it, if that cell is as the photo read it, and moves with
 * it. The level map, and so the physics, stay on the cell grid.
 */
export function photoLook(
  page: RgbaImage,
  read: LevelMap,
  map: LevelMap,
  stamped?: StampInk,
): Look {
  if (read.width !== map.width || read.height !== map.height) {
    throw new Error("The read map and the played map must be the same size.");
  }
  const { width, height, data } = page;
  const out = new Uint8ClampedArray(width * height * 4);
  const columns = cellIndexes(width, map.width);
  const rows = cellIndexes(height, map.height);
  const owners = new Int32Array(width * height).fill(-1);
  for (let y = 0; y < height; y++) {
    const cy = rows[y] ?? 0;
    for (let x = 0; x < width; x++) {
      const cx = columns[x] ?? 0;
      let cell = cy * map.width + cx;
      let code = map.cells[cell] ?? EMPTY_CELL;
      const i = (y * width + x) * 4;
      if (code === EMPTY_CELL) {
        // Ink the kid erased stays erased.
        if ((read.cells[cell] ?? EMPTY_CELL) !== EMPTY_CELL) continue;
        const darkest = Math.min(data[i] ?? 255, data[i + 1] ?? 255, data[i + 2] ?? 255);
        if (255 - darkest < MIN_SPILL * OPAQUE_BELOW_WHITE) continue;
        const px = ((x + 0.5) * map.width) / width;
        const py = ((y + 0.5) * map.height) / height;
        cell = spillOwner(map, read, cx, cy, px, py);
        if (cell < 0) continue;
        code = map.cells[cell] ?? EMPTY_CELL;
      }
      owners[y * width + x] = cell;
      if (code !== read.cells[cell]) {
        // A stamped sticker's own ink, in its real colors.
        if (stamped?.codes[cell] === code) {
          out.set(stamped.image.data.subarray(i, i + 4), i);
          continue;
        }
        const color = INK_COLORS[KEY_COLORS[code - 1] ?? "black"];
        out[i] = color >> 16;
        out[i + 1] = (color >> 8) & 0xff;
        out[i + 2] = color & 0xff;
        out[i + 3] = 255;
        continue;
      }
      const r = data[i] ?? 255;
      const g = data[i + 1] ?? 255;
      const b = data[i + 2] ?? 255;
      const alpha = Math.min(1, (255 - Math.min(r, g, b)) / OPAQUE_BELOW_WHITE);
      if (alpha <= 0) continue;
      // The color that, this see-through over white, gives the photo's shade.
      out[i] = 255 - (255 - r) / alpha;
      out[i + 1] = 255 - (255 - g) / alpha;
      out[i + 2] = 255 - (255 - b) / alpha;
      out[i + 3] = alpha * 255;
    }
  }
  return { image: { width, height, data: out }, columns: map.width, rows: map.height, owners };
}

/**
 * Stickers' real ink stamped onto a level: a picture the same size as the
 * page, and per level map cell the key color code stamped there (0 for
 * none). `photoLook` draws a painted cell from it, in place of its flat key
 * color, while the cell still holds the code stamped there.
 */
export interface StampInk {
  readonly image: RgbaImage;
  readonly codes: Uint8Array;
}

/** Empty stamped ink for a page `width` by `height` pixels over a map of `cells` cells. */
export function emptyStampInk(width: number, height: number, cells: number): StampInk {
  return {
    image: { width, height, data: new Uint8ClampedArray(width * height * 4) },
    codes: new Uint8Array(cells),
  };
}

/** A sticker's real ink is kept at most this many pixels on its long side. */
const INK_SIDE = 256;

/**
 * The pixels of `look` in `box` (level map cells) that belong to `cells`,
 * clear elsewhere: a thing's own ink in its real colors, cut out of the
 * page. Shrunk, nearest pixel, to at most `INK_SIDE` on the long side.
 * Undefined when no pixel shows.
 */
export function cutInk(
  look: Look,
  box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  cells: ReadonlySet<number>,
): RgbaImage | undefined {
  const { image, columns, rows, owners } = look;
  const x0 = firstPixel(box.x, columns, image.width);
  const x1 = firstPixel(box.x + box.width, columns, image.width);
  const y0 = firstPixel(box.y, rows, image.height);
  const y1 = firstPixel(box.y + box.height, rows, image.height);
  const spanX = x1 - x0;
  const spanY = y1 - y0;
  if (spanX <= 0 || spanY <= 0) return undefined;
  const scale = Math.min(1, INK_SIDE / Math.max(spanX, spanY));
  const width = Math.max(1, Math.round(spanX * scale));
  const height = Math.max(1, Math.round(spanY * scale));
  const pixelColumns = cellIndexes(image.width, columns);
  const pixelRows = cellIndexes(image.height, rows);
  const data = new Uint8ClampedArray(width * height * 4);
  let any = false;
  for (let y = 0; y < height; y++) {
    const py = y0 + Math.floor(((y + 0.5) * spanY) / height);
    for (let x = 0; x < width; x++) {
      const px = x0 + Math.floor(((x + 0.5) * spanX) / width);
      const owner = owners
        ? (owners[py * image.width + px] ?? -1)
        : (pixelRows[py] ?? 0) * columns + (pixelColumns[px] ?? 0);
      if (!cells.has(owner)) continue;
      const from = (py * image.width + px) * 4;
      if ((image.data[from + 3] ?? 0) === 0) continue;
      data.set(image.data.subarray(from, from + 4), (y * width + x) * 4);
      any = true;
    }
  }
  return any ? { width, height, data } : undefined;
}

/**
 * Stamps a sticker's real `ink` onto `stamped`, a map `columns` by `rows`
 * cells: stretched over the cells `left`, `top`, `width` by `height`
 * (mirrored when `flip`), drawn only in `cells`, which get `code`.
 */
export function pasteInk(
  stamped: StampInk,
  columns: number,
  rows: number,
  ink: RgbaImage,
  place: {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
    readonly flip: boolean;
  },
  cells: readonly number[],
  code: number,
): void {
  const { image } = stamped;
  const mine = new Set(cells);
  for (const cell of cells) stamped.codes[cell] = code;
  const x0 = firstPixel(Math.max(0, place.left), columns, image.width);
  const x1 = firstPixel(Math.min(columns, place.left + place.width), columns, image.width);
  const y0 = firstPixel(Math.max(0, place.top), rows, image.height);
  const y1 = firstPixel(Math.min(rows, place.top + place.height), rows, image.height);
  const pixelColumns = cellIndexes(image.width, columns);
  const pixelRows = cellIndexes(image.height, rows);
  const across = (place.width * image.width) / columns;
  const down = (place.height * image.height) / rows;
  const startX = (place.left * image.width) / columns;
  const startY = (place.top * image.height) / rows;
  for (let y = y0; y < y1; y++) {
    const cy = pixelRows[y] ?? 0;
    const fy = Math.floor(((y + 0.5 - startY) * ink.height) / down);
    const sy = Math.min(ink.height - 1, Math.max(0, fy));
    for (let x = x0; x < x1; x++) {
      if (!mine.has(cy * columns + (pixelColumns[x] ?? 0))) continue;
      const fx = Math.floor(((x + 0.5 - startX) * ink.width) / across);
      const ix = Math.min(ink.width - 1, Math.max(0, fx));
      const sx = place.flip ? ink.width - 1 - ix : ix;
      const from = (sy * ink.width + sx) * 4;
      image.data.set(ink.data.subarray(from, from + 4), (y * image.width + x) * 4);
    }
  }
}

/**
 * The ink cell beside paper cell (`cx`, `cy`) nearest the point (`px`,
 * `py`), in cell units, that the photo read as it is played; -1 for none.
 */
function spillOwner(
  map: LevelMap,
  read: LevelMap,
  cx: number,
  cy: number,
  px: number,
  py: number,
): number {
  let best = -1;
  let bestDistance = Infinity;
  for (const [dx, dy] of NEIGHBORS) {
    const nx = cx + dx;
    const ny = cy + dy;
    if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
    const cell = ny * map.width + nx;
    const code = map.cells[cell] ?? EMPTY_CELL;
    if (code === EMPTY_CELL || code !== read.cells[cell]) continue;
    // From the point to the nearest spot in that cell.
    const ox = Math.max(nx - px, 0, px - nx - 1);
    const oy = Math.max(ny - py, 0, py - ny - 1);
    const distance = ox * ox + oy * oy;
    if (distance < bestDistance) {
      best = cell;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * The part of a look (see `photoLook`) inside some rectangles, placed in
 * world units relative to the point the rectangles move with.
 */
export interface LookPiece {
  /** Only the pixels inside the rectangles; the rest are clear. */
  readonly image: RgbaImage;
  /** Where the image's top-left corner goes, relative to that point. */
  readonly x: number;
  readonly y: number;
  /** The image's size in world units. */
  readonly width: number;
  readonly height: number;
}

/** A rectangle in world units, from its top-left corner. */
interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Cuts the pixels of `look`, spread over the whole `pageWidth` x
 * `pageHeight` page, that fall in the cells under `rects`, all in world
 * units. The rectangles' edges lie on cell edges, as merged cells' do. The
 * piece is placed relative to `at`. Undefined when no pixel falls inside.
 */
export function cutLook(
  { image: look, columns, rows, owners }: Look,
  pageWidth: number,
  pageHeight: number,
  rects: readonly Rect[],
  at: { readonly x: number; readonly y: number },
): LookPiece | undefined {
  const sx = look.width / pageWidth;
  const sy = look.height / pageHeight;
  // Each rectangle's cells, in whole numbers so that pixels split between
  // cells exactly as in `photoLook`.
  const spans = rects
    .map((rect) => ({
      c0: Math.max(0, Math.round((rect.x * columns) / pageWidth)),
      c1: Math.min(columns, Math.round(((rect.x + rect.width) * columns) / pageWidth)),
      r0: Math.max(0, Math.round((rect.y * rows) / pageHeight)),
      r1: Math.min(rows, Math.round(((rect.y + rect.height) * rows) / pageHeight)),
    }))
    .filter((span) => span.c0 < span.c1 && span.r0 < span.r1);
  if (spans.length === 0) return undefined;
  // The cells, one wider all round for ink that spilled out of them.
  const c0 = Math.max(0, Math.min(...spans.map((span) => span.c0)) - 1);
  const c1 = Math.min(columns, Math.max(...spans.map((span) => span.c1)) + 1);
  const r0 = Math.max(0, Math.min(...spans.map((span) => span.r0)) - 1);
  const r1 = Math.min(rows, Math.max(...spans.map((span) => span.r1)) + 1);
  const across = c1 - c0;
  const mine = new Uint8Array(across * (r1 - r0));
  for (const span of spans) {
    for (let r = span.r0; r < span.r1; r++) {
      const row = (r - r0) * across - c0;
      mine.fill(1, row + span.c0, row + span.c1);
    }
  }
  const owns = (cell: number): boolean => {
    const c = (cell % columns) - c0;
    const r = Math.floor(cell / columns) - r0;
    return c >= 0 && r >= 0 && c < across && r < r1 - r0 && mine[r * across + c] === 1;
  };
  const x0 = firstPixel(c0, columns, look.width);
  const x1 = firstPixel(c1, columns, look.width);
  const y0 = firstPixel(r0, rows, look.height);
  const y1 = firstPixel(r1, rows, look.height);
  const pixelColumns = cellIndexes(look.width, columns);
  const pixelRows = cellIndexes(look.height, rows);
  const span = x1 - x0;
  const kept = new Uint8Array(span * (y1 - y0));
  let left = x1;
  let right = x0;
  let top = y1;
  let bottom = y0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const owner = owners
        ? (owners[y * look.width + x] ?? -1)
        : (pixelRows[y] ?? 0) * columns + (pixelColumns[x] ?? 0);
      if (owner < 0 || !owns(owner)) continue;
      kept[(y - y0) * span + x - x0] = 1;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  if (left >= right) return undefined;
  const width = right - left;
  const height = bottom - top;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      if (kept[(y - y0) * span + x - x0] !== 1) continue;
      const from = (y * look.width + x) * 4;
      data.set(look.data.subarray(from, from + 4), ((y - top) * width + x - left) * 4);
    }
  }
  return {
    image: { width, height, data },
    x: left / sx - at.x,
    y: top / sy - at.y,
    width: width / sx,
    height: height / sy,
  };
}

/**
 * The cell each of `pixels` pixels along one axis falls in, with `cells`
 * cells spread evenly over them, by the pixel's center. Whole-number math,
 * so it agrees exactly with `firstPixel`.
 */
function cellIndexes(pixels: number, cells: number): Uint32Array {
  const out = new Uint32Array(pixels);
  for (let p = 0; p < pixels; p++) {
    out[p] = Math.min(cells - 1, Math.floor(((2 * p + 1) * cells) / (2 * pixels)));
  }
  return out;
}

/**
 * The first of `pixels` pixels along one axis that falls in `cell` or a
 * later one (see `cellIndexes`); `pixels` when none does.
 */
function firstPixel(cell: number, cells: number, pixels: number): number {
  if (cell <= 0) return 0;
  if (cell >= cells) return pixels;
  return Math.max(0, Math.ceil((2 * cell * pixels - cells) / (2 * cells)));
}
