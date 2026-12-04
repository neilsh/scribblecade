import { readFileSync } from "node:fs";
import jpeg from "jpeg-js";
import { describe, expect, it } from "vitest";
import { findPageCorners } from "../vision/find-page";
import { flattenPage } from "../vision/flatten";
import { readLevelMap } from "../vision/read-level";
import { keyColorCode } from "./level-map";
import {
  addToShelf,
  capShelf,
  changeSticker,
  isRepeat,
  sameShape,
  type ShelfSticker,
} from "./repeat-stickers";
import { collectStickers, type Sticker } from "./stickers";

function stickersOf(name: string): Sticker[] {
  const file = readFileSync(new URL(`../../fixtures/${name}.jpg`, import.meta.url));
  const decoded = jpeg.decode(file, { useTArray: true, formatAsRGBA: true });
  const photo = {
    width: decoded.width,
    height: decoded.height,
    data: new Uint8ClampedArray(decoded.data),
  };
  const corners = findPageCorners(photo);
  if (!corners) throw new Error(`No page in ${name}`);
  return collectStickers(readLevelMap(flattenPage(photo, corners)));
}

/** A solid green sticker `width` by `height` at (x, y), from `level`. */
function solid(
  level: string,
  x: number,
  y: number,
  width: number,
  height: number,
  extra: Partial<ShelfSticker> = {},
): ShelfSticker {
  return {
    color: "green",
    box: { x, y, width, height },
    cells: new Uint8Array(width * height).fill(keyColorCode("green")),
    size: Math.max(width, height) / 512,
    level,
    savedAt: 0,
    starred: false,
    ...extra,
  };
}

describe("spotting repeat stickers", () => {
  it(
    "matches each thing in the flash photo with its no-flash twin, and nothing else",
    {
      timeout: 30_000,
    },
    () => {
      for (const drawing of ["platformer-triangles", "platformer-fire-boat"]) {
        const flash = stickersOf(`${drawing}-flash`);
        const noFlash = stickersOf(`${drawing}-noflash`);
        // The flash photo misses the 502-cell red triangle side, just under the bar.
        const twins = noFlash.filter((s) => flash.some((f) => sameShape(f, s)));
        expect(twins.length).toBe(flash.length);
        for (const f of flash) {
          expect(noFlash.filter((s) => sameShape(f, s))).toHaveLength(1);
        }
      }
    },
  );

  it(
    "tells different things apart: two stick figures, two drawings' raindrops",
    {
      timeout: 30_000,
    },
    () => {
      const triangles = stickersOf("platformer-triangles-noflash");
      const fireBoat = stickersOf("platformer-fire-boat-noflash");
      const all = [...triangles, ...fireBoat];
      for (const [i, a] of all.entries()) {
        for (const b of all.slice(i + 1)) expect(sameShape(a, b)).toBe(false);
      }
    },
  );

  it(
    "keeps every thing from one save, even a small one inside a big one's box",
    {
      timeout: 30_000,
    },
    () => {
      for (const drawing of ["platformer-triangles", "platformer-fire-boat"]) {
        const stickers = stickersOf(`${drawing}-noflash`);
        let shelf: ShelfSticker[] = [];
        for (const s of stickers)
          shelf = addToShelf(shelf, { ...s, level: drawing, savedAt: 0, starred: false });
        expect(shelf).toHaveLength(stickers.length);
        // Saved again from a new photo, each replaces its twin.
        for (const s of stickersOf(`${drawing}-flash`)) {
          shelf = addToShelf(shelf, {
            ...s,
            level: `${drawing}-again`,
            savedAt: 1,
            starred: false,
          });
        }
        expect(shelf).toHaveLength(stickers.length);
      }
    },
  );

  it("never takes a different color in the same spot of the same level for a repeat", () => {
    const boat = { ...solid("level-1", 10, 10, 60, 40), color: "red" as const };
    const fire = solid("level-1", 20, 15, 20, 20);
    expect(isRepeat(boat, fire)).toBe(false);
  });

  it("replaces several repeats at once, keeping a star from any of them", () => {
    const a = solid("level-1", 10, 10, 30, 30);
    const b = solid("level-2", 50, 50, 30, 30, { starred: true });
    const fresh = solid("level-3", 0, 0, 30, 30, { savedAt: 2 });
    expect(addToShelf([a, b], fresh)).toEqual([{ ...fresh, starred: true }]);
  });

  it("replaces a sticker re-saved from the same level where it was", () => {
    const old = solid("level-1", 10, 10, 30, 30);
    // Repainted a lot, so it looks different, but it is in the same spot.
    const fresh = { ...solid("level-1", 15, 12, 30, 20), savedAt: 1 };
    fresh.cells.fill(0, 0, 300);
    expect(isRepeat(old, fresh)).toBe(true);
    expect(isRepeat({ ...old, level: "level-2" }, fresh)).toBe(false);
    expect(addToShelf([old], fresh)).toEqual([fresh]);
  });

  it("keeps the newer one and carries a star over", () => {
    const old = solid("level-1", 10, 10, 30, 30, { starred: true });
    const fresh = solid("level-2", 50, 50, 30, 30, { savedAt: 1 });
    const shelf = addToShelf([old, solid("level-1", 100, 100, 30, 60)], fresh);
    expect(shelf).toHaveLength(2);
    expect(shelf.at(-1)).toEqual({ ...fresh, starred: true });
  });
});

describe("capping the shelf", () => {
  it("hides the oldest unstarred stickers first, and never a starred one", () => {
    const shelf = [
      solid("a", 0, 0, 4, 4, { savedAt: 1, starred: true }),
      solid("b", 0, 0, 4, 4, { savedAt: 2 }),
      solid("c", 0, 0, 4, 4, { savedAt: 3 }),
      solid("d", 0, 0, 4, 4, { savedAt: 4 }),
    ];
    const capped = capShelf(shelf, 2);
    expect(capped.map((s) => s.hidden === true)).toEqual([false, true, false, false]);
    expect(capShelf(capped, 2)).toEqual(capped);
  });
});

describe("changing a sticker", () => {
  it("stars or hides only the one asked for", () => {
    const shelf = [solid("a", 0, 0, 4, 4), solid("b", 0, 0, 4, 4)];
    const [first, second] = shelf;
    if (!first || !second) throw new Error("no stickers");
    const changed = changeSticker(shelf, second, { starred: true, hidden: true });
    expect(changed[0]).toBe(first);
    expect(changed[1]).toEqual({ ...second, starred: true, hidden: true });
  });
});
