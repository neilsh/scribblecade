import { afterEach, describe, expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import type { Actions } from "./actions";
import { noActions } from "./actions";
import { compilePlatformer } from "./compile";
import {
  JUMP_RULES,
  MAZE_RULES,
  GAME_CHOICES,
  gameName,
  presetOf,
  ROLL_RULES,
  type Rules,
  stepRule,
  validRules,
} from "./rules";
import type { PlatformerEvent, PlatformerSimulation } from "./simulation";
import { createPlatformerSimulation } from "./simulation";

const pad = (row: string): string => row.padEnd(32, ".");
const IDLE = noActions();
const RIGHT: Actions = { ...noActions(), right: true };
const UP: Actions = { ...noActions(), jump: true };
const DOWN: Actions = { ...noActions(), down: true };
const tilted = (tiltX: number, tiltY: number): Actions => ({ ...noActions(), tiltX, tiltY });

const simulations: PlatformerSimulation[] = [];
afterEach(() => {
  for (const sim of simulations.splice(0)) sim.free();
});

async function simulate(rows: readonly string[], rules: Rules): Promise<PlatformerSimulation> {
  const level = compilePlatformer(levelMapFromRows(rows.map(pad)), new Map(), rules);
  const sim = await createPlatformerSimulation(level, undefined, rules);
  simulations.push(sim);
  return sim;
}

function run(sim: PlatformerSimulation, actions: Actions, ticks: number): PlatformerEvent[] {
  const events: PlatformerEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    sim.step(actions);
    events.push(...sim.events);
  }
  return events;
}

/** A hero in the middle of an empty page. */
const OPEN = ["", "", "", "", "", "............gg", "............gg", "", "", "", "", ""];

describe("rule presets", () => {
  it("names Jump, Maze and Roll, and nothing else", () => {
    expect(presetOf(JUMP_RULES)).toBe("jump");
    expect(presetOf(MAZE_RULES)).toBe("maze");
    expect(presetOf(ROLL_RULES)).toBe("roll");
    expect(presetOf(stepRule(JUMP_RULES, "red"))).toBeUndefined();
  });

  it("offers every game once, with each preset's own rules", () => {
    expect(GAME_CHOICES.map((game) => game.name)).toEqual([
      "Jump",
      "Maze",
      "Roll",
      "Throw",
      "Pinball",
      "Golf",
      "Herd",
    ]);
    for (const game of GAME_CHOICES.slice(0, 3)) {
      if (!game.rules) throw new Error(`${game.name} has no rules`);
      expect(presetOf(game.rules)).toBe(game.name.toLowerCase());
    }
    expect(GAME_CHOICES.slice(3).map((game) => game.mode)).toEqual([
      "slingshot",
      "pinball",
      "golf",
      "herd",
    ]);
  });

  it("steps each toggle round and back", () => {
    expect(stepRule(stepRule(stepRule(JUMP_RULES, "controls"), "controls"), "controls")).toEqual(
      JUMP_RULES,
    );
    for (const toggle of ["bottomEdge", "red", "purple"] as const) {
      const once = stepRule(JUMP_RULES, toggle);
      expect(once[toggle]).not.toBe(JUMP_RULES[toggle]);
      expect(stepRule(once, toggle)).toEqual(JUMP_RULES);
    }
  });

  it("reads saved rules, keeping Jump's value for anything unknown", () => {
    expect(validRules(MAZE_RULES)).toEqual(MAZE_RULES);
    expect(validRules({ controls: "steer", red: "explodes" })).toEqual({
      ...JUMP_RULES,
      controls: "steer",
    });
    expect(validRules("maze")).toEqual(JUMP_RULES);
  });
});

