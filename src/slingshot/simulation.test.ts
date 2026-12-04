import { describe, expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import { STEPS_PER_SECOND } from "../platformer/tuning";
import { TRANSFORM_STRIDE } from "../scene/scene";
import { compileSlingshot } from "./compile";
import {
  createSlingshotSimulation,
  MAX_PULL,
  type SlingshotEvent,
  type SlingshotSimulation,
  throwVelocity,
} from "./simulation";

/** A 32 by 16 page (half a world unit per cell) with a floor two rows up from the bottom. */
function page(rows: Record<number, string>): string[] {
  return Array.from(
    { length: 16 },
    (_, y) => rows[y] ?? (y === 14 ? "k".repeat(32) : ".".repeat(32)),
  );
}

const FLAT = page({
  11: "............bb..................",
  12: "..gg........bb..................",
  13: "..gg........bb..................",
});

/** Steps `seconds`, throwing `pull` on the first step; returns every event. */
function run(sim: SlingshotSimulation, seconds: number, pull?: { x: number; y: number }) {
  const events: SlingshotEvent[] = [];
  for (let i = 0; i < seconds * STEPS_PER_SECOND; i++) {
    sim.step(i === 0 ? pull : undefined);
    events.push(...sim.events);
  }
  return events;
}

async function places(): Promise<number[]> {
  const sim = await createSlingshotSimulation(
    compileSlingshot(
      levelMapFromRows(
        page({
          10: "..............pp................",
          11: "..............pp................",
          12: "..gg..........pp...bb...........",
          13: "..gg..........pp...bb...........",
        }),
      ),
    ),
  );
  run(sim, 2, { x: -MAX_PULL * 0.8, y: MAX_PULL * 0.2 });
  const out = new Float32Array(sim.thingCount * TRANSFORM_STRIDE);
  sim.writeTransforms(out);
  sim.free();
  return [...out];
}

const STRAIGHT = { x: -MAX_PULL, y: 0 };

describe("the slingshot", () => {
  it("throws the other way from the pull, capped at a full pull", () => {
    const full = throwVelocity({ x: -MAX_PULL, y: 0 });
    expect(full.x).toBeGreaterThan(0);
    expect(full.y).toBeCloseTo(0);
    expect(throwVelocity({ x: -2 * MAX_PULL, y: 0 }).x).toBeCloseTo(full.x);
    expect(throwVelocity({ x: -MAX_PULL / 2, y: 0 }).x).toBeCloseTo(full.x / 2);
    expect(throwVelocity({ x: 0, y: MAX_PULL }).y).toBeLessThan(0);
  });

  it("waits with the lowest shot at the launcher", async () => {
    const level = compileSlingshot(
      levelMapFromRows(
        page({ 4: "...gg...........................", 12: "..gg............................" }),
      ),
    );
    expect(level.shots[0]?.bounds.y).toBeGreaterThan(level.shots[1]?.bounds.y ?? Infinity);
    const sim = await createSlingshotSimulation(level);
    expect(sim.ready).toBe(true);
    expect(sim.shotsLeft).toBe(2);
    expect(sim.launcher.y).toBeCloseTo(6.25);
    sim.free();
  });

  it("wins when a thrown shot hits the only target", async () => {
    const sim = await createSlingshotSimulation(compileSlingshot(levelMapFromRows(FLAT)));
    const events = run(sim, 2, STRAIGHT);
    expect(events.map((event) => event.type)).toEqual(["thrown", "hit", "won"]);
    expect(sim.won).toBe(true);
    expect(sim.ready).toBe(false);
    sim.free();
  });

  it("is the same every time for the same throws", async () => {
    expect(await places()).toEqual(await places());
  });

  it("knocks a block into a target behind it", async () => {
    const sim = await createSlingshotSimulation(
      compileSlingshot(
        levelMapFromRows(
          page({
            9: "..........p.....................",
            10: "..........p.....................",
            11: "..........p.....................",
            12: "..gg......p.bb..................",
            13: "..gg......p.bb..................",
          }),
        ),
      ),
    );
    const events = run(sim, 4, STRAIGHT);
    expect(events.some((event) => event.type === "hit")).toBe(true);
    expect(sim.won).toBe(true);
    sim.free();
  });

  it("burns a shot that touches fire, then runs out of shots", async () => {
    const sim = await createSlingshotSimulation(
      compileSlingshot(
        levelMapFromRows(
          page({
            11: "......r.....bb..................",
            12: "..gg..r.....bb..................",
            13: "..gg..r.....bb..................",
          }),
        ),
      ),
    );
    const events = run(sim, 3, STRAIGHT);
    expect(events.map((event) => event.type)).toEqual(["thrown", "burned", "outOfShots"]);
    expect(sim.lost).toBe(true);
    expect(sim.inPlay(0)).toBe(false);
    sim.restart();
    expect(sim.ready).toBe(true);
    expect(sim.inPlay(0)).toBe(true);
    expect(sim.targetsLeft).toBe(1);
    sim.free();
  });

  it("brings up the next shot once a thrown one stops", async () => {
    const sim = await createSlingshotSimulation(
      compileSlingshot(
        levelMapFromRows(
          page({
            4: "..gg............................",
            5: "..gg............................",
            12: "..gg.........................bb.",
            13: "..gg.........................bb.",
          }),
        ),
      ),
    );
    // A soft throw that lands short of the target.
    const events = run(sim, 4, { x: -MAX_PULL * 0.2, y: MAX_PULL * 0.1 });
    expect(events.map((event) => event.type)).toEqual(["thrown", "ready"]);
    expect(sim.ready).toBe(true);
    expect(sim.shotsLeft).toBe(1);
    sim.free();
  });

  it("drops a shot that flies off the page, and ends its turn", async () => {
    const sim = await createSlingshotSimulation(
      compileSlingshot(
        levelMapFromRows(
          page({ 12: "..gg............................", 13: "..gg............................" }),
        ),
      ),
    );
    // Thrown up and back over the left edge.
    const events = run(sim, 3, { x: MAX_PULL * 0.5, y: MAX_PULL * 0.8 });
    expect(sim.inPlay(0)).toBe(false);
    expect(events.map((event) => event.type)).toEqual(["thrown"]);
    expect(sim.shotsLeft).toBe(0);
    sim.free();
  });

  it("is over at once with nothing to throw, and never lost with nothing to hit", async () => {
    const noShots = await createSlingshotSimulation(
      compileSlingshot(levelMapFromRows(page({ 12: "............bb.................." }))),
    );
    expect(run(noShots, 0.1).map((event) => event.type)).toEqual(["outOfShots"]);
    expect(noShots.lost).toBe(true);
    noShots.free();
    const noTargets = await createSlingshotSimulation(
      compileSlingshot(levelMapFromRows(page({ 12: "..gg............................" }))),
    );
    expect(run(noTargets, 4, STRAIGHT).map((event) => event.type)).toEqual(["thrown"]);
    expect(noTargets.lost).toBe(false);
    noTargets.free();
  });
});
