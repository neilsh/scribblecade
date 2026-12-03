import { describe, expect, it } from "vitest";
import { mergeCellRects, pieceBounds } from "./cell-rects";
import { levelMapFromRows } from "./level-map";

describe("mergeCellRects", () => {
  it("covers a filled block with one rectangle", () => {
    const map = levelMapFromRows(["....", ".kk.", ".kk.", "...."]);
    expect(mergeCellRects(map, "black")).toEqual([{ x: 1, y: 1, width: 2, height: 2 }]);
  });

  it("splits an L shape into a wide bar and a post", () => {
    const map = levelMapFromRows(["k...", "k...", "kkkk"]);
    expect(mergeCellRects(map, "black")).toEqual([
      { x: 0, y: 0, width: 1, height: 3 },
      { x: 1, y: 2, width: 3, height: 1 },
    ]);
  });

  it("covers each cell of the color exactly once and nothing else", () => {
    const rows = ["kk.kk.g", ".kkk..k", "k.k.kkk", "kkkkk.."];
    const map = levelMapFromRows(rows);
    const covered = rows.map((row) => Array.from({ length: row.length }, () => 0));
    for (const rect of mergeCellRects(map, "black")) {
      for (let y = rect.y; y < rect.y + rect.height; y++) {
        for (let x = rect.x; x < rect.x + rect.width; x++) {
          const row = covered[y];
          if (row) row[x] = (row[x] ?? 0) + 1;
        }
      }
    }
    const expected = rows.map((row) => row.split("").map((c) => (c === "k" ? 1 : 0)));
    expect(covered).toEqual(expected);
  });

  it("returns nothing when the color is absent", () => {
    expect(mergeCellRects(levelMapFromRows(["kk"]), "green")).toEqual([]);
  });
});

describe("pieceBounds", () => {
  it("finds separate pieces, joining cells that touch at corners", () => {
    const map = levelMapFromRows(["g....", ".g..g", "....g", "gg..."]);
    expect(pieceBounds(map, "green")).toEqual([
      { x: 0, y: 0, width: 2, height: 2 },
      { x: 4, y: 1, width: 1, height: 2 },
      { x: 0, y: 3, width: 2, height: 1 },
    ]);
  });
});
