import { describe, expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import { DEFAULT_COLOR_KEY } from "../vision/read-colors";
import { exportLevels, importLevels, withFreshIds } from "./level-export";
import { memoryLevelStore, SAVED_LEVEL_VERSION, type SavedLevel } from "./saved-level";

function picture(byte: number): Blob {
  return new Blob([new Uint8Array([byte, 255, 0, 128])], { type: "image/jpeg" });
}

function level(id: string, savedAt: number): SavedLevel {
  return {
    version: SAVED_LEVEL_VERSION,
    id,
    savedAt,
    photo: picture(1),
    page: picture(2),
    evenPage: picture(3),
    corners: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ],
    teachTaps: [{ x: 3, y: 4, color: "red" }],
    colorKey: DEFAULT_COLOR_KEY,
    map: levelMapFromRows(["k.g", "rbp"]),
    edits: [[1, 2]],
    entityEdits: [[5, { staysPut: true }]],
    feel: { jump: 2, speed: 0 },
  };
}

async function bytes(file: Blob): Promise<number[]> {
  return [...new Uint8Array(await file.arrayBuffer())];
}

describe("exporting and importing levels", () => {
  it("brings every level back exactly", async () => {
    const levels = [level("a", 2), level("b", 1)];
    const { levels: back, skipped } = importLevels(await exportLevels(levels));
    expect(skipped).toBe(0);
    expect(back.map((l) => l.id)).toEqual(["a", "b"]);
    const [a] = back;
    expect(a?.map).toEqual(levels[0]?.map);
    expect(a?.edits).toEqual([[1, 2]]);
    expect(a?.entityEdits).toEqual([[5, { staysPut: true }]]);
    expect(a?.feel).toEqual({ jump: 2, speed: 0 });
    expect(a && (await bytes(a.page))).toEqual([2, 255, 0, 128]);
    expect(a?.page.type).toBe("image/jpeg");
  });

  it("rejects a file that isn't an export, and skips broken levels", async () => {
    expect(() => importLevels("{}")).toThrow("Not a levels file");
    expect(() => importLevels("nonsense")).toThrow(SyntaxError);
    const text = await exportLevels([level("a", 1)]);
    const file: unknown = JSON.parse(text);
    if (typeof file !== "object" || file === null || !("levels" in file))
      throw new Error("no levels");
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the test made this file just above
    const { levels: list } = file as { levels: Record<string, unknown>[] };
    list.push({ ...list[0], photo: "not a picture" });
    list.push({ ...list[0], version: 99 });
    const { levels, skipped } = importLevels(JSON.stringify(file));
    expect(levels).toHaveLength(1);
    expect(skipped).toBe(2);
  });

  it("skips levels with broken insides", async () => {
    const text = await exportLevels([level("a", 1)]);
    const file: unknown = JSON.parse(text);
    if (typeof file !== "object" || file === null || !("levels" in file))
      throw new Error("no levels");
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the test made this file just above
    const { levels: list } = file as { levels: Record<string, unknown>[] };
    const good = list[0] ?? {};
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the test made this file just above
    const map = good["map"] as Record<string, unknown>;
    list.push(
      { ...good, corners: [] },
      { ...good, edits: [["x", 1]] },
      { ...good, edits: [[99, 1]] },
      { ...good, colorKey: undefined },
      { ...good, map: { ...map, cells: [0, 0, 0, 0, 0, 300] } },
      { ...good, map: { ...map, width: 0.5 } },
      { ...good, page: "data:;base64,AAAA" },
    );
    const { levels, skipped } = importLevels(JSON.stringify(file));
    expect(levels).toHaveLength(1);
    expect(skipped).toBe(7);
    // Only a level's own fields are kept.
    list.splice(1);
    list[0] = { ...good, extra: "junk" };
    expect(importLevels(JSON.stringify(file)).levels[0]).not.toHaveProperty("extra");
  });

  it("never overwrites a level already kept", async () => {
    const store = memoryLevelStore();
    await store.put(level("a", 1));
    let n = 0;
    const incoming = withFreshIds(
      [level("a", 5), level("b", 6)],
      new Set(await store.ids()),
      () => {
        n++;
        return `new-${String(n)}`;
      },
    );
    await Promise.all(incoming.map((l) => store.put(l)));
    expect(new Set((await store.list()).map((l) => l.id))).toEqual(new Set(["a", "b", "new-1"]));
    await store.delete("a");
    expect(new Set((await store.list()).map((l) => l.id))).toEqual(new Set(["b", "new-1"]));
  });
});
