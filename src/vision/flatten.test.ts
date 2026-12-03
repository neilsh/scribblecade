import { readFileSync } from "node:fs";
import jpeg from "jpeg-js";
import { describe, expect, it } from "vitest";
import {
  cornersArea,
  type Corners,
  flattenedSize,
  flattenPage,
  mapPoint,
  orderCorners,
  squareToQuad,
} from "./flatten";
import type { Point, RgbaImage } from "./image";

const skewed: Corners = [
  { x: 30, y: 20 },
  { x: 210, y: 35 },
  { x: 190, y: 170 },
  { x: 15, y: 150 },
];

function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  const result: T[][] = [];
  items.forEach((item, i) => {
    for (const rest of permutations(items.filter((_, j) => j !== i))) {
      rest.unshift(item);
      result.push(rest);
    }
  });
  return result;
}

describe("orderCorners", () => {
  it("orders four taps the same way whatever order they come in", () => {
    const orders = permutations(skewed);
    expect(orders).toHaveLength(24);
    for (const taps of orders) {
      expect(orderCorners(taps)).toEqual(skewed);
    }
  });

  it("needs exactly four points", () => {
    expect(orderCorners(skewed.slice(0, 3))).toBeNull();
    expect(orderCorners([...skewed, { x: 100, y: 100 }])).toBeNull();
  });

  it("rejects shapes that are not a convex page", () => {
    const dart = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 30, y: 30 },
      { x: 0, y: 100 },
    ];
    expect(orderCorners(dart)).toBeNull();
    const line = [0, 1, 2, 3].map((i) => ({ x: i * 10, y: i * 10 }));
    expect(orderCorners(line)).toBeNull();
  });
});

describe("cornersArea", () => {
  it("measures a rectangle", () => {
    const rect: Corners = [
      { x: 10, y: 10 },
      { x: 110, y: 10 },
      { x: 110, y: 60 },
      { x: 10, y: 60 },
    ];
    expect(cornersArea(rect)).toBe(5000);
  });
});

describe("flattenedSize", () => {
  it("averages opposite sides", () => {
    const trapezoid: Corners = [
      { x: 10, y: 0 },
      { x: 90, y: 0 },
      { x: 100, y: 50 },
      { x: 0, y: 50 },
    ];
    expect(flattenedSize(trapezoid)).toEqual({ width: 90, height: 51 });
  });

  it("shrinks to the long edge limit, keeping the shape", () => {
    const big: Corners = [
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 3000 },
      { x: 0, y: 3000 },
    ];
    expect(flattenedSize(big, 2048)).toEqual({ width: 2048, height: 1536 });
  });
});

describe("squareToQuad", () => {
  it("sends the unit square's corners to the page corners", () => {
    const map = squareToQuad(skewed);
    const unit = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const;
    unit.forEach(([u, v], i) => {
      const p = mapPoint(map, u, v);
      const corner = skewed[i];
      expect(p.x).toBeCloseTo(corner?.x ?? Number.NaN, 9);
      expect(p.y).toBeCloseTo(corner?.y ?? Number.NaN, 9);
    });
  });

  it("keeps straight lines straight", () => {
    const map = squareToQuad(skewed);
    const [tl, tr] = skewed;
    for (const u of [0.1, 0.37, 0.5, 0.9]) {
      const p = mapPoint(map, u, 0);
      const cross = (tr.x - tl.x) * (p.y - tl.y) - (tr.y - tl.y) * (p.x - tl.x);
      expect(cross).toBeCloseTo(0, 6);
    }
  });

  it("refuses corners that collapse to a line", () => {
    const flat: Corners = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 0 },
      { x: 30, y: 0 },
    ];
    expect(() => squareToQuad(flat)).toThrow(RangeError);
  });
});

/** A photo whose red channel holds the pixel's x and green its y. */
function coordinatePhoto(width: number, height: number): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data[i] = x;
      data[i + 1] = y;
      data[i + 2] = 255;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

function pixel(image: RgbaImage, x: number, y: number): number[] {
  const i = (y * image.width + x) * 4;
  return [...image.data.subarray(i, i + 4)];
}

