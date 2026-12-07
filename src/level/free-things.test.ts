import { describe, expect, it } from "vitest";
import { freeColorThings } from "./free-things";
import { EMPTY_CELL, keyColorCode } from "./level-map";

const SIZE = 100;

/** A map and ink mask with a 30 by 30 square at (10, 10): its left half `code`, all of it ink. */
function page(code: number) {
  const cells = new Uint8Array(SIZE * SIZE).fill(EMPTY_CELL);
  const ink = new Uint8Array(SIZE * SIZE);
  for (let y = 10; y < 40; y++) {
    for (let x = 10; x < 40; x++) {
      ink[y * SIZE + x] = 1;
      if (x < 25) cells[y * SIZE + x] = code;
    }
  }
  return { map: { width: SIZE, height: SIZE, cells }, ink };
}

describe("freeColorThings", () => {
  it("cuts out a thing in any colors whole, typed by its key color", () => {
    const { map, ink } = page(keyColorCode("red"));
    const { things } = freeColorThings(map, ink);
    expect(things).toHaveLength(1);
    expect(things[0]?.color).toBe("red");
    expect(things[0]?.box).toEqual({ x: 10, y: 10, width: 30, height: 30 });
    expect(things[0]?.cells.every((c) => c === keyColorCode("red"))).toBe(true);
  });

  it("makes a thing with no key color a Hero", () => {
    const { map, ink } = page(EMPTY_CELL);
    expect(freeColorThings(map, ink).things[0]?.color).toBe("green");
  });

  it("types by the colors, not its black outline", () => {
    const { map, ink } = page(keyColorCode("black"));
    map.cells[30 * SIZE + 30] = keyColorCode("blue");
    expect(freeColorThings(map, ink).things[0]?.color).toBe("blue");
  });

  it("skips specks", () => {
    const cells = new Uint8Array(SIZE * SIZE).fill(EMPTY_CELL);
    const ink = new Uint8Array(SIZE * SIZE);
    ink[50 * SIZE + 50] = 1;
    expect(freeColorThings({ width: SIZE, height: SIZE, cells }, ink).things).toEqual([]);
  });

  it("drops gray ink along the page's edge, not a thing beside it", () => {
    const { map, ink } = page(EMPTY_CELL);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < 9; x++) ink[y * SIZE + x] = 1;
    const { things } = freeColorThings(map, ink);
    expect(things).toHaveLength(1);
    expect(things[0]?.box.x).toBe(10);
  });

  it("keeps two things apart", () => {
    const { map, ink } = page(EMPTY_CELL);
    for (let y = 60; y < 90; y++) for (let x = 60; x < 90; x++) ink[y * SIZE + x] = 1;
    expect(freeColorThings(map, ink).things).toHaveLength(2);
  });
});
