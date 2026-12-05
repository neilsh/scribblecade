import { mergeCellRects } from "../level/cell-rects";
import type { CellRect } from "../level/cell-rects";
import { type EntityProps, movesOf, propsOf } from "../level/edits";
import { JUMP_RULES, type Rules } from "./rules";
import { type Entity, findEntities } from "../level/entities";
import { EMPTY_CELL, type KeyColor, keyColorCode, type LevelMap } from "../level/level-map";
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
  /** Black cells, merged into rectangles, but for hooks. */
  readonly terrain: readonly Box[];
  /**
   * Black that a purple thing hangs on (see `Pushable.pivot`), merged into
   * rectangles: terrain for heroes, but purple things pass through it.
   */
  readonly hooks: readonly Box[];
  /** Where each hero piece's collision box starts, one per green entity. */
  readonly heroStarts: readonly Box[];
  /** What each hero piece looks like: its drawn green cells, in the same order. */
  readonly heroLooks: readonly InkShape[];
  /** One goal per blue entity. */
  readonly goals: readonly InkShape[];
  /** One pushable per purple entity. */
  readonly pushables: readonly Pushable[];
  /** Red entities that stay where drawn: only the ink is deadly. */
  readonly hazards: readonly Hazard[];
  /** Red entities that move: they chase or patrol (see `Rules.redMoves`). */
  readonly chasers: readonly MovingHazard[];
  /**
   * Red that touches a hero piece where it starts (see `START_CLEARANCE`),
   * merged into rectangles: drawn, but not deadly.
   */
  readonly harmlessRed: readonly Box[];
}

/**
 * How far, in cells, red ink may be from a hero piece's start box and still
 * count as touching it at the start. The piece starts a hair above where it
 * was drawn (about one cell), so this covers that and a cell to spare.
 */
const START_CLEARANCE = 2;

/** One entity's shape: a hero piece's drawing, a goal to collect, or a pushable. */
interface InkShape {
  /** The smallest box holding all of it. */
  readonly bounds: Box;
  /**
   * Its cells, merged into rectangles. Touching any of a goal's collects
   * it; a pushable is solid wherever they are; a hero piece's are only
   * drawn, since its collision box is clamped (see `heroBox`).
   */
  readonly boxes: readonly Box[];
}

/** A deadly red entity's shape, and what it does to a hero piece. */
interface Hazard extends InkShape {
  /** Sends a hero piece back to its start instead of destroying it. */
  readonly sendsBack: boolean;
}

/** A red entity that moves, and how. */
export interface MovingHazard extends Hazard {
  readonly moves: "chases" | "patrols";
}

/** A purple entity's shape, and how it starts. */
export interface Pushable extends InkShape {
  /**
   * Hangs where it was drawn until something touches it, instead of falling
   * at the start (set per object in the editor).
   */
  readonly staysPut: boolean;
  /**
   * Where it hangs from black ink it wraps around, such as a ring on a hook:
   * it swings around this point. Undefined when it hangs on nothing.
   */
  readonly pivot: { readonly x: number; readonly y: number } | undefined;
}

/**
 * Compiles a level map for the platformer: black is terrain, each green
 * entity is a hero piece, each blue entity a goal, red ink a hazard and
 * each purple entity a pushable.
 *
 * A red entity that touches a hero piece where it starts is drawn but not
 * deadly, or the level would restart forever (docs/spec.md, open question
 * 4). The editor marks it for the kid to move or erase (see `checkLevel`).
 *
 * `entityEdits` holds what the kid set per entity in the editor, such as a
 * pushable that stays put or red that chases; anything the kid didn't set
 * follows the level-wide `rules`.
 */
export function compilePlatformer(
  map: LevelMap,
  entityEdits: ReadonlyMap<number, EntityProps> = new Map(),
  rules: Rules = JUMP_RULES,
): PlatformerLevel {
  const cellSize = cellSizeOf(map);
  const toBox = (rect: CellRect): Box => ({
    x: rect.x * cellSize,
    y: rect.y * cellSize,
    width: rect.width * cellSize,
    height: rect.height * cellSize,
  });
  const shapes = (color: KeyColor): InkShape[] =>
    findEntities(map, color).map((entity) => ({
      bounds: toBox(entity.bounds),
      boxes: mergeCellRects(onlyCells(map, entity.cells), color).map(toBox),
    }));
  const heroLooks = shapes("green");
  // Built from the looks, so each hero piece's box and drawing stay paired.
  const heroStarts = heroLooks.map((look) => heroBox(look.bounds));
  const { deadly, harmless } = splitRed(map, heroStarts);
  const deadlySet = new Set(deadly);
  const deadlyRed = findEntities(map, "red").filter((entity) =>
    entity.cells.some((cell) => deadlySet.has(cell)),
  );
  const hazards: Hazard[] = deadlyRed.map((entity) => ({
    bounds: toBox(entity.bounds),
    boxes: mergeCellRects(onlyCells(map, entity.cells), "red").map(toBox),
    sendsBack: propsOf(entityEdits, entity.cells).sendsBack ?? rules.red === "sendsBack",
  }));
  const moves = deadlyRed.map(
    (entity) => movesOf(propsOf(entityEdits, entity.cells)) ?? rules.redMoves,
  );
  const purple = findEntities(map, "purple");
  const hooks = purple.map((entity) => findHook(map, entity));
  const hookCells = hooks.flatMap((hook) => hook?.cells ?? []);
  const hookSet = new Set(hookCells);
  const blackCells: number[] = [];
  map.cells.forEach((value, index) => {
    if (value === keyColorCode("black") && !hookSet.has(index)) blackCells.push(index);
  });
  return {
    pageWidth: map.width * cellSize,
    pageHeight: map.height * cellSize,
    terrain: mergeCellRects(onlyCells(map, blackCells), "black").map(toBox),
    hooks: mergeCellRects(onlyCells(map, hookCells), "black").map(toBox),
    heroStarts,
    heroLooks,
    goals: shapes("blue"),
    pushables: purple.map((entity, index) => {
      const hook = hooks[index];
      return {
        bounds: toBox(entity.bounds),
        boxes: mergeCellRects(onlyCells(map, entity.cells), "purple").map(toBox),
        staysPut: propsOf(entityEdits, entity.cells).staysPut ?? rules.purple === "staysPut",
        pivot: hook && { x: hook.center.x * cellSize, y: hook.center.y * cellSize },
      };
    }),
    hazards: hazards.filter((_, index) => moves[index] === "stays"),
    chasers: hazards.flatMap((hazard, index) => {
      const how = moves[index];
      return how === "chases" || how === "patrols" ? [{ ...hazard, moves: how }] : [];
    }),
    harmlessRed: mergeCellRects(onlyCells(map, harmless), "red").map(toBox),
  };
}

