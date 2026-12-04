import type { RedMoves } from "../platformer/rules";
import { boundsOf } from "./entities";
import { EMPTY_CELL, type LevelMap } from "./level-map";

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

/**
 * What the kid set for one entity in the editor. Each game mode reads the
 * properties it knows: in the platformer, `staysPut` makes a pushable hang
 * where it was drawn until something touches it, or (false) fall at the
 * start; missing, the level-wide rule decides.
 */
export interface EntityProps {
  readonly staysPut?: boolean;
  /** Red ink: sends a hero piece back to its start (true) or destroys it (false). */
  readonly sendsBack?: boolean;
  /** Red ink: how it moves (see `Rules.redMoves`). */
  readonly moves?: RedMoves;
  /** Red ink, as saved before `moves`: true chases, false stays. Read by `movesOf`. */
  readonly chases?: boolean;
}

/** How a red thing moves by its own setting, reading the older `chases` too. */
export function movesOf(props: EntityProps): RedMoves | undefined {
  if (props.moves !== undefined) return props.moves;
  if (props.chases === undefined) return undefined;
  return props.chases ? "chases" : "stays";
}

/**
 * Entity properties, each anchored to one cell of its entity: cell index to
 * properties. Anchoring to a cell, not an entity number, keeps a property
 * with its entity when painting elsewhere changes the entity list.
 */
export type EntityEdits = Map<number, EntityProps>;

/** Whether any property is set. */
export function hasProps(props: EntityProps): boolean {
  return Object.values(props).some((value) => value !== undefined);
}

/** The properties of the entity made of `cells`: from the first anchor among them. */
export function propsOf(
  entityEdits: ReadonlyMap<number, EntityProps>,
  cells: readonly number[],
): EntityProps {
  for (const cell of cells) {
    const props = entityEdits.get(cell);
    if (props) return props;
  }
  return {};
}

/**
 * Sets the properties of the entity made of `cells`, anchored to its first
 * cell. Properties all unset leave no anchor.
 */
export function setPropsOf(
  entityEdits: EntityEdits,
  cells: readonly number[],
  props: EntityProps,
): void {
  for (const cell of cells) entityEdits.delete(cell);
  const anchor = cells[0];
  if (anchor !== undefined && hasProps(props)) entityEdits.set(anchor, props);
}

/**
 * Paints `value` into `edits` on each of `cells`, as `paintStroke` does
 * along a stroke: one Undo step for a whole entity recolored or erased.
 */
export function paintCells(
  read: LevelMap,
  edits: Edits,
  cells: readonly number[],
  value: number,
  step?: UndoStep,
  onChange?: (index: number, value: number) => void,
): boolean {
  let changed = false;
  for (const index of cells) {
    const before = edits.get(index) ?? read.cells[index];
    if (before === undefined || before === value) continue;
    if (step && !step.has(index)) step.set(index, edits.get(index));
    onChange?.(index, value);
    if (read.cells[index] === value) edits.delete(index);
    else edits.set(index, value);
    changed = true;
  }
  return changed;
}

/**
 * Resizes the thing made of `cells` by `scale`, keeping the middle of its
 * bottom edge where it was, so a thing standing on a floor still stands
 * there. Its shape is scaled cell by cell: growing, each new cell copies
 * the cell under its middle; shrinking, a new cell gets ink if any cell it
 * covers had some, so thin lines don't vanish. New cells only go where the
 * map is empty, never over other ink or off the map. Each cell that changes
 * is recorded in `step` and passed to `onChange`, as in `paintCells`.
 * Returns the cells the thing is made of afterwards, or undefined, changing
 * nothing, when none would be left.
 */
export function resizeCells(
  read: LevelMap,
  edits: Edits,
  cells: readonly number[],
  scale: number,
  step?: UndoStep,
  onChange?: (index: number, value: number) => void,
): number[] | undefined {
  const valueAt = (index: number): number => edits.get(index) ?? read.cells[index] ?? EMPTY_CELL;
  const first = cells[0];
  if (first === undefined || !(scale > 0)) return undefined;
  const value = valueAt(first);
  if (value === EMPTY_CELL) return undefined;
  const own = new Set(cells);
  const from = boundsOf(cells, read.width);
  const width = Math.max(1, Math.round(from.width * scale));
  const height = Math.max(1, Math.round(from.height * scale));
  const left = Math.round(from.x + (from.width - width) / 2);
  const top = from.y + from.height - height;

  const next: number[] = [];
  for (let ty = 0; ty < height; ty++) {
    const y = top + ty;
    if (y < 0 || y >= read.height) continue;
    const [sy0, sy1] = sourceSpan(ty, from.height, height);
    for (let tx = 0; tx < width; tx++) {
      const x = left + tx;
      if (x < 0 || x >= read.width) continue;
      const [sx0, sx1] = sourceSpan(tx, from.width, width);
      let inked = false;
      for (let sy = sy0; sy < sy1 && !inked; sy++) {
        for (let sx = sx0; sx < sx1 && !inked; sx++) {
          inked = own.has((from.y + sy) * read.width + from.x + sx);
        }
      }
      const index = y * read.width + x;
      if (inked && (own.has(index) || valueAt(index) === EMPTY_CELL)) next.push(index);
    }
  }
  if (next.length === 0) return undefined;
  const kept = new Set(next);
  paintCells(
    read,
    edits,
    cells.filter((index) => !kept.has(index)),
    EMPTY_CELL,
    step,
    onChange,
  );
  paintCells(
    read,
    edits,
    next.filter((index) => !own.has(index)),
    value,
    step,
    onChange,
  );
  return next;
}

/**
 * The cells, from first to just past last, along one side of a thing `from`
 * cells long that new cell `at` of the resized thing, `to` cells long,
 * takes its ink from.
 */
function sourceSpan(at: number, from: number, to: number): [number, number] {
  if (to >= from) {
    const middle = Math.floor(((at + 0.5) * from) / to);
    return [middle, middle + 1];
  }
  return [Math.floor((at * from) / to), Math.floor(((at + 1) * from) / to)];
}
