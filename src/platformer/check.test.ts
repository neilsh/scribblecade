import { describe, expect, it } from "vitest";
import { EMPTY_CELL, keyColorCode, type LevelMap, levelMapFromRows } from "../level/level-map";
import { checkLevel, findWalledInGoals } from "./check";
import { JUMP_RULES, MAZE_RULES, ROLL_RULES } from "./rules";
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

/** A 512-cell-wide map with a hero, a goal, and a black dot `size` cells square. */
function dotted(size: number): LevelMap {
  const rows = Array.from({ length: 40 }, () => Array.from({ length: 512 }, () => "."));
  const block = (x: number, y: number, n: number, c: string): void => {
    for (let dy = 0; dy < n; dy++) {
      const row = rows[y + dy];
      if (row) for (let dx = 0; dx < n; dx++) row[x + dx] = c;
    }
  };
  block(0, 0, 10, "g");
  block(100, 0, 10, "b");
  block(300, 20, size, "k");
  block(400, 0, 10, "k");
  return levelMapFromRows(rows.map((row) => row.join("")));
}

describe("specks", () => {
  it("finds a 4 by 4 dot as a speck, to erase in one tap", () => {
    const problems = checkLevel(dotted(4));
    expect(problems.map((p) => p.kind)).toEqual(["specks"]);
    expect(problems[0]?.kind === "specks" ? problems[0].cells.length : 0).toBe(16);
  });

  it("keeps the only goal, however small", () => {
    const map = dotted(5);
    const cells = map.cells.slice();
    for (let i = 0; i < cells.length; i++)
      if (cells[i] === keyColorCode("blue")) cells[i] = EMPTY_CELL;
    cells[700] = keyColorCode("blue");
    expect(checkLevel({ ...map, cells }).map((p) => p.kind)).toEqual([]);
  });

  it("finds no specks on a small hand-made map", () => {
    expect(checkLevel(levelMapFromRows(["g..b..k..k", "kkkkkkkkkk"]))).toEqual([]);
  });

  it("keeps a 5 by 5 dot, which is drawn on purpose", () => {
    expect(checkLevel(dotted(5))).toEqual([]);
  });
});

/**
 * A 200 by 20 maze, wide so the hero is a few cells across: a hero at the
 * left, a black wall near it with a door `door` cells tall, and a goal at
 * the far right.
 */
function wallLevel(door: number): LevelMap {
  const rows: string[] = [];
  for (let y = 0; y < 20; y++) {
    const wall = y >= 8 && y < 8 + door ? "." : "k";
    const left = y >= 9 && y < 12 ? "...ggg" : "......";
    const right = y >= 9 && y < 12 ? "...bbb" : "......";
    rows.push(`${left.padEnd(19, ".")}${wall}${"".padEnd(174, ".")}${right}`);
  }
  return levelMapFromRows(rows);
}

describe("findWalledInGoals", () => {
  it("finds nothing when the door is wide enough", () => {
    expect(findWalledInGoals(wallLevel(6))).toEqual([]);
  });

  it("marks a goal behind a wall with no door", () => {
    const map = wallLevel(0);
    const goal = sorted(findWalledInGoals(map));
    expect(goal).toHaveLength(9);
    expect(goal.every((cell) => map.cells[cell] === keyColorCode("blue"))).toBe(true);
  });

  it("marks a goal behind a crack too thin for the hero", () => {
    expect(findWalledInGoals(wallLevel(1))).toHaveLength(9);
  });

  it("handles a tiny hero in the top row, whose box pokes above the page", () => {
    const rows = Array.from({ length: 20 }, () => ".".repeat(200));
    rows[0] = `g${".".repeat(198)}b`;
    expect(findWalledInGoals(levelMapFromRows(rows))).toEqual([]);
  });

  it("finds nothing without a hero or a goal", () => {
    expect(findWalledInGoals(levelMapFromRows(["g..k..."]))).toEqual([]);
    expect(findWalledInGoals(levelMapFromRows(["...k..b"]))).toEqual([]);
  });
});

describe("checkLevel with rules", () => {
  it("warns about walled-in goals in Maze and Roll, not in Jump", () => {
    const map = wallLevel(0);
    expect(checkLevel(map, MAZE_RULES).map((p) => p.kind)).toEqual(["walled-in"]);
    expect(checkLevel(map, ROLL_RULES).map((p) => p.kind)).toEqual(["walled-in"]);
    expect(checkLevel(map, JUMP_RULES)).toEqual([]);
    expect(checkLevel(map)).toEqual([]);
  });
});
