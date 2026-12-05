import { existsSync, readFileSync, writeFileSync } from "node:fs";
import jpeg from "jpeg-js";
import { describe, expect, it } from "vitest";
import { applyEdits } from "../level/edits";
import { findEntities } from "../level/entities";
import { fromLevelFile, toLevelFile } from "../level/level-file";
import { noActions } from "../platformer/actions";
import { compilePlatformer } from "../platformer/compile";
import { createPlatformerSimulation, type PlatformerEvent } from "../platformer/simulation";
import { KEY_COLORS, keyColorCode, type KeyColor, type LevelMap } from "../level/level-map";
import { flattenPage, orderCorners } from "./flatten";
import type { RgbaImage } from "./image";
import { LEVEL_MAP_LONG_EDGE } from "./read-colors";
import { readLevelMap } from "./read-level";

/**
 * The printed frame's corners in each platformer fixture, measured by
 * fitting lines to the frame. The flash `platformer-triangles` corners are
 * pushed a little outward, as a quick tap would be.
 */
const FIXTURE_CORNERS: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  "platformer-triangles-flash": [
    [80, 2],
    [2004, 8],
    [1986, 1502],
    [63, 1494],
  ],
  "platformer-triangles-noflash": [
    [136, 43],
    [1958, 35],
    [2031, 1476],
    [97, 1497],
  ],
  "platformer-fire-boat-flash": [
    [135, 18],
    [1997, 42],
    [2017, 1510],
    [75, 1496],
  ],
  "platformer-fire-boat-noflash": [
    [119, 36],
    [1957, 37],
    [2017, 1504],
    [47, 1526],
  ],
};

/**
 * Entities of each key color, counted by eye on the drawings
 * (docs/spec.md, Platformer rules table walkthroughs). In
 * `platformer-triangles`: nine black-topped triangles plus the ground line
 * and the short line at the far left; the nine red triangle sides plus the
 * red band; two stick figures; one raindrop; one purple square. In
 * `platformer-fire-boat`: "3 2 1 GO" as four black pieces (3, 2, "1." and
 * "GO"), the start ledge, the boat's outline, its tall left line (they meet
 * only under red ink), the hook,
 * four wheels and the lamp shade; the boat and the fire; one stick figure;
 * one raindrop; the cart and the lamp with its dock.
 */
const EXPECTED: Readonly<Record<string, Readonly<Record<KeyColor, number>>>> = {
  "platformer-triangles": { black: 11, green: 2, blue: 1, red: 10, purple: 1 },
  "platformer-fire-boat": { black: 12, green: 1, blue: 1, red: 2, purple: 2 },
};

function readFixture(name: string): LevelMap {
  const file = readFileSync(new URL(`../../fixtures/${name}.jpg`, import.meta.url));
  const decoded = jpeg.decode(file, { useTArray: true, formatAsRGBA: true });
  const photo: RgbaImage = {
    width: decoded.width,
    height: decoded.height,
    data: new Uint8ClampedArray(decoded.data),
  };
  const corners = orderCorners((FIXTURE_CORNERS[name] ?? []).map(([x, y]) => ({ x, y })));
  if (!corners) throw new Error(`No corners for ${name}`);
  return readLevelMap(flattenPage(photo, corners));
}

describe("readLevelMap on the platformer fixtures", () => {
  for (const name of Object.keys(FIXTURE_CORNERS)) {
    it(`reads ${name} into the drawn entities`, { timeout: 20_000 }, () => {
      const map = readFixture(name);
      expect(Math.max(map.width, map.height)).toBe(LEVEL_MAP_LONG_EDGE);

      const drawing = name.replace(/-(no)?flash$/, "");
      const counts = Object.fromEntries(
        KEY_COLORS.map((color) => [color, findEntities(map, color).length]),
      );
      expect(counts).toEqual(EXPECTED[drawing]);

      // The printed frame is gone: no black right along the page edges.
      const black = keyColorCode("black");
      const onFrame: string[] = [];
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          const nearEdge = Math.min(x, y, map.width - 1 - x, map.height - 1 - y) < 3;
          if (nearEdge && map.cells[y * map.width + x] === black) {
            onFrame.push(`${String(x)},${String(y)}`);
          }
        }
      }
      expect(onFrame).toEqual([]);
    });
  }
});