/**
 * The black piece a purple entity hangs on, if any: the topmost piece of
 * black ink (cells side by side) inside the entity's bounds with the
 * entity's own ink to both sides of its middle, and straight below it past
 * an empty gap: a hook through a ring, with the ring's hole under it. Black
 * detail drawn on solid purple, like a car's window, has purple right
 * under it, so it is no hook.
 * Its center is where the entity swings from.
 */
function findHook(
  map: LevelMap,
  entity: Entity,
): { readonly cells: readonly number[]; readonly center: { x: number; y: number } } | undefined {
  const { bounds } = entity;
  const own = new Set(entity.cells);
  const inside = (b: CellRect): boolean =>
    b.x > bounds.x &&
    b.y >= bounds.y &&
    b.x + b.width < bounds.x + bounds.width &&
    b.y + b.height < bounds.y + bounds.height;
  const hits = (x: number, y: number, dx: number, dy: number, gap = false): boolean => {
    let empty = false;
    for (
      ;
      x >= bounds.x && y >= bounds.y && x < bounds.x + bounds.width && y < bounds.y + bounds.height;
      x += dx, y += dy
    ) {
      const index = y * map.width + x;
      if (own.has(index)) return !gap || empty;
      if (map.cells[index] === EMPTY_CELL) empty = true;
    }
    return false;
  };
  let best: { cells: readonly number[]; center: { x: number; y: number }; top: number } | undefined;
  for (const piece of findEntities(map, "black", 0)) {
    const b = piece.bounds;
    if (!inside(b)) continue;
    const cx = b.x + Math.floor(b.width / 2);
    const cy = b.y + Math.floor(b.height / 2);
    const wrapped = hits(cx, cy, 0, 1, true) && hits(cx, cy, -1, 0) && hits(cx, cy, 1, 0);
    if (!wrapped || (best && best.top <= b.y)) continue;
    best = {
      cells: piece.cells,
      center: { x: b.x + b.width / 2, y: b.y + b.height / 2 },
      top: b.y,
    };
  }
  return best && { cells: best.cells, center: best.center };
}

/**
 * The red cells that touch a hero piece where it starts, so they are drawn
 * but not deadly (see `compilePlatformer`). The editor marks them for the
 * kid to move or erase.
 */
export function redAtHeroStarts(map: LevelMap): number[] {
  return splitRed(map, findHeroStarts(map)).harmless;
}

/** Where each hero piece's collision box starts, in world units. */
export function findHeroStarts(map: LevelMap): Box[] {
  const cellSize = cellSizeOf(map);
  return findEntities(map, "green").map(({ bounds }) =>
    heroBox({
      x: bounds.x * cellSize,
      y: bounds.y * cellSize,
      width: bounds.width * cellSize,
      height: bounds.height * cellSize,
    }),
  );
}

/**
 * Splits the red cells into deadly ones and those of red entities that
 * touch a hero piece's start box.
 */
function splitRed(
  map: LevelMap,
  heroStarts: readonly Box[],
): { deadly: number[]; harmless: number[] } {
  const cellSize = cellSizeOf(map);
  const clearance = START_CLEARANCE * cellSize;
  const deadly: number[] = [];
  const harmless: number[] = [];
  for (const entity of findEntities(map, "red")) {
    const touchesStart = entity.cells.some((i) => {
      const cell = {
        x: (i % map.width) * cellSize,
        y: Math.floor(i / map.width) * cellSize,
        width: cellSize,
        height: cellSize,
      };
      return heroStarts.some((start) => overlaps(cell, start, clearance));
    });
    (touchesStart ? harmless : deadly).push(...entity.cells);
  }
  return { deadly, harmless };
}

/** The size of one cell in world units. */
export function cellSizeOf(map: LevelMap): number {
  return PAGE_LONG_EDGE / Math.max(map.width, map.height);
}

/** Whether two boxes overlap or come within `margin` of each other. */
function overlaps(a: Box, b: Box, margin: number): boolean {
  return (
    a.x < b.x + b.width + margin &&
    b.x < a.x + a.width + margin &&
    a.y < b.y + b.height + margin &&
    b.y < a.y + a.height + margin
  );
}

/** A copy of `map` holding only the given cells. */
function onlyCells(map: LevelMap, indexes: readonly number[]): LevelMap {
  const cells = new Uint8Array(map.cells.length);
  for (const i of indexes) cells[i] = map.cells[i] ?? 0;
  return { width: map.width, height: map.height, cells };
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
