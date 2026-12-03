import type { SceneSetup } from "../scene/scene";
import type { PlatformerLevel } from "./compile";

/**
 * What the platformer looks like: terrain drawn once, and one sprite per
 * hero piece whose id is the piece's index, matching the simulation's
 * transforms.
 */
export function platformerScene(level: PlatformerLevel): SceneSetup {
  return {
    width: level.pageWidth,
    height: level.pageHeight,
    rects: level.terrain.map((box) => ({ ...box, color: "black" })),
    sprites: level.heroStarts.map((box, id) => ({
      id,
      width: box.width,
      height: box.height,
      color: "green",
    })),
  };
}
