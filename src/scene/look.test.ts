import { describe, expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import type { RgbaImage } from "../vision/image";
import { cutInk, cutLook, emptyStampInk, type Look, pasteInk, photoLook } from "./look";
import { INK_COLORS } from "./palette";

/** An image from one RGB triple per pixel, rows top to bottom, all opaque. */
function image(rows: readonly (readonly (readonly [number, number, number])[])[]): RgbaImage {
  const height = rows.length;
  const width = rows[0]?.length ?? 0;
  const data = new Uint8ClampedArray(width * height * 4);
  rows.forEach((row, y) => {
    row.forEach(([r, g, b], x) => {
      data.set([r, g, b, 255], (y * width + x) * 4);
    });
  });
  return { width, height, data };
}

function pixel(look: RgbaImage, x: number, y: number): number[] {
  const i = (y * look.width + x) * 4;
  return [...look.data.subarray(i, i + 4)];
}

function rgb(color: number): number[] {
  return [color >> 16, (color >> 8) & 0xff, color & 0xff];
}

const WHITE = [255, 255, 255] as const;
const GREEN = [60, 140, 65] as const;
/** Halfway between white paper and a pale purple, as a soft stroke edge. */
const PALE = [191, 191, 223] as const;

describe("photoLook", () => {
  it("keeps the photo's own shades where the ink was read", () => {
    const page = image([[GREEN, [40, 100, 50]]]);
    const map = levelMapFromRows(["gg"]);
    const look = photoLook(page, map, map).image;
    expect(pixel(look, 0, 0)).toEqual([...GREEN, 255]);
    expect(pixel(look, 1, 0)).toEqual([40, 100, 50, 255]);
  });

  it("leaves paper and empty cells clear", () => {
    const page = image([[GREEN, WHITE, GREEN]]);
    const look = photoLook(page, levelMapFromRows(["g.g"]), levelMapFromRows(["ggg"])).image;
    // The middle cell was painted, so it is drawn flat; with nothing painted
    // it would be clear.
    expect(pixel(look, 1, 0)).toEqual([...rgb(INK_COLORS.green), 255]);
    // Paper cells away from any ink stay clear.
    const read = levelMapFromRows(["g.."]);
    const unpainted = photoLook(page, read, read).image;
    expect(pixel(unpainted, 1, 0)[3]).toBe(0);
    expect(pixel(unpainted, 2, 0)).toEqual([0, 0, 0, 0]);
  });

  it("draws pale ink see-through, so it looks the same over white", () => {
    const page = image([[PALE]]);
    const map = levelMapFromRows(["p"]);
    const [r = 0, g = 0, b = 0, a = 0] = pixel(photoLook(page, map, map).image, 0, 0);
    expect(a).toBeGreaterThan(100);
    expect(a).toBeLessThan(255);
    // Blended over white paper, it gives back the photo's shade.
    const over = (channel: number) => (channel * a + 255 * (255 - a)) / 255;
    expect(over(r)).toBeCloseTo(PALE[0], -0.5);
    expect(over(g)).toBeCloseTo(PALE[1], -0.5);
    expect(over(b)).toBeCloseTo(PALE[2], -0.5);
  });

  it("draws painted cells flat and erased cells not at all", () => {
    const page = image([[GREEN, GREEN, WHITE]]);
    const read = levelMapFromRows(["gg."]);
    const look = photoLook(page, read, levelMapFromRows(["r.k"])).image;
    expect(pixel(look, 0, 0)).toEqual([...rgb(INK_COLORS.red), 255]);
    expect(pixel(look, 1, 0)).toEqual([0, 0, 0, 0]);
    expect(pixel(look, 2, 0)).toEqual([...rgb(INK_COLORS.black), 255]);
  });

  it("spreads each cell over the pixels it covers", () => {
    // Two cells over four pixels: each cell covers two.
    const page = image([[GREEN, GREEN, GREEN, GREEN]]);
    const map = levelMapFromRows([".g"]);
    // The first two pixels' ink belongs to the green cell beside them.
    const look = photoLook(page, map, map);
    expect([...(look.owners ?? [])]).toEqual([1, 1, 1, 1]);
  });

  it("lets dark ink in a paper cell join the ink cell beside it", () => {
    // Two cells over four pixels; the stroke runs one pixel into the paper cell.
    const page = image([[GREEN, GREEN, GREEN, WHITE]]);
    const map = levelMapFromRows(["g."]);
    const look = photoLook(page, map, map);
    expect(pixel(look.image, 2, 0)).toEqual([...GREEN, 255]);
    expect([...(look.owners ?? [])]).toEqual([0, 0, 0, -1]);
    const piece = cutLook(look, 4, 2, [{ x: 0, y: 0, width: 2, height: 2 }], { x: 0, y: 0 });
    expect(piece).toMatchObject({ x: 0, width: 3 });
  });

  it("keeps pale spill, and spill beside painted cells, clear", () => {
    const faint = [223, 223, 239] as const;
    const page = image([[GREEN, GREEN, faint, GREEN]]);
    const read = levelMapFromRows(["g."]);
    expect(pixel(photoLook(page, read, read).image, 2, 0)[3]).toBe(0);
    const painted = photoLook(page, read, levelMapFromRows(["r."])).image;
    expect(pixel(painted, 3, 0)[3]).toBe(0);
  });

  it("keeps erased ink clear, even beside ink", () => {
    const page = image([[GREEN, GREEN, GREEN, GREEN]]);
    const look = photoLook(page, levelMapFromRows(["gg"]), levelMapFromRows(["g."]));
    expect([...(look.owners ?? [])]).toEqual([0, 0, -1, -1]);
  });

  it("cuts by cell when a look has no owners", () => {
    const page = image([[GREEN, GREEN, GREEN, GREEN]]);
    const map = levelMapFromRows([".g"]);
    const { owners: _owners, ...plain } = photoLook(page, map, map);
    const piece = cutLook(plain, 4, 2, [{ x: 2, y: 0, width: 2, height: 2 }], { x: 0, y: 0 });
    expect(piece).toMatchObject({ x: 2, width: 2 });
  });

  it("refuses maps of different sizes", () => {
    const page = image([[GREEN]]);
    expect(() => photoLook(page, levelMapFromRows(["g"]), levelMapFromRows(["gg"]))).toThrow(
      "same size",
    );
  });
});

describe("cutLook", () => {
  // A 4 x 2 picture spread over a page 8 x 4 world units, one pixel per
  // cell, so each is 2 x 2 world units; each pixel's red channel is its
  // index.
  const look: Look = {
    image: {
      width: 4,
      height: 2,
      data: new Uint8ClampedArray(Array.from({ length: 8 }, (_, i) => [i, 0, 0, 255]).flat()),
    },
    columns: 4,
    rows: 2,
  };

  it("cuts the pixels inside the rectangles, placed relative to a point", () => {
    const piece = cutLook(look, 8, 4, [{ x: 2, y: 0, width: 4, height: 2 }], { x: 3, y: 1 });
    expect(piece).toMatchObject({ x: -1, y: -1, width: 4, height: 2 });
    expect(piece?.image.width).toBe(2);
    expect(piece?.image.height).toBe(1);
    expect([...(piece?.image.data ?? [])]).toEqual([1, 0, 0, 255, 2, 0, 0, 255]);
  });

  it("leaves pixels between the rectangles clear", () => {
    const piece = cutLook(
      look,
      8,
      4,
      [
        { x: 0, y: 0, width: 2, height: 2 },
        { x: 6, y: 2, width: 2, height: 2 },
      ],
      { x: 0, y: 0 },
    );
    expect(piece).toMatchObject({ x: 0, y: 0, width: 8, height: 4 });
    const reds = [...(piece?.image.data ?? [])].filter((_, i) => i % 4 === 0);
    const alphas = [...(piece?.image.data ?? [])].filter((_, i) => i % 4 === 3);
    expect(reds).toEqual([0, 0, 0, 0, 0, 0, 0, 7]);
    expect(alphas).toEqual([255, 0, 0, 0, 0, 0, 0, 255]);
  });

  it("gives nothing when no pixel is inside", () => {
    expect(cutLook(look, 8, 4, [], { x: 0, y: 0 })).toBeUndefined();
  });

  it.each([
    [315, 314],
    [1853, 512],
    [1449, 400],
    [7, 3],
  ])("splits %i pixels between %i cells exactly as photoLook does", (pixels, cells) => {
    // Every other cell green as read, the rest painted black; a cut of the
    // green cells must hold every photo-green pixel and no flat black one.
    const row = Array.from({ length: cells }, (_, c) => (c % 2 === 0 ? "g" : "k")).join("");
    const page = image([Array.from({ length: pixels }, () => GREEN)]);
    const made = photoLook(page, levelMapFromRows(["g".repeat(cells)]), levelMapFromRows([row]));
    const greens = Array.from({ length: Math.ceil(cells / 2) }, (_, i) => ({
      x: i * 2,
      y: 0,
      width: 1,
      height: 1,
    }));
    const piece = cutLook(made, cells, 1, greens, { x: 0, y: 0 });
    const shown = [...(piece?.image.data ?? [])].filter(
      (value, i) => i % 4 === 3 && value > 0,
    ).length;
    const photoGreen = [...made.image.data].filter((v, i) => i % 4 === 1 && v === GREEN[1]);
    expect(shown).toBe(photoGreen.length);
    const shownGreens = [...(piece?.image.data ?? [])].filter(
      (_, i, data) => i % 4 === 1 && (data[i + 2] ?? 0) > 0,
    );
    expect(new Set(shownGreens)).toEqual(new Set([GREEN[1]]));
  });
});

const ORANGE = [240, 140, 30] as const;

describe("stamped sticker ink", () => {
  it("cuts a thing's own ink out of the look, clear around it", () => {
    const page = image([[ORANGE, WHITE, GREEN]]);
    const map = levelMapFromRows(["r.g"]);
    const ink = cutInk(
      photoLook(page, map, map),
      { x: 0, y: 0, width: 2, height: 1 },
      new Set([0]),
    );
    expect(ink?.width).toBe(2);
    expect(ink && pixel(ink, 0, 0)).toEqual([...ORANGE, 255]);
    expect(ink && pixel(ink, 1, 0)).toEqual([0, 0, 0, 0]);
  });

  it("is undefined when nothing of the thing shows", () => {
    const page = image([[WHITE]]);
    const map = levelMapFromRows(["."]);
    expect(
      cutInk(photoLook(page, map, map), { x: 0, y: 0, width: 1, height: 1 }, new Set([0])),
    ).toBeUndefined();
  });

  it("draws a stamped cell in the sticker's real colors, mirrored when flipped", () => {
    const page = image([[WHITE, WHITE, WHITE]]);
    const read = levelMapFromRows(["..."]);
    const played = levelMapFromRows(["bb."]);
    const ink = image([[ORANGE, GREEN]]);
    const stamped = emptyStampInk(3, 1, 3);
    const code = played.cells[0] ?? 0;
    pasteInk(
      stamped,
      3,
      1,
      ink,
      { left: 0, top: 0, width: 2, height: 1, flip: true },
      [0, 1],
      code,
    );
    const look = photoLook(page, read, played, stamped).image;
    expect(pixel(look, 0, 0)).toEqual([...GREEN, 255]);
    expect(pixel(look, 1, 0)).toEqual([...ORANGE, 255]);
    expect(pixel(look, 2, 0)).toEqual([0, 0, 0, 0]);
  });

  it("draws a stamped cell flat once it holds another color", () => {
    const page = image([[WHITE]]);
    const read = levelMapFromRows(["."]);
    const stamped = emptyStampInk(1, 1, 1);
    pasteInk(
      stamped,
      1,
      1,
      image([[ORANGE]]),
      { left: 0, top: 0, width: 1, height: 1, flip: false },
      [0],
      levelMapFromRows(["b"]).cells[0] ?? 0,
    );
    const look = photoLook(page, read, levelMapFromRows(["r"]), stamped).image;
    expect(pixel(look, 0, 0)).toEqual([...rgb(INK_COLORS.red), 255]);
  });
});
