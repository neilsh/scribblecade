import { describe, expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import { DEFAULT_COLOR_KEY } from "../vision/read-colors";
import { memoryLevelStore, newestFirst, SAVED_LEVEL_VERSION, type SavedLevel } from "./saved-level";

function level(id: string, savedAt: number): SavedLevel {
  const picture = new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" });
  return {
    version: SAVED_LEVEL_VERSION,
    id,
    savedAt,
    photo: picture,
    page: picture,
    evenPage: picture,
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
  };
}

describe("the level store", () => {
  it("gives back what was saved, last saved first", async () => {
    const store = memoryLevelStore();
    await store.put(level("a", 1));
    await store.put(level("b", 3));
    await store.put(level("c", 2));
    expect((await store.list()).map((l) => l.id)).toEqual(["b", "c", "a"]);
    const back = await store.get("a");
    expect(back?.map).toEqual(level("a", 1).map);
    expect(back?.edits).toEqual([[1, 2]]);
    expect(back?.entityEdits).toEqual([[5, { staysPut: true }]]);
    expect(back?.teachTaps).toEqual([{ x: 3, y: 4, color: "red" }]);
  });

  it("replaces a level saved again", async () => {
    const store = memoryLevelStore();
    await store.put(level("a", 1));
    await store.put({ ...level("a", 5), edits: [] });
    const all = await store.list();
    expect(all).toHaveLength(1);
    expect(all[0]?.edits).toEqual([]);
  });

  it("leaves out records it can't open", () => {
    expect(
      newestFirst([
        null,
        { version: 99, id: "x" },
        { ...level("no-photo", 2), photo: "x" },
        { ...level("no-edits", 3), edits: undefined },
        { ...level("photo-no-corners", 4), corners: undefined },
        { ...level("from-world", 5), photo: undefined, corners: undefined },
        level("ok", 1),
      ]).map((l) => l.id),
    ).toEqual(["from-world", "ok"]);
  });
});
