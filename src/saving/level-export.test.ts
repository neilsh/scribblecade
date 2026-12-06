import { MAZE_RULES } from "../platformer/rules";
import { describe, expect, it } from "vitest";
import { keyColorCode, levelMapFromRows } from "../level/level-map";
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
    entityEdits: [
      [5, { staysPut: true }],
      [4, { staysPut: false }],
      [3, { sendsBack: true, moves: "patrols" }],
    ],
    feel: { jump: 2, speed: 0 },
    mode: "slingshot",
    rules: MAZE_RULES,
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
    expect(a?.entityEdits).toEqual([
      [5, { staysPut: true }],
      [4, { staysPut: false }],
      [3, { sendsBack: true, moves: "patrols" }],
    ]);
    expect(a?.rules).toEqual(MAZE_RULES);
    expect(a?.feel).toEqual({ jump: 2, speed: 0 });
    expect(a?.mode).toBe("slingshot");
    expect(a && (await bytes(a.page))).toEqual([2, 255, 0, 128]);
    expect(a?.page.type).toBe("image/jpeg");
  });

  it("brings the shelf back, stars and hidden ones included", async () => {
    const green = 3;
    const sticker = (savedAt: number, starred: boolean, hidden?: boolean) => ({
      color: "green" as const,
      box: { x: 1, y: 2, width: 2, height: 1 },
      cells: new Uint8Array([green, 0]),
      size: 0.1,
      level: "a",
      savedAt,
      starred,
      ...(hidden ? { hidden } : {}),
    });
    const shelf = [sticker(1, true), sticker(2, false, true)];
    const back = importLevels(await exportLevels([level("a", 1)], shelf)).stickers;
    expect(back).toEqual(shelf);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the test made this file just above
    const file = JSON.parse(await exportLevels([], shelf)) as { stickers: unknown[] };
    file.stickers.push({ ...shelf[0], color: "black" }, { ...shelf[0], cells: [9, 9] });
    expect(importLevels(JSON.stringify(file)).stickers).toHaveLength(2);
  });

  it("keeps a sticker's photo picture and stay put", async () => {
    const purple = 5;
    const sticker = {
      color: "purple" as const,
      box: { x: 0, y: 0, width: 1, height: 1 },
      cells: new Uint8Array([purple]),
      size: 0.1,
      level: "a",
      savedAt: 1,
      starred: false,
      staysPut: true as const,
      picture: "data:image/jpeg;base64,AAAA",
    };
    expect(importLevels(await exportLevels([], [sticker])).stickers).toEqual([sticker]);
    const odd = { ...sticker, picture: "javascript:alert(1)", staysPut: "yes" };
    const file = JSON.stringify({ ...JSON.parse(await exportLevels([], [])), stickers: [odd] });
    const [back] = importLevels(file).stickers;
    expect(back?.picture).toBeUndefined();
    expect(back?.staysPut).toBeUndefined();
  });

  it("keeps a sticker's real ink and the color it was drawn in", async () => {
    const sticker = {
      color: "blue" as const,
      drawnAs: "red" as const,
      box: { x: 0, y: 0, width: 1, height: 1 },
      cells: new Uint8Array([3]),
      size: 0.1,
      level: "a",
      savedAt: 1,
      starred: false,
      ink: "data:image/png;base64,AAAA",
    };
    expect(importLevels(await exportLevels([], [sticker])).stickers).toEqual([sticker]);
  });

  it("keeps whether a level's stickers went on the shelf", async () => {
    const waiting: SavedLevel = { ...level("w", 4), stickersKept: false };
    const [back] = importLevels(await exportLevels([waiting])).levels;
    expect(back?.stickersKept).toBe(false);
  });

  it("keeps a level's stamped ink", async () => {
    const stamped: SavedLevel = { ...level("s", 4), stampInk: picture(7), stampCodes: [[0, 3]] };
    const [back] = importLevels(await exportLevels([stamped])).levels;
    expect(back?.stampCodes).toEqual([[0, 3]]);
    expect(back?.stampInk).toBeInstanceOf(Blob);
  });

  it("brings back a level with no photo, and the backgrounds", async () => {
    const { photo: _photo, corners: _corners, ...rest } = level("w", 4);
    const fromWorld: SavedLevel = { ...rest, background: "world-1" };
    const black = keyColorCode("black");
    const map = { width: 3, height: 2, cells: new Uint8Array([black, 0, 0, black, black, 0]) };
    const world = { id: "world-1", level: "a", savedAt: 1, map, starred: true, hidden: true };
    const back = importLevels(await exportLevels([fromWorld], [], [world]));
    expect(back.levels[0]).not.toHaveProperty("photo");
    expect(back.levels[0]).not.toHaveProperty("corners");
    expect(back.levels[0]?.background).toBe("world-1");
    expect(back.backgrounds).toEqual([world]);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the test made this file just above
    const file = JSON.parse(await exportLevels([], [], [world])) as { backgrounds: unknown[] };
    file.backgrounds.push({ ...world, runs: [1] }, { ...world, width: -1 });
    expect(importLevels(JSON.stringify(file)).backgrounds).toHaveLength(1);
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

  it("opens a level exported with one shade per key color", async () => {
    const file: unknown = JSON.parse(await exportLevels([level("a", 1)]));
    if (typeof file !== "object" || file === null || !("levels" in file))
      throw new Error("no levels");
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the test made this file just above
    const { levels: list } = file as { levels: Record<string, unknown>[] };
    const old = Object.fromEntries(
      Object.entries(DEFAULT_COLOR_KEY).map(([color, anchors]) => [color, anchors[0]]),
    );
    list[0] = { ...list[0], colorKey: old };
    const { levels, skipped } = importLevels(JSON.stringify(file));
    expect(skipped).toBe(0);
    expect(levels[0]?.colorKey).toEqual(DEFAULT_COLOR_KEY);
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
