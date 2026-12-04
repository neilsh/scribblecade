import { describe, expect, it } from "vitest";
import { type LevelMap, levelMapFromRows } from "../level/level-map";
import { checkLevel } from "./check";
import { compilePlatformer, redAtHeroStarts } from "./compile";

/**
 * 40 columns, so a cell is small next to the hero: a hero at the top left on
 * black ground, a red floor one cell under the ground that runs far to the
 * right, and a red post well clear of the hero.
 */
function floorLevel(): LevelMap {
  return levelMapFromRows(
    [
      "ggg....................................b",
      "ggg",
      "ggg",
      "kkkkk",
      `${"r".repeat(20)}..........rr`,
    ].map((row) => row.padEnd(40, ".")),
  );
}

/** Cell indexes in order, since entities list their cells in fill order. */
function sorted(cells: readonly number[]): number[] {
  // oxlint-disable-next-line unicorn/no-array-sort -- sorts a copy; toSorted needs ES2023 (iOS 16+)
  return [...cells].sort((a, b) => a - b);
}

describe("checkLevel", () => {
  it("finds nothing wrong with a hero, a goal and red out of the way", () => {
    expect(checkLevel(levelMapFromRows(["g.......b......r", "kkkkkkkkkkkkkkkk"]))).toEqual([]);
  });

  it("says when there is no hero and no goal", () => {
    expect(checkLevel(levelMapFromRows(["...r", "kkkk"])).map((p) => p.kind)).toEqual([
      "no-hero",
      "no-goal",
    ]);
  });

  it("marks red touching a hero piece where it starts, and not red further away", () => {
    // A red mark on the hero and a red post well away from it.
    const map = levelMapFromRows([
      "ggg.........r..b",
      "grg.........r...",
      "ggg.............",
      "kkkkkkkkkkkkkkkk",
    ]);
    expect(checkLevel(map)).toEqual([{ kind: "red-at-start", cells: [17] }]);
  });

  it("puts red at the start before a missing goal, since that red is marked", () => {
    const map = levelMapFromRows(["ggg", "grg", "ggg", "kkk"]);
    expect(checkLevel(map).map((p) => p.kind)).toEqual(["red-at-start", "no-goal"]);
  });

  it("marks all of a red floor just under a hero, and not red further off", () => {
    // The floor is inside the start clearance, so all of it counts, even
    // the far end.
    const map = floorLevel();
    const floor = Array.from({ length: 20 }, (_, x) => 4 * 40 + x);
    const problems = checkLevel(map);
    expect(problems.map((p) => p.kind)).toEqual(["red-at-start"]);
    const [red] = problems;
    expect(red?.kind === "red-at-start" && sorted(red.cells)).toEqual(floor);
  });

  it("marks the same red the platformer makes harmless", () => {
    const map = floorLevel();
    const cellSize = compilePlatformer(map).pageWidth / map.width;
    const harmless = compilePlatformer(map).harmlessRed.flatMap((box) => {
      const cells: number[] = [];
      for (let y = box.y / cellSize; y < (box.y + box.height) / cellSize - 0.5; y++) {
        for (let x = box.x / cellSize; x < (box.x + box.width) / cellSize - 0.5; x++) {
          cells.push(Math.round(y) * map.width + Math.round(x));
        }
      }
      return cells;
    });
    expect(sorted(harmless)).toEqual(sorted(redAtHeroStarts(map)));
  });
});
