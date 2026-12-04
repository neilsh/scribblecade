import { describe, expect, it } from "vitest";
import { type LevelMap, levelMapFromRows } from "../level/level-map";
import {
  absorbFlecks,
  cleanUp,
  clearFringes,
  closeGaps,
  dropStrays,
  removeFrame,
} from "./clean-up";

/** A level map as text rows again, the inverse of `levelMapFromRows`. */
function rows(map: LevelMap): string[] {
  const chars = ".kgbrp";
  return Array.from({ length: map.height }, (_, y) =>
    Array.from(map.cells.subarray(y * map.width, (y + 1) * map.width), (code) =>
      chars.charAt(code),
    ).join(""),
  );
}

/** A blank page `size` cells square with `draw` applied to its rows. */
function page(size: number, draw: (grid: string[][]) => void): LevelMap {
  const grid = Array.from({ length: size }, () => Array.from({ length: size }, () => "."));
  draw(grid);
  return levelMapFromRows(grid.map((row) => row.join("")));
}

function set(grid: string[][], x: number, y: number, value: string): void {
  const row = grid[y];
  if (row) row[x] = value;
}

/** A thin frame one cell in from each edge, as tapped corners leave it. */
function frame(grid: string[][]): void {
  const size = grid.length;
  for (let i = 1; i < size - 1; i++) {
    set(grid, i, 1, "k");
    set(grid, i, size - 2, "k");
    set(grid, 1, i, "k");
    set(grid, size - 2, i, "k");
  }
}

describe("removeFrame", () => {
  it("clears a printed frame but keeps a stroke that crosses it", () => {
    const map = page(100, (grid) => {
      frame(grid);
      // A black post from the bottom frame up into the page.
      for (let y = 60; y < 99; y++) set(grid, 50, y, "k");
    });
    const cleaned = rows(removeFrame(map));
    expect(cleaned[1]?.slice(2, 98)).toBe(".".repeat(96));
    expect(cleaned[50]).toBe(".".repeat(100));
    for (let y = 60; y < 99; y++) expect(cleaned[y]?.charAt(50), `row ${String(y)}`).toBe("k");
  });

  it("leaves plain paper alone, even with a short line near an edge", () => {
    const map = page(100, (grid) => {
      for (let x = 10; x < 25; x++) set(grid, x, 98, "k");
    });
    expect(removeFrame(map)).toEqual(map);
  });

  it("needs a frame on at least three edges", () => {
    const map = page(100, (grid) => {
      for (let i = 0; i < 100; i++) set(grid, i, 97, "k");
      for (let i = 0; i < 100; i++) set(grid, 98, i, "k");
    });
    expect(removeFrame(map)).toEqual(map);
  });

  it("only clears black", () => {
    const map = page(100, (grid) => {
      for (let i = 0; i < 100; i++) set(grid, i, 1, "r");
    });
    expect(removeFrame(map)).toEqual(map);
  });
});

describe("clearFringes", () => {
  it("turns a one-cell fringe along a black stroke black", () => {
    const map = levelMapFromRows(["..........", "pppppppppp", "kkkkkkkkkk", "kkkkkkkkkk"]);
    expect(rows(clearFringes(map))[1]).toBe("kkkkkkkkkk");
  });

  it("keeps a thick colored stroke that touches black, and the black", () => {
    const map = levelMapFromRows(["..ggg..", "..ggg..", "..ggg..", "kkkkkkk", "......."]);
    expect(clearFringes(map)).toEqual(map);
  });
});

/** A green head 10 cells square standing on a black ledge. */
function head(grid: string[][]): void {
  for (let y = 2; y < 12; y++) for (let x = 2; x < 12; x++) set(grid, x, y, "g");
  for (let x = 0; x < 14; x++) set(grid, x, 12, "k");
}

