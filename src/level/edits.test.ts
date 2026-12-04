import { describe, expect, it } from "vitest";
import {
  applyEdits,
  type EntityEdits,
  type Edits,
  paintCells,
  paintStroke,
  propsOf,
  resizeCells,
  setPropsOf,
  type UndoStep,
  undoStroke,
} from "./edits";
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

describe("undoStroke", () => {
  it("takes back one stroke and only that one", () => {
    const read = levelMapFromRows(["kk..."]);
    const edits: Edits = new Map();
    const first: UndoStep = new Map();
    paintStroke(read, edits, { x: 0.5, y: 0.5 }, { x: 1.5, y: 0.5 }, 0.4, RED, first);
    const second: UndoStep = new Map();
    // Back and forth over the same cells: each is recorded once, as it was.
    paintStroke(read, edits, { x: 1.5, y: 0.5 }, { x: 4.5, y: 0.5 }, 0.4, GREEN, second);
    paintStroke(read, edits, { x: 4.5, y: 0.5 }, { x: 1.5, y: 0.5 }, 0.4, EMPTY_CELL, second);
    expect(rows(applyEdits(read, edits))).toEqual(["r...."]);

    const changed: [number, number][] = [];
    undoStroke(read, edits, second, (index, value) => changed.push([index, value]));
    expect(rows(applyEdits(read, edits))).toEqual(["rr..."]);
    expect(changed).toContainEqual([1, RED]);
    expect(changed).toContainEqual([4, EMPTY_CELL]);
    undoStroke(read, edits, first);
    expect(rows(applyEdits(read, edits))).toEqual(["kk..."]);
    expect(edits.size).toBe(0);
  });

  it("records nothing for a stroke that changes nothing", () => {
    const read = levelMapFromRows(["rr"]);
    const step: UndoStep = new Map();
    paintStroke(read, new Map(), { x: 0, y: 0.5 }, { x: 2, y: 0.5 }, 1, RED, step);
    expect(step.size).toBe(0);
  });
});

describe("paintCells", () => {
  it("recolors a whole entity as one Undo step", () => {
    const read = levelMapFromRows(["gg.", "..."]);
    const edits: Edits = new Map();
    const step: UndoStep = new Map();
    expect(paintCells(read, edits, [0, 1], RED, step)).toBe(true);
    expect(rows(applyEdits(read, edits))).toEqual(["rr.", "..."]);
    undoStroke(read, edits, step);
    expect(rows(applyEdits(read, edits))).toEqual(["gg.", "..."]);
  });

  it("reports no change when the cells already hold the value", () => {
    const read = levelMapFromRows(["gg."]);
    expect(paintCells(read, new Map(), [0, 1], GREEN)).toBe(false);
  });
});

describe("entity properties", () => {
  it("anchors Stays put or Falls to the first cell, and clears it back to the level's rule", () => {
    const entityEdits: EntityEdits = new Map();
    setPropsOf(entityEdits, [4, 5, 6], { staysPut: true });
    expect([...entityEdits.keys()]).toEqual([4]);
    expect(propsOf(entityEdits, [3, 4, 5]).staysPut).toBe(true);
    // Falls is kept too, since a level's rule can make purple stay put.
    setPropsOf(entityEdits, [4, 5, 6], { staysPut: false });
    expect([...entityEdits.entries()]).toEqual([[4, { staysPut: false }]]);
    setPropsOf(entityEdits, [4, 5, 6], {});
    expect(entityEdits.size).toBe(0);
    expect(propsOf(entityEdits, [4, 5, 6])).toEqual({});
  });

  it("keeps the property when painting nearby changes the entity's cells", () => {
    const entityEdits: EntityEdits = new Map();
    setPropsOf(entityEdits, [10, 11], { staysPut: true });
    // A stroke joined more cells on; the anchor is still among them.
    expect(propsOf(entityEdits, [8, 9, 10, 11, 12]).staysPut).toBe(true);
  });
});

/** Resizes the green thing in `start` by `scale`, and shows the map after. */
function resized(start: readonly string[], scale: number, edits: Edits = new Map()) {
  const read = levelMapFromRows(start);
  const map = applyEdits(read, edits);
  const cells = [...map.cells.keys()].filter((index) => map.cells[index] === GREEN);
  const step: UndoStep = new Map();
  const after = resizeCells(read, edits, cells, scale, step);
  return { read, edits, step, after, rows: rows(applyEdits(read, edits)) };
}

describe("resizeCells", () => {
  it("doubles a thing, keeping the middle of its bottom where it was", () => {
    const { rows: out } = resized(["......", "......", "..g...", "..gg..", "kkkkkk"], 2);
    expect(out).toEqual([".gg...", ".gg...", ".gggg.", ".gggg.", "kkkkkk"]);
  });

  it("halves a thing, and a thin line survives", () => {
    const { rows: out } = resized(["gggg", "g...", "g...", "g..."], 0.5);
    expect(out).toEqual(["....", "....", ".gg.", ".g.."]);
  });

  it("leaves a thing as it was at scale 1", () => {
    const { rows: out, step } = resized(["....", ".gg.", ".g.."], 1);
    expect(out).toEqual(["....", ".gg.", ".g.."]);
    expect(step.size).toBe(0);
  });

  it("never paints over other ink or off the map", () => {
    const { rows: out, after } = resized(["k...", "..g.", "..g."], 3);
    expect(out).toEqual(["kggg", ".ggg", ".ggg"]);
    expect(after).toHaveLength(9);
  });

  // Half a cell to spare on each side: the extra cell goes to the right.
  it("returns the cells the thing is made of, in an Undo step that takes it back", () => {
    const { read, edits, step, after } = resized(["....", "....", ".g..", "...."], 2);
    expect(new Set(after)).toEqual(new Set([5, 6, 9, 10]));
    undoStroke(read, edits, step);
    expect(rows(applyEdits(read, edits))).toEqual(["....", "....", ".g..", "...."]);
    expect(edits.size).toBe(0);
  });

  it("works on a thing that is already an edit, and keeps edits sparse", () => {
    const edits: Edits = new Map([[1, GREEN]]);
    const { rows: out } = resized(["..", ".."], 1, edits);
    expect(out).toEqual([".g", ".."]);
    const { rows: shrunk, edits: after } = resized(["gg", "gg"], 0.5);
    expect(shrunk).toEqual(["..", ".g"]);
    expect([...after.values()]).toEqual([EMPTY_CELL, EMPTY_CELL, EMPTY_CELL]);
  });

  it("changes nothing when there is no room left for the thing", () => {
    const { rows: out, after, step } = resized(["kkk", "kgk", "kkk"], 0);
    expect(after).toBeUndefined();
    expect(step.size).toBe(0);
    expect(out).toEqual(["kkk", "kgk", "kkk"]);
    expect(resizeCells(levelMapFromRows(["."]), new Map(), [], 2)).toBeUndefined();
  });
});
