import {
  ColliderDesc,
  RigidBodyDesc,
  World,
  init as initRapier,
} from "@dimforge/rapier2d-deterministic-compat";
import type { Collider, RigidBody } from "@dimforge/rapier2d-deterministic-compat";
import type { Box } from "../platformer/compile";
import { PAGE_LONG_EDGE, STEPS_PER_SECOND } from "../platformer/tuning";
import { TRANSFORM_STRIDE } from "../scene/scene";
import type { InkShape } from "../slingshot/compile";
import type { Flipper, PinballLevel } from "./compile";

const DT = 1 / STEPS_PER_SECOND;
/** Gravity down the table, in world units per second squared: gentler than a fall. */
const GRAVITY = 0.9 * PAGE_LONG_EDGE;
/** No ball goes faster than this, in world units per second, so thin strokes stop it. */
const MAX_SPEED = 2.5 * PAGE_LONG_EDGE;
/** How fast a bumper sends a ball away. */
const BUMP_SPEED = 1.1 * PAGE_LONG_EDGE;
/** A ball bumped waits this many ticks before the same bumper kicks it again. */
const BUMP_COOLDOWN = Math.round(0.1 * STEPS_PER_SECOND);
/** How far up a flipper swings from where it was drawn, in radians. */
const FLIP_ANGLE = 0.6;
/** How fast a flipper swings, in radians per second. */
const FLIP_SPEED = 18;
/** A ball's radius stays within these shares of the page's long edge. */
const MIN_RADIUS = 0.012 * PAGE_LONG_EDGE;
const MAX_RADIUS = 0.035 * PAGE_LONG_EDGE;
/** Below the page's bottom by this much, a ball is lost and comes back to its start. */
const OFF_PAGE = 0.05 * PAGE_LONG_EDGE;

/** A point in world units. */
interface Vector {
  readonly x: number;
  readonly y: number;
}

/** Which flippers the kid is holding up. */
export interface FlipperInput {
  readonly left: boolean;
  readonly right: boolean;
}

/** Something that happened during a step, for sounds and effects. */
export type PinballEvent =
  /** A bumper kicked a ball; (x, y) is where the ball was. */
  | { readonly type: "bumped"; readonly ball: number; readonly x: number; readonly y: number }
  /** A ball hit a target; `left` targets remain. (x, y) is where the target was. */
  | {
      readonly type: "hit";
      readonly target: number;
      readonly left: number;
      readonly x: number;
      readonly y: number;
    }
  /** A ball fell off the bottom and is back at its start; (x, y) is where it fell. */
  | { readonly type: "lost"; readonly ball: number; readonly x: number; readonly y: number }
  /** The last target was hit. Nothing more moves. */
  | { readonly type: "won" };

/**
 * The pinball table's headless, fixed-step world (docs/spec.md, Pinball
 * rules table). The same level and the same input at the same ticks always
 * give the same result.
 */
