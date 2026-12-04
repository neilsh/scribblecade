import { readFileSync } from "node:fs";
import jpeg from "jpeg-js";
import { describe, expect, it } from "vitest";
import { findPageCorners } from "./find-page";
import type { RgbaImage } from "./image";

/**
 * Each fixture's printed frame corners (top-left, top-right, bottom-right,
 * bottom-left), read by eye at 4× zoom where the frame lines' middles
 * meet. In `slingshot-castle-flash` the frame's bottom runs off the photo,
 * so its bottom corners are where the frame's sides leave the photo.
 */
const FRAME_CORNERS: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  "platformer-triangles-flash": [
    [94, 14],
    [1991, 22],
    [1976, 1488],
    [72, 1480],
  ],
  "platformer-triangles-noflash": [
    [137, 48],
    [1956, 38],
    [2000, 1465],
    [103, 1490],
  ],
  "platformer-fire-boat-flash": [
    [152, 25],
    [1993, 48],
    [2013, 1502],
    [74, 1484],
  ],
  "platformer-fire-boat-noflash": [
    [121, 41],
    [1958, 41],
    [2014, 1497],
    [52, 1513],
  ],
  "maze-flash": [
    [152, 57],
    [1938, 52],
    [1987, 1457],
    [104, 1481],
  ],
  "maze-noflash": [
    [157, 55],
    [1950, 71],
    [1969, 1477],
    [101, 1475],
  ],
  "slingshot-castle-flash": [
    [142, 70],
    [2032, 65],
    [2046, 1542],
    [58, 1542],
  ],
  "slingshot-castle-noflash": [
    [131, 3],
    [2010, 25],
    [2047, 1532],
    [18, 1495],
  ],
};

/** The acceptance bound: about 1% of the photo's long edge. */
const TOLERANCE = 0.01 * 2048;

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
 * A synthetic photo: a gray table, a white page from `page` (left, top,
 * right, bottom), and when `frame` is given a 3 px dark frame at that inset
 * from the page's edge.
 */
function drawnPhoto(
  page: readonly [number, number, number, number],
  frame?: number,
  size: readonly [number, number] = [800, 600],
): RgbaImage {
  const [width, height] = size;
  const data = new Uint8ClampedArray(width * height * 4);
  const [left, top, right, bottom] = page;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const onPage = x >= left && x < right && y >= top && y < bottom;
      let value = onPage ? 235 : 120;
      if (onPage && frame !== undefined) {
        const inset = Math.min(x - left, right - 1 - x, y - top, bottom - 1 - y);
        if (inset >= frame && inset < frame + 3) value = 30;
      }
      const i = (y * width + x) * 4;
      data[i] = value;
      data[i + 1] = value;
      data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

/**
 * How far `corners` are from `expected`, in order: the largest miss in x or
 * y, in pixels. Infinite when there are no corners.
 */
function largestMiss(
  corners: readonly { x: number; y: number }[] | null,
  expected: readonly (readonly [number, number])[],
): number {
  if (corners?.length !== expected.length) return Number.POSITIVE_INFINITY;
  return Math.max(
    ...corners.map((point, i) => {
      const [x, y] = expected[i] ?? [Number.NaN, Number.NaN];
      return Math.max(Math.abs(point.x - x), Math.abs(point.y - y));
    }),
  );
}

describe("findPageCorners", () => {
  for (const [name, expected] of Object.entries(FRAME_CORNERS)) {
    it(`finds the frame in ${name} within 1% of the long edge`, () => {
      const corners = findPageCorners(readPhoto(name));
      expect(corners).not.toBeNull();
      for (const [i, point] of (corners ?? []).entries()) {
        const [x, y] = expected[i] ?? [Number.NaN, Number.NaN];
        expect(Math.hypot(point.x - x, point.y - y)).toBeLessThan(TOLERANCE);
      }
    });
  }

  it("finds a printed frame inside the page, not the page's edge", () => {
    const corners = findPageCorners(drawnPhoto([60, 40, 740, 560], 20));
    // The frame's middle line is 21 px in from the page's edge, at pixel
    // centers 81.5 and 718.5 across.
    expect(
      largestMiss(corners, [
        [81.5, 61.5],
        [718.5, 61.5],
        [718.5, 538.5],
        [81.5, 538.5],
      ]),
    ).toBeLessThanOrEqual(1);
  });

  it("falls back to the paper's edge on plain paper", () => {
    const corners = findPageCorners(drawnPhoto([60, 40, 740, 560]));
    expect(
      largestMiss(corners, [
        [60, 40],
        [740, 40],
        [740, 560],
        [60, 560],
      ]),
    ).toBeLessThanOrEqual(1);
  });

  it("uses the photo's edge for one side that runs off it", () => {
    const corners = findPageCorners(drawnPhoto([60, 40, 740, 700], 20));
    expect(
      largestMiss(corners, [
        [81.5, 61.5],
        [718.5, 61.5],
        [718.5, 600],
        [81.5, 600],
      ]),
    ).toBeLessThanOrEqual(1);
  });

  it("gives up on a photo with no page in it", () => {
    expect(findPageCorners(drawnPhoto([0, 0, 0, 0]))).toBeNull();
  });
});
