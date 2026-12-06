import { readFileSync } from "node:fs";
import jpeg from "jpeg-js";
import { describe, expect, it } from "vitest";
import { KEY_COLORS, type KeyColor, keyColorCode } from "../level/level-map";
import {
  findColorKey,
  findInkGroups,
  type InkGroup,
  matchKeyColors,
  sameMarker,
} from "./find-color-key";
import { findPageCorners } from "./find-page";
import { type Corners, flattenPage } from "./flatten";
import type { RgbaImage } from "./image";
import { normalizeLight } from "./light";
import {
  type ColorKey,
  DEFAULT_COLOR_KEY,
  DEFAULT_SHADES,
  readColors,
  type Shade,
} from "./read-colors";

function readPhoto(name: string): RgbaImage {
  const file = readFileSync(new URL(`../../fixtures/${name}.jpg`, import.meta.url));
  const decoded = jpeg.decode(file, { useTArray: true, formatAsRGBA: true });
  return {
    width: decoded.width,
    height: decoded.height,
    data: new Uint8ClampedArray(decoded.data),
  };
}

const lights = new Map<string, RgbaImage>();

/**
 * The page of a fixture, light evened out; the whole photo, a little inset,
 * when no frame is found. Worked out once per fixture: it is the slow part.
 */
function lightOf(name: string): RgbaImage {
  const known = lights.get(name);
  if (known) return known;
  const photo = readPhoto(name);
  const { width: w, height: h } = photo;
  const inset: Corners = [
    { x: w * 0.03, y: h * 0.03 },
    { x: w * 0.97, y: h * 0.03 },
    { x: w * 0.97, y: h * 0.97 },
    { x: w * 0.03, y: h * 0.97 },
  ];
  const light = normalizeLight(flattenPage(photo, findPageCorners(photo) ?? inset));
  lights.set(name, light);
  return light;
}

/** A white page with filled rectangles on it. */
function paint(
  width: number,
  height: number,
  boxes: readonly { x: number; y: number; w: number; h: number; shade: Shade }[],
): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const { x, y, w, h, shade } of boxes) {
    for (let py = y; py < y + h; py++) {
      for (let px = x; px < x + w; px++) data.set(shade, (py * width + px) * 4);
    }
  }
  return { width, height, data };
}

const group = (hue: number): InkGroup => ({ shade: [0, 0, 0], hue, cells: 100 });
const colorsOf = (hues: readonly number[]): KeyColor[] =>
  matchKeyColors(hues.map(group)).map(({ color }) => color);

/**
 * The markers each drawing was made with, by eye, in hue order. The castle
 * has two purples (a blue-violet dome and red-violet blocks); `shadow` has a
 * navy goal and teal heroes, which fixed anchors read as purple and blue.
 */
const MARKERS: Readonly<Record<string, readonly KeyColor[]>> = {
  maze: ["red", "green", "blue"],
  "platformer-fire-boat": ["red", "green", "blue", "purple"],
  "platformer-triangles": ["red", "green", "blue", "purple"],
  "slingshot-castle": ["red", "green", "blue", "purple", "purple"],
  shadow: ["red", "green", "blue", "purple"],
};

type Colored = Exclude<KeyColor, "black">;
/** Whether each anchor of each colored key color is the default shade or the page's own. */
type KeyShape = Readonly<Record<Colored, readonly ("usual" | "own")[]>>;

function describeKey(key: ColorKey): KeyShape {
  const shape = (color: Colored): ("usual" | "own")[] =>
    key[color].map((shade) => (shade === DEFAULT_SHADES[color] ? "usual" : "own"));
  return { green: shape("green"), blue: shape("blue"), red: shape("red"), purple: shape("purple") };
}

