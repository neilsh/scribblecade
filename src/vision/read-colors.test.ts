import { describe, expect, it } from "vitest";
import { EMPTY_CELL, keyColorCode } from "../level/level-map";
import type { RgbaImage } from "./image";
import { anchorOf, DEFAULT_COLOR_KEY, DEFAULT_SHADES, readColors, type Shade } from "./read-colors";

const WHITE: Shade = [255, 255, 255];

/** A white page with rectangles of flat color, in pixels. */
function paint(
  width: number,
  height: number,
  shapes: readonly { x: number; y: number; w: number; h: number; shade: Shade }[],
): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set([...WHITE, 255], i * 4);
  for (const { x, y, w, h, shade } of shapes) {
    for (let py = y; py < y + h; py++) {
      for (let px = x; px < x + w; px++) data.set([...shade, 255], (py * width + px) * 4);
    }
  }
  return { width, height, data };
}

/** `shade` mixed with white paper: 0 is paper, 1 is the shade. */
function mix(shade: Shade, amount: number): Shade {
  const toward = (channel: number): number => 255 + (channel - 255) * amount;
  return [toward(shade[0]), toward(shade[1]), toward(shade[2])];
}

describe("readColors", () => {
  it("sizes the map to the long edge, keeping the page's shape", () => {
    const map = readColors(paint(400, 300, []), DEFAULT_COLOR_KEY, 40);
    expect([map.width, map.height]).toEqual([40, 30]);
    expect(map.cells.every((cell) => cell === EMPTY_CELL)).toBe(true);
  });

  it("reads each key color's anchor shade as that color", () => {
    const colors = ["black", "green", "blue", "red", "purple"] as const;
    const image = paint(
      500,
      100,
      colors.map((color, i) => ({
        x: i * 100,
        y: 0,
        w: 100,
        h: 100,
        shade: DEFAULT_SHADES[color],
      })),
    );
    const map = readColors(image, DEFAULT_COLOR_KEY, 5);
    expect([...map.cells]).toEqual(colors.map(keyColorCode));
  });

  it("reads light ink by its hue, not as the nearest anchor", () => {
    // A light green stroke is nearer purple than green as a shade, but it
    // lies on the line from paper to green.
    const image = paint(100, 100, [
      { x: 0, y: 0, w: 100, h: 100, shade: mix(DEFAULT_SHADES.green, 0.6) },
    ]);
    expect(readColors(image, DEFAULT_COLOR_KEY, 1).cells[0]).toBe(keyColorCode("green"));
  });

  it("reads dense, dark scribble as the marker's color, and near-black as black", () => {
    const image = paint(200, 100, [
      // Dark green, as in a stick figure's heavily scribbled head.
      { x: 0, y: 0, w: 100, h: 100, shade: [12, 84, 36] },
      { x: 100, y: 0, w: 100, h: 100, shade: [25, 30, 22] },
    ]);
    expect([...readColors(image, DEFAULT_COLOR_KEY, 2).cells]).toEqual([
      keyColorCode("green"),
      keyColorCode("black"),
    ]);
  });

  it("reads faint marks, pencil and odd colors as paper", () => {
    const image = paint(300, 100, [
      { x: 0, y: 0, w: 100, h: 100, shade: mix(DEFAULT_SHADES.black, 0.3) },
      { x: 100, y: 0, w: 100, h: 100, shade: mix(DEFAULT_SHADES.red, 0.3) },
      // Yellow is no key color.
      { x: 200, y: 0, w: 100, h: 100, shade: [240, 220, 40] },
    ]);
    expect([...readColors(image, DEFAULT_COLOR_KEY, 3).cells]).toEqual([0, 0, 0]);
  });

  it("gives a cell a color when enough of it is ink", () => {
    // Each cell is 10 by 10 pixels. A 4 pixel stroke covers 40% of a cell,
    // a 2 pixel one 20%.
    const image = paint(20, 10, [
      { x: 3, y: 0, w: 4, h: 10, shade: DEFAULT_SHADES.black },
      { x: 13, y: 0, w: 2, h: 10, shade: DEFAULT_SHADES.black },
    ]);
    expect([...readColors(image, DEFAULT_COLOR_KEY, 2).cells]).toEqual([keyColorCode("black"), 0]);
  });

  it("fills every cell when the page has fewer pixels than the map has cells", () => {
    const image = paint(40, 30, [{ x: 0, y: 10, w: 40, h: 10, shade: DEFAULT_SHADES.black }]);
    const map = readColors(image, DEFAULT_COLOR_KEY, 64);
    expect([map.width, map.height]).toEqual([64, 48]);
    const black = keyColorCode("black");
    const row = map.cells.subarray(24 * 64, 25 * 64);
    expect(row.every((cell) => cell === black)).toBe(true);
  });

  it("follows an added anchor, as a teach tap would", () => {
    const yellow: Shade = [240, 220, 40];
    const image = paint(10, 10, [{ x: 0, y: 0, w: 10, h: 10, shade: yellow }]);
    expect(readColors(image, DEFAULT_COLOR_KEY, 1).cells[0]).toBe(EMPTY_CELL);
    const taught = { ...DEFAULT_COLOR_KEY, red: [...DEFAULT_COLOR_KEY.red, yellow] };
    expect(readColors(image, taught, 1).cells[0]).toBe(keyColorCode("red"));
  });

  it("reads every anchor of a key color as that key color", () => {
    const navy: Shade = [30, 34, 91];
    const image = paint(20, 10, [
      { x: 0, y: 0, w: 10, h: 10, shade: navy },
      { x: 10, y: 0, w: 10, h: 10, shade: DEFAULT_SHADES.blue },
    ]);
    const key = { ...DEFAULT_COLOR_KEY, blue: [DEFAULT_SHADES.blue, navy], purple: [] };
    const blue = keyColorCode("blue");
    expect([...readColors(image, key, 2).cells]).toEqual([blue, blue]);
  });

  it("finds the anchor a shade reads as", () => {
    expect(anchorOf(DEFAULT_COLOR_KEY, mix(DEFAULT_SHADES.green, 0.8))).toEqual({
      color: "green",
      index: 0,
    });
    expect(anchorOf(DEFAULT_COLOR_KEY, [250, 250, 250])).toBeNull();
  });
});
