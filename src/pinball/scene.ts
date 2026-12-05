import type { KeyColor } from "../level/level-map";
import type { Box } from "../platformer/compile";
import type { SceneSetup, SceneSprite } from "../scene/scene";
import type { InkShape } from "../slingshot/compile";
import type { PinballLevel } from "./compile";

/**
 * What the pinball table looks like: walls and bumpers drawn once; then the
 * things the simulation places, whose ids match its transforms: the balls
 * (placed by their bounds' center), then the flippers (by their pivot),
 * then the targets.
 */
export function pinballScene(level: PinballLevel): SceneSetup {
  const sprites: SceneSprite[] = [];
  for (const ball of level.balls)
    sprites.push(inkSprite(sprites.length, ball, center(ball.bounds), "green"));
  for (const flipper of level.flippers) {
    sprites.push(inkSprite(sprites.length, flipper, flipper.pivot, "purple"));
  }
  for (const target of level.targets) {
    sprites.push(inkSprite(sprites.length, target, center(target.bounds), "blue"));
  }
  return {
    width: level.pageWidth,
    height: level.pageHeight,
    rects: [
      ...level.walls.map((box) => ({ ...box, color: "black" as const })),
      ...level.bumpers.flatMap((bumper) =>
        bumper.boxes.map((box) => ({ ...box, color: "red" as const })),
      ),
    ],
    sprites,
  };
}

/** The sprite id of a target: targets come after the balls and flippers. */
export function targetSpriteId(level: PinballLevel, target: number): number {
  return level.balls.length + level.flippers.length + target;
}

function inkSprite(
  id: number,
  shape: InkShape,
  at: { readonly x: number; readonly y: number },
  color: KeyColor,
): SceneSprite {
  return {
    id,
    x: at.x,
    y: at.y,
    rects: shape.boxes.map((box) => ({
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