const USUAL: KeyShape = { green: ["usual"], blue: ["usual"], red: ["usual"], purple: ["usual"] };
/** Fixtures with a marker of a hue the default shades don't have. */
const KEYS: Readonly<Record<string, KeyShape>> = {
  "slingshot-castle-flash": { ...USUAL, purple: ["usual", "own"] },
  // Without flash the castle's blue reads greener, too.
  "slingshot-castle-noflash": { ...USUAL, blue: ["own"], purple: ["usual", "own"] },
  "shadow-flash": { green: ["own"], blue: ["own"], red: ["usual"], purple: ["own"] },
  "shadow-noflash": { green: ["own"], blue: ["own"], red: ["usual"], purple: ["own"] },
};

/** How many cells of each key color lie within `reach` of a spot, all as shares of the page. */
function colorsNear(
  light: RgbaImage,
  at: { readonly x: number; readonly y: number },
  reach: number,
): Record<KeyColor, number> {
  const map = readColors(light, findColorKey(light));
  const counts: Record<KeyColor, number> = { black: 0, green: 0, blue: 0, red: 0, purple: 0 };
  for (let y = Math.floor((at.y - reach) * map.height); y < (at.y + reach) * map.height; y++) {
    for (let x = Math.floor((at.x - reach) * map.width); x < (at.x + reach) * map.width; x++) {
      const color = KEY_COLORS.find((key) => keyColorCode(key) === map.cells[y * map.width + x]);
      if (color) counts[color]++;
    }
  }
  return counts;
}

describe("reading with the page's own color key", () => {
  // Where the navy goal and the two teal heroes sit in each `shadow` photo.
  const SHADOW = {
    "shadow-flash": {
      goal: { x: 0.536, y: 0.355 },
      heroes: [
        { x: 0.465, y: 0.216 },
        { x: 0.216, y: 0.384 },
      ],
    },
    "shadow-noflash": {
      goal: { x: 0.556, y: 0.337 },
      heroes: [
        { x: 0.484, y: 0.202 },
        { x: 0.237, y: 0.375 },
      ],
    },
  };
  for (const [name, { goal, heroes }] of Object.entries(SHADOW)) {
    it(
      `reads the navy goal as blue and the teal heroes as green in ${name}`,
      { timeout: 30_000 },
      () => {
        const light = lightOf(name);
        const atGoal = colorsNear(light, goal, 0.03);
        expect(atGoal.blue).toBeGreaterThan(100);
        expect(atGoal.purple).toBeLessThan(0.05 * atGoal.blue);
        for (const hero of heroes) {
          const atHero = colorsNear(light, hero, 0.03);
          expect(atHero.green).toBeGreaterThan(100);
          expect(atHero.blue).toBeLessThan(0.05 * atHero.green);
        }
      },
    );
  }

  for (const flash of ["flash", "noflash"]) {
    it(
      `reads the castle's red-violet blocks as purple in slingshot-castle-${flash}`,
      { timeout: 30_000 },
      () => {
        // The three pillars under the castle.
        const blocks = colorsNear(lightOf(`slingshot-castle-${flash}`), { x: 0.74, y: 0.78 }, 0.1);
        expect(blocks.purple).toBeGreaterThan(600);
        expect(blocks.black).toBeLessThan(0.1 * blocks.purple);
      },
    );
  }
});

describe("findInkGroups on the fixtures", () => {
  for (const [drawing, markers] of Object.entries(MARKERS)) {
    for (const flash of ["flash", "noflash"]) {
      it(`finds the markers of ${drawing}-${flash}`, { timeout: 30_000 }, () => {
        const light = lightOf(`${drawing}-${flash}`);
        const matched = matchKeyColors(findInkGroups(light));
        expect(matched.map(({ color }) => color)).toEqual(markers);
        expect(describeKey(findColorKey(light))).toEqual(KEYS[`${drawing}-${flash}`] ?? USUAL);
      });
    }
  }
});

