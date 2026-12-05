import type { SceneSetup } from "../scene/scene";
import { type SlingshotLevel } from "../slingshot/compile";
import { slingshotScene } from "../slingshot/scene";
import type { GolfLevel } from "./compile";

/**
 * What the course looks like: walls and water drawn once, then the moving
 * things, whose ids match the simulation's transforms: the ball (when
 * there is one), then the blocks, then the holes.
 */
export function golfScene(level: GolfLevel): SceneSetup {
  const asSlingshot: SlingshotLevel = {
    pageWidth: level.pageWidth,
    pageHeight: level.pageHeight,
    terrain: level.walls,
    fire: level.water,
    shots: level.ball ? [level.ball] : [],
    targets: level.holes,
    blocks: level.blocks,
  };
  return slingshotScene(asSlingshot);
}
