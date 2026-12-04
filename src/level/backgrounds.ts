import { EMPTY_CELL, keyColorCode, type LevelMap } from "./level-map";

/** A level needs at least this many black cells for its black to be kept as a background. */
const MIN_BLACK_CELLS = 1000;
/**
 * Backgrounds are compared shrunk to this many cells across and down. Black
 * is mostly thin lines, so a grid cell counts with any black in it; on the
 * platformer fixtures, flash and no-flash photos of one drawing overlap by
 * 0.89 and 0.90, the two drawings by at most 0.04 (64 across gave 0.76).
 */
const GRID = 32;
/** Two photos of one drawing's black overlap by at least this much, shrunk to the grid. */
const MIN_OVERLAP = 0.7;
/** Unstarred backgrounds shown at most; older ones beyond this are hidden. */
const MAX_UNSTARRED = 100;

const BLACK = keyColorCode("black");

/**
 * A level's black ink kept whole, to start new levels from (kids see these
 * as Worlds). Its cells are a level map's, black or empty, at the level's
 * page size.
 */
export interface Background {
  readonly id: string;
  /** The level it was last kept from. */
  readonly level: string;
  readonly savedAt: number;
  readonly map: LevelMap;
  readonly starred: boolean;
  /** Hidden by the kid, or by the cap on unstarred backgrounds; kept, not shown. */
  readonly hidden?: boolean;
}

/**
 * The black cells of `map` (a level map with the kid's edits applied) as a
 * map of their own, or undefined when there are too few to be a background.
 */
export function blackOf(map: LevelMap): LevelMap | undefined {
  const cells = new Uint8Array(map.cells.length);
  let count = 0;
  for (let i = 0; i < cells.length; i++) {
    if (map.cells[i] !== BLACK) continue;
    cells[i] = BLACK;
    count++;
  }
  return count < MIN_BLACK_CELLS ? undefined : { width: map.width, height: map.height, cells };
}

/** Shrunk grids, worked out once per map. */
const grids = new WeakMap<LevelMap, Uint8Array>();

/** The map's black on a `GRID` by `GRID` grid: 1 where any of a grid cell is black. */
function shrink(map: LevelMap): Uint8Array {
  const known = grids.get(map);
  if (known) return known;
  const { width, height, cells } = map;
  const out = new Uint8Array(GRID * GRID);
  for (let gy = 0; gy < GRID; gy++) {
    const y0 = Math.floor((gy * height) / GRID);
    const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * height) / GRID));
    for (let gx = 0; gx < GRID; gx++) {
      const x0 = Math.floor((gx * width) / GRID);
      const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * width) / GRID));
      let ink = 0;
      for (let y = y0; y < y1 && ink === 0; y++) {
        for (let x = x0; x < x1; x++) if (cells[y * width + x] === BLACK) ink = 1;
      }
      out[gy * GRID + gx] = ink;
    }
  }
  grids.set(map, out);
  return out;
}

/**
 * How alike two maps' black is: shrunk to `GRID` by `GRID`, shared cells
 * over cells in either.
 */
export function blackOverlap(a: LevelMap, b: LevelMap): number {
  const ga = shrink(a);
  const gb = shrink(b);
  let both = 0;
  let either = 0;
  for (let i = 0; i < ga.length; i++) {
    const inA = ga[i] === 1;
    const inB = gb[i] === 1;
    if (inA && inB) both++;
    if (inA || inB) either++;
  }
  return either === 0 ? 0 : both / either;
}

/** Whether two maps hold the same drawing's black, maybe from another photo. */
function sameBlack(a: LevelMap, b: LevelMap): boolean {
  return blackOverlap(a, b) >= MIN_OVERLAP;
}

/**
 * The backgrounds once `level` is saved with `map` (its edits applied).
 * Each level keeps at most one background, replaced when it is saved
 * again. Black that matches another level's background (a new photo of
 * the same drawing, or a level started from it and left as it was) adds
 * nothing: that one stays, so there are no copies.
 */
