import { describe, expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import { checkLevel } from "./check";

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
});