describe("rolling, seen from above", () => {
  it("doesn't fall, and speeds up the way it is tilted", async () => {
    const sim = await simulate(OPEN, ROLL_RULES);
    const start = sim.heroPosition(0);
    run(sim, IDLE, 30);
    expect(sim.heroPosition(0)).toEqual(start);
    run(sim, tilted(1, 0), 10);
    const early = sim.heroPosition(0).x - start.x;
    run(sim, tilted(1, 0), 10);
    const later = sim.heroPosition(0).x - start.x - early;
    expect(early).toBeGreaterThan(0);
    expect(later).toBeGreaterThan(early);
    expect(sim.heroPosition(0).y).toBeCloseTo(start.y);
  });

  it("rolls on after the tilt stops, slowing down", async () => {
    const sim = await simulate(OPEN, ROLL_RULES);
    run(sim, tilted(0, -1), 20);
    const letGo = sim.heroPosition(0).y;
    run(sim, IDLE, 5);
    expect(sim.heroPosition(0).y).toBeLessThan(letGo - 0.1);
  });

  it("rolls with the arrows when there is no tilt", async () => {
    const sim = await simulate(OPEN, ROLL_RULES);
    const start = sim.heroPosition(0);
    run(sim, DOWN, 20);
    expect(sim.heroPosition(0).y).toBeGreaterThan(start.y + 0.3);
  });

  it("is stopped by black ink", async () => {
    const rows = ["", "", "kkkkkkkkkkkkkkkkkk", "", "............gg", "............gg", "", ""];
    const sim = await simulate(rows, ROLL_RULES);
    run(sim, tilted(0, -1), 120);
    // Row 2's bottom edge is at y = 1.5; the ball bounces off under it.
    expect(sim.heroPosition(0).y).toBeGreaterThan(1.5);
  });
});

describe("rolling into red and the page edges", () => {
  it("bounces back off the page edge", async () => {
    const sim = await simulate(OPEN, ROLL_RULES);
    run(sim, tilted(1, 0), 120);
    let furthest = 0;
    for (let i = 0; i < 120; i++) {
      sim.step(IDLE);
      furthest = Math.max(furthest, sim.heroPosition(0).x);
    }
    expect(sim.heroPosition(0).x).toBeLessThan(furthest - 0.1);
  });

  it("is sent back to its start, at rest", async () => {
    const POST = ["", "", "", "..gg....r", "..gg....r", "..gg....r", ""];
    const sim = await simulate(POST, ROLL_RULES);
    const start = sim.heroPosition(0);
    let sentBack = false;
    for (let i = 0; i < 120 && !sentBack; i++) {
      sentBack = run(sim, tilted(1, 0), 1).some((event) => event.type === "sentBack");
    }
    expect(sentBack).toBe(true);
    run(sim, IDLE, 1);
    const after = sim.heroPosition(0);
    run(sim, IDLE, 10);
    expect(sim.heroPosition(0)).toEqual(after);
    expect(after.x).toBeLessThan(start.x + 1);
  });
});

describe("steering, seen from above", () => {
  it("doesn't fall, and moves up, down and sideways", async () => {
    const sim = await simulate(OPEN, MAZE_RULES);
    const start = sim.heroPosition(0);
    run(sim, IDLE, 30);
    expect(sim.heroPosition(0)).toEqual(start);
    run(sim, UP, 10);
    const up = sim.heroPosition(0);
    expect(up.y).toBeLessThan(start.y - 0.5);
    expect(up.x).toBeCloseTo(start.x);
    run(sim, DOWN, 20);
    expect(sim.heroPosition(0).y).toBeGreaterThan(up.y + 1);
    const before = sim.heroPosition(0).x;
    run(sim, RIGHT, 10);
    expect(sim.heroPosition(0).x).toBeGreaterThan(before + 0.5);
  });

  it("is stopped by black ink", async () => {
    const rows = ["", "", "kkkkkkkkkkkkkkkkkk", "", "............gg", "............gg", "", ""];
    const sim = await simulate(rows, MAZE_RULES);
    run(sim, UP, 60);
    // Row 2's bottom edge is at y = 1.5; the hero stops under it.
    expect(sim.heroPosition(0).y).toBeGreaterThan(1.5);
  });

  it("pushes a purple box up, and it slides to a stop", async () => {
    const rows = [
      "",
      "",
      "",
      "",
      "............pp",
      "............pp",
      "",
      "............gg",
      "............gg",
      "",
      "",
      "",
    ];
    const sim = await simulate(rows, MAZE_RULES);
    const box = sim.pushablePosition(0);
    run(sim, UP, 40);
    const pushed = sim.pushablePosition(0);
    expect(pushed.y).toBeLessThan(box.y - 0.5);
    run(sim, IDLE, 120);
    const rested = sim.pushablePosition(0);
    run(sim, IDLE, 10);
    expect(sim.pushablePosition(0).y).toBeCloseTo(rested.y, 3);
  });
});

