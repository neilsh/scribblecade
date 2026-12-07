import { describe, expect, it } from "vitest";
import { inkCells } from "./ink-cells";

describe("inkCells", () => {
  it("finds ink of any color, not paper", () => {
    // Four pixels: white paper, yellow, orange, faint gray.
    const data = new Uint8ClampedArray([
      250, 250, 248, 255, 250, 220, 40, 255, 240, 140, 30, 255, 230, 230, 230, 255,
    ]);
    expect([...inkCells({ width: 4, height: 1, data }, 4, 1)]).toEqual([0, 1, 1, 0]);
  });
});
