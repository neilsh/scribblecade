import { describe, expect, it } from "vitest";
import { applyEdits, type Edits, paintStroke } from "./edits";
import { EMPTY_CELL, keyColorCode, levelMapFromRows } from "./level-map";
import type { LevelMap } from "./level-map";

const GREEN = keyColorCode("green");
const RED = keyColorCode("red");

/** A map as text rows, the inverse of `levelMapFromRows`. */
function rows(map: LevelMap): string[] {
  const letters = ".kgbrp";
  const out: string[] = [];
  for (let y = 0; y < map.height; y++) {
    let row = "";
    for (let x = 0; x < map.width; x++) row += letters.charAt(map.cells[y * map.width + x] ?? 0);
    out.push(row);
  }
  return out;
}

describe("applyEdits", () => {
  it("lays the edits over the read map without changing it", () => {
    const read = levelMapFromRows(["kk..", "...."]);
    const edits: Edits = new Map([
      [0, EMPTY_CELL],
      [6, GREEN],
    ]);
    expect(rows(applyEdits(read, edits))).toEqual([".k..", "..g."]);
    expect(rows(read)).toEqual(["kk..", "...."]);
  });

  it("ignores edits outside the map", () => {
    const read = levelMapFromRows(["k."]);
    expect(rows(applyEdits(read, new Map([[5, GREEN]])))).toEqual(["k."]);
  });
});

describe("paintStroke", () => {
  it("paints a dot: the cells whose centers are within the radius", () => {
    const read = levelMapFromRows([".....", ".....", "....."]);
    const edits: Edits = new Map();
    expect(paintStroke(read, edits, { x: 2.5, y: 1.5 }, { x: 2.5, y: 1.5 }, 1, RED)).toBe(true);
    expect(rows(applyEdits(read, edits))).toEqual(["..r..", ".rrr.", "..r.."]);
  });

  it("paints along the line between two points, clipped to the map", () => {
    const read = levelMapFromRows(["......", "......"]);
    const edits: Edits = new Map();
    paintStroke(read, edits, { x: -2, y: 0.5 }, { x: 3.5, y: 0.5 }, 0.5, GREEN);
    expect(rows(applyEdits(read, edits))).toEqual(["gggg..", "......"]);
  });

  it("erases ink, and keeps no entry for a cell put back as it was read", () => {
    const read = levelMapFromRows(["kkk"]);
    const edits: Edits = new Map();
    paintStroke(read, edits, { x: 0, y: 0.5 }, { x: 3, y: 0.5 }, 0.5, EMPTY_CELL);
    expect(rows(applyEdits(read, edits))).toEqual(["..."]);
    expect(edits.size).toBe(3);
    paintStroke(read, edits, { x: 1.5, y: 0.5 }, { x: 1.5, y: 0.5 }, 0.5, keyColorCode("black"));
    expect(rows(applyEdits(read, edits))).toEqual([".k."]);
    expect(edits.size).toBe(2);
  });

  it("says nothing changed when painting over the same color", () => {
    const read = levelMapFromRows(["rr"]);
    const edits: Edits = new Map();
    expect(paintStroke(read, edits, { x: 0, y: 0.5 }, { x: 2, y: 0.5 }, 1, RED)).toBe(false);
    expect(edits.size).toBe(0);
  });
});