export interface PinballSimulation {
  /** Advances one tick with the flippers held as `input` says. */
  step(input?: FlipperInput): void;
  readonly tick: number;
  /** What happened during the last step. Replaced on every step. */
  readonly events: readonly PinballEvent[];
  readonly targetsLeft: number;
  readonly won: boolean;
  /** Whether a target (by its transform id) is still up; balls and flippers always are. */
  inPlay(id: number): boolean;
  /** How far each flipper is turned from where it was drawn, in radians. */
  flipperAngle(flipper: number): number;
  /** Puts everything back as drawn. The tick count carries on. */
  restart(): void;
  /**
   * Writes one (id, x, y, angle) entry per thing into `out`: the balls,
   * then the flippers, then the targets, each with its place in that order
   * as its id. A ball is placed by its bounds' center, a flipper by its
   * pivot. `out` needs room for `thingCount * TRANSFORM_STRIDE` numbers.
   */
  writeTransforms(out: Float32Array): void;
  readonly thingCount: number;
  free(): void;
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

type Owner =
  | { readonly kind: "bumper"; readonly center: Vector }
  | { readonly kind: "target"; readonly index: number };

/** Builds the physics world for a compiled table. */
export async function createPinballSimulation(level: PinballLevel): Promise<PinballSimulation> {
  physicsReady ??= initRapier();
  await physicsReady;
  let tick = 0;
  let events: PinballEvent[] = [];
  let world: World;
  let balls: Ball[] = [];
  let flippers: FlipperBody[] = [];
  let targetUp: boolean[] = [];
  let targetsLeft = 0;
  let won = false;
  let owners = new Map<number, Owner>();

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
    for (const bumper of level.bumpers) {
      const owner: Owner = { kind: "bumper", center: center(bumper.bounds) };
      for (const box of bumper.boxes) {
        const collider = world.createCollider(boxDesc(box, { x: 0, y: 0 }).setRestitution(0.5));
        owners.set(collider.handle, owner);
      }
    }
    level.targets.forEach((target, index) => {
      for (const box of target.boxes) {
        const collider = world.createCollider(boxDesc(box, { x: 0, y: 0 }).setSensor(true));
        owners.set(collider.handle, { kind: "target", index });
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
    balls = level.balls.map((shape) => {
      const start = center(shape.bounds);
      const body = world.createRigidBody(
        RigidBodyDesc.dynamic().setTranslation(start.x, start.y).setCcdEnabled(true),
      );
      world.createCollider(
        ColliderDesc.ball(radiusOf(shape)).setRestitution(0.4).setFriction(0.1),
        body,
      );
      return { start, body, cooldown: 0 };
    });
    targetUp = level.targets.map(() => true);
    targetsLeft = level.targets.length;
    won = false;
  };

  const hitTarget = (index: number): void => {
    if (!targetUp[index] || won) return;
    targetUp[index] = false;
    targetsLeft -= 1;
    const target = level.targets[index];
    const at = target ? center(target.bounds) : { x: 0, y: 0 };
    events.push({ type: "hit", target: index, left: targetsLeft, x: at.x, y: at.y });
    if (targetsLeft === 0) {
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
        const collider = ball.body.collider(0);
        if (ball.cooldown > 0) ball.cooldown -= 1;
        world.contactPairsWith(collider, (other) => {
          const owner = owners.get(other.handle);
          if (owner?.kind !== "bumper" || ball.cooldown > 0 || !touching(collider, other)) return;
          const at = ball.body.translation();
          const dx = at.x - owner.center.x;
          const dy = at.y - owner.center.y;
          const length = Math.hypot(dx, dy) || 1;
          ball.body.setLinvel(
            { x: (dx / length) * BUMP_SPEED, y: (dy / length) * BUMP_SPEED },
            true,
          );
          ball.cooldown = BUMP_COOLDOWN;
          events.push({ type: "bumped", ball: index, x: at.x, y: at.y });
        });
        world.intersectionPairsWith(collider, (other) => {
          const owner = owners.get(other.handle);
          if (owner?.kind === "target") hitTarget(owner.index);
        });
        const velocity = ball.body.linvel();
        const speed = Math.hypot(velocity.x, velocity.y);
        if (speed > MAX_SPEED) {
          const scale = MAX_SPEED / speed;
          ball.body.setLinvel({ x: velocity.x * scale, y: velocity.y * scale }, true);
        }
        const at = ball.body.translation();
        if (at.y > level.pageHeight + OFF_PAGE) {
          ball.body.setTranslation(ball.start, true);
          ball.body.setLinvel({ x: 0, y: 0 }, true);
          ball.body.setAngvel(0, true);
          ball.cooldown = 0;
          events.push({ type: "lost", ball: index, x: at.x, y: level.pageHeight });
        }
      });
    },
    get tick() {
      return tick;
    },
    get events() {
      return events;
    },
    get targetsLeft() {
      return targetsLeft;
    },
    get won() {
      return won;
    },
    inPlay(id) {
      const target = id - balls.length - flippers.length;
      return target < 0 ? id >= 0 : (targetUp[target] ?? false);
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
      for (const target of level.targets) {
        const at = center(target.bounds);
        write(at.x, at.y, 0);
      }
    },
    thingCount: level.balls.length + level.flippers.length + level.targets.length,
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
