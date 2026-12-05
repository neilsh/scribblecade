import { describe, expect, it } from "vitest";
import type { RgbaImage } from "./image";
import { normalizeLight } from "./light";

/** A page lit from the left: paper fades from white to a dim yellow. */
function dimPage(width: number, height: number): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const light = 1 - 0.4 * (x / width);
      const i = (y * width + x) * 4;
      data[i] = 250 * light;
      data[i + 1] = 240 * light;
      data[i + 2] = 200 * light;
      data[i + 3] = 255;
    }
  }
  return { width, height, data };
}

function pixel(image: RgbaImage, x: number, y: number): number[] {
  const i = (y * image.width + x) * 4;
  return Array.from(image.data.subarray(i, i + 4));
}

describe("normalizeLight", () => {
  it("turns unevenly lit, tinted paper white", () => {
    const page = normalizeLight(dimPage(256, 192));
    for (const [x, y] of [
      [10, 10],
      [128, 96],
      [250, 180],
    ] as const) {
      for (const channel of pixel(page, x, y).slice(0, 3)) {
        expect(channel, `at ${String(x)},${String(y)}`).toBeGreaterThan(225);
      }
    }
  });

  it("keeps ink dark and its hue, even inside a big filled shape", () => {
    const dim = dimPage(256, 192);
    // A red fill a bit narrower than a quarter of the page, in the dim half.
    for (let y = 60; y < 130; y++) {
      for (let x = 160; x < 216; x++) {
        const i = (y * dim.width + x) * 4;
        dim.data[i] = 150;
        dim.data[i + 1] = 40;
        dim.data[i + 2] = 30;
      }
    }
    const [r = 0, g = 0, b = 0] = pixel(normalizeLight(dim), 188, 95);
    expect(r).toBeGreaterThan(150);
    expect(g).toBeLessThan(80);
    expect(b).toBeLessThan(80);
  });

  it("keeps the size and alpha", () => {
    const page = normalizeLight(dimPage(40, 30));
    expect([page.width, page.height]).toEqual([40, 30]);
    expect(pixel(page, 5, 5)[3]).toBe(255);
  });

  it("turns a wide soft shadow white, but keeps ink in it dark", () => {
    const page = solidPage(256, 192, 230);
    // A shadow half the page wide fades in over 24 px to 40% light.
    for (let y = 0; y < 192; y++) {
      for (let x = 0; x < 256; x++) {
        const edge = Math.min(Math.abs(x - 64), Math.abs(x - 192));
        const inside = x > 64 && x < 192;
        const light = inside ? 1 - 0.6 * Math.min(1, edge / 24) : 1;
        setPixel(page, x, y, 230 * light, 230 * light, 230 * light);
      }
    }
    for (let y = 90; y < 100; y++) {
      for (let x = 120; x < 136; x++) setPixel(page, x, y, 30, 30, 30);
    }
    const out = normalizeLight(page);
    expect(pixel(out, 128, 40)[0]).toBeGreaterThan(225);
    expect(pixel(out, 128, 95)[0]).toBeLessThan(100);
  });

  it("keeps a fill bigger than half the page as ink", () => {
    const page = solidPage(256, 192, 240);
    for (let y = 0; y < 192; y++) {
      for (let x = 0; x < 170; x++) setPixel(page, x, y, 40, 140, 60);
    }
    const [r = 0, g = 0] = pixel(normalizeLight(page), 80, 96);
    expect(r).toBeLessThan(80);
    expect(g).toBeLessThan(200);
  });

  it("turns paper inside a thick black ring white", () => {
    const page = solidPage(256, 192, 220);
    for (let y = 40; y < 152; y++) {
      for (let x = 70; x < 186; x++) {
        const ring = x < 94 || x >= 162 || y < 64 || y >= 128;
        if (ring) setPixel(page, x, y, 40, 40, 40);
      }
    }
    const out = normalizeLight(page);
    expect(pixel(out, 128, 96)[0]).toBeGreaterThan(225);
    expect(pixel(out, 80, 96)[0]).toBeLessThan(80);
  });

  it("copes with a one-pixel page", () => {
    const out = normalizeLight(solidPage(1, 1, 200));
    expect(pixel(out, 0, 0)[0]).toBeGreaterThan(225);
  });
});

function solidPage(width: number, height: number, shade: number): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4).fill(shade);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { width, height, data };
}

function setPixel(image: RgbaImage, x: number, y: number, r: number, g: number, b: number) {
  const i = (y * image.width + x) * 4;
  image.data[i] = r;
  image.data[i + 1] = g;
  image.data[i + 2] = b;
}
