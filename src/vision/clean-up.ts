import { findEntities } from "../level/entities";
import { EMPTY_CELL, KEY_COLORS, keyColorCode, type LevelMap } from "../level/level-map";

/**
 * Entities with no more cells than a 3 by 3 square are specks (dust, pencil
 * dots, stray marker dots) and are dropped. A cell is about half a
 * millimetre on a letter page; the cart wheels in the fire-boat fixture, the
 * smallest drawn parts that matter, are about 35 cells each.
 */
const SPECK_CELLS = 9;

/**
 * A printed frame's line starts within this share of the long edge from the
 * page edge...
 */
const FRAME_REACH = 0.02;
/** ...and is at most this share of the long edge thick. */
const FRAME_THICKNESS = 0.012;
/**
 * An edge has a frame line when a thin black line hugs it along at least
 * this share of its length. Scribbles over the frame hide some of it.
 */
const FRAME_SHARE = 0.3;
/**
 * A printed frame has a line along this many edges at least. A kid's ground
 * line along one edge of plain paper is not a frame.
 */
const FRAME_EDGES = 3;
/**
 * Thin ink lying wholly within `FRAME_REACH` of the page edge is a sliver
 * of the table, the frame's shadow or what is left of a curved frame line,
 * and is dropped. Thin means under this many cells thick on average; marker
 * strokes are 3 or more.
 */
const SLIVER_THICKNESS = 2.5;
/**
 * Ink this close to the page edge that reaches no further in than twice
 * `FRAME_REACH` came from outside the page, past corners tapped a little
 * wide, and is dropped too.
 */
const OUTSIDE_CELLS = 1;
/** See `clearFringes`. */
const FRINGE_NEIGHBORS = 3;
/** See `absorbFlecks`. */
const FLECK_CELLS = 48;

/**
 * Removes a printed frame's black line from along the page edges.
 *
 * Along each edge, it looks inward from the edge for the first black run. A
 * thin run close to the edge is frame-like. Where at least `FRAME_EDGES`
 * edges have frame-like runs along enough of them, the page has a frame,
 * and the outer part of each run, as thick as the frame line is on that
 * edge (see `lowQuartile`), is cleared. A ground line drawn along the frame, touching it,
 * keeps its own thickness, and a stroke crossing the frame stays up to it.
 */
export function removeFrame(map: LevelMap): LevelMap {
  const { width, height } = map;
  const cells = map.cells.slice();
  const longEdge = Math.max(width, height);
  const reach = Math.max(1, Math.round(FRAME_REACH * longEdge));
  const thickness = Math.max(1, Math.round(FRAME_THICKNESS * longEdge));
  const black = keyColorCode("black");

  // Each edge as (along, inward) -> cell index.
  const edges: { length: number; depth: number; at: (along: number, inward: number) => number }[] =
    [
      { length: width, depth: height, at: (a, i) => i * width + a },
      { length: width, depth: height, at: (a, i) => (height - 1 - i) * width + a },
      { length: height, depth: width, at: (a, i) => a * width + i },
      { length: height, depth: width, at: (a, i) => a * width + (width - 1 - i) },
    ];
  const framed = edges.map((edge) => {
    const runs: number[][] = [];
    for (let along = 0; along < edge.length; along++) {
      let inward = 0;
      while (inward < reach && cells[edge.at(along, inward)] !== black) inward++;
      if (inward >= reach) continue;
      const run: number[] = [];
      while (inward < edge.depth && cells[edge.at(along, inward)] === black) {
        run.push(edge.at(along, inward));
        inward++;
      }
      if (run.length <= thickness) runs.push(run);
    }
    return runs.length >= FRAME_SHARE * edge.length ? runs : undefined;
  });
  if (framed.filter((runs) => runs !== undefined).length < FRAME_EDGES) return map;
  for (const runs of framed) {
    if (!runs) continue;
    const line = lowQuartile(runs.map((run) => run.length));
    for (const run of runs) for (const i of run.slice(0, line)) cells[i] = EMPTY_CELL;
  }
  return { width, height, cells };
}

/**
 * The value a quarter of the way up: the frame line's own thickness, even
 * where a kid's line touching it makes most runs on that edge thicker.
 */
function lowQuartile(values: readonly number[]): number {
  // oxlint-disable-next-line unicorn/no-array-sort -- sorts a copy; toSorted needs ES2023 (iOS 16+)
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.floor(sorted.length / 4)] ?? 0;
}

/**
 * Fixes the thin fringe of the wrong color a camera lens leaves along
 * strokes, such as purple along the top of black text or around a green
 * figure. A colored cell with fewer than `FRINGE_NEIGHBORS` cells of its own
 * color around it, next to another key color, takes the most common key
 * color around it. Strokes that really touch, like a hero's feet on the
 * ground, are mostly thicker than that and stay as drawn, though a one-cell
 * tip may take the other color. Black cells never
 * change here (see `absorbFlecks`).
 */
