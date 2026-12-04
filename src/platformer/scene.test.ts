import { describe, expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import { compilePlatformer } from "./compile";
import { JUMP_RULES } from "./rules";
import { chaserSpriteId, goalSpriteId, platformerScene, pushableSpriteId } from "./scene";

describe("platformerScene", () => {
  it("draws chasing red as red sprites after the goals, not as still rects", () => {
    const rows = ["g.....bb.......r", "kkkkkkb.....kkkr"];
    const level = compilePlatformer(levelMapFromRows(rows), new Map(), {
      ...JUMP_RULES,
      redMoves: "chases",
    });
    const scene = platformerScene(level);
    expect(scene.rects.filter((r) => r.color === "red")).toEqual([]);
    const chaser = scene.sprites.find((s) => s.id === chaserSpriteId(level, 0));
    expect(chaser).toMatchObject({ id: 2, x: 15.5, y: 1, color: "red" });
  });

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

  it("draws red ink as still rects and each goal as a blue sprite after the heroes", () => {
    const level = compilePlatformer(levelMapFromRows(["g.....bb.......r", "kkkkkkb.....kkkr"]));
    const scene = platformerScene(level);
    expect(scene.rects.filter((r) => r.color === "red")).toEqual([
      { x: 15, y: 0, width: 1, height: 2, color: "red" },
    ]);
    const goal = scene.sprites.find((s) => s.id === goalSpriteId(level, 0));
    expect(goal).toEqual({
      id: 1,
      x: 6,
      y: 0,
      rects: [
        { x: 0, y: 0, width: 2, height: 1 },
        { x: 0, y: 1, width: 1, height: 1 },
      ],
      color: "blue",
    });
  });

  it("draws each pushable as a purple sprite placed by its center, between heroes and goals", () => {
    const level = compilePlatformer(levelMapFromRows(["g...pp.....b....", "kkkkpkkkkkkkkkkk"]));
    const scene = platformerScene(level);
    expect(pushableSpriteId(level, 0)).toBe(1);
    expect(goalSpriteId(level, 0)).toBe(2);
    expect(scene.sprites.find((s) => s.id === 1)).toEqual({
      id: 1,
      x: 5,
      y: 1,
      rects: [
        { x: -1, y: -1, width: 2, height: 1 },
        { x: -1, y: 0, width: 1, height: 1 },
      ],
      color: "purple",
    });
  });

  it("draws a hero piece as its drawn cells, placed by its collision box's center", () => {
    // A stick figure: head, body, legs. 16 cells wide, so a cell is 1 unit.
    const level = compilePlatformer(
      levelMapFromRows([
        ".g..............",
        ".g..............",
        "g.g.............",
        "kkkkkkkkkkkkkkkk",
      ]),
    );
    const start = level.heroStarts[0];
    const hero = platformerScene(level).sprites.find((s) => s.id === 0);
    expect(start).toBeDefined();
    expect(hero).toBeDefined();
    if (!start || !hero) return;
    expect(hero.x).toBe(start.x + start.width / 2);
    expect(hero.y).toBe(start.y + start.height / 2);
    const drawn = hero.rects.map(({ x, y, width, height }) => ({
      x: x + hero.x,
      y: y + hero.y,
      width,
      height,
    }));
    expect(drawn).toEqual([
      { x: 1, y: 0, width: 1, height: 2 },
      { x: 0, y: 2, width: 1, height: 1 },
      { x: 2, y: 2, width: 1, height: 1 },
    ]);
  });

  it("gives each hero piece its own drawing", () => {
    // A tall one at the left and a flat one at the right.
    const level = compilePlatformer(
      levelMapFromRows([
        "g...............",
        "g...............",
        "g..........ggg..",
        "kkkkkkkkkkkkkkkk",
      ]),
    );
    const sprites = platformerScene(level).sprites;
    const widest = (id: number): number =>
      Math.max(...(sprites.find((s) => s.id === id)?.rects ?? []).map((r) => r.width));
    const tallest = (id: number): number =>
      Math.max(...(sprites.find((s) => s.id === id)?.rects ?? []).map((r) => r.height));
    expect([widest(0), tallest(0)]).toEqual([1, 3]);
    expect([widest(1), tallest(1)]).toEqual([3, 1]);
  });

  it("starts every sprite over the cells it was drawn on, so it shows its own ink", () => {
    // A hero, a pushable on a swing hook and a goal, each an odd shape.
    const level = compilePlatformer(
      levelMapFromRows([
        ".g.......pkp....",
        "ggg......ppp..b.",
        ".g...........bbb",
        "g.g.............",
        "kkkkkkkkkkkkkkkk",
      ]),
    );
    const scene = platformerScene(level);
    const cells = (color: string): Set<string> =>
      new Set(
        scene.sprites
          .filter((sprite) => sprite.color === color)
          .flatMap((sprite) =>
            sprite.rects.flatMap((rect) =>
              Array.from({ length: rect.width * rect.height }, (_, i) => {
                const x = rect.x + sprite.x + (i % rect.width);
                const y = rect.y + sprite.y + Math.floor(i / rect.width);
                return `${String(x)},${String(y)}`;
              }),
            ),
          ),
      );
    expect(cells("green")).toEqual(new Set(["0,3", "0,1", "1,0", "1,1", "1,2", "2,1", "2,3"]));
    expect(cells("purple")).toEqual(new Set(["9,0", "9,1", "10,1", "11,0", "11,1"]));
    expect(cells("blue")).toEqual(new Set(["13,2", "14,1", "14,2", "15,2"]));
  });
});
