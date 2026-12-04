import type { CellRect } from "./cell-rects";
import { EMPTY_CELL, KEY_COLORS, type KeyColor, keyColorCode, type LevelMap } from "./level-map";

/**
 * Same-color cells this many cells apart or closer belong to one entity, so
 * a stick figure's head joins its body. The tightest gap between separate
 * figures in the fixtures is about 3 cells (docs/spec.md, Measured from
 * these drawings), so this stays below it.
 */
const MERGE_GAP = 2;

/** A group of same-color cells that acts as one object. */
export interface Entity {
  readonly color: KeyColor;
  /** The smallest rectangle holding every cell. */
  readonly bounds: CellRect;
  /** Indexes into the level map's cells. */
  readonly cells: readonly number[];
}

/**
 * Groups the cells of one key color into entities: cells at most `gap`
 * empty or other-color cells apart, in any direction, join the same entity.
 * Entities come in reading order of their first cell (top to bottom, then
 * left to right).
 */
export function findEntities(map: LevelMap, color: KeyColor, gap: number = MERGE_GAP): Entity[] {
  const { width, height, cells } = map;
  const code = keyColorCode(color);
  const reach = gap + 1;
  const label = new Int32Array(cells.length).fill(-1);
  const stack: number[] = [];
  const entities: Entity[] = [];

  for (let start = 0; start < cells.length; start++) {
    if (cells[start] !== code || label[start] !== -1) continue;
    const id = entities.length;
    const members: number[] = [];
    label[start] = id;
    stack.push(start);
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    for (let i = stack.pop(); i !== undefined; i = stack.pop()) {
      members.push(i);
      const x = i % width;
      const y = (i - x) / width;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      for (let ny = Math.max(0, y - reach); ny <= Math.min(height - 1, y + reach); ny++) {
        for (let nx = Math.max(0, x - reach); nx <= Math.min(width - 1, x + reach); nx++) {
          const n = ny * width + nx;
          if (cells[n] === code && label[n] === -1) {
            label[n] = id;
            stack.push(n);
          }
        }
      }
    }
    entities.push({
      color,
      bounds: { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 },
      cells: members,
    });
  }
  return entities;
}

/**
 * The entity holding the cell at `index`, or, when that cell is empty, the
 * one with a cell nearest it within `reach` cells, so a tap beside a thin
 * line still finds it. Undefined when there is none.
 */
export function entityAt(map: LevelMap, index: number, reach = 0): Entity | undefined {
  const { width, height, cells } = map;
  const x0 = index % width;
  const y0 = (index - x0) / width;
  let best: number | undefined;
  let bestDistance = Infinity;
  for (let y = Math.max(0, y0 - reach); y <= Math.min(height - 1, y0 + reach); y++) {
    for (let x = Math.max(0, x0 - reach); x <= Math.min(width - 1, x0 + reach); x++) {
      const i = y * width + x;
      const distance = (x - x0) ** 2 + (y - y0) ** 2;
      if ((cells[i] ?? EMPTY_CELL) !== EMPTY_CELL && distance < bestDistance) {
        best = i;
        bestDistance = distance;
      }
    }
  }
  if (best === undefined || bestDistance > reach * reach) return undefined;
  const color = KEY_COLORS[(cells[best] ?? 0) - 1];
  if (!color) return undefined;
  return findEntities(map, color).find((entity) => entity.cells.includes(best));
}

/** The smallest rectangle holding every one of `cells` on a map `width` cells wide. */
export function boundsOf(cells: readonly number[], width: number): CellRect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const index of cells) {
    const x = index % width;
    const y = (index - x) / width;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  if (maxX < minX) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}
