import { afterEach, describe, expect, it } from "vitest";
import { compilePlatformer } from "../platformer/compile";
import { noActions } from "../platformer/actions";
import type { PlatformerSimulation } from "../platformer/simulation";
import { createPlatformerSimulation } from "../platformer/simulation";
import { HAND_MADE_LEVEL } from "./hand-made";

describe("the hand-made level", () => {
  let sim: PlatformerSimulation | undefined;
  afterEach(() => sim?.free());

  it("has one hero piece that lands on the floor", async () => {
    const level = compilePlatformer(HAND_MADE_LEVEL);
    expect(level.heroStarts).toHaveLength(1);
    sim = await createPlatformerSimulation(level);
    for (let i = 0; i < 60; i++) sim.step(noActions());
    // 48 cells wide, so a cell is 1/3 unit; the floor's top is row 25.
    const hero = level.heroStarts[0];
    expect(sim.heroPosition(0).y + (hero?.height ?? 0) / 2).toBeCloseTo(25 / 3, 1);
  });
});
