import type { SceneSetup, SceneSprite } from "../scene/scene";
import type { KeyColor } from "../level/level-map";
import type { InkShape, PlatformerLevel } from "./compile";

/**
 * What the platformer looks like: terrain and red ink drawn once; then the
 * moving things, whose ids match the simulation's transforms: one sprite per
 * hero piece (its index), then one per pushable (see `pushableSpriteId`);
 * then one sprite per goal (see `goalSpriteId`).
 */
export function platformerScene(level: PlatformerLevel): SceneSetup {
  return {
    width: level.pageWidth,
    height: level.pageHeight,
    rects: [
      ...level.terrain.map((box) => ({ ...box, color: "black" as const })),
      ...level.hazards.map((box) => ({ ...box, color: "red" as const })),
      ...level.harmlessRed.map((box) => ({ ...box, color: "red" as const })),
    ],
    sprites: [
      ...level.heroStarts.map((box, id) => ({
        id,
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
        rects: [{ x: -box.width / 2, y: -box.height / 2, width: box.width, height: box.height }],
        color: "green" as const,
      })),
      ...level.pushables.map((pushable, index) =>
        // Placed by its center, as the simulation reports it.
        inkSprite(pushableSpriteId(level, index), pushable, "purple", 0.5),
      ),
      ...level.goals.map((goal, index) => inkSprite(goalSpriteId(level, index), goal, "blue", 0)),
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

/**
 * A sprite for an entity's ink, placed at the point `anchor` of the way
 * across and down its bounds: 0 is the top-left corner, 0.5 the center.
 */
function inkSprite(id: number, shape: InkShape, color: KeyColor, anchor: number): SceneSprite {
  const { bounds } = shape;
  const x = bounds.x + bounds.width * anchor;
  const y = bounds.y + bounds.height * anchor;
  return {
    id,
    x,
    y,
    rects: shape.boxes.map((box) => ({ ...box, x: box.x - x, y: box.y - y })),
    color,
  };
}
