import { describe, expect, it } from "vitest";
import { applyEdits, paintStroke } from "../level/edits";
import { EMPTY_CELL, keyColorCode, levelMapFromRows } from "../level/level-map";
import { compilePlatformer } from "./compile";

// 16 cells on the long edge, so one cell is one world unit.
const ROWS = [
  "................",
  "..g.............",
  "..g.............",
  "kkkkkk....kkkkkk",
  "kkkkkk....kkkkkk",
];

describe("compilePlatformer", () => {
  const level = compilePlatformer(levelMapFromRows(ROWS));

  it("scales the page so its long edge is 16 units", () => {
    expect(level.pageWidth).toBe(16);
    expect(level.pageHeight).toBe(5);
  });

  it("merges black cells into terrain boxes", () => {
    expect(level.terrain).toEqual([
      { x: 0, y: 3, width: 6, height: 2 },
      { x: 10, y: 3, width: 6, height: 2 },
    ]);
  });

  it("clamps a big hero to a sensible box, standing where it was drawn", () => {
    // Drawn 1 wide and 2 tall at x 2..3, y 1..3. Width clamps down to 0.96
    // (6% of 16) and height down to 1.44 (9% of 16).
    expect(level.heroStarts).toHaveLength(1);
    const hero = level.heroStarts[0];
    expect(hero?.width).toBeCloseTo(0.96);
    expect(hero?.height).toBeCloseTo(1.44);
    expect(hero?.x).toBeCloseTo(2.5 - 0.48);
    expect((hero?.y ?? 0) + (hero?.height ?? 0)).toBeCloseTo(3);
  });

  it("grows a tiny hero to the smallest box", () => {
    // 64 cells on the long edge: one green cell is 0.25 units, below the
    // smallest box of 0.32 wide (2%) and 0.48 tall (3%).
    const tiny = compilePlatformer(levelMapFromRows([`g${".".repeat(63)}`, "k".repeat(64)]));
    expect(tiny.heroStarts[0]?.width).toBeCloseTo(0.32);
    expect(tiny.heroStarts[0]?.height).toBeCloseTo(0.48);
  });

  it("makes one hero piece per green entity", () => {
    // Pieces 2 cells apart join (a head and its body); 3 apart stay separate.
    const two = compilePlatformer(levelMapFromRows(["g...g..g", "kkkkkkkk"]));
    expect(two.heroStarts).toHaveLength(2);
    // 8 cells on the long edge, so a cell is 2 units. The second piece spans
    // cells 4 to 7, centered at 12.
    const second = two.heroStarts[1];
    expect((second?.x ?? 0) + (second?.width ?? 0) / 2).toBeCloseTo(12);
  });

  it("makes goals of blue entities, hazards of red ink and pushables of purple", () => {
    const inked = compilePlatformer(
      levelMapFromRows(["bb.r" + ".".repeat(12), "b..r" + ".".repeat(12), "pppp" + ".".repeat(12)]),
    );
    expect(inked.goals).toEqual([
      {
        bounds: { x: 0, y: 0, width: 2, height: 2 },
        boxes: [
          { x: 0, y: 0, width: 2, height: 1 },
          { x: 0, y: 1, width: 1, height: 1 },
        ],
      },
    ]);
    expect(inked.hazards.flatMap((hazard) => hazard.boxes)).toEqual([
      { x: 3, y: 0, width: 1, height: 2 },
    ]);
    expect(inked.pushables).toEqual([
      {
        bounds: { x: 0, y: 2, width: 4, height: 1 },
        boxes: [{ x: 0, y: 2, width: 4, height: 1 }],
        staysPut: false,
      },
    ]);
  });

  it("leaves red that touches a hero piece's start harmless but drawn", () => {
    // A red mark drawn on the hero, and a red post well away from it.
    const marked = compilePlatformer(
      levelMapFromRows([
        "ggg.........r...",
        "grg.........r...",
        "ggg.............",
        "kkkkkkkkkkkkkkkk",
      ]),
    );
    expect(marked.hazards.flatMap((hazard) => hazard.boxes)).toEqual([
      { x: 12, y: 0, width: 1, height: 2 },
    ]);
    expect(marked.harmlessRed).toEqual([{ x: 1, y: 1, width: 1, height: 1 }]);
  });

  it("plays the kid's edits: painted green is a hero, erased black is gone", () => {
    const read = levelMapFromRows(["................", "kkkkkkkkkkkkkkkk"]);
    const edits = new Map<number, number>();
    paintStroke(read, edits, { x: 2, y: 0.5 }, { x: 3, y: 0.5 }, 0.5, keyColorCode("green"));
    paintStroke(read, edits, { x: 8.5, y: 1.5 }, { x: 16, y: 1.5 }, 0.5, EMPTY_CELL);
    const edited = compilePlatformer(applyEdits(read, edits));
    expect(edited.heroStarts).toHaveLength(1);
    expect(edited.terrain).toEqual([{ x: 0, y: 1, width: 8, height: 1 }]);
  });

  it("makes one pushable per purple entity, split by black across it", () => {
    // Purple split by a thick black stroke, and a separate block.
    const split = compilePlatformer(
      levelMapFromRows([
        "pp.......pppp...",
        "kkkk............",
        "kkkk............",
        "kkkk............",
        "pp..............",
      ]),
    );
    expect(split.pushables.map((p) => p.bounds)).toEqual([
      { x: 0, y: 0, width: 2, height: 1 },
      { x: 9, y: 0, width: 4, height: 1 },
      { x: 0, y: 4, width: 2, height: 1 },
    ]);
  });

  it("makes one goal per blue entity", () => {
    const twoGoals = compilePlatformer(levelMapFromRows(["b...b" + ".".repeat(11)]));
    expect(twoGoals.goals).toHaveLength(2);
  });

  it("marks a pushable that stays put from a property anchored to any of its cells", () => {
    const map = levelMapFromRows(["pp......pp......", "pp......pp......"]);
    // Anchored to the second box's bottom-right cell.
    const marked = compilePlatformer(map, new Map([[16 + 9, { staysPut: true }]]));
    expect(marked.pushables.map((p) => p.staysPut)).toEqual([false, true]);
  });
});