describe("the bottom edge rule", () => {
  const PIT = ["", "..gg", "..gg", "..gg", "", "", "", ""];

  it("as a wall, holds a falling hero on the page", async () => {
    const sim = await simulate(PIT, { ...JUMP_RULES, bottomEdge: "wall" });
    const events = run(sim, IDLE, 120);
    expect(events.some((e) => e.type === "respawned")).toBe(false);
    // Eight rows of half a unit: the page is 4 units tall.
    expect(sim.heroPosition(0).y).toBeLessThan(4);
    expect(sim.heroPosition(0).y).toBeGreaterThan(3);
  });

  it("as a wall, stops a steering hero at the bottom", async () => {
    const sim = await simulate(OPEN, MAZE_RULES);
    run(sim, DOWN, 120);
    expect(sim.heroPosition(0).y).toBeLessThan(6);
  });
});

describe("the red rule", () => {
  const POST = ["", "", "", "..gg....r", "..gg....r", "..gg....r", "k".repeat(32)];

  it("sending back puts the hero at its start, still in play", async () => {
    const sim = await simulate(POST, { ...JUMP_RULES, red: "sendsBack" });
    run(sim, IDLE, 5);
    const start = sim.heroPosition(0);
    const events = run(sim, RIGHT, 60);
    expect(events).toContainEqual(expect.objectContaining({ type: "sentBack", piece: 0 }));
    expect(events.some((e) => e.type === "destroyed" || e.type === "restarted")).toBe(false);
    expect(sim.heroAlive(0)).toBe(true);
    expect(sim.heroPosition(0).x).toBeLessThan(start.x + 2);
  });
});

describe("the purple rule", () => {
  const SHELF = ["", "", "..pp", "..pp", "", "", "", "", "k".repeat(32)];

  it("sets how purple starts, unless the kid set it for that thing", async () => {
    const stays = await simulate(SHELF, { ...JUMP_RULES, purple: "staysPut" });
    const where = stays.pushablePosition(0);
    run(stays, IDLE, 30);
    expect(stays.pushablePosition(0)).toEqual(where);

    // The kid said this one falls: that wins over the level's rule.
    const map = levelMapFromRows(SHELF.map(pad));
    const level = compilePlatformer(map, new Map([[2 * 32 + 2, { staysPut: false }]]), {
      ...JUMP_RULES,
      purple: "staysPut",
    });
    expect(level.pushables[0]?.staysPut).toBe(false);
  });
});

