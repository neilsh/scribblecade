import { describe, expect, it } from "vitest";
import { cropImage, fitLongEdge } from "./image";

describe("fitLongEdge", () => {
  it("shrinks a landscape photo to the long edge", () => {
    expect(fitLongEdge(4032, 3024, 2048)).toEqual({ width: 2048, height: 1536 });
  });

  it("shrinks a portrait photo to the long edge", () => {
    expect(fitLongEdge(3024, 4032, 2048)).toEqual({ width: 1536, height: 2048 });
  });

  it("never scales a small photo up", () => {
    expect(fitLongEdge(800, 600, 2048)).toEqual({ width: 800, height: 600 });
  });
});

describe("cropImage", () => {
  it("crops a box and shrinks it by averaging", () => {
    // A 4 x 2 image: left half gray 0 and 100, right half 200.
    const data = new Uint8ClampedArray(4 * 2 * 4);
    for (let i = 0; i < 8; i++) data.fill(i % 4 < 2 ? (i < 4 ? 0 : 100) : 200, i * 4, i * 4 + 4);
    const crop = cropImage({ width: 4, height: 2, data }, { x: 0, y: 0, width: 2, height: 2 }, 1);
    expect(crop.width).toBe(1);
    expect([...crop.data]).toEqual([50, 50, 50, 50]);
    const right = cropImage({ width: 4, height: 2, data }, { x: 2, y: -3, width: 9, height: 9 }, 8);
    expect(right.width).toBe(2);
    expect(right.height).toBe(2);
    expect(right.data[0]).toBe(200);
  });
});
