import { describe, expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import { STEPS_PER_SECOND } from "../platformer/tuning";
import { TRANSFORM_STRIDE } from "../scene/scene";
import { checkHerd } from "./check";
import { herdScene } from "./scene";
import { createHerdSimulation, type HerdEvent, type HerdSimulation, WALKERS } from "./simulation";

const WIDTH = 64;
const HEIGHT = 32;

/** A 64 by 32 page, empty but for the given rows. */
function page(rows: Record<number, string>): string[] {
  return Array.from({ length: HEIGHT }, (_, y) => rows[y] ?? ".".repeat(WIDTH));
}

/** A row with `fill` from column `from` up to `to`, and `rest` elsewhere. */
function row(spans: readonly (readonly [number, number, string])[], rest = "."): string {
  const chars = Array.from({ length: WIDTH }, () => rest);
  for (const [from, to, fill] of spans) for (let x = from; x < to; x++) chars[x] = fill;
  return chars.join("");
}

function run(sim: HerdSimulation, seconds: number): HerdEvent[] {
  const events: HerdEvent[] = [];
  for (let i = 0; i < seconds * STEPS_PER_SECOND; i++) {
    sim.step();
    events.push(...sim.events);
  }
  return events;
}

/** Green at the left, blue home at the right, on a floor at row 20. */
const FLAT = {
  18: row([[4, 6, "g"]]),
  19: row([
    [4, 6, "g"],
    [56, 58, "b"],
  ]),
  20: row([[0, 64, "k"]]),
};

describe("createHerdSimulation", () => {
  it("walks the walkers home on a flat floor and wins", () => {
    const sim = createHerdSimulation(levelMapFromRows(page(FLAT)));
    const events = run(sim, 60);
    expect(sim.won).toBe(true);
    expect(sim.home).toBeGreaterThanOrEqual(15);
    expect(events.filter((event) => event.type === "won")).toHaveLength(1);
  });

  it("loses walkers to red and fails when too few are left", () => {
    const sim = createHerdSimulation(
      levelMapFromRows(
        page({
          ...FLAT,
          19: row([
            [4, 6, "g"],
            [30, 32, "r"],
            [56, 58, "b"],
          ]),
        }),
      ),
    );
    const events = run(sim, 60);
    expect(sim.failed).toBe(true);
    expect(sim.home).toBe(0);
    expect(events.some((event) => event.type === "lost" && event.reason === "red")).toBe(true);
  });

  it("lets walkers fall through a gap off the bottom, until the kid draws a bridge", () => {
    const gappy = levelMapFromRows(
      page({
        ...FLAT,
        20: row([
          [0, 28, "k"],
          [36, 64, "k"],
        ]),
      }),
    );
    const falling = createHerdSimulation(gappy);
    const events = run(falling, 60);
    expect(falling.failed).toBe(true);
    expect(events.some((event) => event.type === "lost" && event.reason === "bottom")).toBe(true);

    const bridged = createHerdSimulation(gappy);
    expect(bridged.drawLine(27, 20, 37, 20).length).toBeGreaterThan(0);
    run(bridged, 60);
    expect(bridged.won).toBe(true);
  });

  it("turns at a wall", () => {
    const sim = createHerdSimulation(
      levelMapFromRows(
        page({
          ...FLAT,
          14: row([[20, 22, "k"]]),
          15: row([[20, 22, "k"]]),
          16: row([[20, 22, "k"]]),
          17: row([[20, 22, "k"]]),
          18: row([
            [4, 6, "g"],
            [20, 22, "k"],
          ]),
          19: row([
            [4, 6, "g"],
            [20, 22, "k"],
            [56, 58, "b"],
          ]),
        }),
      ),
    );
    run(sim, 30);
    const out = new Float32Array(WALKERS * TRANSFORM_STRIDE);
    sim.writeTransforms(out);
    const outX = Array.from({ length: WALKERS }, (_, i) => i)
      .filter((i) => sim.isOut(i))
      .map((i) => out[i * TRANSFORM_STRIDE + 1] ?? Number.NaN);
    expect(outX.length).toBeGreaterThan(0);
    for (const x of outX) expect(x).toBeLessThan((20 * 16) / 64);
    expect(sim.home).toBe(0);
  });

  it("loses a walker to a long fall, but purple catches it", () => {
    const ledge = {
      4: row([[4, 6, "g"]]),
      5: row([[4, 6, "g"]]),
      6: row([[0, 12, "k"]]),
      30: row([[0, 64, "k"]]),
    };
    const hard = createHerdSimulation(levelMapFromRows(page(ledge)));
    const events = run(hard, 10);
    expect(events.some((event) => event.type === "lost" && event.reason === "fall")).toBe(true);

    const soft = createHerdSimulation(
      levelMapFromRows(page({ ...ledge, 30: row([[12, 20, "p"]], "k") })),
    );
    const softEvents = run(soft, 10);
    expect(softEvents.some((event) => event.type === "bounced")).toBe(true);
    expect(softEvents.some((event) => event.type === "lost" && event.reason === "fall")).toBe(
      false,
    );
  });

  it("never draws ink over a door", () => {
    const sim = createHerdSimulation(levelMapFromRows(page(FLAT)));
    const [door] = sim.spawns;
    if (!door) throw new Error("no door");
    const drawn = sim.drawLine(door.x - 3, door.y - 1, door.x + 3, door.y - 1);
    expect(drawn.map((index) => index % WIDTH)).not.toContain(Math.floor(door.x));
  });

  it("stops a bounce under a thin line", () => {
    const sim = createHerdSimulation(
      levelMapFromRows(
        page({
          10: row([[0, 64, "k"]]),
          18: row([[4, 6, "g"]]),
          19: row([[4, 6, "g"]]),
          20: row([[0, 64, "p"]]),
        }),
      ),
    );
    const out = new Float32Array(WALKERS * TRANSFORM_STRIDE);
    for (let i = 0; i < 5 * STEPS_PER_SECOND; i++) {
      sim.step();
      sim.writeTransforms(out);
      const feetRow = (out[2] ?? 0) / (16 / 64);
      expect(feetRow).toBeGreaterThan(11);
    }
  });

  it("runs out of ink", () => {
    const sim = createHerdSimulation(levelMapFromRows(page(FLAT)));
    const drawn = [0, 4, 8, 12, 16, 24, 28].flatMap((y) => sim.drawLine(0, y, 63, y));
    expect(drawn.length).toBe(sim.inkTotal);
    expect(sim.inkLeft).toBe(0);
    expect(sim.drawLine(0, 2, 63, 2)).toEqual([]);
    sim.restart();
    expect(sim.inkLeft).toBe(sim.inkTotal);
  });

  it("plays the same twice", () => {
    const map = levelMapFromRows(page(FLAT));
    const a = createHerdSimulation(map);
    const b = createHerdSimulation(map);
    run(a, 20);
    run(b, 20);
    const outA = new Float32Array(WALKERS * TRANSFORM_STRIDE);
    const outB = new Float32Array(WALKERS * TRANSFORM_STRIDE);
    a.writeTransforms(outA);
    b.writeTransforms(outB);
    expect(outA).toEqual(outB);
  });
});

describe("checkHerd and herdScene", () => {
  it("asks for green and blue", () => {
    const kinds = checkHerd(levelMapFromRows(page({ 20: row([[0, 64, "k"]]) }))).map(
      (problem) => problem.kind,
    );
    expect(kinds).toEqual(["no-hero", "no-goal"]);
  });

  it("draws one sprite per walker", () => {
    const map = levelMapFromRows(page(FLAT));
    const scene = herdScene(map, createHerdSimulation(map).spawns);
    expect(scene.sprites).toHaveLength(WALKERS);
    expect(scene.rects.length).toBeGreaterThan(0);
  });
});
