import { describe, expect, it } from "vitest";
import { canSkipChecks } from "./quick-read";

describe("canSkipChecks", () => {
  it("skips only with no doubt and no problem", () => {
    expect(canSkipChecks([], [], [])).toBe(true);
  });

  it("keeps the corners step on any page doubt", () => {
    expect(canSkipChecks([{ kind: "paper-edge" }], [], [])).toBe(false);
  });

  it("keeps the colors step on any ink doubt, even a likely false alarm", () => {
    expect(canSkipChecks([], [{ kind: "no-key-color", hue: 50 }], [])).toBe(false);
  });

  it("keeps the colors step when the game's check finds a problem", () => {
    expect(canSkipChecks([], [], [{ kind: "no-hero" }])).toBe(false);
  });
});
