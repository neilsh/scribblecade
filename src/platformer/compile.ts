import { mergeCellRects } from "../level/cell-rects";
import type { CellRect } from "../level/cell-rects";
import { findEntities } from "../level/entities";
import type { KeyColor, LevelMap } from "../level/level-map";
import {
  HERO_MAX_HEIGHT,
  HERO_MAX_WIDTH,
  HERO_MIN_HEIGHT,
  HERO_MIN_WIDTH,
  PAGE_LONG_EDGE,
} from "./tuning";

/** An axis-aligned box in world units, from its top-left corner. y points down. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * A level map turned into the platformer's world, in world units: the page's
 * long edge is `PAGE_LONG_EDGE` long, and (0, 0) is its top-left corner.
 */
export interface PlatformerLevel {
  readonly pageWidth: number;
  readonly pageHeight: number;
  /** Black cells, merged into rectangles. */
  readonly terrain: readonly Box[];
  /** Where each hero piece's collision box starts, one per green entity. */
  readonly heroStarts: readonly Box[];
  /**
   * Blue, red and purple cells, merged into rectangles. They have no role in
   * the game yet (goals, hazards and pushables come later) and are drawn so
   * the level looks like the drawing.
   */
  readonly otherInk: readonly InkBox[];
}

/** A box of ink of one key color. */
interface InkBox {
  readonly color: KeyColor;
  readonly box: Box;
}

const OTHER_INK: readonly KeyColor[] = ["blue", "red", "purple"];

/**
 * Compiles a level map for the platformer: black is terrain and each green
 * entity is a hero piece. Other colors get their roles in later steps.
 */
export function compilePlatformer(map: LevelMap): PlatformerLevel {
  const cellSize = PAGE_LONG_EDGE / Math.max(map.width, map.height);
  const toBox = (rect: CellRect): Box => ({
    x: rect.x * cellSize,
    y: rect.y * cellSize,
    width: rect.width * cellSize,
    height: rect.height * cellSize,
  });
  return {
    pageWidth: map.width * cellSize,
    pageHeight: map.height * cellSize,
    terrain: mergeCellRects(map, "black").map(toBox),
    heroStarts: findEntities(map, "green").map((entity) => heroBox(toBox(entity.bounds))),
    otherInk: OTHER_INK.flatMap((color) =>
      mergeCellRects(map, color).map((rect) => ({ color, box: toBox(rect) })),
    ),
  };
}

/**
 * Clamps a drawn green piece to a sensible collision box, keeping it
 * centered left to right and standing on the bottom of the drawing.
 */
function heroBox(drawn: Box): Box {
  const width = clamp(
    drawn.width,
    HERO_MIN_WIDTH * PAGE_LONG_EDGE,
    HERO_MAX_WIDTH * PAGE_LONG_EDGE,
  );
  const height = clamp(
    drawn.height,
    HERO_MIN_HEIGHT * PAGE_LONG_EDGE,
    HERO_MAX_HEIGHT * PAGE_LONG_EDGE,
  );
  return {
    x: drawn.x + (drawn.width - width) / 2,
    y: drawn.y + drawn.height - height,
    width,
    height,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
