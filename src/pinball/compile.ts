import { mergeCellRects } from "../level/cell-rects";
import { findEntities } from "../level/entities";
import type { KeyColor, LevelMap } from "../level/level-map";
import type { Box } from "../platformer/compile";
import { PAGE_LONG_EDGE } from "../platformer/tuning";
import type { InkShape } from "../slingshot/compile";

/** A purple flipper: its ink, the point it turns on, and which control moves it. */
export interface Flipper extends InkShape {
  /** The middle of its ink's end nearer the page's side. */
  readonly pivot: { readonly x: number; readonly y: number };
  readonly side: "left" | "right";
}

/**
 * A level map turned into the pinball table (docs/spec.md, Pinball rules
 * table), in world units: the page's long edge is `PAGE_LONG_EDGE` long, and
 * (0, 0) is its top-left corner, y pointing down.
 */
export interface PinballLevel {
  readonly pageWidth: number;
  readonly pageHeight: number;
  /** Black ink, merged into rectangles: static walls. */
  readonly walls: readonly Box[];
  /** Red ink, merged into rectangles: a ball that touches it is lost. */
  readonly hazards: readonly Box[];
  /** One per green entity: the balls. */
  readonly balls: readonly InkShape[];
  /** One per blue entity: bumpers that kick a ball away. Light them all to win. */
  readonly bumpers: readonly InkShape[];
  /** One per purple entity. */
  readonly flippers: readonly Flipper[];
}

/**
 * Compiles a level map for pinball: black is walls, green entities are
 * balls, blue are bumpers, purple are flippers and red is the hazard.
 */
export function compilePinball(map: LevelMap): PinballLevel {
  const cellSize = PAGE_LONG_EDGE / Math.max(map.width, map.height);
  const toBox = (rect: Box): Box => ({
    x: rect.x * cellSize,
    y: rect.y * cellSize,
    width: rect.width * cellSize,
    height: rect.height * cellSize,
  });
  const shapes = (color: KeyColor): InkShape[] =>
    findEntities(map, color).map((entity) => {
      const cells = new Uint8Array(map.cells.length);
      for (const index of entity.cells) cells[index] = map.cells[index] ?? 0;
      return {
        bounds: toBox(entity.bounds),
        boxes: mergeCellRects({ ...map, cells }, color).map(toBox),
      };
    });
  const pageWidth = map.width * cellSize;
  return {
    pageWidth,
    pageHeight: map.height * cellSize,
    walls: mergeCellRects(map, "black").map(toBox),
    hazards: mergeCellRects(map, "red").map(toBox),
    balls: shapes("green"),
    bumpers: shapes("blue"),
    flippers: shapes("purple").map((shape) => toFlipper(shape, pageWidth, cellSize)),
  };
}

/**
 * A flipper on the left half of the page turns on its left end, one on the
 * right half on its right end: the end nearer the side, as on a real table.
 */
function toFlipper(shape: InkShape, pageWidth: number, cellSize: number): Flipper {
  const { bounds } = shape;
  const side = bounds.x + bounds.width / 2 < pageWidth / 2 ? "left" : "right";
  const endX = side === "left" ? bounds.x : bounds.x + bounds.width;
  // The ink within a cell or so of that end.
  const atEnd = shape.boxes.filter((box) =>
    side === "left" ? box.x <= endX + cellSize : box.x + box.width >= endX - cellSize,
  );
  const top = Math.min(...atEnd.map((box) => box.y));
  const bottom = Math.max(...atEnd.map((box) => box.y + box.height));
  return { ...shape, side, pivot: { x: endX, y: (top + bottom) / 2 } };
}
