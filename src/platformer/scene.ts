import type { SceneSetup } from "../scene/scene";
import type { PlatformerLevel } from "./compile";

/**
 * What the platformer looks like: terrain, red ink and purple drawn once;
 * one sprite per hero piece whose id is the piece's index, matching the
 * simulation's transforms; then one sprite per goal (see `goalSpriteId`).
 */
export function platformerScene(level: PlatformerLevel): SceneSetup {
  return {
    width: level.pageWidth,
    height: level.pageHeight,
    rects: [
      ...level.terrain.map((box) => ({ ...box, color: "black" as const })),
      ...level.hazards.map((box) => ({ ...box, color: "red" as const })),
      ...level.otherInk.map(({ color, box }) => ({ ...box, color })),
    ],
    sprites: [
      ...level.heroStarts.map((box, id) => ({
        id,
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
        rects: [{ x: -box.width / 2, y: -box.height / 2, width: box.width, height: box.height }],
        color: "green" as const,
      })),
      ...level.goals.map((goal, index) => ({
        id: goalSpriteId(level, index),
        x: goal.bounds.x,
        y: goal.bounds.y,
        rects: goal.boxes.map((box) => ({
          ...box,
          x: box.x - goal.bounds.x,
          y: box.y - goal.bounds.y,
        })),
        color: "blue" as const,
      })),
    ],
  };
}

/** The sprite id of a goal: goals come after the hero pieces. */
export function goalSpriteId(level: PlatformerLevel, goal: number): number {
  return level.heroStarts.length + goal;
}
