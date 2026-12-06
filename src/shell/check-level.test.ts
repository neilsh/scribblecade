import { describe, expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import { checkFor } from "./check-level";

describe("checkFor", () => {
  it("checks a blank page as each game would", () => {
    const map = levelMapFromRows(["....", "....", "kkkk"]);
    expect(checkFor("platformer", map)[0]?.kind).toBe("no-hero");
    expect(checkFor(undefined, map)[0]?.kind).toBe("no-hero");
    for (const mode of ["slingshot", "pinball", "golf", "herd"] as const) {
      expect(checkFor(mode, map).length).toBeGreaterThan(0);
    }
  });

  it("finds nothing wrong with a hero and a goal in Jump", () => {
    const map = levelMapFromRows(["g..b", "kkkk"]);
    expect(checkFor("platformer", map)).toEqual([]);
  });
});
