import { describe, expect, it } from "vitest";
import { KEY_COLORS } from "../level/level-map";
import { GUIDES } from "./guides";

describe("How to draw guides", () => {
  it("has one page per game on the game button", () => {
    expect(GUIDES.map((guide) => guide.name)).toEqual([
      "Jump",
      "Maze",
      "Roll",
      "Throw",
      "Pinball",
      "Golf",
      "Herd",
    ]);
  });

  it.each(GUIDES)("$name says what every color does in a few words", (guide) => {
    for (const color of KEY_COLORS) {
      const line = guide.colors[color];
      expect(line.split(" ").length).toBeLessThanOrEqual(9);
    }
  });

  it.each(GUIDES)("$name's picture uses every color", (guide) => {
    const used = new Set(guide.picture.map((stroke) => stroke.color));
    expect(new Set(KEY_COLORS)).toEqual(used);
  });
});
