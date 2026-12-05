import {
  ColliderDesc,
  RigidBodyDesc,
  World,
  init as initRapier,
} from "@dimforge/rapier2d-deterministic-compat";
import type { RigidBody } from "@dimforge/rapier2d-deterministic-compat";
import type { Box } from "../platformer/compile";
import { PAGE_LONG_EDGE, STEPS_PER_SECOND } from "../platformer/tuning";
import { TRANSFORM_STRIDE } from "../scene/scene";
import type { InkShape } from "../slingshot/compile";
import type { Vector } from "../slingshot/simulation";
import type { GolfLevel } from "./compile";

const DT = 1 / STEPS_PER_SECOND;
/** The longest pull that counts, in world units: a fifth of the page's long edge, as in Throw. */
export const MAX_PULL = 0.2 * PAGE_LONG_EDGE;
/** How fast a rolling ball slows down (Rapier linear damping, per second). */
const BALL_DAMPING = 1.2;
/** Blocks slide less far than the ball. */
const BLOCK_DAMPING = 4;
/** A full pull rolls the ball about one page long edge on open paper. */
const MAX_SPEED = PAGE_LONG_EDGE * BALL_DAMPING;
/** The ball's radius, in world units, whatever size it was drawn. */
const MIN_RADIUS = 0.01 * PAGE_LONG_EDGE;
const MAX_RADIUS = 0.04 * PAGE_LONG_EDGE;
/** Slower than this, in world units per second, the ball is nearly stopped. */
const STOP_SPEED = 0.02 * PAGE_LONG_EDGE;
/** Nearly stopped this long, the ball stops and can be hit again. */
const STOP_TICKS = Math.round(0.25 * STEPS_PER_SECOND);
/** Over a hole slower than this, the ball drops in; faster, it rolls over. */
const SINK_SPEED = 0.5 * PAGE_LONG_EDGE;
/** How thick the walls around the page are. */
const EDGE = 1;

/** Something that happened during a step, for sounds and effects. */
export type GolfEvent =
  /** The ball was hit; `strokes` counts this one. */
  | { readonly type: "hit"; readonly strokes: number }
  /** The ball rolled into water and went back; `strokes` counts the extra one. (x, y) is where it sank. */
  | { readonly type: "splash"; readonly strokes: number; readonly x: number; readonly y: number }
  /** The ball stopped and can be hit again. */
  | { readonly type: "ready" }
  /** The ball dropped into hole `hole` at (x, y), in `strokes` strokes. */
  | {
      readonly type: "sunk";
      readonly hole: number;
      readonly strokes: number;
      readonly x: number;
      readonly y: number;
    };

/**
 * Golf's headless, fixed-step world (docs/spec.md, Golf rules table). The
 * same level and the same hits at the same ticks always give the same
 * result.
 */
export interface GolfSimulation {
  /**
   * Advances one tick. With `pull`, and the ball ready, hits it: it rolls
   * the other way, faster the farther it was pulled (see `hitVelocity`).
   */
  step(pull?: Vector): void;
  readonly tick: number;
  /** What happened during the last step. Replaced on every step. */
  readonly events: readonly GolfEvent[];
  /** Whether the ball has stopped and can be hit. */
  readonly ready: boolean;
  /** Where the ball is now. */
  readonly ball: Vector;
  readonly strokes: number;
  readonly won: boolean;
  /** Puts everything back as drawn, with no strokes. The tick count carries on. */
  restart(): void;
  /**
   * Writes one (id, x, y, angle) entry per moving thing into `out`: the
   * ball (if any), then the blocks, then the holes.
   */
  writeTransforms(out: Float32Array): void;
  readonly thingCount: number;
  free(): void;
}

/** How fast the ball rolls for a pull: the other way, faster the farther, up to `MAX_PULL`. */
function hitVelocity(pull: Vector): Vector {
  const length = Math.hypot(pull.x, pull.y);
  if (length === 0) return { x: 0, y: 0 };
  const scale = (-Math.min(length, MAX_PULL) / MAX_PULL) * (MAX_SPEED / length);
  return { x: pull.x * scale, y: pull.y * scale };
}

let physicsReady: Promise<void> | undefined;

