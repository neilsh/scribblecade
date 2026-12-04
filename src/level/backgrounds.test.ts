import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  type Background,
  blackOf,
  blackOverlap,
  capBackgrounds,
  changeBackground,
  fromRuns,
  keepLevelBackground,
  mergeBackgrounds,
  shownBackgrounds,
  toRuns,
} from "./backgrounds";
import { applyEdits } from "./edits";
import { fromLevelFile } from "./level-file";
import { EMPTY_CELL, keyColorCode, type LevelMap } from "./level-map";

const BLACK = keyColorCode("black");

/** A fixture's golden level, with its edits applied. */
function golden(name: string): LevelMap {
  const url = new URL(`../../fixtures/goldens/${name}.level.json`, import.meta.url);
  const { map, edits } = fromLevelFile(JSON.parse(readFileSync(url, "utf8")));
  return applyEdits(map, edits);
}

/** A 100 by 100 map with a black bar from row `top` down `rows` rows, and a green dot. */
function bars(top: number, rows = 20): LevelMap {
  const cells = new Uint8Array(100 * 100);
  cells.fill(BLACK, top * 100, (top + rows) * 100);
  cells[0] = keyColorCode("green");
  return { width: 100, height: 100, cells };
}

function overlap(a: string, b: string): number {
  return blackOverlap(golden(a), golden(b));
}

function one(id: string, savedAt: number, starred = false): Background {
  return { id, level: id, savedAt, map: bars(0), starred };
}

let ids = 0;
const newId = () => `w${String(++ids)}`;

describe("keeping a level's black as a background", () => {
  it("holds exactly the black cells, and none of a level with little black", () => {
    const map = golden("platformer-triangles-noflash");
    const black = blackOf(map);
    expect(black).toBeDefined();
    const blackCells = map.cells.filter((cell) => cell === BLACK).length;
    expect(black?.cells.filter((cell) => cell === BLACK).length).toBe(blackCells);
    expect(black?.cells.every((cell) => cell === BLACK || cell === EMPTY_CELL)).toBe(true);
    expect(blackOf(bars(0, 5))).toBeUndefined();
  });

  it("matches each platformer drawing's flash and no-flash photos, and not each other", () => {
    for (const drawing of ["platformer-triangles", "platformer-fire-boat"]) {
      expect(overlap(`${drawing}-flash`, `${drawing}-noflash`)).toBeGreaterThanOrEqual(0.7);
    }
    expect(overlap("platformer-triangles-noflash", "platformer-fire-boat-noflash")).toBeLessThan(
      0.7,
    );
    expect(overlap("platformer-triangles-flash", "platformer-fire-boat-flash")).toBeLessThan(0.7);
  });

  it("keeps one per level, replaced when it is saved again", () => {
    let kept = keepLevelBackground([], bars(10), "a", 1, newId);
    expect(kept).toHaveLength(1);
    const first = kept[0];
    kept = keepLevelBackground(kept, bars(60), "a", 2, newId);
    expect(kept).toHaveLength(1);
    expect(kept[0]?.id).toBe(first?.id);
    expect(kept[0]?.savedAt).toBe(2);
    expect(blackOverlap(kept[0]?.map ?? bars(0), bars(60))).toBe(1);
  });

  it("makes no copy for the same black from another level", () => {
    const kept = keepLevelBackground([], bars(10), "a", 1, newId);
    const again = keepLevelBackground(kept, bars(10), "b", 2, newId);
    expect(again).toEqual(kept);
    // Changed black from that other level is a new background.
    expect(keepLevelBackground(kept, bars(60), "b", 2, newId)).toHaveLength(2);
  });

  it("drops a level's own one once it turns into a copy, passing on its star", () => {
    let kept = keepLevelBackground([], bars(10), "a", 1, newId);
    kept = keepLevelBackground(kept, bars(60), "b", 2, newId);
    kept = changeBackground(kept, { id: kept[1]?.id ?? "" }, { starred: true });
    kept = keepLevelBackground(kept, bars(10), "b", 3, newId);
    expect(kept).toHaveLength(1);
    expect(kept[0]?.level).toBe("a");
    expect(kept[0]?.starred).toBe(true);
  });

  it("brings a hidden one back when its drawing is saved again", () => {
    let kept = keepLevelBackground([], bars(10), "a", 1, newId);
    kept = changeBackground(kept, { id: kept[0]?.id ?? "" }, { hidden: true });
    kept = keepLevelBackground(kept, bars(10), "b", 5, newId);
    expect(kept).toHaveLength(1);
    expect(kept[0]?.hidden).toBe(false);
    expect(kept[0]?.savedAt).toBe(5);
  });

  it("hides the oldest unstarred ones past the cap, and shows starred first", () => {
    const capped = capBackgrounds([one("a", 1), one("b", 2), one("c", 3, true), one("d", 4)], 2);
    expect(capped.map((b) => b.hidden === true)).toEqual([true, false, false, false]);
    expect(shownBackgrounds(capped).map((b) => b.id)).toEqual(["c", "d", "b"]);
  });

  it("merges imported ones without copies", () => {
    const kept = keepLevelBackground([], bars(10), "a", 1, newId);
    const fresh = keepLevelBackground([], bars(60), "b", 2, newId);
    expect(mergeBackgrounds(kept, [...kept, ...fresh])).toHaveLength(2);
    const [first] = kept;
    if (!first) throw new Error("none kept");
    expect(mergeBackgrounds(kept, [{ ...first, id: "other" }])).toHaveLength(1);
  });

  it("packs cells as runs and back", () => {
    const map = blackOf(golden("platformer-fire-boat-noflash"));
    if (!map) throw new Error("no black");
    const runs = toRuns(map);
    expect(fromRuns(map.width, map.height, runs)).toEqual(map);
    expect(fromRuns(map.width, map.height, [...runs, 1])).toBeUndefined();
    expect(fromRuns(2, 1, ["x"])).toBeUndefined();
  });
});
