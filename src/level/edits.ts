import type { LevelMap } from "./level-map";

/**
 * A kid's fixes to a level map, kept apart from what the vision pipeline
 * read: cell index to the cell value to use instead (`EMPTY_CELL` erases).
 * A cell whose fix matches what was read has no entry, so edits stay sparse.
 */
export type Edits = Map<number, number>;

/** A point on a level map, in cells: (0, 0) is the top-left corner of the first cell. */
interface CellPoint {
  readonly x: number;
  readonly y: number;
}

/** The read map with the edits laid over it, as a new map. */
export function applyEdits(read: LevelMap, edits: ReadonlyMap<number, number>): LevelMap {
  const cells = read.cells.slice();
  for (const [index, value] of edits) {
    if (index >= 0 && index < cells.length) cells[index] = value;
  }
  return { width: read.width, height: read.height, cells };
}

/**
 * What a stroke changed, to undo it: each cell's edit before the stroke
 * first touched it (`undefined` when it had none).
 */
export type UndoStep = Map<number, number | undefined>;

/**
 * Paints `value` into `edits` on every cell whose center lies within
 * `radius` cells of the line from `from` to `to`: one stretch of a brush
 * stroke. Each cell that changes is recorded in `step` (first change only)
 * and passed to `onChange`. Returns whether any cell changed.
 */
export function paintStroke(
  read: LevelMap,
  edits: Edits,
  from: CellPoint,
  to: CellPoint,
  radius: number,
  value: number,
  step?: UndoStep,
  onChange?: (index: number, value: number) => void,
): boolean {
  const left = Math.max(0, Math.floor(Math.min(from.x, to.x) - radius));
  const right = Math.min(read.width - 1, Math.ceil(Math.max(from.x, to.x) + radius));
  const top = Math.max(0, Math.floor(Math.min(from.y, to.y) - radius));
  const bottom = Math.min(read.height - 1, Math.ceil(Math.max(from.y, to.y) + radius));
  const radius2 = radius * radius;
  let changed = false;
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      if (distanceToSegment2(x + 0.5, y + 0.5, from, to) > radius2) continue;
      const index = y * read.width + x;
      const before = edits.get(index) ?? read.cells[index];
      if (before === value) continue;
      if (step && !step.has(index)) step.set(index, edits.get(index));
      onChange?.(index, value);
      if (read.cells[index] === value) edits.delete(index);
      else edits.set(index, value);
      changed = true;
    }
  }
  return changed;
}

/**
 * Takes back one stroke: puts every cell it changed back as it was. Calls
 * `onChange` with each cell's value afterwards.
 */
export function undoStroke(
  read: LevelMap,
  edits: Edits,
  step: UndoStep,
  onChange?: (index: number, value: number) => void,
): void {
  for (const [index, before] of step) {
    if (before === undefined) edits.delete(index);
    else edits.set(index, before);
    onChange?.(index, before ?? read.cells[index] ?? 0);
  }
}

/** Squared distance from (x, y) to the line segment from `a` to `b`. */
function distanceToSegment2(x: number, y: number, a: CellPoint, b: CellPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  const t =
    length2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / length2));
  const ox = x - (a.x + t * dx);
  const oy = y - (a.y + t * dy);
  return ox * ox + oy * oy;
}
