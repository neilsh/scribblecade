import { describe, expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import { STEPS_PER_SECOND } from "../platformer/tuning";
import { TRANSFORM_STRIDE } from "../scene/scene";
import { compilePinball } from "./compile";
import {
  createPinballSimulation,
  type FlipperInput,
  type PinballEvent,
  type PinballSimulation,
} from "./simulation";

/** A 32 by 16 page (half a world unit per cell), empty but for `rows`. */
function page(rows: Record<number, string>): string[] {
  return Array.from({ length: 16 }, (_, y) => rows[y] ?? ".".repeat(32));
}

async function table(rows: Record<number, string>): Promise<PinballSimulation> {
  return createPinballSimulation(compilePinball(levelMapFromRows(page(rows))));
}

/** Steps `seconds` with `input` held; returns every event. */
function run(sim: PinballSimulation, seconds: number, input?: FlipperInput): PinballEvent[] {
  const events: PinballEvent[] = [];
  for (let i = 0; i < seconds * STEPS_PER_SECOND; i++) {
    sim.step(input);
    events.push(...sim.events);
  }
  return events;
}

function ballAt(sim: PinballSimulation): { x: number; y: number } {
  const out = new Float32Array(sim.thingCount * TRANSFORM_STRIDE);
  sim.writeTransforms(out);
  return { x: out[1] ?? Number.NaN, y: out[2] ?? Number.NaN };
}

describe("compilePinball", () => {
  it("turns each flipper on its end nearer the page's side", () => {
    const level = compilePinball(
      levelMapFromRows(
        page({
          12: "...pppp..................pppp...",
          13: ".......ppp............ppp.......",
        }),
      ),
    );
    const [left, right] = level.flippers;
    expect(left?.side).toBe("left");
    expect(left?.pivot).toEqual({ x: 1.5, y: 6.25 });
    expect(right?.side).toBe("right");
    expect(right?.pivot).toEqual({ x: 14.5, y: 6.25 });
  });
});

describe("pinball", () => {
  it("brings a ball that falls off the bottom back to its start", async () => {
    const sim = await table({
      2: "...gg...........................",
      3: "...gg...........................",
    });
    const start = ballAt(sim);
    let lost = false;
    for (let i = 0; i < 3 * STEPS_PER_SECOND && !lost; i++) {
      sim.step();
      lost = sim.events.some((event) => event.type === "lost");
    }
    expect(lost).toBe(true);
    expect(ballAt(sim)).toEqual(start);
    sim.free();
  });

  it("kicks a ball off a bumper", async () => {
    const sim = await table({
      2: "...gg...........................",
      3: "...gg...........................",
      10: "..rrrr..........................",
    });
    let highest = Infinity;
    let bumped = false;
    for (let i = 0; i < 2 * STEPS_PER_SECOND; i++) {
      sim.step();
      if (sim.events.some((event) => event.type === "bumped")) bumped = true;
      if (bumped) highest = Math.min(highest, ballAt(sim).y);
    }
    expect(bumped).toBe(true);
    // Kicked back up well above the bumper, higher than a plain bounce.
    expect(highest).toBeLessThan(3.5);
    sim.free();
  });

  it("keeps a ball kicked sideways on the page", async () => {
    const sim = await table({
      6: "..gg............................",
      7: "..gg............................",
      8: "....rr..........................",
      9: "....rr..........................",
    });
    const events = run(sim, 0.6);
    expect(events.some((event) => event.type === "bumped")).toBe(true);
    expect(ballAt(sim).x).toBeGreaterThan(0);
    sim.free();
  });

  it("wins when every target is hit", async () => {
    const sim = await table({
      2: "...gg...........................",
      3: "...gg...........................",
      8: "...bb...........................",
    });
    expect(sim.targetsLeft).toBe(1);
    const events = run(sim, 2);
    expect(events).toContainEqual(expect.objectContaining({ type: "hit", left: 0 }));
    expect(events).toContainEqual({ type: "won" });
    expect(sim.inPlay(1)).toBe(false);
    sim.restart();
    expect(sim.targetsLeft).toBe(1);
    expect(sim.inPlay(1)).toBe(true);
    sim.free();
  });

  it("sends a ball up when its flipper is held", async () => {
    const rows = {
      9: "......gg........................",
      10: "......gg........................",
      11: "kpppppppppp.....................",
      12: "k...............................",
    };
    const resting = await table(rows);
    run(resting, 1);
    const restY = ballAt(resting).y;
    resting.free();

    const sim = await table(rows);
    run(sim, 1);
    let highest = Infinity;
    for (let i = 0; i < STEPS_PER_SECOND; i++) {
      sim.step({ left: true, right: false });
      highest = Math.min(highest, ballAt(sim).y);
    }
    expect(sim.flipperAngle(0)).toBeLessThan(0);
    expect(highest).toBeLessThan(restY - 1);
    sim.free();
  });

  it("leaves the right flipper down when only the left is held", async () => {
    const sim = await table({ 12: "...pppp..................pppp..." });
    run(sim, 0.5, { left: true, right: false });
    expect(sim.flipperAngle(0)).toBeLessThan(0);
    expect(sim.flipperAngle(1)).toBe(0);
    sim.free();
  });

  it("stops a fast ball at a thin floor", async () => {
    // 128 cells across: an eighth of a world unit per cell, a floor one cell thick.
    const rows = Array.from({ length: 64 }, (_, y) =>
      y < 2 ? "gg" + ".".repeat(126) : y === 62 ? "k".repeat(128) : ".".repeat(128),
    );
    const sim = await createPinballSimulation(compilePinball(levelMapFromRows(rows)));
    const events = run(sim, 3);
    expect(events.some((event) => event.type === "lost")).toBe(false);
    expect(ballAt(sim).y).toBeLessThan(62 / 8);
    sim.free();
  });

  it("plays the same every time", async () => {
    const rows = {
      2: "...gg.................gg........",
      3: "...gg.................gg........",
      8: "..rrr.............b.............",
      12: "...pppp..................pppp...",
    };
    const trace = async (): Promise<number[]> => {
      const sim = await table(rows);
      for (let i = 0; i < 2 * STEPS_PER_SECOND; i++)
        sim.step({ left: i % 20 < 5, right: i % 30 < 8 });
      const out = new Float32Array(sim.thingCount * TRANSFORM_STRIDE);
      sim.writeTransforms(out);
      sim.free();
      return [...out];
    };
    expect(await trace()).toEqual(await trace());
  });
});