describe("findInkGroups", () => {
  it("finds nothing on bare paper or under black ink", () => {
    const page = paint(200, 100, [{ x: 20, y: 20, w: 80, h: 40, shade: DEFAULT_SHADES.black }]);
    expect(findInkGroups(page, 100)).toEqual([]);
    expect(findColorKey(page, 100)).toEqual(DEFAULT_COLOR_KEY);
  });

  it("makes one group of a marker's light and dark strokes", () => {
    const navy: Shade = [30, 34, 91];
    const lightNavy: Shade = [120, 123, 160];
    const page = paint(200, 100, [
      { x: 10, y: 10, w: 60, h: 30, shade: navy },
      { x: 100, y: 10, w: 60, h: 30, shade: lightNavy },
      { x: 10, y: 60, w: 60, h: 30, shade: [180, 66, 59] },
    ]);
    const groups = findInkGroups(page, 100);
    expect(groups).toHaveLength(2);
    expect(matchKeyColors(groups).map(({ color }) => color)).toEqual(["red", "blue"]);
    // The group's shade is its darker half.
    expect(groups[1]?.shade).toEqual(navy);
  });

  it("gives a color that is no key color no anchor", () => {
    const yellow: Shade = [240, 215, 40];
    const page = paint(200, 100, [
      { x: 10, y: 10, w: 80, h: 60, shade: yellow },
      { x: 110, y: 10, w: 80, h: 60, shade: [31, 35, 93] },
    ]);
    expect(findInkGroups(page, 100)).toHaveLength(2);
    const key = findColorKey(page, 100);
    expect(key).toEqual({ ...DEFAULT_COLOR_KEY, blue: [[31, 35, 93]] });
    // The yellow sun stays paper, as it did with the default color key.
    const map = readColors(page, key, 100);
    expect(new Set(map.cells)).toEqual(new Set([0, keyColorCode("blue")]));
  });

  it("makes one group of a marker whose hue straddles 0 degrees", () => {
    // Two pinks a few degrees either side of 0, and a green far away.
    const page = paint(200, 100, [
      { x: 10, y: 10, w: 40, h: 60, shade: [200, 60, 110] },
      { x: 60, y: 10, w: 40, h: 60, shade: [200, 60, 100] },
      { x: 120, y: 10, w: 60, h: 60, shade: DEFAULT_SHADES.green },
    ]);
    const groups = findInkGroups(page, 100);
    expect(groups).toHaveLength(2);
    const pink = groups.find((g) => g.hue < 20 || g.hue > 340);
    // Both pink boxes, 20 by 30 cells each, in the one group.
    expect(pink?.cells).toBe(1200);
  });

  it("leaves out a mark too small to be a marker", () => {
    const page = paint(200, 100, [
      { x: 10, y: 10, w: 100, h: 60, shade: [180, 66, 59] },
      { x: 150, y: 10, w: 4, h: 4, shade: DEFAULT_SHADES.green },
    ]);
    expect(findInkGroups(page, 100)).toHaveLength(1);
    expect(findColorKey(page, 100).green).toEqual([DEFAULT_SHADES.green]);
  });
});

describe("matchKeyColors", () => {
  it("matches each hue to its key color", () => {
    expect(colorsOf([25, 145, 185, 230, 270, 285, 340])).toEqual([
      "red",
      "green",
      "green",
      "blue",
      "blue",
      "purple",
      "purple",
    ]);
  });

  it("keeps two markers of one key color together", () => {
    // A sky blue and a navy, with no purple on the page.
    expect(colorsOf([225, 255])).toEqual(["blue", "blue"]);
    // The castle's two purples, with no blue on the page.
    expect(colorsOf([282, 349])).toEqual(["purple", "purple"]);
  });

  it("leaves out hues that are no key color", () => {
    // Orange, yellow, and the pinks where purple meets red.
    expect(colorsOf([60, 105, 357, 3])).toEqual([]);
  });
});

describe("sameMarker", () => {
  it("tells a marker's own light strokes from another marker", () => {
    expect(sameMarker([30, 34, 91], [120, 123, 160])).toBe(true);
    expect(sameMarker([30, 34, 91], [109, 72, 144])).toBe(false);
    // Gray has no hue to compare.
    expect(sameMarker([90, 90, 90], [60, 60, 60])).toBe(false);
  });
});