export function keepLevelBackground(
  backgrounds: readonly Background[],
  map: LevelMap,
  level: string,
  savedAt: number,
  newId: () => string,
): Background[] {
  const black = blackOf(map);
  const own = backgrounds.find((background) => background.level === level);
  const others = backgrounds.filter((background) => background !== own);
  if (!black) return capBackgrounds(others);
  const twin = others.find((background) => sameBlack(background.map, black));
  if (twin) {
    // This level's own one, if any, is now a copy: its star goes to the twin.
    // A hidden twin, drawn again, comes back as new.
    const star = own?.starred && !twin.starred ? { starred: true } : {};
    const back = twin.hidden ? { hidden: false, savedAt } : {};
    return capBackgrounds(changeBackground(others, twin, { ...star, ...back }));
  }
  const kept: Background = {
    id: own?.id ?? newId(),
    level,
    savedAt,
    map: black,
    starred: own?.starred ?? false,
    ...(own?.hidden ? { hidden: true } : {}),
  };
  return capBackgrounds([...others, kept]);
}

/**
 * Adds backgrounds read from an export file: one whose id or black is
 * already kept is left out, so importing never makes copies.
 */
export function mergeBackgrounds(
  backgrounds: readonly Background[],
  incoming: readonly Background[],
): Background[] {
  const merged = [...backgrounds];
  for (const background of incoming) {
    const repeat = merged.some(
      (kept) => kept.id === background.id || sameBlack(kept.map, background.map),
    );
    if (!repeat) merged.push(background);
  }
  return capBackgrounds(merged);
}

/**
 * Hides the oldest unstarred backgrounds beyond `max` shown ones. Starred
 * backgrounds always stay; nothing is deleted.
 */
export function capBackgrounds(
  backgrounds: readonly Background[],
  max: number = MAX_UNSTARRED,
): Background[] {
  const shown = backgrounds.filter((b) => !b.starred && b.hidden !== true);
  if (shown.length <= max) return [...backgrounds];
  const oldest = new Set(
    // oxlint-disable-next-line unicorn/no-array-sort -- sorts a fresh copy; the app lib lacks toSorted
    [...shown].sort((a, b) => a.savedAt - b.savedAt).slice(0, shown.length - max),
  );
  return backgrounds.map((b) => (oldest.has(b) ? { ...b, hidden: true } : b));
}

/** `backgrounds` with the one whose id is `target`'s changed by `change`. */
export function changeBackground(
  backgrounds: readonly Background[],
  target: Pick<Background, "id">,
  change: Partial<Pick<Background, "starred" | "hidden" | "savedAt">>,
): Background[] {
  return backgrounds.map((b) => (b.id === target.id ? { ...b, ...change } : b));
}

/** The backgrounds a kid sees: not hidden, starred first, then newest. */
export function shownBackgrounds(backgrounds: readonly Background[]): Background[] {
  return (
    backgrounds
      .filter((b) => b.hidden !== true)
      // oxlint-disable-next-line unicorn/no-array-sort -- sorts a fresh copy; the app lib lacks toSorted
      .sort((a, b) => Number(b.starred) - Number(a.starred) || b.savedAt - a.savedAt)
  );
}

/** A background's cells as runs, empty first, then black, and so on: compact for export files. */
export function toRuns(map: LevelMap): number[] {
  const runs: number[] = [];
  let black = false;
  let run = 0;
  for (const cell of map.cells) {
    if ((cell === BLACK) === black) {
      run++;
      continue;
    }
    runs.push(run);
    black = !black;
    run = 1;
  }
  runs.push(run);
  return runs;
}

/** Cells back from `toRuns`, or undefined when the runs don't fill `width` by `height`. */
export function fromRuns(
  width: number,
  height: number,
  runs: readonly unknown[],
): LevelMap | undefined {
  const cells = new Uint8Array(width * height).fill(EMPTY_CELL);
  let at = 0;
  let black = false;
  for (const run of runs) {
    if (typeof run !== "number" || !Number.isInteger(run) || run < 0) return undefined;
    if (at + run > cells.length) return undefined;
    if (black) cells.fill(BLACK, at, at + run);
    at += run;
    black = !black;
  }
  return at === cells.length ? { width, height, cells } : undefined;
}
