/* oxlint-disable vitest/expect-expect, vitest/valid-title, no-await-in-loop, no-console, typescript/no-unnecessary-type-assertion -- spike (issue #9): these runs print a comparison report and assert nothing; the file is removed once a controller is picked. */
import { afterEach, describe, it } from "vitest";
import { levelMapFromRows } from "../level/level-map";
import type { Actions } from "./actions";
import { noActions } from "./actions";
import { compilePlatformer } from "./compile";
import { createPlatformerSimulation, type HeroController } from "./simulation";

let width = 32;
const pad = (row: string): string => row.padEnd(width, ".");
const RIGHT: Actions = { left: false, right: true, jump: false };
const JUMP: Actions = { left: false, right: false, jump: true };
const RIGHT_JUMP: Actions = { left: false, right: true, jump: true };
const IDLE = noActions();
const HALF_W = 0.48;
const HALF_H = 0.72;

const frees: (() => void)[] = [];
afterEach(() => {
  for (const f of frees.splice(0)) f();
});

async function run(
  rows: string[],
  hero: HeroController,
  script: [number, Actions][],
  lockPushables = false,
) {
  const sim = await createPlatformerSimulation(compilePlatformer(levelMapFromRows(rows.map(pad))), {
    hero,
    pushables: true,
    lockPushables,
  });
  frees.push(() => {
    sim.free();
  });
  const path: { x: number; y: number }[] = [];
  const boxes: { x: number; y: number }[] = [];
  let ms = 0;
  for (const [n, a] of script)
    for (let i = 0; i < n; i++) {
      const t = performance.now();
      sim.step(a);
      ms += performance.now() - t;
      path.push(sim.heroPosition(0));
      try {
        boxes.push(sim.pushablePosition(0));
      } catch {
        // no pushable
      }
    }
  return { sim, path, boxes, ms };
}

/**
 * Rising stairs on a 128-wide map (a cell is 0.125 units, a ninth of the
 * hero's height): each step `rise` cells up every `run` cells, like a drawn
 * slope read into cells. The hero is 8 x 12 cells on a flat start.
 */
function stairs(rise: number, runCells: number, scale = 1): string[] {
  const rows = 100 * scale;
  const height = (x: number) =>
    x < 24 * scale ? 0 : Math.floor((x - 24 * scale) / runCells) * rise;
  const out: string[] = [];
  for (let y = 0; y < rows; y++) {
    let row = "";
    for (let x = 0; x < 128 * scale; x++) {
      const ground = rows - 1 - y < height(x) + 1;
      const hero = x >= 8 * scale && x < 16 * scale && y >= rows - 1 - 12 * scale && y < rows - 1;
      row += ground ? "k" : hero ? "g" : ".";
    }
    out.push(row);
  }
  return out;
}

const r = (v: number) => Math.round(v * 1000) / 1000;
const results: Record<string, Record<string, unknown>> = {};
const record = (hero: string, key: string, value: unknown) => {
  results[hero] ??= {};
  (results[hero] as Record<string, unknown>)[key] = value;
};

