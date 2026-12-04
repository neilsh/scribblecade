import { describe, expect, it } from "vitest";
import { cueFor } from "./cues";

describe("cueFor", () => {
  it("plays one sound each for collect, destroyed and win", () => {
    expect(cueFor({ type: "collected", goal: 0, left: 1 })).toBe("collect");
    expect(cueFor({ type: "destroyed", piece: 0, x: 0, y: 0 })).toBe("destroyed");
    expect(cueFor({ type: "won" })).toBe("win");
  });

  it("stays quiet for respawns and restarts", () => {
    expect(cueFor({ type: "respawned", piece: 0 })).toBeUndefined();
    expect(cueFor({ type: "restarted" })).toBeUndefined();
  });
});
