import { describe, expect, it } from "vitest";
import { EMPTY_CELL, keyColorCode, levelMapFromRows } from "./level-map";

describe("levelMapFromRows", () => {
  it("reads each character as a key color or empty", () => {
    const map = levelMapFromRows(["kg.", "brp"]);
    expect(map.width).toBe(3);
    expect(map.height).toBe(2);
    expect([...map.cells]).toEqual([
      keyColorCode("black"),
      keyColorCode("green"),
      EMPTY_CELL,
      keyColorCode("blue"),
      keyColorCode("red"),
      keyColorCode("purple"),
    ]);
  });

  it("gives every key color a distinct non-empty code", () => {
    const codes = (["black", "green", "blue", "red", "purple"] as const).map(keyColorCode);
    expect(new Set(codes).size).toBe(5);
    expect(codes).not.toContain(EMPTY_CELL);
  });

  it("rejects ragged rows, unknown characters and empty maps", () => {
    expect(() => levelMapFromRows(["kk", "k"])).toThrow(/Row 1/);
    expect(() => levelMapFromRows(["kx"])).toThrow(/Unknown cell "x"/);
    expect(() => levelMapFromRows([])).toThrow(/at least one cell/);
  });
});
