import { describe, expect, it } from "vitest";
import { fitLongEdge } from "./image";

describe("fitLongEdge", () => {
  it("shrinks a landscape photo to the long edge", () => {
    expect(fitLongEdge(4032, 3024, 2048)).toEqual({ width: 2048, height: 1536 });
  });

  it("shrinks a portrait photo to the long edge", () => {
    expect(fitLongEdge(3024, 4032, 2048)).toEqual({ width: 1536, height: 2048 });
  });

  it("never scales a small photo up", () => {
    expect(fitLongEdge(800, 600, 2048)).toEqual({ width: 800, height: 600 });
  });
});
