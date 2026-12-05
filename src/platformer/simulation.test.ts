import { afterEach, describe, expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import type { Actions } from "./actions";
import { noActions } from "./actions";
import { compilePlatformer } from "./compile";
import type { PlatformerLevel } from "./compile";
import type { Feel } from "./feel";
import type { Position, PlatformerEvent, PlatformerSimulation } from "./simulation";
import { createPlatformerSimulation } from "./simulation";

// Every level here is 32 cells wide, so one cell is 0.5 world units and the
// page is 16 units wide. A 2x3-cell hero is clamped to 0.96 x 1.44 units.
const HERO_HALF_WIDTH = 0.48;
const HERO_HALF_HEIGHT = 0.72;

const RIGHT: Actions = { left: false, right: true, jump: false, down: false, tiltX: 0, tiltY: 0 };
const LEFT: Actions = { left: true, right: false, jump: false, down: false, tiltX: 0, tiltY: 0 };
const JUMP: Actions = { left: false, right: false, jump: true, down: false, tiltX: 0, tiltY: 0 };
const RIGHT_JUMP: Actions = {
  left: false,
  right: true,
  jump: true,
  down: false,
  tiltX: 0,
  tiltY: 0,
};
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
): Promise<{ sim: PlatformerSimulation; path: Position[]; events: PlatformerEvent[] }> {
  const sim = await simulate(compilePlatformer(levelMapFromRows(rows)));
  const path: Position[] = [];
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

/** A floor across the page, with the hero at its left end. */
const FLAT = [...Array.from({ length: 11 }, () => ""), ".g", ".g", ".g", "k".repeat(32), ""].map(
  pad,
);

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

/** Jump while pushing toward `push`, keep pushing, and see where each hero ends. */
async function jumpIntoWalls(rows: readonly string[], push: Actions): Promise<number[]> {
  const { sim } = await play(rows, [
    [10, IDLE],
    [5, { ...push, jump: true }],
    [85, push],
  ]);
  return [0, 1].map((piece) => sim.heroPosition(piece).y + HERO_HALF_HEIGHT);
}

// Tall walls with a hero beside each, then heroes at both page edges.
const WALLED_ROOM = Array.from({ length: 16 }, (_row, y) => {
  if (y >= 14) return "k".repeat(32);
  const hero = y >= 11 ? "gg" : "..";
  return pad(`kk${hero}${".".repeat(8)}${hero}kk`);
});
const OPEN_ROOM = ["", "", "", "", "gg", "gg", "gg", "k".repeat(32)].map((row) =>
  row.startsWith("gg") ? `gg${".".repeat(28)}gg` : pad(row),
);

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
    // One landing, at its feet on the ledge.
    expect(events.map((e) => e.type)).toEqual(["landed"]);
    const landed = events[0];
    expect(landed?.type === "landed" && landed.y).toBeCloseTo(6, 1);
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
    const { sim, events } = await play(rows, [[150, RIGHT]]);
    // The hero starts on the floor, and walking over bumps is not landing.
    expect(events.filter((e) => e.type === "landed").length).toBe(0);
    // Reaches past the 2-cell step at x = 11.25, standing on the wobbly
    // floor above it, whose top is at row 23 or 24.
    expect(sim.heroPosition(0).x).toBeGreaterThan(12);
    const feet = sim.heroPosition(0).y + HERO_HALF_HEIGHT;
    expect(feet).toBeGreaterThan(23 * 0.125 - 0.05);
    expect(feet).toBeLessThan(24 * 0.125 + 0.05);
  });

  it("jumps again only after jump is let go and pressed again", async () => {
    const { path } = await play(STEP_UP, [
      [20, IDLE],
      [90, JUMP],
      [10, IDLE],
      [60, JUMP],
    ]);
    const restY = path[19]?.y ?? 0;
    const peakIn = (from: number, to: number): number =>
      restY - Math.min(...path.slice(from, to).map((p) => p.y));
    expect(peakIn(20, 60)).toBeGreaterThan(2); // first press jumps
    expect(peakIn(80, 110)).toBeLessThan(0.01); // holding does not bounce
    expect(peakIn(120, 180)).toBeGreaterThan(2); // pressing again jumps
  });

  it("still jumps just after walking off a ledge", async () => {
    // Find the tick the hero walks off the platform's edge.
    const dry = await play(STEP_DOWN, [[60, RIGHT]]);
    const restY = dry.path[0]?.y ?? 0;
    const leftGround = dry.path.findIndex((p) => p.y > restY + 0.001);
    expect(leftGround).toBeGreaterThan(0);

    const { path } = await play(STEP_DOWN, [
      [leftGround + 3, RIGHT],
      [1, RIGHT_JUMP],
      [20, RIGHT],
    ]);
    const after = path.slice(leftGround + 3);
    expect(Math.min(...after.map((p) => p.y))).toBeLessThan(restY - 1);
  });

  it("jumps on landing when jump was pressed just before", async () => {
    // Drop from a little height and find the tick the hero lands.
    const drop = ["..gg", "..gg", "..gg", "", "", "", "", "", "k".repeat(32)].map(pad);
    const dry = await play(drop, [[60, IDLE]]);
    const floorY = dry.path.at(-1)?.y ?? 0;
    const landed = dry.path.findIndex((p) => Math.abs(p.y - floorY) < 0.001);
    expect(landed).toBeGreaterThan(5);

    const { path, events } = await play(drop, [
      [landed - 3, IDLE],
      [1, JUMP],
      [40, IDLE],
    ]);
    // A full jump from the floor, not a double jump just above it.
    expect(events.some((e) => e.type === "doubleJumped")).toBe(false);
    expect(Math.min(...path.slice(landed).map((p) => p.y))).toBeLessThan(floorY - 2.3);
  });

  it("falls back down at once after bumping a ceiling", async () => {
    // A ceiling one cell above the hero's head.
    const cave = [
      "",
      "",
      "",
      "",
      "",
      "k".repeat(32),
      "",
      "..gg",
      "..gg",
      "..gg",
      "k".repeat(32),
    ].map(pad);
    const { path } = await play(cave, [
      [10, IDLE],
      [1, JUMP],
      [30, IDLE],
    ]);
    const restY = path[9]?.y ?? 0;
    // Back on the floor well before a full jump would come down (48 ticks).
    const backDown = path.findIndex((p, i) => i > 11 && Math.abs(p.y - restY) < 0.01);
    expect(backDown).toBeGreaterThan(10);
    expect(backDown).toBeLessThan(25);
  });

  it.each([
    ["right", RIGHT],
    ["left", LEFT],
  ])("slides down terrain walls while pushing %s into them", async (_side, push) => {
    // Floor top is row 14, y = 7.
    for (const feet of await jumpIntoWalls(WALLED_ROOM, push)) expect(feet).toBeCloseTo(7, 1);
  });

  it.each([
    ["right", RIGHT],
    ["left", LEFT],
  ])("slides down the page edges while pushing %s into them", async (_side, push) => {
    // Floor top is row 7, y = 3.5.
    for (const feet of await jumpIntoWalls(OPEN_ROOM, push)) expect(feet).toBeCloseTo(3.5, 1);
  });

  it("respawns clear of a wall beside the start", async () => {
    // A black post right beside the hero, and nothing below.
    const post = ["....kk", "..ggkk", "..ggkk", "..ggkk", "....kk", "", "", ""].map(pad);
    const { sim, events } = await play(post, [[120, RIGHT]]);
    expect(events.length).toBeGreaterThan(0);
    // The post starts at x 2; the hero is never pushed into it.
    expect(sim.heroPosition(0).x + HERO_HALF_WIDTH).toBeLessThanOrEqual(2.001);

    const fresh = await play(post, [[1, RIGHT]]);
    expect(fresh.sim.heroPosition(0).x + HERO_HALF_WIDTH).toBeLessThanOrEqual(2.001);
  });

  it("keeps a wide hero as wide as its box", async () => {
    // Drawn 4 cells wide and 1 tall: a 0.96 x 0.5 box.
    const wide = ["", "", "..gggg", "k".repeat(32)].map(pad);
    const { sim } = await play(wide, [[120, LEFT]]);
    expect(sim.heroPosition(0).x - HERO_HALF_WIDTH).toBeGreaterThanOrEqual(-0.001);
    expect(sim.heroPosition(0).x - HERO_HALF_WIDTH).toBeLessThan(0.05);
  });

  it("lets hero pieces pass through each other", async () => {
    const two = ["", "", "", "gg....gg", "gg....gg", "gg....gg", "k".repeat(32)].map(pad);
    const { sim } = await play(two, [[30, RIGHT]]);
    // Both walk the same distance: the one behind isn't blocked by the other.
    expect(sim.heroPosition(0).x).toBeCloseTo(0.5 + 30 * (5.6 / 60), 2);
    expect(sim.heroPosition(1).x).toBeCloseTo(3.5 + 30 * (5.6 / 60), 2);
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
      if (sim.events.some((e) => e.type === "respawned" && e.piece === 0)) respawnedAt = sim.tick;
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

/** Steps until `done` or `limit` ticks, collecting every event. */
function runUntil(
  sim: PlatformerSimulation,
  actions: Actions,
  limit: number,
  done: (events: readonly PlatformerEvent[]) => boolean = () => false,
): PlatformerEvent[] {
  const events: PlatformerEvent[] = [];
  for (let i = 0; i < limit; i++) {
    sim.step(actions);
    events.push(...sim.events);
    if (done(sim.events)) break;
  }
  return events;
}

/** A tall, open room, so a double jump has room above it. */
const TALL_ROOM = [
  ...Array.from({ length: 26 }, () => ""),
  "..gg",
  "..gg",
  "..gg",
  "k".repeat(32),
  "k".repeat(32),
].map(pad);

/** How far above where it started a run's hero got, at most. */
function rise(path: readonly Position[]): number {
  const start = path[0]?.y ?? 0;
  return start - Math.min(...path.map((p) => p.y));
}

describe("platformer double jump", () => {
  // A jump from the ground takes 24 ticks to reach its top.
  const jumpThenDouble: Script = [
    [10, IDLE],
    [20, JUMP],
    [4, IDLE],
    [1, JUMP],
    [60, IDLE],
  ];

  it("jumps once more in the air when jump is pressed again", async () => {
    const single = await play(TALL_ROOM, [
      [10, IDLE],
      [20, JUMP],
      [65, IDLE],
    ]);
    const double = await play(TALL_ROOM, jumpThenDouble);
    // A jump from the ground rises about 2.56 units (a little less in
    // fixed steps), and one from its top about 1.92 more.
    expect(rise(single.path)).toBeGreaterThan(2.4);
    expect(rise(double.path) - rise(single.path)).toBeGreaterThan(1.8);
    expect(rise(double.path) - rise(single.path)).toBeLessThan(1.95);
  });

  it("tells where its feet were when it double jumped", async () => {
    const { path, events } = await play(TALL_ROOM, jumpThenDouble);
    const doubles = events.filter((e) => e.type === "doubleJumped");
    expect(doubles).toHaveLength(1);
    const double = doubles[0];
    // The double jump is the 35th step; its event names where the step began.
    const before = path[33];
    expect(double?.type === "doubleJumped" && double.piece).toBe(0);
    expect(double?.type === "doubleJumped" && double.x).toBeCloseTo(before?.x ?? 0, 5);
    expect(double?.type === "doubleJumped" && double.y).toBeCloseTo(
      (before?.y ?? 0) + HERO_HALF_HEIGHT,
      5,
    );
  });

  it("double jumps only once until it lands", async () => {
    const twice = await play(TALL_ROOM, [...jumpThenDouble.slice(0, 4), [10, IDLE], [60, IDLE]]);
    const thrice = await play(TALL_ROOM, [
      ...jumpThenDouble.slice(0, 4),
      [10, IDLE],
      [1, JUMP],
      [59, IDLE],
    ]);
    expect(thrice.path).toEqual(twice.path);
    expect(thrice.events.filter((e) => e.type === "doubleJumped")).toHaveLength(1);
  });

  it("can double jump again after landing", async () => {
    const { path, events } = await play(TALL_ROOM, [
      ...jumpThenDouble,
      [60, IDLE],
      ...jumpThenDouble,
    ]);
    const firstRun = path.slice(0, 155);
    const secondRun = path.slice(155);
    expect(rise(secondRun)).toBeCloseTo(rise(firstRun), 2);
    expect(events.filter((e) => e.type === "doubleJumped")).toHaveLength(2);
  });

  it("double jumps after walking off a ledge", async () => {
    // Find the tick the hero walks off the platform's edge.
    const dry = await play(STEP_DOWN, [[60, RIGHT]]);
    const restY = dry.path[0]?.y ?? 0;
    const leftGround = dry.path.findIndex((p) => p.y > restY + 0.001);
    expect(leftGround).toBeGreaterThan(0);

    // Well past the moment a jump from the ledge still works.
    const { path, events } = await play(STEP_DOWN, [
      [leftGround + 15, RIGHT],
      [1, RIGHT_JUMP],
      [30, RIGHT],
    ]);
    const pressedAt = path[leftGround + 14]?.y ?? 0;
    const after = path.slice(leftGround + 15);
    expect(pressedAt - Math.min(...after.map((p) => p.y))).toBeGreaterThan(1);
    expect(events.some((e) => e.type === "doubleJumped")).toBe(true);
  });

  it("jumps from the ledge, not double jumps, just after walking off it", async () => {
    const dry = await play(STEP_DOWN, [[60, RIGHT]]);
    const restY = dry.path[0]?.y ?? 0;
    const leftGround = dry.path.findIndex((p) => p.y > restY + 0.001);

    const lateJump: Script = [
      [leftGround + 3, RIGHT],
      [1, RIGHT_JUMP],
      [10, RIGHT],
    ];
    const once = await play(STEP_DOWN, [...lateJump, [20, RIGHT]]);
    expect(once.events.filter((e) => e.type === "doubleJumped")).toHaveLength(0);
    // So the double jump is still there for the next press.
    const twice = await play(STEP_DOWN, [...lateJump, [1, RIGHT_JUMP], [20, RIGHT]]);
    expect(twice.events.filter((e) => e.type === "doubleJumped")).toHaveLength(1);
  });

  it("gives each hero piece its own double jump", async () => {
    // One piece on a floor, one over a pit, both pressing the same jump.
    const rows = [
      "",
      "..gg..........gg",
      "..gg..........gg",
      "..gg..........gg",
      "kkkkkk",
      "",
      "",
      "",
      "",
    ].map(pad);
    const { events } = await play(rows, [
      [10, IDLE],
      [1, JUMP],
    ]);
    expect(events.flatMap((e) => (e.type === "doubleJumped" ? [e.piece] : []))).toEqual([1]);
  });

  it("can double jump again after it respawns", async () => {
    // A hero over a pit: it falls off the bottom and starts again.
    const pit = ["", "..gg", "..gg", "..gg", "", "", "", ""].map(pad);
    const sim = await simulate(compilePlatformer(levelMapFromRows(pit)));
    sim.step(JUMP); // the double jump, spent while falling
    for (let i = 0; i < 300 && !sim.events.some((e) => e.type === "respawned"); i++) {
      sim.step(IDLE);
    }
    const start = sim.heroPosition(0);
    sim.step(JUMP);
    expect(sim.events.map((e) => e.type)).toContain("doubleJumped");
    sim.step(IDLE);
    expect(sim.heroPosition(0).y).toBeLessThan(start.y);
  });
});

describe("platformer goals and hazards", () => {
  /** A floor with two goals to the right of the hero. */
  const TWO_GOALS = [
    "",
    "",
    "",
    "..gg........b.......b",
    "..gg........b.......b",
    "..gg........b.......b",
    "k".repeat(32),
  ].map(pad);

  it("collects a goal by touching it and counts down", async () => {
    const sim = await simulate(compilePlatformer(levelMapFromRows(TWO_GOALS)));
    expect(sim.goalsLeft).toBe(2);
    const events = runUntil(sim, RIGHT, 120, (step) => step.some((e) => e.type === "collected"));
    expect(events.filter((e) => e.type === "collected")).toEqual([
      { type: "collected", goal: 0, left: 1 },
    ]);
    expect(sim.goalsLeft).toBe(1);
    expect(sim.won).toBe(false);
    // Walking on doesn't collect it twice.
    sim.step(RIGHT);
    expect(sim.events).toEqual([]);
  });

  it("wins after the last goal, then nothing moves", async () => {
    const sim = await simulate(compilePlatformer(levelMapFromRows(TWO_GOALS)));
    const events = runUntil(sim, RIGHT, 300, (step) => step.some((e) => e.type === "won"));
    expect(events.map((e) => e.type)).toEqual(["collected", "collected", "won"]);
    expect(sim.won).toBe(true);
    expect(sim.goalsLeft).toBe(0);
    const at = sim.heroPosition(0);
    runUntil(sim, RIGHT, 30);
    expect(sim.heroPosition(0)).toEqual(at);
  });

  it("starts over on restart after a win", async () => {
    const sim = await simulate(compilePlatformer(levelMapFromRows(TWO_GOALS)));
    const start = sim.heroPosition(0);
    runUntil(sim, RIGHT, 300, (step) => step.some((e) => e.type === "won"));
    sim.restart();
    expect(sim.won).toBe(false);
    expect(sim.goalsLeft).toBe(2);
    expect(sim.heroPosition(0)).toEqual(start);
    sim.step(RIGHT);
    expect(sim.heroPosition(0).x).toBeGreaterThan(start.x);
  });

  it("never wins a level with no goals", async () => {
    const sim = await simulate(compilePlatformer(levelMapFromRows(STEP_UP)));
    const events = runUntil(sim, RIGHT, 60);
    expect(events).toEqual([]);
    expect(sim.won).toBe(false);
  });

  it("destroys a hero piece that touches red, and the other plays on", async () => {
    // The left hero walks into a red post; the right one has room.
    const rows = [
      "",
      "",
      "",
      "..gg....r.........gg",
      "..gg....r.........gg",
      "..gg....r.........gg",
      "k".repeat(32),
    ].map(pad);
    const sim = await simulate(compilePlatformer(levelMapFromRows(rows)));
    const events = runUntil(sim, RIGHT, 60, (step) => step.length > 0);
    expect(events).toEqual([expect.objectContaining({ type: "destroyed", piece: 0 })]);
    // The event says where it happened, for the puff.
    expect(events[0]).toMatchObject(sim.heroPosition(0));
    expect(sim.heroAlive(0)).toBe(false);
    expect(sim.heroAlive(1)).toBe(true);
    // A destroyed piece stays where it was; the other keeps walking.
    const gone = sim.heroPosition(0);
    const alive = sim.heroPosition(1);
    runUntil(sim, RIGHT, 10);
    expect(sim.heroPosition(0)).toEqual(gone);
    expect(sim.heroPosition(1).x).toBeGreaterThan(alive.x);
  });

  it("restarts the whole level when every hero piece is destroyed", async () => {
    const rows = [
      "",
      "",
      "",
      ".b..gg....r........b",
      ".b..gg....r........b",
      ".b..gg....r........b",
      "k".repeat(32),
    ].map(pad);
    const sim = await simulate(compilePlatformer(levelMapFromRows(rows)));
    const start = sim.heroPosition(0);
    // Collect the goal on the left, then walk right into the red post
    // before reaching the other goal.
    runUntil(sim, LEFT, 60, (step) => step.some((e) => e.type === "collected"));
    expect(sim.goalsLeft).toBe(1);
    const events = runUntil(sim, RIGHT, 240, (step) => step.some((e) => e.type === "restarted"));
    expect(events.slice(-2)).toEqual([
      expect.objectContaining({ type: "destroyed", piece: 0 }),
      { type: "restarted" },
    ]);
    expect(sim.heroAlive(0)).toBe(true);
    expect(sim.heroPosition(0)).toEqual(start);
    expect(sim.goalsLeft).toBe(2);
    // The level plays again from the start: the goal can be collected again.
    const again = runUntil(sim, LEFT, 60, (step) => step.some((e) => e.type === "collected"));
    expect(again).toContainEqual({ type: "collected", goal: 0, left: 1 });
  });

  it("doesn't restart forever when red is drawn on the hero", async () => {
    // A red mark on the hero and a red floor patch under it would destroy
    // it at the start, every time. A red post further on is still deadly.
    const rows = [
      "",
      "",
      "",
      "..ggg........r",
      "..grg........r",
      "..ggg........r",
      ".rrrrr",
      "k".repeat(32),
    ].map(pad);
    const sim = await simulate(compilePlatformer(levelMapFromRows(rows)));
    // It drops through the red patch onto the floor: a landing, nothing worse.
    expect(runUntil(sim, IDLE, 60).map((e) => e.type)).toEqual(["landed"]);
    const walked = runUntil(sim, RIGHT, 120, (step) => step.length > 0);
    expect(walked).toEqual([
      expect.objectContaining({ type: "destroyed", piece: 0 }),
      { type: "restarted" },
    ]);
  });

  it("is safe inside a red outline: only the ink is deadly", async () => {
    const rows = [
      "",
      "rrrrrrrrrrrr",
      "r..........r",
      "r..........r",
      "r....gg....r",
      "r....gg....r",
      "r....gg....r",
      "rkkkkkkkkkkr",
      "k".repeat(32),
    ].map(pad);
    const sim = await simulate(compilePlatformer(levelMapFromRows(rows)));
    const calm = runUntil(sim, IDLE, 60);
    expect(calm).toEqual([]);
    const walked = runUntil(sim, LEFT, 120, (step) => step.length > 0);
    expect(walked).toContainEqual(expect.objectContaining({ type: "destroyed", piece: 0 }));
  });

  it("collects a goal reached by jumping", async () => {
    const rows = [
      "",
      "",
      "",
      ".....b",
      ".....b",
      "",
      "",
      "",
      "..gg",
      "..gg",
      "..gg",
      "k".repeat(32),
    ].map(pad);
    const sim = await simulate(compilePlatformer(levelMapFromRows(rows)));
    runUntil(sim, IDLE, 10);
    const events = runUntil(sim, RIGHT_JUMP, 40, (step) => step.some((e) => e.type === "won"));
    expect(events.map((e) => e.type)).toEqual(["collected", "won"]);
  });
});

/** Free walking speed, in world units per tick. */
const WALK_PER_TICK = (0.35 * 16) / 60;
/** A floor's top edge in these levels (row 10 of 0.5-unit cells). */
const FLOOR = 5;

/** How far pushable 0 and hero piece 0 move while walking right for `ticks`, after settling. */
async function pushRight(rows: readonly string[], ticks: number) {
  const sim = await simulate(compilePlatformer(levelMapFromRows(rows.map(pad))));
  runUntil(sim, IDLE, 30);
  runUntil(sim, RIGHT, 30);
  const box = sim.pushablePosition(0);
  const hero = sim.heroPosition(0);
  let highest = hero.y;
  for (let i = 0; i < ticks; i++) {
    sim.step(RIGHT);
    highest = Math.min(highest, sim.heroPosition(0).y);
  }
  return {
    sim,
    box: sim.pushablePosition(0).x - box.x,
    hero: sim.heroPosition(0).x - hero.x,
    rose: hero.y - highest,
  };
}

const SMALL_BOX = ["", "", "", "", "", "", "", "..gg..pp", "..gg..pp", "..gg....", "k".repeat(32)];
const BIG_BOX = [
  "",
  "",
  "",
  "",
  "",
  "......pppppppp",
  "..gg..pppppppp",
  "..gg..pppppppp",
  "..gg..pppppppp",
  "......pppppppp",
  "k".repeat(32),
];

describe("platformer pushables", () => {
  it("falls from where it was drawn and rests on terrain", async () => {
    // Drawn one cell above the floor.
    const sim = await simulate(compilePlatformer(levelMapFromRows(SMALL_BOX.map(pad))));
    expect(sim.pushableCount).toBe(1);
    runUntil(sim, IDLE, 60);
    expect(sim.pushablePosition(0).y + 0.5).toBeCloseTo(FLOOR, 2);
  });

  it("is pushed along the floor by a hero piece, which follows it", async () => {
    const { box, hero } = await pushRight(SMALL_BOX, 60);
    expect(box).toBeGreaterThan(60 * WALK_PER_TICK * 0.5);
    expect(box).toBeLessThan(60 * WALK_PER_TICK * 0.9);
    expect(hero).toBeCloseTo(box, 1);
  });

  it("moves clearly slower when it is much bigger", async () => {
    const small = await pushRight(SMALL_BOX, 60);
    // Ten times the ink of the small box.
    const big = await pushRight(BIG_BOX, 60);
    expect(big.box).toBeGreaterThan(0.1);
    expect(big.box).toBeLessThan(small.box * 0.4);
  });

  it("doesn't let the hero ride up over a small box it pushes", async () => {
    const low = ["", "", "", "", "", "", "", "..gg....", "..gg....", "..gg..pp", "k".repeat(32)];
    const { rose, box } = await pushRight(low, 90);
    expect(box).toBeGreaterThan(1);
    expect(rose).toBeLessThan(0.01);
  });

  it("tips a tall, thin box over like a domino", async () => {
    // 7 cells tall and 2 wide: past TOPPLE_RATIO, so it can turn.
    const tall = [
      "",
      "",
      "",
      "......pp",
      "......pp",
      "......pp",
      "......pp",
      "..gg..pp",
      "..gg..pp",
      "..gg..pp",
      "k".repeat(32),
    ];
    const { sim, box, rose } = await pushRight(tall, 90);
    expect(box).toBeGreaterThan(1);
    // It fell over to the right and lies about flat, without rolling on.
    expect(sim.pushableAngle(0)).toBeGreaterThan(1.2);
    expect(sim.pushableAngle(0)).toBeLessThan(2.2);
    // The hero may step up onto the fallen domino (2 cells, 1 unit, thick),
    // but isn't launched over it.
    expect(rose).toBeLessThan(1.2);
  });

  it("keeps a box shorter than twice its width upright", async () => {
    const squat = [
      "",
      "",
      "",
      "",
      "",
      "......ppp",
      "......ppp",
      "..gg..ppp",
      "..gg..ppp",
      "..gg..ppp",
      "k".repeat(32),
    ];
    const { sim, box, rose } = await pushRight(squat, 90);
    expect(box).toBeGreaterThan(1);
    expect(sim.pushableAngle(0)).toBe(0);
    expect(rose).toBeLessThan(0.01);
  });

  it("swings a ring hung on a hook when the hero lands on it", async () => {
    // A purple ring around a black hook, with a long arm below it reaching
    // right: hanging still until the hero drops onto the arm's end.
    const rows = Array.from({ length: 32 }, (_row, y) =>
      Array.from({ length: 32 }, (_cell, x) => {
        if (x >= 25 && x < 28 && y >= 2 && y < 6) return "g";
        // The ring: 5 by 4, the hook on its upper row, the hole under it.
        if (x >= 9 && x < 14 && y >= 4 && y < 8) {
          if (y === 5 && x > 9 && x < 13) return "k";
          if (y === 6 && x > 9 && x < 13) return ".";
          return "p";
        }
        if (x >= 11 && x < 13 && y >= 8 && y < 14) return "p";
        if (x >= 11 && x < 29 && y >= 14 && y < 16) return "p";
        return y >= 30 ? "k" : ".";
      }).join(""),
    );
    const level = compilePlatformer(levelMapFromRows(rows));
    expect(level.pushables[0]?.pivot).toBeDefined();
    expect(level.hooks).toHaveLength(1);
    const sim = await simulate(level);
    const heroYs: number[] = [];
    const angles: number[] = [];
    for (let i = 0; i < 240; i++) {
      sim.step(IDLE);
      heroYs.push(sim.heroPosition(0).y);
      angles.push(sim.pushableAngle(0));
    }
    // The hero's weight dips the arm's end a little (clockwise, as y points
    // down), and it settles there without swinging wildly.
    const settled = angles.at(-1) ?? 0;
    expect(settled).toBeGreaterThan(0.01);
    expect(Math.max(...angles.map(Math.abs))).toBeLessThan(0.3);
    // The hero stands steadily on the arm, riding its smooth dip down: no
    // bouncing or jitter from one step to the next.
    const steps = heroYs.slice(60).map((y, i) => y - (heroYs[59 + i] ?? y));
    expect(Math.min(...steps)).toBeGreaterThan(-0.005);
    expect(Math.max(...steps)).toBeLessThan(0.02);
    expect(sim.pushableInPlay(0)).toBe(true);

    // Walking off, the swing springs back to how it was drawn.
    runUntil(sim, RIGHT, 60);
    runUntil(sim, IDLE, 240);
    expect(Math.abs(sim.pushableAngle(0))).toBeLessThan(0.01);
  });

  it("makes no hook of black detail on solid purple, like a car's window", () => {
    const rows = ["", "...ppppp", "...pkkpp", "...ppppp", "...ppppp", "", "k".repeat(16)];
    const level = compilePlatformer(levelMapFromRows(rows.map(pad)));
    expect(level.pushables[0]?.pivot).toBeUndefined();
    expect(level.hooks).toEqual([]);
  });

  it("leaves a ring on a hook hanging still until something touches it", async () => {
    const rows = [
      "",
      "...ppppp",
      "...pkkkp",
      "...p...p",
      "...ppppp",
      ".....p",
      ".....p",
      "",
      "k".repeat(16),
    ];
    const level = compilePlatformer(levelMapFromRows(rows.map(pad)));
    const sim = await simulate(level);
    const start = sim.pushablePosition(0);
    runUntil(sim, IDLE, 60);
    expect(sim.pushablePosition(0)).toEqual(start);
    expect(sim.pushableAngle(0)).toBe(0);
  });

  it("pushes a box up a one-cell step in a drawn floor", async () => {
    // 128 cells wide, so a cell is 0.125 units. The floor steps up one cell
    // at x = 40 (5 units); the box starts against the hero and left of it.
    const rows = Array.from({ length: 40 }, (_row, y) =>
      Array.from({ length: 128 }, (_cell, x) => {
        if (x >= 8 && x < 16 && y >= 26 && y < 38) return "g";
        if (x >= 17 && x < 25 && y >= 30 && y < 38) return "p";
        return y >= (x >= 40 ? 37 : 38) ? "k" : ".";
      }).join(""),
    );
    const sim = await simulate(compilePlatformer(levelMapFromRows(rows)));
    runUntil(sim, IDLE, 30);
    runUntil(sim, RIGHT, 240);
    // Past the step, resting on its top.
    const box = sim.pushablePosition(0);
    expect(box.x - 0.5).toBeGreaterThan(5);
    expect(box.y + 0.5).toBeCloseTo(37 * 0.125, 1);
  });

  it("stops at a wall, however hard it is pushed", async () => {
    const walled = [
      "",
      "",
      "",
      "",
      "",
      "",
      "..........k",
      "..gg..pp..k",
      "..gg..pp..k",
      "..gg......k",
      "k".repeat(32),
    ];
    const sim = await simulate(compilePlatformer(levelMapFromRows(walled.map(pad))));
    runUntil(sim, RIGHT, 150);
    const box = sim.pushablePosition(0);
    expect(box.x + 0.5).toBeCloseTo(5, 1);
    expect(box.y + 0.5).toBeCloseTo(FLOOR, 1);
  });

  it("leaves a hero piece free to move after landing on it", async () => {
    const rows = ["", "", "..pp", "..pp", "", "", "", "..gg", "..gg", "..gg", "k".repeat(32)];
    const sim = await simulate(compilePlatformer(levelMapFromRows(rows.map(pad))));
    runUntil(sim, IDLE, 60);
    // Resting on the hero's head.
    expect(sim.pushablePosition(0).y + 0.5).toBeLessThan(
      sim.heroPosition(0).y - HERO_HALF_HEIGHT + 0.05,
    );
    const start = sim.heroPosition(0);
    runUntil(sim, RIGHT, 30);
    expect(sim.heroPosition(0).x - start.x).toBeGreaterThan(2);
    const walked = sim.heroPosition(0);
    let highest = walked.y;
    for (let i = 0; i < 30; i++) {
      sim.step(JUMP);
      highest = Math.min(highest, sim.heroPosition(0).y);
    }
    expect(walked.y - highest).toBeGreaterThan(1.5);
    // The box dropped to the floor once the hero walked away.
    expect(sim.pushablePosition(0).y + 0.5).toBeCloseTo(FLOOR, 1);
  });

  it("lands with a hero piece standing on it as it falls", async () => {
    // A box with a hero on it, drawn over a pit to the floor far below.
    // Both fall; the hero never sinks into the box, and ends standing on it.
    const rows = [
      "",
      "...gg",
      "...gg",
      "...gg",
      "..pppp",
      "..pppp",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "k".repeat(32),
    ];
    const sim = await simulate(compilePlatformer(levelMapFromRows(rows.map(pad))));
    const gap = (): number =>
      sim.pushablePosition(0).y - 0.5 - (sim.heroPosition(0).y + HERO_HALF_HEIGHT);
    for (let i = 0; i < 90; i++) {
      sim.step(IDLE);
      expect(gap()).toBeGreaterThan(-0.05);
    }
    expect(sim.pushablePosition(0).y + 0.5).toBeCloseTo(7, 1);
    expect(gap()).toBeLessThan(0.05);
  });

  it("carries a hero piece standing on it as it is pushed", async () => {
    // Piece 0 stands on a long box; piece 1 pushes the box from the left.
    // Both walk right, so the rider covers its walk plus the box's slide.
    const rows = [
      "",
      "",
      "",
      "",
      "........gg",
      "........gg",
      "........gg",
      "..ggpppppppppppp",
      "..ggpppppppppppp",
      "..ggpppppppppppp",
      "k".repeat(32),
    ];
    const sim = await simulate(compilePlatformer(levelMapFromRows(rows.map(pad))));
    runUntil(sim, IDLE, 30);
    const box = sim.pushablePosition(0).x;
    const rider = sim.heroPosition(0);
    runUntil(sim, RIGHT, 20);
    const slid = sim.pushablePosition(0).x - box;
    expect(slid).toBeGreaterThan(0.3);
    expect(sim.heroPosition(0).y).toBeCloseTo(rider.y, 2);
    expect(sim.heroPosition(0).x - rider.x).toBeCloseTo(20 * WALK_PER_TICK + slid, 1);
  });

  it("falls through red and blue ink, which stay where drawn", async () => {
    const rows = [
      "",
      "",
      "......pp",
      "......pp",
      "",
      "",
      "....rrrrrr",
      "",
      "....bbbbbb",
      "",
      "k".repeat(32),
    ];
    const level = compilePlatformer(levelMapFromRows(rows.map(pad)));
    const sim = await simulate(level);
    // Passing through the goal doesn't collect it.
    expect(runUntil(sim, IDLE, 90)).toEqual([]);
    expect(sim.pushablePosition(0).y + 0.5).toBeCloseTo(FLOOR, 2);
    expect(sim.goalsLeft).toBe(1);
  });

  it("is gone once it falls off the bottom, until the level restarts", async () => {
    const rows = ["", "", "", "..gg", "..gg", "..gg", "kkkkkk..pp", ""];
    const level = compilePlatformer(levelMapFromRows(rows.map(pad)));
    const sim = await simulate(level);
    const drawn = level.pushables[0]?.bounds ?? { x: 0, y: 0, width: 0, height: 0 };
    const events = runUntil(sim, IDLE, 120, (step) => step.some((e) => e.type === "fell"));
    expect(events).toContainEqual({ type: "fell", pushable: 0 });
    expect(sim.pushableInPlay(0)).toBe(false);
    sim.restart();
    expect(sim.pushableInPlay(0)).toBe(true);
    expect(sim.pushablePosition(0)).toEqual({
      x: drawn.x + drawn.width / 2,
      y: drawn.y + drawn.height / 2,
    });
    // It is back in play: it falls off again.
    const again = runUntil(sim, IDLE, 120, (step) => step.some((e) => e.type === "fell"));
    expect(again).toContainEqual({ type: "fell", pushable: 0 });
  });

  it("goes back to where it was drawn when every hero piece is destroyed", async () => {
    const rows = [
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "..gg..pp......r",
      "..gg..pp......r",
      "..gg..........r",
      "k".repeat(32),
    ];
    const sim = await simulate(compilePlatformer(levelMapFromRows(rows.map(pad))));
    runUntil(sim, IDLE, 30);
    const rest = sim.pushablePosition(0);
    const events = runUntil(sim, RIGHT, 200, (step) => step.some((e) => e.type === "restarted"));
    expect(events.map((e) => e.type)).toContain("restarted");
    runUntil(sim, IDLE, 30);
    expect(sim.pushablePosition(0).x).toBeCloseTo(rest.x, 2);
  });

  it("gives the same result for the same inputs", async () => {
    const script: Script = [
      [20, IDLE],
      [40, RIGHT],
      [20, RIGHT_JUMP],
      [30, LEFT],
    ];
    const run = async () => {
      const sim = await simulate(compilePlatformer(levelMapFromRows(BIG_BOX.map(pad))));
      const boxes: Position[] = [];
      for (const [ticks, actions] of script) {
        for (let i = 0; i < ticks; i++) {
          sim.step(actions);
          boxes.push(sim.pushablePosition(0));
        }
      }
      return boxes;
    };
    expect(await run()).toEqual(await run());
  });

  it("writes its transform after the hero pieces'", async () => {
    const sim = await simulate(compilePlatformer(levelMapFromRows(SMALL_BOX.map(pad))));
    sim.step(IDLE);
    const out = new Float32Array(8);
    sim.writeTransforms(out);
    expect(out[4]).toBe(1);
    expect(out[5]).toBeCloseTo(sim.pushablePosition(0).x, 4);
    expect(out[6]).toBeCloseTo(sim.pushablePosition(0).y, 4);
  });
});

/** Compiles `rows` with the purple entity holding cell (x, y) set to stay put. */
async function withStaysPut(rows: readonly string[], anchors: readonly [number, number][]) {
  const map = levelMapFromRows(rows.map(pad));
  const entityEdits = new Map(anchors.map(([x, y]) => [y * map.width + x, { staysPut: true }]));
  return simulate(compilePlatformer(map, entityEdits));
}

describe("platformer pushables that stay put", () => {
  // A box hanging in the air to the right of the hero, over the floor.
  const HANGING = ["", "", "", "", "", "", "......pp", "..gg..pp", "..gg", "..gg", "k".repeat(32)];

  it("hangs where it was drawn until something touches it", async () => {
    const sim = await withStaysPut(HANGING, [[6, 6]]);
    const start = sim.pushablePosition(0);
    runUntil(sim, IDLE, 90);
    expect(sim.pushablePosition(0)).toEqual(start);
  });

  it("falls once a hero piece walks into it", async () => {
    const sim = await withStaysPut(HANGING, [[6, 6]]);
    runUntil(sim, RIGHT, 40);
    runUntil(sim, IDLE, 60);
    expect(sim.pushablePosition(0).y + 0.5).toBeCloseTo(FLOOR, 1);
  });

  it("falls once a falling pushable lands on it", async () => {
    // The top box falls onto the one that stays put, which then falls too.
    const rows = [
      "",
      "...........pp",
      "...........pp",
      "",
      "",
      "",
      "..........pppp",
      "",
      "",
      "",
      "",
      "k".repeat(32),
    ];
    const sim = await withStaysPut(rows, [[10, 6]]);
    expect(sim.pushableCount).toBe(2);
    runUntil(sim, IDLE, 120);
    // The floor is row 11 here, y = 5.5; the lower box is half a unit tall.
    expect(sim.pushablePosition(1).y + 0.25).toBeCloseTo(5.5, 1);
    expect(sim.pushablePosition(0).y + 0.5).toBeCloseTo(5, 1);
  });

  it("doesn't wake when only something still rests against it", async () => {
    // A box that falls at start lands on the floor beside the one that stays put.
    const rows = ["", "", "", "", "", "......pp...pp", "......pp...pp", "", "", "", "k".repeat(32)];
    const sim = await withStaysPut(rows, [[11, 5]]);
    const hanging = sim.pushablePosition(1);
    runUntil(sim, IDLE, 90);
    expect(sim.pushablePosition(1)).toEqual(hanging);
  });

  it("hangs again after a restart", async () => {
    const sim = await withStaysPut(HANGING, [[6, 6]]);
    const start = sim.pushablePosition(0);
    runUntil(sim, RIGHT, 40);
    runUntil(sim, IDLE, 30);
    sim.restart();
    runUntil(sim, IDLE, 60);
    expect(sim.pushablePosition(0)).toEqual(start);
  });
});

/** How high the hero's feet get above the floor (y = 7), and how far it runs in 30 steps. */
async function measure(feel: Feel): Promise<{ jump: number; run: number }> {
  const level = compilePlatformer(levelMapFromRows(FLAT));
  const jumper = await createPlatformerSimulation(level, feel);
  simulations.push(jumper);
  for (let i = 0; i < 20; i++) jumper.step(IDLE);
  let top = Infinity;
  for (let i = 0; i < 60; i++) {
    jumper.step(JUMP);
    top = Math.min(top, jumper.heroPosition(0).y);
  }
  const runner = await createPlatformerSimulation(level, feel);
  simulations.push(runner);
  for (let i = 0; i < 20; i++) runner.step(IDLE);
  const from = runner.heroPosition(0).x;
  for (let i = 0; i < 30; i++) runner.step(RIGHT);
  return { jump: 7 - (top + HERO_HALF_HEIGHT), run: runner.heroPosition(0).x - from };
}

describe("the kid's jump and speed tweak", () => {
  it("jumps higher and runs faster with each step", async () => {
    const low = await measure({ jump: 0, speed: 0 });
    const mid = await measure({ jump: 1, speed: 1 });
    const high = await measure({ jump: 2, speed: 2 });
    // The middle step is the tuned jump: 16% of the 16-unit page.
    expect(mid.jump).toBeGreaterThan(2.45);
    expect(mid.jump).toBeLessThan(2.65);
    expect(low.jump / mid.jump).toBeCloseTo(0.75, 1);
    expect(high.jump / mid.jump).toBeCloseTo(1.3, 1);
    expect(low.run / mid.run).toBeCloseTo(0.7, 1);
    expect(high.run / mid.run).toBeCloseTo(1.35, 1);
  });

  it("changes mid-level", async () => {
    const sim = await createPlatformerSimulation(compilePlatformer(levelMapFromRows(FLAT)));
    simulations.push(sim);
    for (let i = 0; i < 20; i++) sim.step(IDLE);
    sim.setFeel({ jump: 2, speed: 2 });
    const from = sim.heroPosition(0).x;
    for (let i = 0; i < 30; i++) sim.step(RIGHT);
    const fast = (await measure({ jump: 2, speed: 2 })).run;
    expect(sim.heroPosition(0).x - from).toBeCloseTo(fast, 2);
    // And jumps higher: wait to land, then jump.
    for (let i = 0; i < 60; i++) sim.step(IDLE);
    let top = Infinity;
    for (let i = 0; i < 60; i++) {
      sim.step(JUMP);
      top = Math.min(top, sim.heroPosition(0).y);
    }
    const high = (await measure({ jump: 2, speed: 2 })).jump;
    expect(7 - (top + HERO_HALF_HEIGHT)).toBeCloseTo(high, 1);
  });
});