describe("red per thing, and red that chases", () => {
  /** A hero on a floor, with a red post to its right. */
  const POST = ["", "", "", "..gg....r", "..gg....r", "..gg....r", "k".repeat(32)];
  const POST_CELL = 3 * 32 + 8;

  it("lets one red thing send back while the level's red destroys", async () => {
    const map = levelMapFromRows(POST.map(pad));
    const level = compilePlatformer(map, new Map([[POST_CELL, { sendsBack: true }]]));
    expect(level.hazards.map((hazard) => hazard.sendsBack)).toEqual([true]);
    const sim = await createPlatformerSimulation(level);
    simulations.push(sim);
    const events = run(sim, RIGHT, 60);
    expect(events.some((e) => e.type === "sentBack")).toBe(true);
    expect(events.some((e) => e.type === "destroyed")).toBe(false);
  });

  it("moves chasing red towards the nearest hero piece, and catches it", async () => {
    const rows = [
      "",
      "",
      "",
      "..gg",
      "..gg",
      "..gg............r",
      "................r",
      "k".repeat(32),
    ];
    const sim = await simulate(rows, { ...JUMP_RULES, redMoves: "chases" });
    expect(sim.chaserCount).toBe(1);
    const start = sim.chaserPosition(0);
    run(sim, IDLE, 10);
    expect(sim.chaserPosition(0).x).toBeLessThan(start.x - 0.1);
    let restarted = false;
    for (let i = 0; i < 600 && !restarted; i++) {
      sim.step(IDLE);
      restarted = sim.events.some((e) => e.type === "restarted");
    }
    // It caught the only hero piece, so the level started over, and
    // restarting put it back where it was drawn.
    expect(restarted).toBe(true);
    expect(sim.chaserPosition(0)).toEqual(start);
  });

  it("goes back where it was drawn when it sends a hero piece back", async () => {
    const rows = [
      "",
      "",
      "",
      "..gg",
      "..gg",
      "..gg............r",
      "................r",
      "k".repeat(32),
    ];
    const sim = await simulate(rows, { ...MAZE_RULES, redMoves: "chases" });
    const start = sim.chaserPosition(0);
    let sentBack = false;
    for (let i = 0; i < 600 && !sentBack; i++) {
      sim.step(IDLE);
      sentBack = sim.events.some((e) => e.type === "sentBack");
    }
    expect(sentBack).toBe(true);
    expect(sim.chaserPosition(0)).toEqual(start);
    // Not caught again right away: the hero has time to get going.
    const again = run(sim, IDLE, 30);
    expect(again.some((e) => e.type === "sentBack")).toBe(false);
  });

  it("doesn't chase through black ink", async () => {
    // A wall from the floor to the top between the hero and the red.
    const wall = Array.from({ length: 7 }, (_, y) =>
      y < 3 ? "..........k" : y < 6 ? "..gg......k.....r" : "k".repeat(32),
    );
    const sim = await simulate(wall, { ...JUMP_RULES, redMoves: "chases" });
    const events = run(sim, IDLE, 300);
    expect(events.some((e) => e.type === "destroyed")).toBe(false);
    // The wall's right side is at x = 5.5; the red stays right of it.
    expect(sim.chaserPosition(0).x).toBeGreaterThan(5.5);
  });

  it("writes chasers' transforms with ids after the goals", async () => {
    const rows = ["", "..gg....b", "..gg", "..gg............r", "k".repeat(32)];
    const sim = await simulate(rows, { ...JUMP_RULES, redMoves: "chases" });
    const out = new Float32Array((sim.heroCount + sim.pushableCount + sim.chaserCount) * 4);
    sim.writeTransforms(out);
    // One hero, no pushables, one goal: the chaser's sprite id is 2.
    expect(out[4]).toBe(2);
    expect(out[5]).toBeCloseTo(sim.chaserPosition(0).x);
  });
});

