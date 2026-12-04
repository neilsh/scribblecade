import type { Edits } from "./edits";
import { EMPTY_CELL, type LevelMap } from "./level-map";

/**
 * A level map as JSON text, for golden tests and saved levels. Version 0 is
 * unstable: it may change without a migration until saving ships.
 * Each row is run-length coded with the `levelMapFromRows` letters, for
 * example `"12.3k"` is twelve empty cells then three black ones.
 */
export interface LevelFile {
  readonly format: "scribblecade-level";
  readonly version: 0;
  readonly unstable: true;
  readonly width: number;
  readonly height: number;
  readonly rows: readonly string[];
  /** The kid's fixes as `[cell index, value]` pairs (see `Edits`). */
  readonly edits: readonly (readonly [number, number])[];
}

/** A level map with the fixes made to it. */
export interface Level {
  readonly map: LevelMap;
  readonly edits: Edits;
}

const LETTERS: readonly string[] = [".", "k", "g", "b", "r", "p"];

function letterValue(letter: string): number | undefined {
  const index = LETTERS.indexOf(letter);
  return index < 0 ? undefined : index;
}

/** Codes a level as a level file. */
export function toLevelFile({ map, edits }: Level): LevelFile {
  const rows: string[] = [];
  for (let y = 0; y < map.height; y++) {
    let row = "";
    let x = 0;
    while (x < map.width) {
      const value = map.cells[y * map.width + x] ?? EMPTY_CELL;
      let run = 1;
      while (x + run < map.width && map.cells[y * map.width + x + run] === value) run++;
      const letter = LETTERS[value];
      if (letter === undefined) throw new Error(`Unknown cell value ${String(value)}.`);
      row += (run > 1 ? String(run) : "") + letter;
      x += run;
    }
    rows.push(row);
  }
  return {
    format: "scribblecade-level",
    version: 0,
    unstable: true,
    width: map.width,
    height: map.height,
    rows,
    // oxlint-disable-next-line unicorn/no-array-sort -- sorts a fresh copy; the app lib lacks toSorted
    edits: [...edits].sort((a, b) => a[0] - b[0]),
  };
}

/** Reads a level file back into a level. Throws on a malformed file. */
export function fromLevelFile(file: unknown): Level {
  if (typeof file !== "object" || file === null) throw new Error("Not a level file.");
  const { format, version, unstable, width, height, rows, edits } = file as Partial<
    Record<keyof LevelFile, unknown>
  >;
  if (format !== "scribblecade-level" || version !== 0 || unstable !== true)
    throw new Error("Not a level file.");
  if (typeof width !== "number" || typeof height !== "number" || !Array.isArray(rows)) {
    throw new Error("A level file needs width, height and rows.");
  }
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error("A level file needs a positive whole width and height.");
  }
  if (rows.length !== height) throw new Error(`Expected ${String(height)} rows.`);
  const cells = new Uint8Array(width * height);
  rows.forEach((row: unknown, y) => {
    if (typeof row !== "string") throw new Error(`Row ${String(y)} is not text.`);
    let x = 0;
    for (const [, count, letter] of row.matchAll(/([1-9]\d*)?(.)/gu)) {
      const value = letterValue(letter ?? "");
      if (value === undefined)
        throw new Error(`Unknown cell "${letter ?? ""}" in row ${String(y)}.`);
      const run = count ? Number(count) : 1;
      if (x + run > width) throw new Error(`Row ${String(y)} is too long.`);
      cells.fill(value, y * width + x, y * width + x + run);
      x += run;
    }
    if (x !== width)
      throw new Error(`Row ${String(y)} has ${String(x)} cells; expected ${String(width)}.`);
  });
  const fixes: Edits = new Map();
  if (!Array.isArray(edits)) throw new Error("A level file needs edits.");
  for (const edit of edits as unknown[]) {
    const [index, value] = Array.isArray(edit) ? (edit as unknown[]) : [];
    if (!isWhole(index) || !isWhole(value) || index >= cells.length || value >= LETTERS.length) {
      throw new Error("A level file has a bad edit.");
    }
    fixes.set(index, value);
  }
  return { map: { width, height, cells }, edits: fixes };
}

function isWhole(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}
