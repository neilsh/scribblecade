import { expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import { compileSlingshot } from "./compile";
import { slingshotScene, targetSpriteId } from "./scene";

it("draws shots, then blocks, then targets, with ids in that order", () => {
  const level = compileSlingshot(
    levelMapFromRows(["g.....p...b.", "g.....p...b.", "....r.......", "kkkkkkkkkkkk"]),
  );
  const scene = slingshotScene(level);
  expect(scene.sprites.map((sprite) => [sprite.id, sprite.color])).toEqual([
    [0, "green"],
    [1, "purple"],
    [2, "blue"],
  ]);
  expect(targetSpriteId(level, 0)).toBe(2);
  expect(scene.rects.map((rect) => rect.color)).toEqual(["black", "red"]);
});
