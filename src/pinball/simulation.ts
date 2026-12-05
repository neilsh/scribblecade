import {
  ColliderDesc,
  RigidBodyDesc,
  RigidBodyType,
  World,
  init as initRapier,
} from "@dimforge/rapier2d-deterministic-compat";
import type { Collider, RigidBody } from "@dimforge/rapier2d-deterministic-compat";
import type { Box } from "../platformer/compile";
import { PAGE_LONG_EDGE, STEPS_PER_SECOND } from "../platformer/tuning";
import { TRANSFORM_STRIDE } from "../scene/scene";
import type { InkShape } from "../slingshot/compile";
import type { Vector } from "../slingshot/simulation";
import type { Flipper, PinballLevel } from "./compile";

const DT = 1 / STEPS_PER_SECOND;
/** Gravity down the table, in world units per second squared: gentler than a fall. */
const GRAVITY = 0.9 * PAGE_LONG_EDGE;
/** No ball goes faster than this, in world units per second, so thin strokes stop it. */
const MAX_SPEED = 2.5 * PAGE_LONG_EDGE;
/** The longest pull that counts, in world units: a fifth of the page's long edge, as in Golf. */
export const MAX_PULL = 0.2 * PAGE_LONG_EDGE;
/** A full pull sends a ball straight up about the page's long edge. */
const LAUNCH_SPEED = Math.sqrt(2 * GRAVITY * PAGE_LONG_EDGE);
/** How fast a bumper sends a ball away. */
const BUMP_SPEED = 1.1 * PAGE_LONG_EDGE;
/** A ball bumped waits this many ticks before a bumper kicks it again. */
const BUMP_COOLDOWN = Math.round(0.1 * STEPS_PER_SECOND);
/** How far up a flipper swings from where it was drawn, in radians. */
const FLIP_ANGLE = 0.6;
/** How fast a flipper swings, in radians per second. */
const FLIP_SPEED = 18;
/** A ball's radius stays within these shares of the page's long edge. */
const MIN_RADIUS = 0.012 * PAGE_LONG_EDGE;
const MAX_RADIUS = 0.035 * PAGE_LONG_EDGE;
/** Below the page's bottom by this much, a ball is lost and goes back to its start. */
const OFF_PAGE = 0.05 * PAGE_LONG_EDGE;

/** What the kid does in one tick. */
export interface PinballInput {
  /** Which flippers are held up. */
  readonly left?: boolean;
  readonly right?: boolean;
  /**
   * A pull let go: once every ball waits at its start, all are launched the other
   * way, faster the farther, up to `MAX_PULL` (see `launchVelocity`).
   */
  readonly pull?: Vector;
}

/** Something that happened during a step, for sounds and effects. */
export type PinballEvent =
  /** The waiting balls were launched. */
  | { readonly type: "launched" }
  /**
   * A bumper kicked a ball; (x, y) is where the ball was. `lit` is set the
   * first time that bumper is hit, with `left` bumpers still to light.
   */
  | {
      readonly type: "bumped";
      readonly bumper: number;
      readonly x: number;
      readonly y: number;
      readonly lit?: { readonly left: number };
    }
  /** A ball touched red or fell off the bottom, and waits at its start again; (x, y) is where. */
  | { readonly type: "lost"; readonly ball: number; readonly x: number; readonly y: number }
  /** The last bumper was lit. Nothing more moves. */
  | { readonly type: "won" };

/**
 * The pinball table's headless, fixed-step world (docs/spec.md, Pinball
 * rules table). The same level and the same input at the same ticks always
 * give the same result.
 */
export interface PinballSimulation {
  step(input?: PinballInput): void;
  readonly tick: number;
  /** What happened during the last step. Replaced on every step. */
  readonly events: readonly PinballEvent[];
  /** Whether every ball waits at its start to be launched together. */
  readonly ready: boolean;
  /** Where the first waiting ball sits, for the aim line. */
  readonly launcher: Vector;
  /** Bumpers not hit yet. */
  readonly unlit: number;
  readonly won: boolean;
  /** Whether a bumper (by its index) has been hit. */
  isLit(bumper: number): boolean;
  /** How far each flipper is turned from where it was drawn, in radians. */
  flipperAngle(flipper: number): number;
  /** Puts everything back as drawn. The tick count carries on. */
  restart(): void;
  /**
   * Writes one (id, x, y, angle) entry per moving thing into `out`: the
   * balls (placed by their bounds' center), then the flippers (by their
   * pivot). `out` needs room for `thingCount * TRANSFORM_STRIDE` numbers.
   */
  writeTransforms(out: Float32Array): void;
  readonly thingCount: number;
  free(): void;
}

