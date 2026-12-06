import { describe, expect, it } from "vitest";
import { blackOf } from "./backgrounds";
import { findEntities } from "./entities";
import { keyColorCode, type LevelMap } from "./level-map";
import { sameSticker } from "./repeat-stickers";
import { stampCells } from "./stamp";
import { isStarter, STARTER_THINGS, STARTER_BACKGROUNDS } from "./starters";

describe("starter worlds", () => {
  it("are big enough to keep as worlds, each its own", () => {
    expect(STARTER_BACKGROUNDS.length).toBeGreaterThanOrEqual(3);
    expect(new Set(STARTER_BACKGROUNDS.map((w) => w.id)).size).toBe(STARTER_BACKGROUNDS.length);
    for (const world of STARTER_BACKGROUNDS) {
      expect(isStarter(world)).toBe(true);
      expect(blackOf(world.map)).toBeDefined();
    }
  });
});

describe("starter things", () => {
  it("has one of each type, each one piece", () => {
    expect(new Set(STARTER_THINGS.map((t) => t.color))).toEqual(
      new Set(["blue", "green", "purple", "red"]),
    );
    for (const thing of STARTER_THINGS) {
      expect(isStarter(thing)).toBe(true);
      const map: LevelMap = {
        width: thing.box.width,
        height: thing.box.height,
        cells: thing.cells,
      };
      expect(findEntities(map, thing.color)).toHaveLength(1);
    }
  });

  it("are told apart from each other on the shelf", () => {
    for (const a of STARTER_THINGS)
      for (const b of STARTER_THINGS) expect(sameSticker(a, b)).toBe(a === b);
  });

  it("stamps onto a starter world in its own color", () => {
    const world = STARTER_BACKGROUNDS[0];
    if (!world) throw new Error("no starter world");
    for (const thing of STARTER_THINGS) {
      const cells = stampCells(thing, world.map.width, world.map.height, {
        x: 100,
        y: 100,
        size: "drawn",
        flip: false,
      });
      expect(cells.length).toBeGreaterThan(200);
      expect(thing.cells.filter((c) => c === keyColorCode(thing.color)).length).toBeGreaterThan(
        500,
      );
    }
  });
});
