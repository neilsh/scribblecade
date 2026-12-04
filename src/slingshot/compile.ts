import { mergeCellRects } from "../level/cell-rects";
import { findEntities } from "../level/entities";
import type { KeyColor, LevelMap } from "../level/level-map";
import type { Box } from "../platformer/compile";
import { PAGE_LONG_EDGE } from "../platformer/tuning";

/** One drawn thing: the smallest box holding it, and its cells merged into rectangles. */
export interface InkShape {
  readonly bounds: Box;
  readonly boxes: readonly Box[];
}

/**
 * A level map turned into the slingshot's world (docs/spec.md, Slingshot
 * rules table), in world units: the page's long edge is `PAGE_LONG_EDGE`
 * long, and (0, 0) is its top-left corner, y pointing down.
 */
export interface SlingshotLevel {
  readonly pageWidth: number;
  readonly pageHeight: number;
  /** Black ink, merged into rectangles: static. */
  readonly terrain: readonly Box[];
  /** Red ink, merged into rectangles: a shot that touches it is gone. */
  readonly fire: readonly Box[];
  /** One per green entity, lowest first: the order they are thrown in. */
  readonly shots: readonly InkShape[];
  /** One per blue entity. */
  readonly targets: readonly InkShape[];
  /** One per purple entity. */
  readonly blocks: readonly InkShape[];
}

/**
 * Compiles a level map for the slingshot: black is terrain, green entities
 * are shots (thrown lowest first), blue are targets, purple are blocks and
 * red is fire.
 */
export function compileSlingshot(map: LevelMap): SlingshotLevel {
  const cellSize = PAGE_LONG_EDGE / Math.max(map.width, map.height);
  const toBox = (rect: Box): Box => ({
    x: rect.x * cellSize,
    y: rect.y * cellSize,
    width: rect.width * cellSize,
    height: rect.height * cellSize,
  });
  const inkOf = (color: KeyColor): Box[] => mergeCellRects(map, color).map(toBox);
  const shapes = (color: KeyColor): InkShape[] =>
    findEntities(map, color).map((entity) => {
      const cells = new Uint8Array(map.cells.length);
      for (const index of entity.cells) cells[index] = map.cells[index] ?? 0;
      return {
        bounds: toBox(entity.bounds),
        boxes: mergeCellRects({ ...map, cells }, color).map(toBox),
      };
    });
  return {
    pageWidth: map.width * cellSize,
    pageHeight: map.height * cellSize,
    terrain: inkOf("black"),
    fire: inkOf("red"),
    // oxlint-disable-next-line unicorn/no-array-sort -- sorts a fresh array; the app lib lacks toSorted
    shots: shapes("green").sort((a, b) => bottomOf(b) - bottomOf(a)),
    targets: shapes("blue"),
    blocks: shapes("purple"),
  };
}

function bottomOf(shape: InkShape): number {
  return shape.bounds.y + shape.bounds.height;
}