/** How fast balls launch for a pull: the other way, faster the farther, up to `MAX_PULL`. */
export function launchVelocity(pull: Vector): Vector {
  const length = Math.hypot(pull.x, pull.y);
  if (length === 0) return { x: 0, y: 0 };
  const scale = (-Math.min(length, MAX_PULL) / MAX_PULL) * (LAUNCH_SPEED / length);
  return { x: pull.x * scale, y: pull.y * scale };
}

let physicsReady: Promise<void> | undefined;

interface Ball {
  readonly start: Vector;
  readonly body: RigidBody;
  /** Ticks until a bumper may kick it again. */
  cooldown: number;
}

interface FlipperBody {
  readonly flipper: Flipper;
  readonly body: RigidBody;
  angle: number;
}

type Owner = { readonly kind: "bumper"; readonly index: number } | { readonly kind: "hazard" };

/** Builds the physics world for a compiled table. */
export async function createPinballSimulation(level: PinballLevel): Promise<PinballSimulation> {
  physicsReady ??= initRapier();
  await physicsReady;
  let tick = 0;
  let events: PinballEvent[] = [];
  let world: World;
  let balls: Ball[] = [];
  let flippers: FlipperBody[] = [];
  let lit: boolean[] = [];
  let unlit = 0;
  let won = false;
  let owners = new Map<number, Owner>();
  const bumperCenters = level.bumpers.map((bumper) => center(bumper.bounds));

  const build = (): void => {
    world = new World({ x: 0, y: GRAVITY });
    world.timestep = DT;
    owners = new Map();
    // The left, right and top page edges are walls, as in the platformer.
    const { pageWidth, pageHeight } = level;
    const edges: Box[] = [
      { x: -1, y: -1, width: 1, height: pageHeight + 2 },
      { x: pageWidth, y: -1, width: 1, height: pageHeight + 2 },
      { x: -1, y: -1, width: pageWidth + 2, height: 1 },
    ];
    for (const box of [...edges, ...level.walls]) {
      world.createCollider(boxDesc(box, { x: 0, y: 0 }).setRestitution(0.3).setFriction(0.1));
    }
    for (const box of level.hazards) {
      // Solid, not a sensor, so continuous collision stops a fast ball at
      // thin red as at thin black, and the contact loses it.
      const collider = world.createCollider(boxDesc(box, { x: 0, y: 0 }));
      owners.set(collider.handle, { kind: "hazard" });
    }
    level.bumpers.forEach((bumper, index) => {
      for (const box of bumper.boxes) {
        const collider = world.createCollider(boxDesc(box, { x: 0, y: 0 }).setRestitution(0.5));
        owners.set(collider.handle, { kind: "bumper", index });
      }
    });
    flippers = level.flippers.map((flipper) => {
      const body = world.createRigidBody(
        RigidBodyDesc.kinematicPositionBased().setTranslation(flipper.pivot.x, flipper.pivot.y),
      );
      for (const box of flipper.boxes) {
        world.createCollider(
          boxDesc(box, flipper.pivot).setRestitution(0.2).setFriction(0.3),
          body,
        );
      }
      return { flipper, body, angle: 0 };
    });
    // Each ball waits, fixed, at its start until launched.
    balls = level.balls.map((shape) => {
      const start = center(shape.bounds);
      const body = world.createRigidBody(
        RigidBodyDesc.fixed().setTranslation(start.x, start.y).setCcdEnabled(true),
      );
      world.createCollider(
        ColliderDesc.ball(radiusOf(shape)).setRestitution(0.4).setFriction(0.1),
        body,
      );
      return { start, body, cooldown: 0 };
    });
    lit = level.bumpers.map(() => false);
    unlit = level.bumpers.length;
    won = false;
  };

  const waiting = (): Ball[] => balls.filter((ball) => ball.body.isFixed());

  const launch = (pull: Vector): void => {
    const velocity = launchVelocity(pull);
    const ready = waiting();
    if ((velocity.x === 0 && velocity.y === 0) || ready.length !== balls.length) return;
    for (const ball of ready) {
      ball.body.setBodyType(RigidBodyType.Dynamic, true);
      ball.body.recomputeMassPropertiesFromColliders();
      ball.body.setLinvel(velocity, true);
    }
    events.push({ type: "launched" });
  };

  const lose = (ball: Ball, index: number, at: Vector): void => {
    ball.body.setBodyType(RigidBodyType.Fixed, true);
    ball.body.setTranslation(ball.start, true);
    ball.body.setLinvel({ x: 0, y: 0 }, true);
    ball.body.setAngvel(0, true);
    ball.body.setRotation(0, true);
    ball.cooldown = 0;
    events.push({ type: "lost", ball: index, x: at.x, y: at.y });
  };

  const bump = (ball: Ball, index: number): void => {
    const at = ball.body.translation();
    const from = bumperCenters[index] ?? at;
    const dx = at.x - from.x;
    const dy = at.y - from.y;
    const length = Math.hypot(dx, dy) || 1;
    ball.body.setLinvel({ x: (dx / length) * BUMP_SPEED, y: (dy / length) * BUMP_SPEED }, true);
    ball.cooldown = BUMP_COOLDOWN;
    if (lit[index]) {
      events.push({ type: "bumped", bumper: index, x: at.x, y: at.y });
      return;
    }
    lit[index] = true;
    unlit -= 1;
    events.push({ type: "bumped", bumper: index, x: at.x, y: at.y, lit: { left: unlit } });
    if (unlit === 0) {
      won = true;
      events.push({ type: "won" });
    }
  };

  const touching = (a: Collider, b: Collider): boolean => {
    let touches = false;
    world.contactPair(a, b, (manifold) => {
      for (let i = 0; i < manifold.numContacts(); i++) {
        if (manifold.contactDist(i) < 0.01) touches = true;
      }
    });
    return touches;
  };

  build();

  const sim: PinballSimulation = {
    step(input) {
      events = [];
      tick += 1;
      if (won) return;
      if (input?.pull) launch(input.pull);
      for (const flip of flippers) {
        const held = flip.flipper.side === "left" ? input?.left : input?.right;
        // Up is anticlockwise on the left and clockwise on the right; y points down.
        const up = flip.flipper.side === "left" ? -FLIP_ANGLE : FLIP_ANGLE;
        const goal = held ? up : 0;
        const turn = FLIP_SPEED * DT;
        flip.angle += Math.max(-turn, Math.min(turn, goal - flip.angle));
        flip.body.setNextKinematicRotation(flip.angle);
      }
      world.step();
      balls.forEach((ball, index) => {
        if (won || ball.body.isFixed()) return;
        const collider = ball.body.collider(0);
        if (ball.cooldown > 0) ball.cooldown -= 1;
        let burned = false;
        world.contactPairsWith(collider, (other) => {
          const owner = owners.get(other.handle);
          if (!owner || !touching(collider, other)) return;
          if (owner.kind === "hazard") burned = true;
          else if (ball.cooldown === 0 && !burned) bump(ball, owner.index);
        });
        const at = ball.body.translation();
        // oxlint-disable-next-line typescript/no-unnecessary-condition -- the callback above may have set it
        if (burned) {
          lose(ball, index, at);
          return;
        }
        if (at.y > level.pageHeight + OFF_PAGE) {
          lose(ball, index, { x: at.x, y: level.pageHeight });
          return;
        }
        const velocity = ball.body.linvel();
        const speed = Math.hypot(velocity.x, velocity.y);
        if (speed > MAX_SPEED) {
          const scale = MAX_SPEED / speed;
          ball.body.setLinvel({ x: velocity.x * scale, y: velocity.y * scale }, true);
        }
      });
    },
    get tick() {
      return tick;
    },
    get events() {
      return events;
    },
    get ready() {
      // Only once every ball is down, so a touch still works the flippers
      // while any ball is in play.
      return !won && balls.length > 0 && waiting().length === balls.length;
    },
    get launcher() {
      return waiting()[0]?.start ?? { x: 0, y: 0 };
    },
    get unlit() {
      return unlit;
    },
    get won() {
      return won;
    },
    isLit(bumper) {
      return lit[bumper] ?? false;
    },
    flipperAngle(flipper) {
      return flippers[flipper]?.angle ?? 0;
    },
    restart() {
      world.free();
      build();
    },
    writeTransforms(out) {
      let id = 0;
      const write = (x: number, y: number, angle: number): void => {
        const base = id * TRANSFORM_STRIDE;
        out[base] = id;
        out[base + 1] = x;
        out[base + 2] = y;
        out[base + 3] = angle;
        id += 1;
      };
      for (const ball of balls) {
        const at = ball.body.translation();
        write(at.x, at.y, ball.body.rotation());
      }
      for (const flip of flippers) write(flip.flipper.pivot.x, flip.flipper.pivot.y, flip.angle);
    },
    thingCount: level.balls.length + level.flippers.length,
    free() {
      world.free();
    },
  };
  return sim;
}

/** A ball's radius: half its drawing's smaller side, kept to a playable size. */
function radiusOf(shape: InkShape): number {
  const half = Math.min(shape.bounds.width, shape.bounds.height) / 2;
  return Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, half));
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
