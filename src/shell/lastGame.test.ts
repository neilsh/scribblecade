import { describe, expect, it } from "vitest";
import { gameNamed } from "./lastGame";

describe("gameNamed", () => {
  it("finds a game the editor offers by its name", () => {
    expect(gameNamed("Roll")?.name).toBe("Roll");
    expect(gameNamed("Throw")?.mode).toBe("slingshot");
  });

  it("ignores a name it does not offer", () => {
    expect(gameNamed("Tetris")).toBeUndefined();
    expect(gameNamed(null)).toBeUndefined();
    expect(gameNamed(undefined)).toBeUndefined();
  });
});