describe("flattenPage", () => {
  it("copies an upright rectangle pixel for pixel", () => {
    const photo = coordinatePhoto(64, 48);
    const corners: Corners = [
      { x: 10, y: 5 },
      { x: 50, y: 5 },
      { x: 50, y: 35 },
      { x: 10, y: 35 },
    ];
    const page = flattenPage(photo, corners);
    expect(page.width).toBe(40);
    expect(page.height).toBe(30);
    for (const [x, y] of [
      [0, 0],
      [39, 0],
      [17, 13],
      [39, 29],
    ] as const) {
      expect(pixel(page, x, y)).toEqual(pixel(photo, x + 10, y + 5));
    }
  });

  it("samples a tilted page where the perspective map says", () => {
    const photo = coordinatePhoto(240, 200);
    const page = flattenPage(photo, skewed, { width: 120, height: 90 });
    const map = squareToQuad(skewed);
    for (let j = 0; j < page.height; j += 7) {
      for (let i = 0; i < page.width; i += 7) {
        const p = mapPoint(map, (i + 0.5) / page.width, (j + 0.5) / page.height);
        const [r = 0, g = 0, b, a] = pixel(page, i, j);
        // Bilinear sampling of a linear ramp gives back the sample position.
        expect(Math.abs(r - (p.x - 0.5))).toBeLessThanOrEqual(0.5);
        expect(Math.abs(g - (p.y - 0.5))).toBeLessThanOrEqual(0.5);
        expect([b, a]).toEqual([255, 255]);
      }
    }
  });

  it("flattens a fixture photo so the printed frame runs along the page edges", () => {
    const file = readFileSync(
      new URL("../../fixtures/platformer-triangles-flash.jpg", import.meta.url),
    );
    const decoded = jpeg.decode(file, { useTArray: true, formatAsRGBA: true });
    const photo: RgbaImage = {
      width: decoded.width,
      height: decoded.height,
      data: new Uint8ClampedArray(decoded.data),
    };
    // The frame's corners, measured on the fixture, then pushed about 14 px
    // outward because lens bend curves the frame lines a few pixels.
    // Tapped out of order.
    const taps: Point[] = [
      { x: 1986, y: 1502 },
      { x: 80, y: 2 },
      { x: 63, y: 1494 },
      { x: 2004, y: 8 },
    ];
    const corners = orderCorners(taps);
    expect(corners).not.toBeNull();
    if (!corners) return;
    const page = flattenPage(photo, corners);
    expect(page.width).toBe(1924);
    expect(page.height).toBe(1493);

    // The frame line is dark in every channel, unlike red marker.
    const isInk = (x: number, y: number) => Math.max(...pixel(page, x, y).slice(0, 3)) < 90;
    // Share of positions along one edge where ink sits within `band` pixels of `offset` in.
    const inkAlong = (edge: "top" | "bottom" | "left" | "right", offset: number, band: number) => {
      const along = edge === "top" || edge === "bottom" ? page.width : page.height;
      const across = edge === "top" || edge === "bottom" ? page.height : page.width;
      let hits = 0;
      let total = 0;
      for (let t = 40; t < along - 40; t += 3) {
        total++;
        for (let d = Math.max(0, offset - band); d <= offset + band; d++) {
          const inward = edge === "top" || edge === "left" ? d : across - 1 - d;
          const [x, y] = edge === "top" || edge === "bottom" ? [t, inward] : [inward, t];
          if (isInk(x, y)) {
            hits++;
            break;
          }
        }
      }
      return hits / total;
    };

    // Red scribbles cover about half of the bottom frame line.
    const frameShare = { top: 0.95, bottom: 0.45, left: 0.95, right: 0.95 } as const;
    for (const edge of ["top", "bottom", "left", "right"] as const) {
      expect(inkAlong(edge, 15, 15), `frame along the ${edge} edge`).toBeGreaterThan(
        frameShare[edge],
      );
      expect(inkAlong(edge, 80, 15), `paper inside the ${edge} edge`).toBeLessThan(0.05);
    }
  });
});
