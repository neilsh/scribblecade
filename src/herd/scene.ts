import { mergeCellRects } from "../level/cell-rects";
import type { KeyColor, LevelMap } from "../level/level-map";
import { PAGE_LONG_EDGE } from "../platformer/tuning";
import type { SceneSetup, SceneSprite } from "../scene/scene";
import { WALKERS, walkerSize } from "./simulation";

/**
 * What a Herd level looks like: all the drawn ink still, then one sprite
 * per walker (ids 0 to `WALKERS` - 1, matching the simulation's
 * transforms), placed by its feet and starting on its green figure so it
 * shows that figure's ink.
 */
export function herdScene(
  map: LevelMap,
  spawnFeet: readonly { readonly x: number; readonly y: number }[],
): SceneSetup {
  const cellSize = PAGE_LONG_EDGE / Math.max(map.width, map.height);
  const colors: readonly KeyColor[] = ["black", "purple", "red", "blue", "green"];
  const { width, height } = walkerSize(map);
  const sprites: SceneSprite[] = [];
  for (let id = 0; id < WALKERS; id++) {
    const at = spawnFeet[id % Math.max(1, spawnFeet.length)] ?? { x: 0, y: 0 };
    sprites.push({
      id,
      x: at.x * cellSize,
      y: at.y * cellSize,
      rects: [{ x: -width / 2, y: -height, width, height }],
      color: "green",
    });
  }
  return {
    width: map.width * cellSize,
    height: map.height * cellSize,
    rects: colors.flatMap((color) =>
      mergeCellRects(map, color).map((rect) => ({
        x: rect.x * cellSize,
        y: rect.y * cellSize,
        width: rect.width * cellSize,
        height: rect.height * cellSize,
        color,
      })),
    ),
    sprites,
  };
}