describe("absorbFlecks", () => {
  it("recolors a small fleck to the color it touches", () => {
    const map = page(20, (grid) => {
      for (let y = 2; y < 18; y++) for (let x = 2; x < 10; x++) set(grid, x, y, "g");
      for (let y = 5; y < 9; y++) for (let x = 10; x < 12; x++) set(grid, x, y, "p");
    });
    const absorbed = rows(absorbFlecks(map));
    expect(absorbed.join("")).not.toContain("p");
    expect(absorbed[6]?.slice(2, 12)).toBe("gggggggggg");
  });

  it("clears a fleck that touches only black, and never turns one black", () => {
    const map = levelMapFromRows(["pp......", "kkkk..bb", "......bb"]);
    expect(rows(absorbFlecks(map))).toEqual(["........", "kkkk..bb", "......bb"]);
  });

  it("keeps black details on a colored shape: black is always terrain", () => {
    const map = page(14, (grid) => {
      head(grid);
      set(grid, 6, 6, "k");
      set(grid, 7, 6, "k");
      set(grid, 2, 8, "k");
    });
    expect(absorbFlecks(map)).toEqual(map);
  });

  it("leaves a lone fleck and big entities as they are", () => {
    const map = levelMapFromRows(["...p......"]);
    expect(absorbFlecks(map)).toEqual(map);
  });
});

describe("dropStrays", () => {
  it("drops specks and slivers along the edge, and keeps drawings", () => {
    const map = page(100, (grid) => {
      // A speck: 3 by 3.
      for (let y = 40; y < 43; y++) for (let x = 40; x < 43; x++) set(grid, x, y, "b");
      // A sliver of table along the left edge.
      for (let y = 10; y < 90; y++) set(grid, 0, y, "g");
      // A goal: 4 by 4.
      for (let y = 60; y < 64; y++) for (let x = 60; x < 64; x++) set(grid, x, y, "b");
      // A red band from the bottom edge up into the page.
      for (let y = 85; y < 100; y++) for (let x = 0; x < 100; x++) set(grid, x, y, "r");
    });
    const kept = rows(dropStrays(map));
    expect(kept[41]).toBe(".".repeat(100));
    expect(kept[50]?.charAt(0)).toBe(".");
    expect(kept[61]?.slice(60, 64)).toBe("bbbb");
    expect(kept[99]).toBe("r".repeat(100));
  });
});

describe("cleanUp", () => {
  it("removes the frame and anything left of it", () => {
    const map = page(100, (grid) => {
      frame(grid);
      for (let x = 20; x < 80; x++) set(grid, x, 70, "k");
    });
    const cleaned = rows(cleanUp(map));
    expect(cleaned.join("").replaceAll(".", "")).toBe("k".repeat(60));
  });
});

/** A letter-shaped page as big as a real level map: 512 by 400 cells. */
function letterPage(draw: (grid: string[][]) => void): LevelMap {
  const grid = Array.from({ length: 400 }, () => Array.from({ length: 512 }, () => "."));
  draw(grid);
  return levelMapFromRows(grid.map((row) => row.join("")));
}

/** A printed frame 2 cells thick, 1 cell in from the edges. */
function letterFrame(grid: string[][]): void {
  for (let x = 1; x < 511; x++) for (const y of [1, 2, 397, 398]) set(grid, x, y, "k");
  for (let y = 1; y < 399; y++) for (const x of [1, 2, 509, 510]) set(grid, x, y, "k");
}

/** A ground line 4 cells thick, from `top` down, across the middle. */
function groundLine(grid: string[][], top: number): void {
  for (let y = top; y < top + 4; y++) for (let x = 100; x < 400; x++) set(grid, x, y, "k");
}

function blackCells(map: LevelMap): number {
  return rows(map).join("").split("k").length - 1;
}

describe("cleanUp keeps ground drawn near the bottom edge", () => {
  it("keeps a ground line drawn along the frame, touching it", () => {
    const map = letterPage((grid) => {
      letterFrame(grid);
      groundLine(grid, 393);
    });
    expect(blackCells(cleanUp(map))).toBe(300 * 4);
  });

  it("keeps a ground line drawn just above the frame", () => {
    const map = letterPage((grid) => {
      letterFrame(grid);
      groundLine(grid, 390);
    });
    expect(blackCells(cleanUp(map))).toBe(300 * 4);
  });

  it("keeps a ground line near the bottom of plain paper", () => {
    expect(
      blackCells(
        cleanUp(
          letterPage((grid) => {
            groundLine(grid, 389);
          }),
        ),
      ),
    ).toBe(300 * 4);
  });
});

