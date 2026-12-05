import type { LevelMap } from "../level/level-map";
import type { Box } from "../platformer/compile";
import { type InkShape, compileSlingshot } from "../slingshot/compile";

/**
 * A level map turned into the golf course (docs/spec.md, Golf rules
 * table), in world units as in the slingshot: (0, 0) is the page's
 * top-left corner, y pointing down. Seen from above, so nothing falls.
 */
export interface GolfLevel {
  readonly pageWidth: number;
  readonly pageHeight: number;
  /** Black ink, merged into rectangles: walls. */
  readonly walls: readonly Box[];
  /** Red ink, merged into rectangles: water. */
  readonly water: readonly Box[];
  /** The biggest green figure, if any. */
  readonly ball: InkShape | undefined;
  /** One per blue entity: holes. */
  readonly holes: readonly InkShape[];
  /** One per purple entity: blocks the ball can push. */
  readonly blocks: readonly InkShape[];
}

/**
 * Compiles a level map for golf: black is walls, the biggest green figure
 * is the ball, blue are holes, purple are blocks and red is water.
 */
export function compileGolf(map: LevelMap): GolfLevel {
  const ink = compileSlingshot(map);
  // The biggest green figure by ink; others stay as drawings on the paper.
  let ball: InkShape | undefined;
  let best = -1;
  for (const shot of ink.shots) {
    const size = shot.boxes.reduce((sum, box) => sum + box.width * box.height, 0);
    if (size > best) {
      best = size;
      ball = shot;
    }
  }
  return {
    pageWidth: ink.pageWidth,
    pageHeight: ink.pageHeight,
    walls: ink.terrain,
    water: ink.fire,
    ball,
    holes: ink.targets,
    blocks: ink.blocks,
  };
}
