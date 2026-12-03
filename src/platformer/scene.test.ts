import { describe, expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import { compilePlatformer } from "./compile";
import { platformerScene } from "./scene";

describe("platformerScene", () => {
  it("draws terrain in black and each hero piece as a green sprite", () => {
    const level = compilePlatformer(levelMapFromRows(["g..............g", "kkkkkkkkkkkkkkkk"]));
    const scene = platformerScene(level);
    expect(scene.width).toBe(16);
    expect(scene.height).toBe(2);
    expect(scene.rects).toEqual([{ x: 0, y: 1, width: 16, height: 1, color: "black" }]);
    expect(scene.sprites.map((s) => [s.id, s.color])).toEqual([
      [0, "green"],
      [1, "green"],
    ]);
  });
});
