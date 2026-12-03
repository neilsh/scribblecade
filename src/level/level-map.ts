/**
 * The five marker colors the app reads. A level map stores these, never
 * roles: each game mode decides what a color means (docs/adr/0003).
 */
export const KEY_COLORS = ["black", "green", "blue", "red", "purple"] as const;

export type KeyColor = (typeof KEY_COLORS)[number];

/** Cell value for a cell with no key color. */
export const EMPTY_CELL = 0;

/**
 * A grid of cells over the flattened page, stored row by row from the top
 * left. Each cell holds `EMPTY_CELL` or a key color's code (see
 * `keyColorCode`).
 */
export interface LevelMap {
  readonly width: number;
  readonly height: number;
  readonly cells: Uint8Array;
}

/** The cell value for a key color: its index in `KEY_COLORS` plus one. */
export function keyColorCode(color: KeyColor): number {
  return KEY_COLORS.indexOf(color) + 1;
}

const ROW_CHARACTERS: Readonly<Record<string, number>> = {
  ".": EMPTY_CELL,
  k: keyColorCode("black"),
  g: keyColorCode("green"),
  b: keyColorCode("blue"),
  r: keyColorCode("red"),
  p: keyColorCode("purple"),
};

/**
 * Builds a level map from text rows, for hand-made levels and tests.
 * `.` is empty, `k` black, `g` green, `b` blue, `r` red and `p` purple.
 * Every row must have the same length.
 */
export function levelMapFromRows(rows: readonly string[]): LevelMap {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  if (width === 0) {
    throw new Error("A level map needs at least one cell.");
  }
  const cells = new Uint8Array(width * height);
  rows.forEach((row, y) => {
    if (row.length !== width) {
      throw new Error(
        `Row ${String(y)} has ${String(row.length)} cells; expected ${String(width)}.`,
      );
    }
    for (let x = 0; x < width; x++) {
      const value = ROW_CHARACTERS[row.charAt(x)];
      if (value === undefined) {
        throw new Error(`Unknown cell "${row.charAt(x)}" at ${String(x)},${String(y)}.`);
      }
      cells[y * width + x] = value;
    }
  });
  return { width, height, cells };
}
