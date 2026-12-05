import { describe, expect, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import { STEPS_PER_SECOND } from "../platformer/tuning";
import { checkGolf } from "./check";
import { compileGolf } from "./compile";
import { golfScene } from "./scene";
import { createGolfSimulation, type GolfEvent, type GolfSimulation, MAX_PULL } from "./simulation";

/** A 32 by 16 page: half a world unit per cell. */
function page(rows: Record<number, string>): string[] {
  return Array.from({ length: 16 }, (_, y) => (rows[y] ?? "").padEnd(32, "."));
}

/** Steps until the ball can be hit again (or `seconds` pass), hitting `pull` first. */
function run(sim: GolfSimulation, pull?: { x: number; y: number }, seconds = 6): GolfEvent[] {
  const events: GolfEvent[] = [];
  for (let i = 0; i < seconds * STEPS_PER_SECOND; i++) {
    sim.step(i === 0 ? pull : undefined);
    events.push(...sim.events);
    if (i > 0 && (sim.ready || sim.won)) break;
  }
  return events;
}

const RIGHT = { x: -MAX_PULL * 0.6, y: 0 };

describe("golf", () => {
  it("picks the biggest green figure as the ball", () => {
    const level = compileGolf(levelMapFromRows(page({ 2: "g.....ggg", 3: "......ggg" })));
    expect(level.ball?.bounds.x).toBe(3);
    expect(golfScene(level).sprites.map((sprite) => sprite.color)).toEqual(["green"]);
  });

  it("asks for a green ball and a blue hole", () => {
    expect(checkGolf(levelMapFromRows(["...."])).map((p) => p.kind)).toEqual([
      "no-hero",
      "no-goal",
    ]);
    expect(checkGolf(levelMapFromRows(["g.b."]))).toEqual([]);
  });

  it("rolls the ball into the hole and counts the strokes", async () => {
    const sim = await createGolfSimulation(
      compileGolf(levelMapFromRows(page({ 7: "..gg..........bbbb", 8: "..gg..........bbbb" }))),
    );
    expect(sim.ready).toBe(true);
    const events = run(sim, RIGHT);
    expect(events[0]).toEqual({ type: "hit", strokes: 1 });
    expect(events.at(-1)).toMatchObject({ type: "sunk", hole: 0, strokes: 1 });
    expect(sim.won).toBe(true);
    sim.free();
  });

  it("rolls over a hole when hit too hard, bouncing off the walls", async () => {
    const sim = await createGolfSimulation(
      compileGolf(levelMapFromRows(page({ 7: "..gg..bb", 8: "..gg..bb" }))),
    );
    const events = run(sim, { x: -MAX_PULL, y: 0 }, 1);
    expect(events.some((event) => event.type === "sunk")).toBe(false);
    sim.free();
  });

  it("stops at a black wall", async () => {
    const wall = Object.fromEntries(
      Array.from({ length: 16 }, (_, y) => [
        y,
        y === 7 || y === 8 ? "..gg......k....." : "..........k.....",
      ]),
    );
    const sim = await createGolfSimulation(compileGolf(levelMapFromRows(page(wall))));
    run(sim, { x: -MAX_PULL, y: 0 });
    expect(sim.ball.x).toBeLessThan(5);
    sim.free();
  });

  it("puts the ball back and adds a stroke after water", async () => {
    const sim = await createGolfSimulation(
      compileGolf(levelMapFromRows(page({ 7: "..gg....rrrr", 8: "..gg....rrrr" }))),
    );
    const start = sim.ball;
    const events = run(sim, RIGHT);
    expect(events.map((event) => event.type)).toEqual(["hit", "splash", "ready"]);
    expect(sim.strokes).toBe(2);
    expect(sim.ball).toEqual(start);
    expect(sim.ready).toBe(true);
    sim.restart();
    expect(sim.strokes).toBe(0);
    sim.free();
  });

  it("lets a ball drawn on water roll out of it", async () => {
    const sim = await createGolfSimulation(
      compileGolf(levelMapFromRows(page({ 6: "ggg", 7: "grg", 8: "ggg" }))),
    );
    const events = run(sim, RIGHT);
    expect(events.map((event) => event.type)).toEqual(["hit", "ready"]);
    expect(sim.strokes).toBe(1);
    sim.free();
  });

  it("is the same every time for the same hits", async () => {
    const rows = page({ 3: "......pp", 4: "......pp", 7: "..gg", 8: "..gg" });
    const play = async (): Promise<string> => {
      const sim = await createGolfSimulation(compileGolf(levelMapFromRows(rows)));
      run(sim, { x: -MAX_PULL, y: MAX_PULL * 0.4 });
      const out = new Float32Array(sim.thingCount * 4);
      sim.writeTransforms(out);
      sim.free();
      return out.join();
    };
    expect(await play()).toBe(await play());
  });
});
