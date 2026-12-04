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
}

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
 */
export function photoLook(page: RgbaImage, read: LevelMap, map: LevelMap): Look {
  if (read.width !== map.width || read.height !== map.height) {
    throw new Error("The read map and the played map must be the same size.");
  }
  const { width, height, data } = page;
  const out = new Uint8ClampedArray(width * height * 4);
  const columns = cellIndexes(width, map.width);
  const rows = cellIndexes(height, map.height);
  for (let y = 0; y < height; y++) {
    const row = (rows[y] ?? 0) * map.width;
    for (let x = 0; x < width; x++) {
      const cell = row + (columns[x] ?? 0);
      const code = map.cells[cell] ?? EMPTY_CELL;
      if (code === EMPTY_CELL) continue;
      const i = (y * width + x) * 4;
      if (code !== read.cells[cell]) {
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
  return { image: { width, height, data: out }, columns: map.width, rows: map.height };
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
  { image: look, columns, rows }: Look,
  pageWidth: number,
  pageHeight: number,
  rects: readonly Rect[],
  at: { readonly x: number; readonly y: number },
): LookPiece | undefined {
  const sx = look.width / pageWidth;
  const sy = look.height / pageHeight;
  // Each rectangle's cells, then the pixels in them, in whole numbers so
  // that pixels split between cells exactly as in `photoLook`.
  const across = (x: number) =>
    firstPixel(Math.round((x * columns) / pageWidth), columns, look.width);
  const down = (y: number) => firstPixel(Math.round((y * rows) / pageHeight), rows, look.height);
  const spans = rects.map((rect) => ({
    x0: across(rect.x),
    x1: across(rect.x + rect.width),
    y0: down(rect.y),
    y1: down(rect.y + rect.height),
  }));
  const shown = spans.filter((span) => span.x0 < span.x1 && span.y0 < span.y1);
  if (shown.length === 0) return undefined;
  const left = Math.min(...shown.map((span) => span.x0));
  const top = Math.min(...shown.map((span) => span.y0));
  const width = Math.max(...shown.map((span) => span.x1)) - left;
  const height = Math.max(...shown.map((span) => span.y1)) - top;
  const data = new Uint8ClampedArray(width * height * 4);
  for (const span of shown) {
    for (let y = span.y0; y < span.y1; y++) {
      const from = (y * look.width + span.x0) * 4;
      data.set(
        look.data.subarray(from, from + (span.x1 - span.x0) * 4),
        ((y - top) * width + span.x0 - left) * 4,
      );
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