describe("red that patrols", () => {
  const PATROL: Rules = { ...JUMP_RULES, redMoves: "patrols" };

  it("falls to the ground and walks back and forth, turning at ledges", async () => {
    // A ledge from x = 4 to x = 12 (cells 8 to 23), red over it, the hero
    // far below on the left, out of sight.
    const rows = [
      "",
      "...........rr",
      "...........rr",
      "",
      "........kkkkkkkkkkkkkkkk",
      "",
      "",
      "",
      "gg",
      "gg",
      "gg",
      "kkkk",
    ];
    const sim = await simulate(rows, PATROL);
    const xs: number[] = [];
    for (let i = 0; i < 900; i++) {
      sim.step(IDLE);
      xs.push(sim.chaserPosition(0).x);
    }
    // It landed on the ledge (top at y = 2) and stayed on it.
    expect(sim.chaserPosition(0).y).toBeLessThan(2);
    expect(sim.chaserPosition(0).y).toBeGreaterThan(1.3);
    expect(Math.min(...xs)).toBeGreaterThan(4);
    expect(Math.max(...xs)).toBeLessThan(12);
    // It went most of the way to both ends.
    expect(Math.min(...xs)).toBeLessThan(5);
    expect(Math.max(...xs)).toBeGreaterThan(11);
  });

  it("runs at a hero piece it sees straight across", async () => {
    const rows = [
      "",
      "",
      "",
      "..gg..............rr",
      "..gg..............rr",
      "..gg",
      "k".repeat(32),
    ];
    const sim = await simulate(rows, PATROL);
    const start = sim.chaserPosition(0);
    const events = run(sim, IDLE, 240);
    expect(sim.chaserPosition(0).x).toBeLessThan(start.x);
    expect(events.some((e) => e.type === "destroyed" || e.type === "restarted")).toBe(true);
  });

  it("doesn't see through black ink, and turns at the wall", async () => {
    const rows = [
      "",
      "..........k",
      "..........k",
      "..gg......k.......rr",
      "..gg......k.......rr",
      "..gg......k",
      "k".repeat(32),
    ];
    const sim = await simulate(rows, PATROL);
    const xs: number[] = [];
    for (let i = 0; i < 900; i++) {
      sim.step(IDLE);
      expect(sim.events.some((e) => e.type === "destroyed")).toBe(false);
      xs.push(sim.chaserPosition(0).x);
    }
    // It walked up to the wall (right side at x = 5.5) without passing it,
    // then turned and walked right again.
    const nearest = Math.min(...xs);
    expect(nearest).toBeGreaterThan(5.5);
    expect(nearest).toBeLessThan(7);
    expect(xs.at(-1)).toBeGreaterThan(nearest + 1);
  });

  it("comes back where it was drawn after falling off the bottom", async () => {
    const rows = ["", "...........rr", "...........rr", "", "", "", "", "gg", "gg", "gg", "kkkk"];
    const sim = await simulate(rows, PATROL);
    const start = sim.chaserPosition(0);
    let back = false;
    for (let i = 1; i < 400 && !back; i++) {
      sim.step(IDLE);
      const at = sim.chaserPosition(0);
      back = i > 10 && at.x === start.x && at.y === start.y;
    }
    expect(back).toBe(true);
  });
});

describe("red that patrols in Maze", () => {
  it("walks left and right without falling", async () => {
    const rows = ["", "", "", "...........rr", "...........rr", "", "", "", "gg", "gg", "", ""];
    const sim = await simulate(rows, { ...MAZE_RULES, redMoves: "patrols" });
    const start = sim.chaserPosition(0);
    const xs: number[] = [];
    for (let i = 0; i < 2000; i++) {
      sim.step(IDLE);
      xs.push(sim.chaserPosition(0).x);
    }
    expect(sim.chaserPosition(0).y).toBe(start.y);
    // From wall to wall: the page is 16 units wide.
    expect(Math.max(...xs)).toBeGreaterThan(15);
    expect(Math.min(...xs)).toBeLessThan(1);
  });
});

describe("gameName", () => {
  it("names each game the way the picker does", () => {
    expect(gameName(undefined, undefined)).toBe("Jump");
    expect(gameName("platformer", MAZE_RULES)).toBe("Maze");
    expect(gameName("slingshot", undefined)).toBe("Throw");
    expect(gameName("herd", undefined)).toBe("Herd");
    expect(gameName("platformer", { ...JUMP_RULES, red: "sendsBack" })).toBe("My rules");
  });
});
