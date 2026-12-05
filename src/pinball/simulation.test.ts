import { describe, expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import { STEPS_PER_SECOND } from "../platformer/tuning";
import { TRANSFORM_STRIDE } from "../scene/scene";
import { compilePinball } from "./compile";
import {
  createPinballSimulation,
  launchVelocity,
  MAX_PULL,
  type PinballEvent,
  type PinballInput,
  type PinballSimulation,
} from "./simulation";

/** A 32 by 16 page (half a world unit per cell), empty but for `rows`. */
function page(rows: Record<number, string>): string[] {
  return Array.from({ length: 16 }, (_, y) => rows[y] ?? ".".repeat(32));
}

async function table(rows: Record<number, string>): Promise<PinballSimulation> {
  return createPinballSimulation(compilePinball(levelMapFromRows(page(rows))));
}

/** A pull that launches straight up, at `share` of a full pull. */
const UP = (share = 1): PinballInput => ({ pull: { x: 0, y: MAX_PULL * share } });

/** Steps `seconds`, with `first` on the first step and `input` after; returns every event. */
function run(
  sim: PinballSimulation,
  seconds: number,
  first?: PinballInput,
  input?: PinballInput,
): PinballEvent[] {
  const events: PinballEvent[] = [];
  for (let i = 0; i < seconds * STEPS_PER_SECOND; i++) {
    sim.step(i === 0 ? (first ?? input) : input);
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

describe("launchVelocity", () => {
  it("goes the other way from the pull, capped at a full pull", () => {
    const full = launchVelocity({ x: 0, y: MAX_PULL });
    expect(full.x).toBeCloseTo(0);
    expect(full.y).toBeLessThan(0);
    expect(launchVelocity({ x: 0, y: MAX_PULL * 3 })).toEqual(full);
    expect(launchVelocity({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });
});

describe("pinball", () => {
  it("keeps a ball at its start until it is launched", async () => {
    const sim = await table({
      2: "...gg...........................",
      3: "...gg...........................",
    });
    const start = ballAt(sim);
    run(sim, 1);
    expect(sim.ready).toBe(true);
    expect(ballAt(sim)).toEqual(start);
    expect(sim.launcher).toEqual(start);
    const events = run(sim, 0.2, UP(0.5));
    expect(events).toContainEqual({ type: "launched" });
    expect(sim.ready).toBe(false);
    expect(ballAt(sim).y).toBeLessThan(start.y);
    sim.free();
  });

  it("ignores a pull with no length", async () => {
    const sim = await table({
      2: "...gg...........................",
      3: "...gg...........................",
    });
    const events = run(sim, 0.2, { pull: { x: 0, y: 0 } });
    expect(events).not.toContainEqual({ type: "launched" });
    expect(sim.ready).toBe(true);
    sim.free();
  });

  it("sends a ball that falls off the bottom back to wait at its start", async () => {
    const sim = await table({
      2: "...gg...........................",
      3: "...gg...........................",
    });
    const start = ballAt(sim);
    sim.step(UP(0.2));
    let lost = false;
    for (let i = 0; i < 3 * STEPS_PER_SECOND && !lost; i++) {
      sim.step();
      lost = sim.events.some((event) => event.type === "lost");
    }
    expect(lost).toBe(true);
    expect(ballAt(sim)).toEqual(start);
    expect(sim.ready).toBe(true);
    sim.free();
  });

  it("loses a ball that touches red", async () => {
    const sim = await table({
      2: "...gg...........................",
      3: "...gg...........................",
      8: "..rrrr..........................",
    });
    sim.step(UP(0.2));
    let lostAt: number | undefined;
    for (let i = 0; i < 2 * STEPS_PER_SECOND && lostAt === undefined; i++) {
      sim.step();
      for (const event of sim.events) if (event.type === "lost") lostAt = event.y;
    }
    // Lost on the red, well above the bottom of the page.
    expect(lostAt).toBeLessThan(5);
    expect(sim.ready).toBe(true);
    sim.free();
  });

  it("loses a fast ball at a thin red line", async () => {
    // 128 cells across: an eighth of a world unit per cell, red one cell thick.
    const rows = Array.from({ length: 64 }, (_, y) =>
      y < 2 ? "gg" + ".".repeat(126) : y === 62 ? "r".repeat(128) : ".".repeat(128),
    );
    const sim = await createPinballSimulation(compilePinball(levelMapFromRows(rows)));
    let lostAt: number | undefined;
    sim.step({ pull: { x: 0, y: -MAX_PULL } });
    for (let i = 0; i < 3 * STEPS_PER_SECOND && lostAt === undefined; i++) {
      sim.step();
      for (const event of sim.events) if (event.type === "lost") lostAt = event.y;
    }
    // Lost on the red, not off the bottom of the page.
    expect(lostAt).toBeLessThan(62 / 8);
    sim.free();
  });

  it("waits for every ball to be down before the next launch", async () => {
    const sim = await table({
      2: "...gg.......................gg..",
      3: "...gg.......................gg..",
      8: "..rrrr..........................",
      12: "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk",
    });
    sim.step(UP(0.2));
    let lost = false;
    for (let i = 0; i < 2 * STEPS_PER_SECOND && !lost; i++) {
      sim.step();
      lost = sim.events.some((event) => event.type === "lost");
    }
    expect(lost).toBe(true);
    // The other ball still rolls on the floor, so no launch yet.
    expect(sim.ready).toBe(false);
    const events = run(sim, 0.2, UP());
    expect(events).not.toContainEqual({ type: "launched" });
    sim.free();
  });

  it("kicks a ball off a blue bumper and lights it", async () => {
    const sim = await table({
      2: "...gg...........................",
      3: "...gg...........................",
      10: "..bbbb..........................",
      11: "..bbbb..........................",
      // A second bumper, so lighting the first doesn't win and stop play.
      14: "............................bb..",
    });
    sim.step(UP(0.2));
    let highest = Infinity;
    let bumped = false;
    for (let i = 0; i < 2 * STEPS_PER_SECOND; i++) {
      sim.step();
      if (sim.events.some((event) => event.type === "bumped")) bumped = true;
      if (bumped) highest = Math.min(highest, ballAt(sim).y);
    }
    expect(bumped).toBe(true);
    expect(sim.isLit(0)).toBe(true);
    // Kicked back up well above the bumper, higher than a plain bounce.
    expect(highest).toBeLessThan(3.5);
    sim.free();
  });

  it("wins when every bumper is lit, and restarts unlit", async () => {
    const sim = await table({
      2: "...gg...........................",
      3: "...gg...........................",
      10: "..bbbb..........................",
    });
    expect(sim.unlit).toBe(1);
    const events = run(sim, 2, UP(0.2));
    expect(events).toContainEqual(expect.objectContaining({ type: "bumped", lit: { left: 0 } }));
    expect(events).toContainEqual({ type: "won" });
    expect(sim.ready).toBe(false);
    sim.restart();
    expect(sim.unlit).toBe(1);
    expect(sim.isLit(0)).toBe(false);
    expect(sim.ready).toBe(true);
    sim.free();
  });

  it("keeps a ball kicked sideways on the page", async () => {
    const sim = await table({
      6: "..gg............................",
      7: "..gg............................",
      8: "....bb..........................",
      9: "....bb..........................",
    });
    const events = run(sim, 0.6, UP(0.1));
    expect(events.some((event) => event.type === "bumped")).toBe(true);
    expect(ballAt(sim).x).toBeGreaterThan(0);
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
    run(resting, 1, UP(0.15));
    const restY = ballAt(resting).y;
    resting.free();

    const sim = await table(rows);
    run(sim, 1, UP(0.15));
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
    run(sim, 0.5, undefined, { left: true, right: false });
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
    const events = run(sim, 3, { pull: { x: 0, y: -MAX_PULL } });
    expect(events.some((event) => event.type === "lost")).toBe(false);
    expect(ballAt(sim).y).toBeLessThan(62 / 8);
    sim.free();
  });

  it("plays the same every time", async () => {
    const rows = {
      2: "...gg.................gg........",
      3: "...gg.................gg........",
      8: "..bbb.............r.............",
      12: "...pppp..................pppp...",
    };
    const trace = async (): Promise<number[]> => {
      const sim = await table(rows);
      for (let i = 0; i < 2 * STEPS_PER_SECOND; i++) {
        sim.step({
          left: i % 20 < 5,
          right: i % 30 < 8,
          ...(i % 40 === 0 ? { pull: { x: 1, y: 2 } } : {}),
        });
      }
      const out = new Float32Array(sim.thingCount * TRANSFORM_STRIDE);
      sim.writeTransforms(out);
      sim.free();
      return [...out];
    };
    expect(await trace()).toEqual(await trace());
  });
});
