import { readFileSync } from "node:fs";
import jpeg from "jpeg-js";
import { describe, expect, it } from "vitest";
import { findPageCorners } from "../vision/find-page";
import { flattenPage } from "../vision/flatten";
import { readLevelMap } from "../vision/read-level";
import { EMPTY_CELL, keyColorCode, type LevelMap, levelMapFromRows } from "./level-map";
import { collectStickers, cutSticker, nextType, retypeSticker, stickerCells } from "./stickers";

/** A `size` by `size` map, empty but for what `draw` puts in it. */
function page(size: number, draw: (set: (x: number, y: number, letter: string) => void) => void) {
  const grid = Array.from({ length: size }, () => Array.from({ length: size }, () => "."));
  draw((x, y, letter) => {
    const row = grid[y];
    if (row) row[x] = letter;
  });
  return levelMapFromRows(grid.map((row) => row.join("")));
}

/** A filled `w` by `h` block of `letter` at (x, y). */
function block(x: number, y: number, w: number, h: number, letter: string) {
  return (set: (x: number, y: number, letter: string) => void): void => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) set(i, j, letter);
  };
}

function readFixture(name: string): LevelMap {
  const file = readFileSync(new URL(`../../fixtures/${name}.jpg`, import.meta.url));
  const decoded = jpeg.decode(file, { useTArray: true, formatAsRGBA: true });
  const photo = {
    width: decoded.width,
    height: decoded.height,
    data: new Uint8ClampedArray(decoded.data),
  };
  const corners = findPageCorners(photo);
  if (!corners) throw new Error(`No page in ${name}`);
  return readLevelMap(flattenPage(photo, corners));
}

describe("collectStickers", () => {
  it("keeps a big enough thing, cut out to its box", () => {
    const map = page(100, block(10, 20, 25, 20, "g"));
    const [sticker, ...rest] = collectStickers(map);
    expect(rest).toEqual([]);
    expect(sticker?.color).toBe("green");
    expect(sticker?.box).toEqual({ x: 10, y: 20, width: 25, height: 20 });
    expect(sticker?.cells.every((c) => c === keyColorCode("green"))).toBe(true);
    expect(sticker?.size).toBeCloseTo(0.25);
  });

  it("skips things under 500 cells", () => {
    expect(collectStickers(page(100, block(10, 10, 20, 24, "b")))).toHaveLength(0);
    expect(collectStickers(page(100, block(10, 10, 20, 25, "b")))).toHaveLength(1);
  });

  it("skips things touching the page's edge", () => {
    expect(collectStickers(page(100, block(0, 10, 30, 30, "r")))).toHaveLength(0);
    expect(collectStickers(page(100, block(70, 70, 30, 30, "r")))).toHaveLength(0);
  });

  it("skips things over 40% of the page wide or tall", () => {
    expect(collectStickers(page(100, block(10, 10, 41, 15, "p")))).toHaveLength(0);
    expect(collectStickers(page(100, block(10, 10, 15, 41, "p")))).toHaveLength(0);
    expect(collectStickers(page(100, block(10, 10, 40, 15, "p")))).toHaveLength(1);
  });

  it("never makes a sticker of black, nor keeps black inside or touching a thing", () => {
    const map = page(100, (set) => {
      block(10, 10, 30, 30, "k")(set);
      block(50, 10, 30, 30, "p")(set);
      // An eye drawn in black inside it, and wheels touching its bottom.
      block(60, 20, 4, 4, "k")(set);
      block(52, 40, 6, 4, "k")(set);
    });
    const stickers = collectStickers(map);
    expect(stickers.map((s) => s.color)).toEqual(["purple"]);
    const cells = stickers[0]?.cells ?? new Uint8Array();
    expect(cells.includes(keyColorCode("black"))).toBe(false);
    // The eye is a hole in the sticker.
    expect(cells[(20 - 10) * 30 + (60 - 50)]).toBe(EMPTY_CELL);
  });

  it("finds the drawn things in platformer-triangles", { timeout: 20_000 }, () => {
    const stickers = collectStickers(readFixture("platformer-triangles-noflash"));
    // Two stick figures, the raindrop, the 502-cell triangle side and the
    // purple square; not the red band or the ground line.
    expect(stickers.map((s) => s.color)).toEqual(["green", "green", "blue", "red", "purple"]);
  });

  it("finds the drawn things in platformer-fire-boat, with no black", { timeout: 20_000 }, () => {
    const stickers = collectStickers(readFixture("platformer-fire-boat-noflash"));
    // The stick figure, the raindrop, the fire and the boat, the cart and
    // the lamp with its dock.
    expect(stickers.map((s) => s.color)).toEqual([
      "green",
      "blue",
      "red",
      "red",
      "purple",
      "purple",
    ]);
    for (const { cells } of stickers) expect(cells.includes(keyColorCode("black"))).toBe(false);
  });
});

describe("cutSticker", () => {
  it("cuts out a thing of any size, and only its own cells", () => {
    // Two green cells kept; the red cell inside the box stays empty.
    const map = levelMapFromRows(["....", ".gr.", "..g.", "...."]);
    const sticker = cutSticker(map, {
      color: "green",
      bounds: { x: 1, y: 1, width: 2, height: 2 },
      cells: [5, 10],
    });
    const g = keyColorCode("green");
    expect([...sticker.cells]).toEqual([g, EMPTY_CELL, EMPTY_CELL, g]);
    expect(sticker.size).toBe(0.5);
  });
});

describe("stickerCells", () => {
  it("gives the map cells the sticker was inked on", () => {
    const sticker = {
      color: "purple" as const,
      box: { x: 2, y: 1, width: 2, height: 2 },
      cells: new Uint8Array([5, 0, 0, 5]),
      size: 0.1,
    };
    expect(stickerCells(sticker, 10)).toEqual([12, 23]);
  });
});

describe("retypeSticker", () => {
  it("plays the same drawing as another type, keeping its ink", () => {
    const map = levelMapFromRows([".....", ".rr..", ".r...", "....."]);
    const sticker = {
      ...cutSticker(map, {
        color: "red",
        bounds: { x: 1, y: 1, width: 2, height: 2 },
        cells: [6, 7, 11],
      }),
      ink: "data:image/png;base64,",
    };
    const goal = retypeSticker(sticker, "blue");
    expect(goal.color).toBe("blue");
    expect(goal.ink).toBe(sticker.ink);
    expect(goal.drawnAs).toBe("red");
    expect(retypeSticker(goal, "red").drawnAs).toBeUndefined();
    expect([...goal.cells]).toEqual(
      [...sticker.cells].map((v) => (v === EMPTY_CELL ? EMPTY_CELL : keyColorCode("blue"))),
    );
  });

  it("drops stay put unless it stays purple", () => {
    const map = levelMapFromRows(["...", ".p.", "..."]);
    const box = {
      ...cutSticker(map, {
        color: "purple",
        bounds: { x: 1, y: 1, width: 1, height: 1 },
        cells: [4],
      }),
      staysPut: true as const,
    };
    expect(retypeSticker(box, "red").staysPut).toBeUndefined();
    expect(retypeSticker(box, "purple").staysPut).toBe(true);
  });
});

describe("nextType", () => {
  it("cycles Hero, Goal, Danger, Box", () => {
    expect(nextType("green")).toBe("blue");
    expect(nextType("blue")).toBe("red");
    expect(nextType("red")).toBe("purple");
    expect(nextType("purple")).toBe("green");
  });
});
