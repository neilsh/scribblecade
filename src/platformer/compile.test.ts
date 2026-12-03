import { describe, expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import { compilePlatformer } from "./compile";

// 16 cells on the long edge, so one cell is one world unit.
const ROWS = [
  "................",
  "..g.............",
  "..g.............",
  "kkkkkk....kkkkkk",
  "kkkkkk....kkkkkk",
];

describe("compilePlatformer", () => {
  const level = compilePlatformer(levelMapFromRows(ROWS));

  it("scales the page so its long edge is 16 units", () => {
    expect(level.pageWidth).toBe(16);
    expect(level.pageHeight).toBe(5);
  });

  it("merges black cells into terrain boxes", () => {
    expect(level.terrain).toEqual([
      { x: 0, y: 3, width: 6, height: 2 },
      { x: 10, y: 3, width: 6, height: 2 },
    ]);
  });

  it("clamps a big hero to a sensible box, standing where it was drawn", () => {
    // Drawn 1 wide and 2 tall at x 2..3, y 1..3. Width clamps down to 0.96
    // (6% of 16) and height down to 1.44 (9% of 16).
    expect(level.heroStarts).toHaveLength(1);
    const hero = level.heroStarts[0];
    expect(hero?.width).toBeCloseTo(0.96);
    expect(hero?.height).toBeCloseTo(1.44);
    expect(hero?.x).toBeCloseTo(2.5 - 0.48);
    expect((hero?.y ?? 0) + (hero?.height ?? 0)).toBeCloseTo(3);
  });

  it("grows a tiny hero to the smallest box", () => {
    // 64 cells on the long edge: one green cell is 0.25 units, below the
    // smallest box of 0.32 wide (2%) and 0.48 tall (3%).
    const tiny = compilePlatformer(levelMapFromRows([`g${".".repeat(63)}`, "k".repeat(64)]));
    expect(tiny.heroStarts[0]?.width).toBeCloseTo(0.32);
    expect(tiny.heroStarts[0]?.height).toBeCloseTo(0.48);
  });

  it("makes one hero piece per separate green piece", () => {
    const two = compilePlatformer(levelMapFromRows(["g..g", "kkkk"]));
    expect(two.heroStarts).toHaveLength(2);
  });
});
