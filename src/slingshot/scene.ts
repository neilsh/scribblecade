import type { KeyColor } from "../level/level-map";
import type { Box } from "../platformer/compile";
import type { SceneSetup, SceneSprite } from "../scene/scene";
import type { InkShape, SlingshotLevel } from "./compile";

/**
 * What the slingshot looks like: terrain and fire drawn once; then the
 * moving things, whose ids match the simulation's transforms: the shots,
 * then the blocks, then the targets, each placed by its bounds' center.
 */
export function slingshotScene(level: SlingshotLevel): SceneSetup {
  const sprites: SceneSprite[] = [];
  const add = (shapes: readonly InkShape[], color: KeyColor): void => {
    for (const shape of shapes) sprites.push(inkSprite(sprites.length, shape, color));
  };
  add(level.shots, "green");
  add(level.blocks, "purple");
  add(level.targets, "blue");
  return {
    width: level.pageWidth,
    height: level.pageHeight,
    rects: [
      ...level.terrain.map((box) => ({ ...box, color: "black" as const })),
      ...level.fire.map((box) => ({ ...box, color: "red" as const })),
    ],
    sprites,
  };
}

/** The sprite id of a target: targets come after the shots and blocks. */
export function targetSpriteId(level: SlingshotLevel, target: number): number {
  return level.shots.length + level.blocks.length + target;
}

function inkSprite(id: number, shape: InkShape, color: KeyColor): SceneSprite {
  const at = center(shape.bounds);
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