/**
 * `shadow-*`: plain paper with a phone's soft shadow across the top middle
 * (issue #109). The paper fills the photo, so the corners are its corners.
 * The shadow must not read as black: black cells in the shadowed box (the
 * top 40% of the page, from 15% to 65% across) stay about the "6" alone, where
 * the old light reading made a wall of over 25,000.
 */
/** Black cells allowed in the shadowed box: the "6" is about 400 to 700. */
const BLACK_IN_SHADOW_BOX = 1000;
describe("a soft shadow on plain paper", () => {
  for (const name of ["shadow-noflash", "shadow-flash"]) {
    it(`reads no black wall in ${name}`, { timeout: 20_000 }, () => {
      const file = readFileSync(new URL(`../../fixtures/${name}.jpg`, import.meta.url));
      const decoded = jpeg.decode(file, { useTArray: true, formatAsRGBA: true });
      const { width, height } = decoded;
      const photo: RgbaImage = { width, height, data: new Uint8ClampedArray(decoded.data) };
      const corners = orderCorners([
        { x: 4, y: 4 },
        { x: width - 5, y: 4 },
        { x: width - 5, y: height - 5 },
        { x: 4, y: height - 5 },
      ]);
      if (!corners) throw new Error("Bad corners");
      const map = readLevelMap(flattenPage(photo, corners));
      const black = keyColorCode("black");
      let inShadow = 0;
      for (let y = 0; y < Math.round(map.height * 0.4); y++) {
        for (let x = Math.round(map.width * 0.15); x < Math.round(map.width * 0.65); x++) {
          if (map.cells[y * map.width + x] === black) inShadow++;
        }
      }
      expect(inShadow).toBeLessThan(BLACK_IN_SHADOW_BOX);
      // ...but the "6" is still there.
      expect(inShadow).toBeGreaterThan(200);
      // Walls, floor, "6", the "7" and the two blocks stay black things.
      expect(findEntities(map, "black").length).toBeGreaterThanOrEqual(4);
    });
  }
});

describe("a fixture played as a level", () => {
  for (const name of ["platformer-triangles-noflash", "platformer-fire-boat-noflash"]) {
    it(
      `stands every hero piece and pushable of ${name} on its ground`,
      { timeout: 20_000 },
      async () => {
        const level = compilePlatformer(readFixture(name));
        const sim = await createPlatformerSimulation(level);
        try {
          const events: PlatformerEvent[] = [];
          for (let i = 0; i < 120; i++) {
            sim.step(noActions());
            events.push(...sim.events);
          }
          expect(events).toEqual([]);
          level.heroStarts.forEach((start, piece) => {
            // Settled within a few percent of the page of where it was drawn.
            const at = sim.heroPosition(piece);
            expect(Math.abs(at.y - (start.y + start.height / 2))).toBeLessThan(0.5);
          });
          // The purple square rests on its ledge; the cart on its black
          // wheels and the lamp on its black shade (docs/spec.md walkthroughs).
          level.pushables.forEach(({ bounds }, index) => {
            const at = sim.pushablePosition(index);
            expect(Math.abs(at.y - (bounds.y + bounds.height / 2))).toBeLessThan(0.5);
          });
        } finally {
          sim.free();
        }
      },
    );
  }
});

describe("the fire-boat lamp", () => {
  for (const name of ["platformer-fire-boat-flash", "platformer-fire-boat-noflash"]) {
    it(`hangs on its black shade as a hook in ${name}`, { timeout: 20_000 }, () => {
      const level = compilePlatformer(readFixture(name));
      // The cart has no hook; the lamp and dock (docs/spec.md walkthrough) do.
      expect(level.pushables.map((p) => p.pivot !== undefined)).toEqual([false, true]);
      expect(level.hooks.length).toBeGreaterThan(0);
    });
  }
});