/** Builds the physics world for a compiled course. */
export async function createGolfSimulation(level: GolfLevel): Promise<GolfSimulation> {
  physicsReady ??= initRapier();
  await physicsReady;
  const ballStart = level.ball ? center(level.ball.bounds) : { x: 0, y: 0 };
  const radius = level.ball
    ? clamp(Math.min(level.ball.bounds.width, level.ball.bounds.height) / 2, MIN_RADIUS, MAX_RADIUS)
    : MIN_RADIUS;
  let tick = 0;
  let events: GolfEvent[] = [];
  let world: World;
  let ball: RigidBody | undefined;
  let blocks: RigidBody[] = [];
  let lastSpot = ballStart;
  let rolling = false;
  /** Whether the ball has been off water since it was last hit. */
  let dryOnce = true;
  let slowTicks = 0;
  let strokes = 0;
  let won = false;

  const build = (): void => {
    world = new World({ x: 0, y: 0 });
    world.timestep = DT;
    for (const box of level.walls) world.createCollider(boxDesc(box, { x: 0, y: 0 }));
    // The page's edges are walls.
    const { pageWidth: w, pageHeight: h } = level;
    for (const box of [
      { x: -EDGE, y: -EDGE, width: w + 2 * EDGE, height: EDGE },
      { x: -EDGE, y: h, width: w + 2 * EDGE, height: EDGE },
      { x: -EDGE, y: 0, width: EDGE, height: h },
      { x: w, y: 0, width: EDGE, height: h },
    ]) {
      world.createCollider(boxDesc(box, { x: 0, y: 0 }));
    }
    blocks = level.blocks.map((shape) => makeBlock(shape));
    ball = undefined;
    if (level.ball) {
      ball = world.createRigidBody(
        RigidBodyDesc.dynamic()
          .setTranslation(ballStart.x, ballStart.y)
          .setLinearDamping(BALL_DAMPING)
          .lockRotations()
          .setCcdEnabled(true),
      );
      world.createCollider(
        ColliderDesc.ball(radius).setRestitution(0.7).setFriction(0).setDensity(1),
        ball,
      );
    }
    lastSpot = ballStart;
    rolling = false;
    slowTicks = 0;
    strokes = 0;
    won = false;
  };

  const makeBlock = (shape: InkShape): RigidBody => {
    const start = center(shape.bounds);
    const body = world.createRigidBody(
      RigidBodyDesc.dynamic()
        .setTranslation(start.x, start.y)
        .setLinearDamping(BLOCK_DAMPING)
        .setAngularDamping(BLOCK_DAMPING),
    );
    for (const box of shape.boxes) {
      world.createCollider(boxDesc(box, start).setRestitution(0.3).setFriction(0), body);
    }
    return body;
  };

  build();

  const sim: GolfSimulation = {
    step(pull) {
      events = [];
      tick += 1;
      if (won || !ball) return;
      if (pull && !rolling) {
        const velocity = hitVelocity(pull);
        if (velocity.x !== 0 || velocity.y !== 0) {
          lastSpot = ball.translation();
          dryOnce = !inside(level.water, lastSpot);
          ball.setLinvel(velocity, true);
          rolling = true;
          slowTicks = 0;
          strokes += 1;
          events.push({ type: "hit", strokes });
        }
      }
      world.step();
      const at = ball.translation();
      const velocity = ball.linvel();
      const speed = Math.hypot(velocity.x, velocity.y);
      // A block can knock a stopped ball: it rolls again.
      if (!rolling) {
        if (speed < STOP_SPEED) return;
        rolling = true;
        slowTicks = 0;
      }
      const wet = inside(level.water, at);
      // A ball hit from water only splashes once it has been on dry paper.
      if (!wet) dryOnce = true;
      if (wet && dryOnce) {
        strokes += 1;
        events.push({ type: "splash", strokes, x: at.x, y: at.y });
        ball.setTranslation(lastSpot, true);
        ball.setLinvel({ x: 0, y: 0 }, true);
        rolling = false;
        events.push({ type: "ready" });
        return;
      }
      const hole = level.holes.findIndex((shape) => inside(shape.boxes, at));
      if (hole >= 0 && speed < SINK_SPEED) {
        won = true;
        rolling = false;
        ball.setLinvel({ x: 0, y: 0 }, true);
        events.push({ type: "sunk", hole, strokes, x: at.x, y: at.y });
        return;
      }
      slowTicks = speed < STOP_SPEED ? slowTicks + 1 : 0;
      if (slowTicks >= STOP_TICKS) {
        ball.setLinvel({ x: 0, y: 0 }, true);
        rolling = false;
        events.push({ type: "ready" });
      }
    },
    get tick() {
      return tick;
    },
    get events() {
      return events;
    },
    get ready() {
      return ball !== undefined && !won && !rolling;
    },
    get ball() {
      return ball ? ball.translation() : ballStart;
    },
    get strokes() {
      return strokes;
    },
    get won() {
      return won;
    },
    restart() {
      world.free();
      build();
    },
    writeTransforms(out) {
      let id = 0;
      const put = (at: Vector, angle: number): void => {
        const base = id * TRANSFORM_STRIDE;
        out[base] = id;
        out[base + 1] = at.x;
        out[base + 2] = at.y;
        out[base + 3] = angle;
        id += 1;
      };
      if (ball) put(ball.translation(), 0);
      for (const block of blocks) put(block.translation(), block.rotation());
      for (const hole of level.holes) put(center(hole.bounds), 0);
    },
    thingCount: (level.ball ? 1 : 0) + level.blocks.length + level.holes.length,
    free() {
      world.free();
    },
  };
  return sim;
}

/** A collider for `box`, placed relative to its body's `origin`. */
function boxDesc(box: Box, origin: Vector): ColliderDesc {
  return ColliderDesc.cuboid(box.width / 2, box.height / 2).setTranslation(
    box.x + box.width / 2 - origin.x,
    box.y + box.height / 2 - origin.y,
  );
}

function center(box: Box): Vector {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** Whether `at` is inside any of `boxes`. */
function inside(boxes: readonly Box[], at: Vector): boolean {
  return boxes.some(
    (box) =>
      at.x >= box.x && at.x <= box.x + box.width && at.y >= box.y && at.y <= box.y + box.height,
  );
}
