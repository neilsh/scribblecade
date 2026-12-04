import type { SceneSetup, SceneSprite } from "../scene/scene";
import type { KeyColor } from "../level/level-map";
import type { Box, PlatformerLevel } from "./compile";

/**
 * What the platformer looks like: terrain and red ink drawn once; then the
 * moving things, whose ids match the simulation's transforms: one sprite per
 * hero piece (its index), drawn as the kid drew it, then one per pushable
 * (see `pushableSpriteId`), then one per goal (see `goalSpriteId`), then
 * one per chasing red thing (see `chaserSpriteId`).
 */
export function platformerScene(level: PlatformerLevel): SceneSetup {
  return {
    width: level.pageWidth,
    height: level.pageHeight,
    rects: [
      ...level.terrain.map((box) => ({ ...box, color: "black" as const })),
      ...level.hooks.map((box) => ({ ...box, color: "black" as const })),
      ...level.hazards.flatMap((hazard) =>
        hazard.boxes.map((box) => ({ ...box, color: "red" as const })),
      ),
      ...level.harmlessRed.map((box) => ({ ...box, color: "red" as const })),
    ],
    sprites: [
      // Placed by its collision box's center, as the simulation reports it;
      // the drawing keeps its place around that box.
      ...level.heroStarts.map((box, id) => {
        const look = level.heroLooks[id];
        if (!look) throw new Error(`Hero piece ${String(id)} has no drawing.`);
        return inkSprite(id, look.boxes, "green", center(box));
      }),
      ...level.pushables.map((pushable, index) =>
        // Placed by its center, as the simulation reports it.
        inkSprite(
          pushableSpriteId(level, index),
          pushable.boxes,
          "purple",
          center(pushable.bounds),
        ),
      ),
      ...level.goals.map((goal, index) =>
        inkSprite(goalSpriteId(level, index), goal.boxes, "blue", goal.bounds),
      ),
      ...level.chasers.map((chaser, index) =>
        // Placed by its center, as the simulation reports it.
        inkSprite(chaserSpriteId(level, index), chaser.boxes, "red", center(chaser.bounds)),
      ),
    ],
  };
}

/** The sprite id of a pushable: pushables come after the hero pieces. */
export function pushableSpriteId(level: PlatformerLevel, pushable: number): number {
  return level.heroStarts.length + pushable;
}

/** The sprite id of a goal: goals come after the hero pieces and pushables. */
export function goalSpriteId(level: PlatformerLevel, goal: number): number {
  return level.heroStarts.length + level.pushables.length + goal;
}

/** The sprite id of a chasing red thing: chasers come after the goals. */
export function chaserSpriteId(level: PlatformerLevel, chaser: number): number {
  return level.heroStarts.length + level.pushables.length + level.goals.length + chaser;
}

/** A sprite made of ink boxes, placed at `at`. */
function inkSprite(
  id: number,
  boxes: readonly Box[],
  color: KeyColor,
  at: { readonly x: number; readonly y: number },
): SceneSprite {
  return {
    id,
    x: at.x,
    y: at.y,
    rects: boxes.map((box) => ({
      x: box.x - at.x,
      y: box.y - at.y,
      width: box.width,
      height: box.height,
    })),
    color,
  };
}

function center(box: Box): { x: number; y: number } {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