/**
 * Golden levels: each platformer fixture's read, checked by eye against the
 * photo, with the fixes a careful person would make in the editor, saved in
 * `fixtures/goldens/`. The first four needed no fixes when made. Run with
 * `UPDATE_GOLDENS=1` to write a missing golden from today's read (the test
 * then fails until it is checked), and fix it in the editor (`?dev-save`).
 * Entity counts must match exactly: a split or merged thing changes play.
 */
const MIN_AGREEMENT: Readonly<Record<KeyColor, number>> = {
  black: 0.9,
  green: 0.9,
  blue: 0.9,
  red: 0.9,
  purple: 0.9,
};

/** Cells of `color` in both maps over cells of it in either (1 when neither has any). */
function agreement(read: LevelMap, golden: LevelMap, color: KeyColor): number {
  const code = keyColorCode(color);
  let both = 0;
  let either = 0;
  read.cells.forEach((value, index) => {
    const a = value === code;
    const b = golden.cells[index] === code;
    if (a && b) both++;
    if (a || b) either++;
  });
  return either === 0 ? 1 : both / either;
}

describe("reads against the golden levels", () => {
  for (const name of Object.keys(FIXTURE_CORNERS)) {
    it(`reads ${name} close to its golden`, { timeout: 20_000 }, () => {
      const read = readFixture(name);
      const url = new URL(`../../fixtures/goldens/${name}.level.json`, import.meta.url);
      if (!existsSync(url) && process.env["UPDATE_GOLDENS"]) {
        writeFileSync(
          url,
          `${JSON.stringify(toLevelFile({ map: read, edits: new Map() }), null, 2)}\n`,
        );
        throw new Error(`Wrote ${name}; check it by eye, then run again.`);
      }
      const golden = fromLevelFile(JSON.parse(readFileSync(url, "utf8")));
      const fixed = applyEdits(golden.map, golden.edits);
      expect([read.width, read.height]).toEqual([fixed.width, fixed.height]);
      const report = Object.fromEntries(
        KEY_COLORS.map((color) => [
          color,
          {
            agreement: Number(agreement(read, fixed, color).toFixed(3)),
            entities: findEntities(read, color).length,
            golden: findEntities(fixed, color).length,
          },
        ]),
      );
      for (const color of KEY_COLORS) {
        expect({ color, agreed: (report[color]?.agreement ?? 0) >= MIN_AGREEMENT[color] }).toEqual({
          color,
          agreed: true,
        });
        expect({ color, entities: report[color]?.entities }).toEqual({
          color,
          entities: report[color]?.golden,
        });
      }
    });
  }
});

describe("a golden level played with scripted input", () => {
  it("wins platformer-triangles-noflash", { timeout: 20_000 }, async () => {
    const url = new URL(
      "../../fixtures/goldens/platformer-triangles-noflash.level.json",
      import.meta.url,
    );
    const golden = fromLevelFile(JSON.parse(readFileSync(url, "utf8")));
    const sim = await createPlatformerSimulation(
      compilePlatformer(applyEdits(golden.map, golden.edits)),
    );
    try {
      // Found by a beam search over 12-step held inputs: up the triangles
      // to the raindrop. If the physics changes, search again.
      const plan = "L L RJ R R - J L J R J L L".split(" ");
      for (const move of plan) {
        for (let i = 0; i < 12 && !sim.won; i++) {
          sim.step({
            left: move.includes("L"),
            right: move.includes("R"),
            jump: move.includes("J"),
            down: false,
            tiltX: 0,
            tiltY: 0,
          });
        }
      }
      expect(sim.won).toBe(true);
    } finally {
      sim.free();
    }
  });
});