describe.each(["kinematic", "dynamic"] as const)("controller spike: %s", (hero) => {
  it("jump height", async () => {
    const { path } = await run(
      ["", "", "", "", "", "", "", "", "", "..gg", "..gg", "..gg", "k".repeat(32)],
      hero,
      [
        [20, IDLE],
        [60, JUMP],
      ],
    );
    const rest = path[19]?.y ?? 0;
    record(hero, "jump rise (target 2.56)", r(rest - Math.min(...path.map((p) => p.y))));
    const second = await run(
      ["", "", "", "", "", "", "", "", "", "..gg", "..gg", "..gg", "k".repeat(32)],
      hero,
      [
        [20, IDLE],
        [30, JUMP],
        [30, IDLE],
        [30, JUMP],
      ],
    );
    const tail = second.path.slice(80);
    record(hero, "2nd jump rise", r(rest - Math.min(...tail.map((p) => p.y))));
  });

  for (const [rise, runCells, name] of [
    [1, 4, "slope 14°"],
    [1, 2, "slope 27°"],
    [1, 1, "slope 45°"],
    [2, 1, "slope 63°"],
  ] as const) {
    it(name, async () => {
      const level = stairs(rise, runCells);
      width = 128;
      const { path } = await run(level, hero, [[120, RIGHT]]);
      record(hero, `${name}: x after 2 s walking (free: 1.5 + 11.2)`, r(path.at(-1)?.x ?? 0));
      const idle = await run(level, hero, [
        [90, RIGHT],
        [120, IDLE],
      ]);
      const a = idle.path[95];
      const b = idle.path.at(-1);
      width = 32;
      record(
        hero,
        `${name}: drift idle 2 s`,
        r(Math.hypot((b?.x ?? 0) - (a?.x ?? 0), (b?.y ?? 0) - (a?.y ?? 0))),
      );
    });
  }

  it("slopes at 512 cells", async () => {
    width = 512;
    for (const [rise, runCells, name] of [
      [1, 2, "512: slope 27°"],
      [1, 1, "512: slope 45°"],
      [2, 1, "512: slope 63°"],
    ] as const) {
      const { path } = await run(stairs(rise, runCells, 4), hero, [[120, RIGHT]]);
      record(hero, `${name}: x after 2 s walking`, r(path.at(-1)?.x ?? 0));
    }
    width = 32;
  });

  it("wall and ceiling overlap", async () => {
    const wall = [
      "........kk",
      "........kk",
      "........kk",
      "........kk",
      "........kk",
      "........kk",
      "..gg....kk",
      "..gg....kk",
      "..gg....kk",
      "k".repeat(32),
    ];
    const { path } = await run(wall, hero, [[60, RIGHT_JUMP]]);
    record(hero, "max overlap into wall", r(Math.max(...path.map((p) => p.x + HALF_W - 4))));
    const low = ["", "kkkkkkkkkk", "", "", "", "..gg", "..gg", "..gg", "k".repeat(32)];
    const c = await run(low, hero, [
      [10, IDLE],
      [40, JUMP],
    ]);
    record(hero, "max overlap into ceiling", r(Math.max(...c.path.map((p) => 1 - (p.y - HALF_H)))));
  });

  it("push a small and a big purple box", async () => {
    const small = ["", "", "", "", "", "..gg..pp", "..gg..pp", "..gg....", "k".repeat(32)];
    const s = await run(small, hero, [
      [30, IDLE],
      [120, RIGHT],
    ]);
    record(hero, "small box moved in 2 s", r((s.boxes.at(-1)?.x ?? 0) - (s.boxes[29]?.x ?? 0)));
    record(
      hero,
      "hero moved in 2 s (free: 11.2)",
      r((s.path.at(-1)?.x ?? 0) - (s.path[29]?.x ?? 0)),
    );
    const big = [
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
    const b = await run(big, hero, [
      [30, IDLE],
      [120, RIGHT],
    ]);
    record(hero, "big box moved in 2 s", r((b.boxes.at(-1)?.x ?? 0) - (b.boxes[29]?.x ?? 0)));
  });

  for (const lock of [false, true]) {
    it(`push boxes, ${lock ? "boxes can't tip" : "boxes can tip"}`, async () => {
      const tag = lock ? "locked box" : "free box";
      const small = ["", "", "", "", "", "..gg..pp", "..gg..pp", "..gg....", "k".repeat(32)];
      const big = [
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
      for (const [name, level] of [
        ["small", small],
        ["8x", big],
      ] as const) {
        const { path, boxes } = await run(
          [...level],
          hero,
          [
            [30, IDLE],
            [150, RIGHT],
          ],
          lock,
        );
        const rest = path[29]?.y ?? 0;
        // Box speed over the second second of pushing.
        const speed = (boxes[149]?.x ?? 0) - (boxes[89]?.x ?? 0);
        record(hero, `${tag} ${name}: box speed, 2nd second`, r(speed));
        record(
          hero,
          `${tag} ${name}: hero rose while pushing`,
          r(rest - Math.min(...path.slice(30).map((p) => p.y))),
        );
      }
    });
  }

  it("box falls on the hero", async () => {
    const level = ["..pp", "..pp", "", "", "", "..gg", "..gg", "..gg", "k".repeat(32)];
    const { path, boxes } = await run(level, hero, [[120, IDLE]]);
    record(hero, "falling box: hero pushed down by", r((path.at(-1)?.y ?? 0) - (path[0]?.y ?? 0)));
    record(hero, "falling box: box rests at y (on head ~ 1.0)", r(boxes.at(-1)?.y ?? 0));
    const walk = await run(level, hero, [
      [60, IDLE],
      [60, RIGHT],
    ]);
    record(
      hero,
      "falling box: walked out from under it",
      r((walk.path.at(-1)?.x ?? 0) - (walk.path[59]?.x ?? 0)),
    );
  });

  it("jump while walking downhill", async () => {
    // Downhill 45° stairs on a 128-wide map: start high on the left.
    width = 128;
    const rows = 100;
    const level: string[] = [];
    for (let y = 0; y < rows; y++) {
      let row = "";
      for (let x = 0; x < 128; x++) {
        const top = x < 24 ? 40 : Math.min(rows - 2, 40 + (x - 24));
        const isHero = x >= 8 && x < 16 && y >= 28 && y < 40;
        row += y >= top ? "k" : isHero ? "g" : ".";
      }
      level.push(row);
    }
    let jumped = 0;
    let tries = 0;
    for (let at = 40; at <= 100; at += 6) {
      const { path } = await run(level, hero, [
        [at, RIGHT],
        [20, RIGHT_JUMP],
      ]);
      const before = path[at - 1]?.y ?? 0;
      const lowest = Math.min(...path.slice(at).map((p) => p.y));
      tries++;
      if (before - lowest > 0.5) jumped++;
    }
    width = 32;
    record(hero, "downhill 45°: jumps that worked", `${String(jumped)}/${String(tries)}`);
  });

  it("stand on a purple box", async () => {
    const level = ["", "..gg", "..gg", "..gg", "", "", "..pppp", "..pppp", "k".repeat(32)];
    const { path, boxes } = await run(level, hero, [[120, IDLE]]);
    record(
      hero,
      "box under hero moved",
      r(
        Math.hypot(
          (boxes.at(-1)?.x ?? 0) - (boxes[0]?.x ?? 0),
          (boxes.at(-1)?.y ?? 0) - (boxes[0]?.y ?? 0),
        ),
      ),
    );
    record(hero, "hero feet above box top (0 = resting)", r(3 - ((path.at(-1)?.y ?? 0) + HALF_H)));
  });

  it("cost", async () => {
    const level = stairs(1, 2);
    width = 128;
    const { ms } = await run(level, hero, [[600, RIGHT]]);
    width = 32;
    record(hero, "ms per step (simple level)", r(ms / 600));
  });
});

describe("report", () => {
  it("prints", () => {
    console.log(JSON.stringify(results, null, 1));
  });
});
