import { describe, expect, it } from "vitest";
import { fromLevelFile, toLevelFile } from "./level-file";
import { levelMapFromRows } from "./level-map";

describe("level files", () => {
  const map = levelMapFromRows(["....kkk", "g.bbrrp", "ppppppp"]);

  it("run-length codes each row", () => {
    expect(toLevelFile({ map, edits: new Map() }).rows).toEqual(["4.3k", "g.2b2rp", "7p"]);
  });

  it("round-trips through JSON", () => {
    const back = fromLevelFile(JSON.parse(JSON.stringify(toLevelFile({ map, edits: new Map() }))));
    expect(back.map).toEqual(map);
    const edits = new Map([
      [9, 0],
      [2, 3],
    ]);
    const file = toLevelFile({ map, edits });
    expect(file.edits).toEqual([
      [2, 3],
      [9, 0],
    ]);
    expect(fromLevelFile(JSON.parse(JSON.stringify(file))).edits).toEqual(edits);
  });

  it("rejects malformed files", () => {
    const good = toLevelFile({ map, edits: new Map() });
    expect(() => fromLevelFile(null)).toThrow("Not a level file");
    expect(() => fromLevelFile({ ...good, format: "x" })).toThrow("Not a level file");
    expect(() => fromLevelFile({ ...good, rows: ["4.3k"] })).toThrow("Expected 3 rows");
    expect(() => fromLevelFile({ ...good, rows: ["4.3z", "7.", "7."] })).toThrow("Unknown cell");
    expect(() => fromLevelFile({ ...good, rows: ["8.", "7.", "7."] })).toThrow("too long");
    expect(() => fromLevelFile({ ...good, rows: ["6.", "7.", "7."] })).toThrow("expected 7");
    expect(() => fromLevelFile({ ...good, unstable: false })).toThrow("Not a level file");
    expect(() => fromLevelFile({ ...good, rows: ["0k4.3k", "7.", "7."] })).toThrow("Unknown cell");
    expect(() => fromLevelFile({ ...good, edits: [[21, 1]] })).toThrow("bad edit");
    expect(() => fromLevelFile({ ...good, edits: [[0, 6]] })).toThrow("bad edit");
  });
});