export function clearFringes(map: LevelMap): LevelMap {
  const { width, height } = map;
  const cells = map.cells.slice();
  const black = keyColorCode("black");
  const counts = new Uint8Array(KEY_COLORS.length + 1);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const code = map.cells[y * width + x] ?? EMPTY_CELL;
      if (code === EMPTY_CELL || code === black) continue;
      counts.fill(0);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          if (nx === x && ny === y) continue;
          const neighbor = map.cells[ny * width + nx] ?? EMPTY_CELL;
          counts[neighbor] = (counts[neighbor] ?? 0) + 1;
        }
      }
      if ((counts[code] ?? 0) >= FRINGE_NEIGHBORS) continue;
      let best = code;
      for (let other = 1; other < counts.length; other++) {
        if ((counts[other] ?? 0) > (counts[best] ?? 0)) best = other;
      }
      cells[y * width + x] = best;
    }
  }
  return { width, height, cells };
}

/**
 * Settles small flecks (entities under `FLECK_CELLS`) where two colors meet:
 *
 * - A colored fleck touching another color takes the color it touches most,
 *   black aside, such as a purple fleck on the edge of a green figure's arm.
 * - A colored fleck touching only black is the lens's fringe on a black
 *   stroke and is cleared. Nothing turns black.
 * - A black fleck wholly inside one colored shape is a dark stroke of that
 *   shape's marker, such as the dense scribble in a figure's head, and takes
 *   its color. Black anywhere else stays its own terrain.
 */
export function absorbFlecks(map: LevelMap): LevelMap {
  const { width, height } = map;
  const cells = map.cells.slice();
  const black = keyColorCode("black");
  const touching = new Uint32Array(KEY_COLORS.length + 1);
  for (const color of KEY_COLORS) {
    const code = keyColorCode(color);
    for (const { cells: members } of findEntities(map, color, 0)) {
      if (members.length >= FLECK_CELLS) continue;
      touching.fill(0);
      for (const i of members) {
        const x = i % width;
        const y = (i - x) / width;
        for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
          for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
            const neighbor = map.cells[ny * width + nx] ?? EMPTY_CELL;
            if (neighbor !== code) touching[neighbor] = (touching[neighbor] ?? 0) + 1;
          }
        }
      }
      const colors = [...touching.keys()].filter(
        (other) => other !== EMPTY_CELL && other !== black && (touching[other] ?? 0) > 0,
      );
      let recolor: number | undefined;
      if (code === black) {
        const enclosed = touching[EMPTY_CELL] === 0 && colors.length === 1;
        if (enclosed) recolor = colors[0];
      } else if (colors.length > 0) {
        recolor = colors.reduce((best, other) =>
          (touching[other] ?? 0) > (touching[best] ?? 0) ? other : best,
        );
      } else if ((touching[black] ?? 0) > 0) {
        recolor = EMPTY_CELL;
      }
      if (recolor === undefined) continue;
      for (const i of members) cells[i] = recolor;
    }
  }
  return { width, height, cells };
}

/**
 * Drops entities of every key color that are specks (see `SPECK_CELLS`) or
 * slivers along the edge (see `SLIVER_THICKNESS`).
 */
export function dropStrays(map: LevelMap): LevelMap {
  const { width, height } = map;
  const reach = Math.max(1, Math.round(FRAME_REACH * Math.max(width, height)));
  const cells = map.cells.slice();
  const fromEdge = (i: number): number => {
    const x = i % width;
    const y = (i - x) / width;
    return Math.min(x, y, width - 1 - x, height - 1 - y);
  };
  for (const color of KEY_COLORS) {
    for (const { bounds, cells: members } of findEntities(map, color)) {
      let nearest = Infinity;
      let farthest = 0;
      for (const i of members) {
        const d = fromEdge(i);
        nearest = Math.min(nearest, d);
        farthest = Math.max(farthest, d);
      }
      const speck = members.length <= SPECK_CELLS;
      const thin = members.length < SLIVER_THICKNESS * Math.max(bounds.width, bounds.height);
      // Thin ink hugging the edge, or ink from outside the page cut off by it.
      const sliver =
        (thin && farthest < reach) || (nearest <= OUTSIDE_CELLS && farthest < 2 * reach);
      if (!speck && !sliver) continue;
      for (const i of members) cells[i] = EMPTY_CELL;
    }
  }
  return { width, height, cells };
}

/** Cleans up a freshly read level map: frame, fringes, specks and slivers. */
export function cleanUp(map: LevelMap): LevelMap {
  return dropStrays(absorbFlecks(clearFringes(removeFrame(map))));
}
