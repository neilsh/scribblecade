import { describe, expect, it } from "vitest";
import { savedWhen } from "./savedWhen";

const at = (y: number, m: number, d: number, h = 12): number => new Date(y, m - 1, d, h).getTime();

describe("savedWhen", () => {
  it("says Today for earlier the same day", () => {
    expect(savedWhen(at(2026, 12, 5, 0), at(2026, 12, 5, 23))).toBe("Today");
  });
  it("says Yesterday just after midnight", () => {
    expect(savedWhen(at(2026, 12, 4, 23), at(2026, 12, 5, 0))).toBe("Yesterday");
  });
  it("gives a short date this year", () => {
    expect(savedWhen(at(2026, 12, 3), at(2026, 12, 5), "en-US")).toBe("Dec 3");
  });
  it("adds the year for an older one", () => {
    expect(savedWhen(at(2025, 12, 3), at(2026, 1, 5), "en-US")).toBe("Dec 3, 2025");
  });
});
