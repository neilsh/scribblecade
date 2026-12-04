import { describe, expect, it } from "vitest";
import { applyEdits, paintCells, type UndoStep, undoStroke } from "./edits";
import { compilePlatformer } from "../platformer/compile";
import { findEntities } from "./entities";
import { keyColorCode, levelMapFromRows } from "./level-map";
import { stampCells } from "./stamp";
import type { Sticker } from "./stickers";

const G = keyColorCode("green");

/** An L shape, 2 wide and 4 tall, drawn half as tall as its page. */
const ell: Sticker = {
  color: "green",
  box: { x: 0, y: 0, width: 2, height: 4 },
  cells: new Uint8Array([G, 0, G, 0, G, 0, G, G]),
  size: 0.5,
};

/** The cells as rows of `#` and `.`, for reading in tests. */
function picture(cells: readonly number[], width: number, height: number): string[] {
  const set = new Set(cells);
  return Array.from({ length: height }, (_row, y) =>
    Array.from({ length: width }, (_cell, x) => (set.has(y * width + x) ? "#" : ".")).join(""),
  );
}

describe("stampCells", () => {
  it("stamps as drawn, centered where the finger is", () => {
    expect(
      picture(stampCells(ell, 8, 8, { x: 4, y: 4, size: "drawn", flip: false }), 8, 8),
    ).toEqual([
      "........",
      "........",
      "...#....",
      "...#....",
      "...#....",
      "...##...",
      "........",
      "........",
    ]);
  });

  it("flips it", () => {
    expect(picture(stampCells(ell, 8, 8, { x: 4, y: 4, size: "drawn", flip: true }), 8, 8)).toEqual(
      [
        "........",
        "........",
        "....#...",
        "....#...",
        "....#...",
        "...##...",
        "........",
        "........",
      ],
    );
  });

  it("scales by the page, not the cells", () => {
    // On a 16-cell page, as drawn is 8 cells tall; big is 12; small 4.
    const tall = (["small", "drawn", "big"] as const).map(
      (size) =>
        new Set(
          stampCells(ell, 16, 16, { x: 8, y: 8, size, flip: false }).map((i) => Math.floor(i / 16)),
        ).size,
    );
    expect(tall).toEqual([4, 8, 12]);
    const wide = (["small", "drawn", "big"] as const).map(
      (size) =>
        new Set(stampCells(ell, 16, 16, { x: 8, y: 8, size, flip: false }).map((i) => i % 16)).size,
    );
    expect(wide).toEqual([2, 4, 6]);
  });

  it("leaves out cells off the page", () => {
    const cells = stampCells(ell, 8, 8, { x: 0, y: 0, size: "drawn", flip: false });
    expect(picture(cells, 8, 8).slice(0, 2)).toEqual(["........", "#......."]);
    expect(cells).toHaveLength(1);
  });
});

describe("stamping onto a level", () => {
  it("never erases under the sticker's empty part", () => {
    const read = levelMapFromRows(
      ["........", "........", "....k...", "........"].concat(Array(4).fill("........")),
    );
    const edits = new Map<number, number>();
    paintCells(read, edits, stampCells(ell, 8, 8, { x: 4, y: 4, size: "drawn", flip: false }), G);
    expect(applyEdits(read, edits).cells[2 * 8 + 4]).toBe(keyColorCode("black"));
  });

  it("paints only inked cells, plays as a hero, and undoes in one step", () => {
    const read = levelMapFromRows([
      "........",
      "........",
      "........",
      "........",
      "........",
      "kkkkkkkk",
      "........",
      "........",
    ]);
    const edits = new Map<number, number>();
    const step: UndoStep = new Map();
    // Rows 2 to 5 at columns 3 and 4: the L's foot lands on the floor.
    const cells = stampCells(ell, 8, 8, { x: 4, y: 4, size: "drawn", flip: false });
    paintCells(read, edits, cells, G, step);
    const stamped = applyEdits(read, edits);
    expect(findEntities(stamped, "green")).toHaveLength(1);
    expect(compilePlatformer(stamped).heroStarts).toHaveLength(1);
    // Stamped green over the floor where the foot is; black kept beside it.
    expect(stamped.cells[5 * 8 + 3]).toBe(G);
    expect(stamped.cells[5 * 8 + 5]).toBe(keyColorCode("black"));
    undoStroke(read, edits, step);
    expect(edits.size).toBe(0);
    expect(applyEdits(read, edits).cells[5 * 8 + 3]).toBe(keyColorCode("black"));
  });

  it("stamps big and flipped, then undoes in one step", () => {
    const read = levelMapFromRows(Array.from({ length: 16 }, () => "k".repeat(16)));
    const edits = new Map<number, number>();
    const step: UndoStep = new Map();
    const cells = stampCells(ell, 16, 16, { x: 8, y: 8, size: "big", flip: true });
    // Big on a 16-cell page: 12 tall, 6 wide, the foot to the left.
    expect(picture(cells, 16, 16).slice(2, 14)).toEqual([
      ...Array.from({ length: 9 }, () => "........###....."),
      ...Array.from({ length: 3 }, () => ".....######....."),
    ]);
    paintCells(read, edits, cells, G, step);
    expect(edits.size).toBe(cells.length);
    undoStroke(read, edits, step);
    expect(edits.size).toBe(0);
  });
});
