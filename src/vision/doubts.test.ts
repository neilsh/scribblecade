import { readFileSync } from "node:fs";
import jpeg from "jpeg-js";
import { describe, expect, it } from "vitest";
import { findCorners, inkDoubts, pageDoubts } from "./doubts";
import type { InkGroup } from "./find-color-key";
import { orderCorners } from "./flatten";
import type { RgbaImage } from "./image";
import { readPageColors } from "./read-level";

const SQUARE = orderCorners([
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
]);
if (!SQUARE) throw new Error("Bad corners");

const group = (hue: number): InkGroup => ({ shade: [0, 0, 0], hue, cells: 100 });

describe("pageDoubts", () => {
  it("has none for a whole, clear printed frame", () => {
    expect(pageDoubts({ corners: SQUARE, from: "frame", sides: 4, agreement: 0.8 })).toEqual([]);
  });

  it("doubts a missing page, paper edges, a side off the photo and a faint side", () => {
    expect(pageDoubts(null)).toEqual([{ kind: "no-page" }]);
    expect(pageDoubts({ corners: SQUARE, from: "edge", sides: 3, agreement: 0.4 })).toEqual([
      { kind: "paper-edge" },
      { kind: "side-off-photo" },
      { kind: "faint-side", agreement: 0.4 },
    ]);
  });
});

describe("inkDoubts", () => {
  it("has none for markers well inside their key colors", () => {
    expect(inkDoubts([group(25), group(145), group(235), group(285)])).toEqual([]);
  });

  it("doubts a marker on the blue/purple or green/blue border", () => {
    expect(inkDoubts([group(275), group(277.5), group(199)])).toEqual([
      { kind: "near-border", hue: 275 },
      { kind: "near-border", hue: 277.5 },
      { kind: "near-border", hue: 199 },
    ]);
  });

  it("doubts a marker of no key color, but not the outer ends of red and purple", () => {
    expect(inkDoubts([group(80), group(11), group(354)])).toEqual([
      { kind: "no-key-color", hue: 80 },
    ]);
  });
});

function readPhoto(name: string): RgbaImage {
  const file = readFileSync(new URL(`../../fixtures/${name}.jpg`, import.meta.url));
  const decoded = jpeg.decode(file, { useTArray: true, formatAsRGBA: true });
  return {
    width: decoded.width,
    height: decoded.height,
    data: new Uint8ClampedArray(decoded.data),
  };
}

/**
 * The doubts measured on every fixture (docs/spec.md, How sure the reading
 * is). All of them read right once the corners are right, so a doubt here
 * is a false alarm unless noted:
 *
 * - `slingshot-castle-flash`: the frame's bottom runs off the photo, and
 *   only 49% of the left side's rays met it (the others have 72% or more).
 *   The corners still land within 1% of the eye-read ones.
 * - `shadow-*`: plain paper filling the photo, so no page is found and the
 *   corners are the photo's own (as the kid would place them).
 * - `shadow-noflash`: its navy goal has hue 275, a degree short of reading
 *   purple. Right, but only just.
 */
const EXPECTED: Readonly<Record<string, readonly string[]>> = {
  "platformer-triangles-flash": [],
  "platformer-triangles-noflash": [],
  "platformer-fire-boat-flash": [],
  "platformer-fire-boat-noflash": [],
  "maze-flash": [],
  "maze-noflash": [],
  "slingshot-castle-flash": ["side-off-photo", "faint-side"],
  "slingshot-castle-noflash": [],
  "shadow-flash": ["no-page"],
  "shadow-noflash": ["no-page", "near-border"],
};

describe("doubts on the fixtures", () => {
  for (const [name, expected] of Object.entries(EXPECTED)) {
    it(`are ${expected.join(", ") || "none"} for ${name}`, { timeout: 20_000 }, () => {
      const photo = readPhoto(name);
      const found = findCorners(photo);
      const { width, height } = photo;
      const corners =
        found.corners ??
        orderCorners([
          { x: 4, y: 4 },
          { x: width - 5, y: 4 },
          { x: width - 5, y: height - 5 },
          { x: 4, y: height - 5 },
        ]);
      if (!corners) throw new Error("Bad corners");
      const { doubts } = readPageColors(photo, corners);
      expect([...found.doubts, ...doubts].map((doubt) => doubt.kind)).toEqual(expected);
    });
  }
});
