import { readFileSync } from "node:fs";
import jpeg from "jpeg-js";
import { describe, expect, it } from "vitest";
import { EMPTY_CELL, keyColorCode, type LevelMap } from "../level/level-map";
import { orderCorners } from "./flatten";
import type { Point, RgbaImage } from "./image";
import { type ColorKey, readColors } from "./read-colors";
import { readPageColors, teachColor } from "./read-level";

/** `platformer-fire-boat-noflash`'s frame corners, as read-level.test.ts has them. */
const CORNERS = orderCorners([
  { x: 119, y: 36 },
  { x: 1957, y: 37 },
  { x: 2017, y: 1504 },
  { x: 47, y: 1526 },
]);

function readPhoto(name: string): RgbaImage {
  const file = readFileSync(new URL(`../../fixtures/${name}.jpg`, import.meta.url));
  const decoded = jpeg.decode(file, { useTArray: true, formatAsRGBA: true });
  return {
    width: decoded.width,
    height: decoded.height,
    data: new Uint8ClampedArray(decoded.data),
  };
}

/** A cell whose whole 5×5 neighborhood reads as `code`, as a point on the page. */
function solidSpot(colors: LevelMap, code: number, light: RgbaImage): Point | null {
  for (let y = 2; y < colors.height - 2; y++) {
    for (let x = 2; x < colors.width - 2; x++) {
      let solid = true;
      for (let dy = -2; dy <= 2 && solid; dy++) {
        for (let dx = -2; dx <= 2 && solid; dx++) {
          solid = colors.cells[(y + dy) * colors.width + x + dx] === code;
        }
      }
      if (solid) {
        return {
          x: ((x + 0.5) * light.width) / colors.width,
          y: ((y + 0.5) * light.height) / colors.height,
        };
      }
    }
  }
  return null;
}

/** The color code of the cell under `at` on the page. */
function cellAt(colors: LevelMap, light: RgbaImage, at: Point): number | undefined {
  const x = Math.floor((at.x * colors.width) / light.width);
  const y = Math.floor((at.y * colors.height) / light.height);
  return colors.cells[y * colors.width + x];
}

/** How many cells of `map` read as `code`. */
function count(map: LevelMap, code: number): number {
  return map.cells.reduce((sum, cell) => sum + (cell === code ? 1 : 0), 0);
}

describe("teachColor on platformer-fire-boat-noflash", () => {
  if (!CORNERS) throw new Error("Bad corners");
  const { light, colors, colorKey } = readPageColors(
    readPhoto("platformer-fire-boat-noflash"),
    CORNERS,
  );
  const purple = keyColorCode("purple");
  const blue = keyColorCode("blue");

  it("moves the whole marker to the taught color", () => {
    const spot = solidSpot(colors, purple, light);
    expect(spot).not.toBeNull();
    if (!spot) return;
    const taught = teachColor(colorKey, light, spot, "blue");
    expect(taught).not.toBeNull();
    if (!taught) return;
    // The purple marker's anchor is blue's now, beside the raindrop's.
    expect(taught.purple).toEqual([]);
    expect(taught.blue).toEqual([...colorKey.blue, ...colorKey.purple]);
    const again = readColors(light, taught);
    expect(cellAt(again, light, spot)).toBe(blue);
    // The cart, the lamp and the dock all followed the one tap.
    expect(count(again, purple)).toBe(0);
    expect(count(again, blue)).toBeGreaterThan(
      0.95 * (count(colors, purple) + count(colors, blue)),
    );
  });

  it("adds an anchor when the ink reads as the fixed black", () => {
    const spot = solidSpot(colors, keyColorCode("black"), light);
    expect(spot).not.toBeNull();
    if (!spot) return;
    const taught = teachColor(colorKey, light, spot, "red");
    expect(taught).not.toBeNull();
    if (!taught) return;
    expect(taught.black).toEqual(colorKey.black);
    expect(taught.red).toHaveLength(colorKey.red.length + 1);
    expect(cellAt(readColors(light, taught), light, spot)).toBe(keyColorCode("red"));
  });

  it("adds an anchor when the ink is not the marker it read as", () => {
    const spot = solidSpot(colors, purple, light);
    expect(spot).not.toBeNull();
    if (!spot) return;
    // A key whose purple is far off in hue, so the cart reads as some other anchor.
    const wrong: ColorKey = { ...colorKey, purple: [[230, 200, 40]] };
    expect(cellAt(readColors(light, wrong), light, spot)).not.toBe(purple);
    const taught = teachColor(wrong, light, spot, "purple");
    expect(taught).not.toBeNull();
    if (!taught) return;
    expect(taught.purple).toHaveLength(2);
    expect(taught.blue).toEqual(wrong.blue);
    expect(cellAt(readColors(light, taught), light, spot)).toBe(purple);
  });

  it("teaches nothing from a tap on bare paper", () => {
    const paper = solidSpot(colors, EMPTY_CELL, light);
    expect(paper).not.toBeNull();
    if (!paper) return;
    expect(teachColor(colorKey, light, paper, "green")).toBeNull();
  });
});
