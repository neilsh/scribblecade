import type { KeyColor, LevelMap } from "./level-map";
import { keyColorCode } from "./level-map";

/** An axis-aligned rectangle of whole cells, from its top-left cell. */
export interface CellRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Covers every cell of one key color with non-overlapping rectangles,
 * greedily: each rectangle grows right as far as it can, then down while the
 * whole row below matches. Used to build colliders from cells.
 */
export function mergeCellRects(map: LevelMap, color: KeyColor): CellRect[] {
  const { width, height, cells } = map;
  const code = keyColorCode(color);
  const taken = new Uint8Array(cells.length);
  const isFree = (x: number, y: number): boolean => {
    const i = y * width + x;
    return cells[i] === code && taken[i] === 0;
  };

  const rects: CellRect[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isFree(x, y)) continue;
      let right = x + 1;
      while (right < width && isFree(right, y)) right++;
      let bottom = y + 1;
      while (bottom < height && rowIsFree(isFree, x, right, bottom)) bottom++;
      for (let row = y; row < bottom; row++) {
        taken.fill(1, row * width + x, row * width + right);
      }
      rects.push({ x, y, width: right - x, height: bottom - y });
    }
  }
  return rects;
}

function rowIsFree(
  isFree: (x: number, y: number) => boolean,
  left: number,
  right: number,
  y: number,
): boolean {
  for (let x = left; x < right; x++) {
    if (!isFree(x, y)) return false;
  }
  return true;
}

/**
 * Bounding boxes of the separate pieces of one key color. Cells that touch,
 * diagonals included, belong to the same piece. Pieces come in reading
 * order of their first cell (top to bottom, then left to right).
 */
export function pieceBounds(map: LevelMap, color: KeyColor): CellRect[] {
  const { width, height, cells } = map;
  const code = keyColorCode(color);
  const seen = new Uint8Array(cells.length);
  const stack: number[] = [];
  const pieces: CellRect[] = [];

  for (let start = 0; start < cells.length; start++) {
    if (cells[start] !== code || seen[start] === 1) continue;
    seen[start] = 1;
    stack.push(start);
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    for (let i = stack.pop(); i !== undefined; i = stack.pop()) {
      const x = i % width;
      const y = (i - x) / width;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const n = ny * width + nx;
          if (cells[n] === code && seen[n] === 0) {
            seen[n] = 1;
            stack.push(n);
          }
        }
      }
    }
    pieces.push({ x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 });
  }
  return pieces;
}
