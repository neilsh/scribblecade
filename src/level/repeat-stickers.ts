import { readAs, type Sticker } from "./stickers";
import { EMPTY_CELL } from "./level-map";

/** Stickers are compared shrunk to this many cells across and down. */
const GRID = 32;
/** Two drawings of one thing have aspect ratios at most this far apart, as a share. */
const MAX_ASPECT_GAP = 0.15;
/** Two drawings of one thing overlap by at least this much, shrunk to the grid. */
const MIN_OVERLAP = 0.8;
/** A sticker from the same level overlapping a new one by more than this share of the new one's box is it. */
const SAME_LEVEL_OVERLAP = 0.5;

/** A sticker on the shelf: where it came from, when, and whether it is starred. */
export interface ShelfSticker extends Sticker {
  readonly level: string;
  readonly savedAt: number;
  readonly starred: boolean;
  /** Hidden by the kid, or by the cap on unstarred stickers; kept, not shown. */
  readonly hidden?: boolean;
}

/** Unstarred stickers shown at most; older ones beyond this are hidden. */
const MAX_UNSTARRED = 100;

/**
 * Hides the oldest unstarred stickers beyond `max` shown ones. Starred
 * stickers always stay; nothing is deleted.
 */
export function capShelf(
  shelf: readonly ShelfSticker[],
  max: number = MAX_UNSTARRED,
): ShelfSticker[] {
  const shown = shelf.filter((sticker) => !sticker.starred && sticker.hidden !== true);
  if (shown.length <= max) return [...shelf];
  const oldest = new Set(
    // oxlint-disable-next-line unicorn/no-array-sort -- sorts a fresh copy; the app lib lacks toSorted
    [...shown].sort((a, b) => a.savedAt - b.savedAt).slice(0, shown.length - max),
  );
  return shelf.map((sticker) => (oldest.has(sticker) ? { ...sticker, hidden: true } : sticker));
}

/**
 * `shelf` with `target` changed by `change`; the others as they were.
 * `target` is found by where and when it was drawn, not as the same object,
 * so a change made to one copy of the shelf applies to a fresh read of it.
 */
export function changeSticker(
  shelf: readonly ShelfSticker[],
  target: ShelfSticker,
  change:
    | Partial<Pick<ShelfSticker, "starred" | "hidden">>
    | ((sticker: ShelfSticker) => ShelfSticker),
): ShelfSticker[] {
  return shelf.map((sticker) =>
    sameSticker(sticker, target)
      ? typeof change === "function"
        ? change(sticker)
        : { ...sticker, ...change }
      : sticker,
  );
}

/** Whether `a` and `b` are one sticker, maybe changed or read again. */
export function sameSticker(a: ShelfSticker, b: ShelfSticker): boolean {
  return (
    a.level === b.level &&
    a.savedAt === b.savedAt &&
    readAs(a) === readAs(b) &&
    a.box.x === b.box.x &&
    a.box.y === b.box.y
  );
}

/**
 * Whether `a` and `b` are the same drawn thing: the same level re-saved
 * with a thing of the same color where it was, or the same drawing in a new photo, which
 * looks alike shrunk to a small grid (see `sameShape`).
 */
export function isRepeat(a: ShelfSticker, b: ShelfSticker): boolean {
  if (a.level === b.level && readAs(a) === readAs(b) && sameSpot(a, b)) return true;
  return sameShape(a, b);
}

/**
 * Adds `incoming` to `shelf`, replacing a repeat of it (see `isRepeat`):
 * the newer one wins, and a star carries over.
 */
export function addToShelf(shelf: readonly ShelfSticker[], incoming: ShelfSticker): ShelfSticker[] {
  const repeats = shelf.filter((old) => isRepeat(old, incoming));
  const kept = shelf.filter((old) => !repeats.includes(old));
  const starred = incoming.starred || repeats.some((old) => old.starred);
  return [...kept, { ...incoming, starred }];
}

/** Whether `old`'s box overlaps `fresh`'s by more than half of `fresh`'s. */
function sameSpot(old: Sticker, fresh: Sticker): boolean {
  const a = old.box;
  const b = fresh.box;
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 && w * h > SAME_LEVEL_OVERLAP * b.width * b.height;
}

/**
 * Whether `a` and `b` look alike: the same color, aspect ratios within
 * `MAX_ASPECT_GAP`, and their ink, shrunk to `GRID` by `GRID`, overlapping
 * by `MIN_OVERLAP` or more (shared cells over cells in either).
 */
export function sameShape(a: Sticker, b: Sticker): boolean {
  if (readAs(a) !== readAs(b)) return false;
  if (!a.box.width || !a.box.height || !b.box.width || !b.box.height) return false;
  const aspectA = a.box.width / a.box.height;
  const aspectB = b.box.width / b.box.height;
  if (Math.max(aspectA, aspectB) / Math.min(aspectA, aspectB) > 1 + MAX_ASPECT_GAP) return false;
  return overlap(shrink(a), shrink(b)) >= MIN_OVERLAP;
}

/** Shared cells over cells in either. */
function overlap(a: Uint8Array, b: Uint8Array): number {
  let both = 0;
  let either = 0;
  for (let i = 0; i < a.length; i++) {
    const inA = a[i] === 1;
    const inB = b[i] === 1;
    if (inA && inB) both++;
    if (inA || inB) either++;
  }
  return either === 0 ? 0 : both / either;
}

/** The sticker's ink on a `GRID` by `GRID` grid: 1 where at least a quarter of a grid cell is ink. */
function shrink({ box, cells }: Sticker): Uint8Array {
  const out = new Uint8Array(GRID * GRID);
  for (let gy = 0; gy < GRID; gy++) {
    const y0 = Math.floor((gy * box.height) / GRID);
    const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * box.height) / GRID));
    for (let gx = 0; gx < GRID; gx++) {
      const x0 = Math.floor((gx * box.width) / GRID);
      const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * box.width) / GRID));
      let ink = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) if (cells[y * box.width + x] !== EMPTY_CELL) ink++;
      }
      out[gy * GRID + gx] = ink * 4 >= (x1 - x0) * (y1 - y0) ? 1 : 0;
    }
  }
  return out;
}

/**
 * The shelf with a level's stickers added (repeats replaced, a star kept)
 * and capped. Collect them from the map as read (see `collectStickers`), so
 * what the kid stamps or paints isn't collected again.
 */
export function keepLevelStickers(
  shelf: readonly ShelfSticker[],
  stickers: readonly Sticker[],
  level: string,
  savedAt: number,
): ShelfSticker[] {
  let next = [...shelf];
  for (const sticker of stickers) {
    next = addToShelf(next, { ...sticker, level, savedAt, starred: false });
  }
  return capShelf(next);
}
