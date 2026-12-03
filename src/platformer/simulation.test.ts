import { afterEach, describe, expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import type { Actions } from "./actions";
import { noActions } from "./actions";
import { compilePlatformer } from "./compile";
import type { PlatformerLevel } from "./compile";
import type { HeroPosition, PlatformerEvent, PlatformerSimulation } from "./simulation";
import { createPlatformerSimulation } from "./simulation";

// Every level here is 32 cells wide, so one cell is 0.5 world units and the
// page is 16 units wide. A 2x3-cell hero is clamped to 0.96 x 1.44 units.
const HERO_HALF_WIDTH = 0.48;
const HERO_HALF_HEIGHT = 0.72;

const RIGHT: Actions = { left: false, right: true, jump: false };
const LEFT: Actions = { left: true, right: false, jump: false };
const JUMP: Actions = { left: false, right: false, jump: true };
const RIGHT_JUMP: Actions = { left: false, right: true, jump: true };
const IDLE = noActions();

/** A run of scripted input: hold `actions` for `ticks` steps. */
type Script = readonly (readonly [ticks: number, actions: Actions])[];

const simulations: PlatformerSimulation[] = [];
afterEach(() => {
  for (const sim of simulations.splice(0)) sim.free();
});

async function simulate(level: PlatformerLevel): Promise<PlatformerSimulation> {
  const sim = await createPlatformerSimulation(level);
  simulations.push(sim);
  return sim;
}

async function play(
  rows: readonly string[],
  script: Script,
): Promise<{ sim: PlatformerSimulation; path: HeroPosition[]; events: PlatformerEvent[] }> {
  const sim = await simulate(compilePlatformer(levelMapFromRows(rows)));
  const path: HeroPosition[] = [];
  const events: PlatformerEvent[] = [];
  for (const [ticks, actions] of script) {
    for (let i = 0; i < ticks; i++) {
      sim.step(actions);
      path.push(sim.heroPosition(0));
      events.push(...sim.events);
    }
  }
  return { sim, path, events };
}

const pad = (row: string): string => row.padEnd(32, ".");

/** A high platform on the left and a lower ledge to its right, over a pit. */
const STEP_DOWN = [
  "",
  "",
  "",
  "",
  "",
  "..gg",
  "..gg",
  "..gg",
  "kkkkkkkkkk",
  "kkkkkkkkkk",
  "",
  "",
  "............kkkkkkkkkkkkkkkk",
  "............kkkkkkkkkkkkkkkk",
  "",
  "",
].map(pad);

/** A floor with a raised ledge to jump onto. */
const STEP_UP = [
  "",
  "",
  "",
  "",
  "",
  "",
  "",
  "",
  "",
  "",
  "",
  "..gg......kkkkkkkkkk",
  "..gg......kkkkkkkkkk",
  "..gg......kkkkkkkkkk",
  "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk",
  "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk",
].map(pad);

describe("platformer simulation", () => {
  it("rests a hero on the floor under it", async () => {
    const { sim } = await play(STEP_UP, [[60, IDLE]]);
    // Floor top is row 14, y = 7.
    expect(sim.heroPosition(0).y + HERO_HALF_HEIGHT).toBeCloseTo(7, 1);
    expect(sim.heroPosition(0).x).toBeCloseTo(1.5, 5);
  });

  it("walks right off a platform and lands on the ledge below", async () => {
    const { sim, events } = await play(STEP_DOWN, [
      [60, RIGHT],
      [30, IDLE],
    ]);
    const { x, y } = sim.heroPosition(0);
    // Ledge spans x 6..14 with its top at row 12, y = 6.
    expect(y + HERO_HALF_HEIGHT).toBeCloseTo(6, 1);
    expect(x).toBeGreaterThan(6);
    expect(x).toBeLessThan(14);
    expect(events).toEqual([]);
  });

  it("jumps onto a raised ledge", async () => {
    const { sim, path } = await play(STEP_UP, [
      [20, IDLE],
      [10, RIGHT],
      [60, RIGHT_JUMP],
      [30, IDLE],
    ]);
    const { x, y } = sim.heroPosition(0);
    // Ledge spans x 5..10 with its top at row 11, y = 5.5.
    expect(y + HERO_HALF_HEIGHT).toBeCloseTo(5.5, 1);
    expect(x).toBeGreaterThan(5);
    expect(x).toBeLessThan(10);
    // The jump peaks about 2.56 units (16% of the page width) above the floor.
    const peak = Math.min(...path.map((p) => p.y)) + HERO_HALF_HEIGHT;
    expect(7 - peak).toBeGreaterThan(2.3);
    expect(7 - peak).toBeLessThan(2.7);
  });

  it("walks over the small steps of a wobbly line", async () => {
    // 128 cells wide, so a cell is 0.125 units: a floor that rises and falls
    // by one cell every 6 cells, like a hand-drawn line, then a 2-cell step.
    const rows = Array.from({ length: 32 }, (_row, y) =>
      Array.from({ length: 128 }, (_cell, x) => {
        if (x >= 8 && x < 16 && y >= 14 && y < 25) return "g";
        const top = 26 - (Math.floor(x / 6) % 2) - (x >= 90 ? 2 : 0);
        return y >= top ? "k" : ".";
      }).join(""),
    );
    const { sim } = await play(rows, [[150, RIGHT]]);
    // Reaches past the 2-cell step at x = 11.25, standing on the wobbly
    // floor above it, whose top is at row 23 or 24.
    expect(sim.heroPosition(0).x).toBeGreaterThan(12);
    const feet = sim.heroPosition(0).y + HERO_HALF_HEIGHT;
    expect(feet).toBeGreaterThan(23 * 0.125 - 0.05);
    expect(feet).toBeLessThan(24 * 0.125 + 0.05);
  });

  it("only jumps again after jump is let go", async () => {
    const { path } = await play(STEP_UP, [
      [20, IDLE],
      [120, JUMP],
    ]);
    const lastSecond = path.slice(-60);
    expect(lastSecond.every((p) => p.y === lastSecond[0]?.y)).toBe(true);
  });

  it("stops at the left and right page edges", async () => {
    const left = await play(STEP_UP, [[120, LEFT]]);
    expect(left.sim.heroPosition(0).x - HERO_HALF_WIDTH).toBeCloseTo(0, 1);
    expect(left.sim.heroPosition(0).x - HERO_HALF_WIDTH).toBeGreaterThanOrEqual(0);

    const floor = ["", "", "", "...........................gg", "...........................gg"]
      .map(pad)
      .concat(["..........................ggg", "k".repeat(32)].map(pad));
    const right = await play(floor, [[120, RIGHT]]);
    expect(right.sim.heroPosition(0).x + HERO_HALF_WIDTH).toBeCloseTo(16, 1);
    expect(right.sim.heroPosition(0).x + HERO_HALF_WIDTH).toBeLessThanOrEqual(16);
  });

  it("stops at the top page edge", async () => {
    const low = ["..gg", "..gg", "..gg", "k".repeat(32)].map(pad);
    const { path } = await play(low, [
      [10, IDLE],
      [40, JUMP],
    ]);
    const highestTop = Math.min(...path.map((p) => p.y)) - HERO_HALF_HEIGHT;
    expect(highestTop).toBeGreaterThanOrEqual(0);
    expect(highestTop).toBeLessThan(0.05);
  });

  it("respawns a hero that falls off the bottom at its start", async () => {
    const pit = ["", "..gg", "..gg", "..gg", "", "", "", ""].map(pad);
    const sim = await simulate(compilePlatformer(levelMapFromRows(pit)));
    const start = sim.heroPosition(0);
    let respawnedAt = -1;
    for (let i = 0; i < 120 && respawnedAt < 0; i++) {
      sim.step(IDLE);
      if (sim.events.some((e) => e.piece === 0)) respawnedAt = sim.tick;
    }
    expect(respawnedAt).toBeGreaterThan(0);
    expect(sim.heroPosition(0)).toEqual(start);

    // It falls again from the start, like the first time.
    sim.step(IDLE);
    expect(sim.heroPosition(0).y).toBeGreaterThan(start.y);
    expect(sim.heroPosition(0).y - start.y).toBeLessThan(0.1);
  });

  it("gives the same result for the same inputs", async () => {
    const script: Script = [
      [15, RIGHT],
      [25, RIGHT_JUMP],
      [10, LEFT],
      [30, JUMP],
      [40, RIGHT],
    ];
    const first = await play(STEP_UP, script);
    const second = await play(STEP_UP, script);
    expect(second.path).toEqual(first.path);
  });

  it("plays the same on a finer grid of the same drawing", async () => {
    const script: Script = [
      [20, IDLE],
      [10, RIGHT],
      [60, RIGHT_JUMP],
      [30, IDLE],
    ];
    const coarse = await play(STEP_UP, script);
    const fine = await play(
      STEP_UP.flatMap((row) => {
        const wide = row.replaceAll(/./g, (c) => c + c);
        return [wide, wide];
      }),
      script,
    );
    fine.path.forEach((p, i) => {
      expect(p.x).toBeCloseTo(coarse.path[i]?.x ?? Number.NaN, 2);
      expect(p.y).toBeCloseTo(coarse.path[i]?.y ?? Number.NaN, 2);
    });
  });

  it("writes one transform per hero piece", async () => {
    const twoHeroes = ["g..............g", "kkkkkkkkkkkkkkkk"];
    const sim = await simulate(compilePlatformer(levelMapFromRows(twoHeroes)));
    sim.step(RIGHT);
    expect(sim.heroCount).toBe(2);
    const out = new Float32Array(8);
    sim.writeTransforms(out);
    expect(out[0]).toBe(0);
    expect(out[1]).toBeCloseTo(sim.heroPosition(0).x, 4);
    expect(out[2]).toBeCloseTo(sim.heroPosition(0).y, 4);
    expect(out[3]).toBe(0);
    expect(out[4]).toBe(1);
    expect(out[5]).toBeCloseTo(sim.heroPosition(1).x, 4);
  });
});