/** A blue ring around an empty `w` by `h` hole. */
function ring(w: number, h: number): LevelMap {
  return page(Math.max(w, h) + 6, (grid) => {
    for (let y = 2; y < h + 4; y++) {
      for (let x = 2; x < w + 4; x++) {
        const inside = x > 2 && x < w + 3 && y > 2 && y < h + 3;
        if (!inside) set(grid, x, y, "b");
      }
    }
  });
}

describe("closeGaps", () => {
  it("fills gaps up to 2 cells wide between strokes of one color", () => {
    const map = levelMapFromRows([
      "..........",
      ".rr.rr..rr",
      ".rr.rr..rr",
      ".rr.rr..rr",
      "..........",
    ]);
    expect(rows(closeGaps(map))).toEqual([
      "..........",
      ".rrrrrrrrr",
      ".rrrrrrrrr",
      ".rrrrrrrrr",
      "..........",
    ]);
  });

  it("leaves gaps of 3 cells or more open", () => {
    const map = levelMapFromRows(["........", ".gg...gg", ".gg...gg", ".gg...gg", "........"]);
    expect(rows(closeGaps(map))).toEqual(rows(map));
  });

  it("fills a small enclosed hole but not the inside of a big outline", () => {
    const small = levelMapFromRows([
      "........",
      ".bbbbbb.",
      ".b...bb.",
      ".b...bb.",
      ".b...bb.",
      ".bbbbbb.",
      "........",
    ]);
    expect(rows(closeGaps(small))[3]).toBe(".bbbbbb.");
    const outline = page(20, (grid) => {
      for (let i = 2; i < 18; i++) {
        set(grid, i, 2, "r");
        set(grid, i, 17, "r");
        set(grid, 2, i, "r");
        set(grid, 17, i, "r");
      }
    });
    expect(rows(closeGaps(outline))[10]).toBe("..r..............r..");
  });

  it("never grows one color along another's ink", () => {
    const map = levelMapFromRows(["......", ".rg.r.", ".rg.r.", ".rg.r.", "......"]);
    expect(rows(closeGaps(map))).toEqual(rows(map));
  });

  it("leaves a small hole in black ink open, like a window", () => {
    const map = levelMapFromRows([
      "........",
      ".kkkkkk.",
      ".k....k.",
      ".k....k.",
      ".k....k.",
      ".k....k.",
      ".kkkkkk.",
      "........",
    ]);
    expect(rows(closeGaps(map))).toEqual(rows(map));
  });

  it("fills holes up to 48 cells, not 49, and none that touch the page's edge", () => {
    expect(rows(closeGaps(ring(6, 8)))[6]?.slice(3, 9)).toBe("bbbbbb");
    expect(rows(closeGaps(ring(7, 7)))[6]?.slice(3, 10)).toBe(".......");
    const edge = levelMapFromRows(
      ["bbbbb", "b...b", "b...b", "b...b", "bbbbb"].map((r) => r.replace(/^b/, ".")),
    );
    expect(rows(closeGaps(edge))[2]).toBe("....b");
  });

  it("never fills across another color, and a cell two colors reach stays empty", () => {
    const map = levelMapFromRows(["........", ".kk.gg..", ".kk.gg..", ".kk.gg..", "........"]);
    expect(rows(closeGaps(map))).toEqual(rows(map));
  });

  it("doesn't fill a hole bordered by two colors", () => {
    const map = levelMapFromRows([
      ".......",
      ".kkkkk.",
      ".k...g.",
      ".k...g.",
      ".k...g.",
      ".kkkgg.",
      ".......",
    ]);
    expect(rows(closeGaps(map))[3]).toBe(".k...g.");
  });
});
