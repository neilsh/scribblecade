import { describe, expect, it } from "vitest";
import { boundsOf, entityAt, findEntities } from "./entities";
import { levelMapFromRows } from "./level-map";

describe("findEntities", () => {
  it("joins pieces up to the merge gap apart, like a head and its body", () => {
    // Two empty cells between the head and the body: one entity.
    const map = levelMapFromRows(["gg......", "........", "........", "gg....gg"]);
    const entities = findEntities(map, "green");
    expect(entities.map((e) => e.bounds)).toEqual([
      { x: 0, y: 0, width: 2, height: 4 },
      { x: 6, y: 3, width: 2, height: 1 },
    ]);
    expect(entities[0]?.cells).toHaveLength(4);
    expect(entities[0]?.color).toBe("green");
  });

  it("joins across other colors, which count as a gap", () => {
    const map = levelMapFromRows(["gkkg"]);
    expect(findEntities(map, "green")).toHaveLength(1);
    expect(findEntities(map, "black")).toHaveLength(1);
  });

  it("only joins touching cells, corners included, with a gap of 0", () => {
    const map = levelMapFromRows(["g.g", ".g.", "..."]);
    expect(findEntities(map, "green", 0)).toHaveLength(1);
    expect(findEntities(levelMapFromRows(["g.g"]), "green", 0)).toHaveLength(2);
  });

  it("lists every cell of the color exactly once", () => {
    const map = levelMapFromRows(["r..r.....r", "rr.......r", "....rrr..."]);
    const cells = findEntities(map, "red").flatMap((e) => e.cells);
    const red = map.cells.filter((code) => code === map.cells[0]).length;
    expect(cells).toHaveLength(red);
    expect(new Set(cells).size).toBe(red);
    expect(cells.every((i) => map.cells[i] === map.cells[0])).toBe(true);
  });
});

describe("entityAt", () => {
  const map = levelMapFromRows(["k....", ".....", "..gg.", "....."]);

  it("finds the entity holding the tapped cell", () => {
    expect(entityAt(map, 2 * 5 + 3)?.color).toBe("green");
  });

  it("finds the nearest entity within reach of an empty cell", () => {
    expect(entityAt(map, 1, 1)?.color).toBe("black");
    expect(entityAt(map, 2 * 5 + 4, 1)?.color).toBe("green");
  });

  it("finds nothing beyond reach, even at the page's edge", () => {
    expect(entityAt(map, 3 * 5 + 0, 1)).toBeUndefined();
    expect(entityAt(map, 4, 1)).toBeUndefined();
  });
});

describe("boundsOf", () => {
  it("is the smallest rectangle holding the cells", () => {
    // Cells (1, 0), (3, 2) and (2, 1) on a map 5 cells wide.
    expect(boundsOf([1, 13, 7], 5)).toEqual({ x: 1, y: 0, width: 3, height: 3 });
  });

  it("is empty for no cells", () => {
    expect(boundsOf([], 5)).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });
});
