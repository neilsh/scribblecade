import {
  ColliderDesc,
  RigidBodyDesc,
  RigidBodyType,
  World,
  init as initRapier,
} from "@dimforge/rapier2d-deterministic-compat";
import type { RigidBody } from "@dimforge/rapier2d-deterministic-compat";
import type { Box } from "../platformer/compile";
import { PAGE_LONG_EDGE, STEPS_PER_SECOND } from "../platformer/tuning";
import { TRANSFORM_STRIDE } from "../scene/scene";
import type { InkShape, SlingshotLevel } from "./compile";

const DT = 1 / STEPS_PER_SECOND;
/** Gravity, in page long edges per second squared. */
const GRAVITY = 1.2 * PAGE_LONG_EDGE;
/** The longest pull that counts, in world units: a fifth of the page's long edge. */
export const MAX_PULL = 0.2 * PAGE_LONG_EDGE;
/** A full pull throws about one and a half page long edges on flat ground. */
const MAX_SPEED = Math.sqrt(1.5 * PAGE_LONG_EDGE * GRAVITY);
/** Shots weigh this many times their ink, so they can knock a castle about. */
const SHOT_DENSITY = 3;
/** Slower than this, in world units per second, a thrown shot is nearly stopped. */
const SETTLE_SPEED = 0.05 * PAGE_LONG_EDGE;
/** A shot nearly stopped this long ends its turn. */
const SETTLE_TICKS = Math.round(0.5 * STEPS_PER_SECOND);
/** A turn ends after this long, however the shot is moving. */
const TURN_TICKS = 8 * STEPS_PER_SECOND;
/** After the last shot, things may still fall on targets for this long. */
const LAST_WAIT_TICKS = Math.round(1.5 * STEPS_PER_SECOND);
/** A target counts as knocked down once moved this share of its larger side. */
const KNOCK_SHARE = 0.25;
/** …or turned this far, in radians: an eighth of a turn. */
const KNOCK_ANGLE = Math.PI / 4;
/** Past the page's edges by this much, a thing is gone. */
const OFF_PAGE = 0.05 * PAGE_LONG_EDGE;

/** A point or a direction in world units. */
export interface Vector {
  readonly x: number;
  readonly y: number;
}

/** Something that happened during a step, for sounds and effects. */
export type SlingshotEvent =
  /** A shot was thrown. */
  | { readonly type: "thrown"; readonly shot: number }
  /** A target was hit or knocked down; `left` targets remain. (x, y) is where it was. */
  | {
      readonly type: "hit";
      readonly target: number;
      readonly left: number;
      readonly x: number;
      readonly y: number;
    }
  /** A shot touched fire and is gone; (x, y) is where it was. */
  | { readonly type: "burned"; readonly shot: number; readonly x: number; readonly y: number }
  /** The next shot is at the launcher, ready to throw. */
  | { readonly type: "ready"; readonly shot: number }
  /** The last target was hit. Nothing more can be thrown. */
  | { readonly type: "won" }
  /** Every shot was thrown and targets are left. */
  | { readonly type: "outOfShots" };

/**
 * The slingshot's headless, fixed-step world (docs/spec.md, Slingshot rules
 * table). Each `step` advances one tick; the same level and the same throws
 * at the same ticks always give the same result.
 */
export interface SlingshotSimulation {
  /**
   * Advances one tick. With `pull`, and a shot ready, throws it: `pull` is
   * how far the kid dragged back from the shot, and the shot flies the
   * other way (see `throwVelocity`).
   */
  step(pull?: Vector): void;
  readonly tick: number;
  /** What happened during the last step. Replaced on every step. */
  readonly events: readonly SlingshotEvent[];
  /** Whether a shot waits at the launcher to be thrown. */
  readonly ready: boolean;
  /** Where a waiting shot sits: the center of the lowest green figure. */
  readonly launcher: Vector;
  /** Shots not thrown yet, the waiting one included. */
  readonly shotsLeft: number;
  readonly targetsLeft: number;
  readonly won: boolean;
  /** Whether every shot was thrown and targets are left. */
  readonly lost: boolean;
  /** Whether a shot, block or target is still on the page. */
  inPlay(id: number): boolean;
  /** Puts everything back as drawn. The tick count carries on. */
  restart(): void;
  /**
   * Writes one (id, x, y, angle) entry per moving thing into `out`: the
   * shots, then the blocks, then the targets, each with its place in that
   * order as its id. `out` needs room for `thingCount * TRANSFORM_STRIDE`
   * numbers.
   */
  writeTransforms(out: Float32Array): void;
  readonly thingCount: number;
  free(): void;
}

/** How fast a shot flies for a pull: the other way, faster the farther, up to `MAX_PULL`. */
export function throwVelocity(pull: Vector): Vector {
  const length = Math.hypot(pull.x, pull.y);
  if (length === 0) return { x: 0, y: 0 };
  const scale = (-Math.min(length, MAX_PULL) / MAX_PULL) * (MAX_SPEED / length);
  return { x: pull.x * scale, y: pull.y * scale };
}

let physicsReady: Promise<void> | undefined;

interface Thing {
  readonly kind: "shot" | "block" | "target";
  readonly index: number;
  readonly shape: InkShape;
  readonly start: Vector;
  body: RigidBody;
  inPlay: boolean;
}

/** Builds the physics world for a compiled level. */
export async function createSlingshotSimulation(
  level: SlingshotLevel,
): Promise<SlingshotSimulation> {
  physicsReady ??= initRapier();
  await physicsReady;
  const launcher = level.shots[0] ? center(level.shots[0].bounds) : { x: 0, y: 0 };
  let tick = 0;
  let events: SlingshotEvent[] = [];
  let world: World;
  let things: Thing[] = [];
  /** What each collider belongs to, by handle. */
  let owners = new Map<number, Thing | "fire">();
  /** The shot in play: waiting at the launcher, or flying. */
  let current = 0;
  let flying = false;
  let turnTicks = 0;
  let slowTicks = 0;
  let lastWait = -1;
  let targetsLeft = 0;
  let won = false;
  let lost = false;

  const build = (): void => {
    world = new World({ x: 0, y: GRAVITY });
    world.timestep = DT;
    owners = new Map();
    for (const box of level.terrain) world.createCollider(boxDesc(box, { x: 0, y: 0 }));
    for (const box of level.fire) {
      const fire = world.createCollider(boxDesc(box, { x: 0, y: 0 }).setSensor(true));
      owners.set(fire.handle, "fire");
    }
    things = [
      ...level.shots.map((shape, index) => makeThing("shot", index, shape)),
      ...level.blocks.map((shape, index) => makeThing("block", index, shape)),
      ...level.targets.map((shape, index) => makeThing("target", index, shape)),
    ];
    current = 0;
    flying = false;
    turnTicks = 0;
    slowTicks = 0;
    // With nothing to throw, it is over at once.
    lastWait = level.shots.length === 0 ? 0 : -1;
    targetsLeft = level.targets.length;
    won = false;
    lost = false;
  };

  const makeThing = (kind: Thing["kind"], index: number, shape: InkShape): Thing => {
    const start = center(shape.bounds);
    // Shots wait, fixed, until thrown; blocks and targets stay put until
    // something moving touches them (see `wake`).
    const desc = RigidBodyDesc.fixed().setTranslation(start.x, start.y).setCcdEnabled(true);
    const body = world.createRigidBody(desc);
    const thing: Thing = { kind, index, shape, start, body, inPlay: true };
    for (const box of shape.boxes) {
      const collider = world.createCollider(
        boxDesc(box, start)
          .setDensity(kind === "shot" ? SHOT_DENSITY : 1)
          .setFriction(0.6)
          .setRestitution(0.2),
        body,
      );
      owners.set(collider.handle, thing);
      // A waiting shot is only drawn: the thrown one flies past it.
      if (kind === "shot") collider.setEnabled(false);
    }
    return thing;
  };

  const wake = (thing: Thing): void => {
    if (thing.kind !== "shot" && thing.inPlay && thing.body.isFixed()) {
      thing.body.setBodyType(RigidBodyType.Dynamic, true);
      // Made fixed, it was never weighed.
      thing.body.recomputeMassPropertiesFromColliders();
    }
  };
  /**
   * Wakes each block or target that stays put within reach of `mover`'s
   * next step: `mover` as a circle around its bounds, grown by how far it
   * moves in two steps, against the other's box as drawn.
   */
  const wakeAhead = (mover: Thing): void => {
    const at = mover.body.translation();
    const velocity = mover.body.linvel();
    const { width, height } = mover.shape.bounds;
    const reach = Math.hypot(width, height) / 2 + 2 * Math.hypot(velocity.x, velocity.y) * DT;
    for (const other of things) {
      if (other.kind === "shot" || !other.inPlay || !other.body.isFixed()) continue;
      const box = other.shape.bounds;
      const dx = Math.max(box.x - at.x, 0, at.x - box.x - box.width);
      const dy = Math.max(box.y - at.y, 0, at.y - box.y - box.height);
      if (Math.hypot(dx, dy) < reach) wake(other);
    }
  };
  const shotThing = (shot: number): Thing | undefined => things[shot];
  const remove = (thing: Thing): void => {
    thing.inPlay = false;
    thing.body.setEnabled(false);
  };
  const hitTarget = (thing: Thing): void => {
    if (!thing.inPlay || won) return;
    const at = thing.body.translation();
    remove(thing);
    targetsLeft -= 1;
    events.push({ type: "hit", target: thing.index, left: targetsLeft, x: at.x, y: at.y });
    if (targetsLeft === 0) {
      won = true;
      events.push({ type: "won" });
    }
  };
  const endTurn = (): void => {
    flying = false;
    current += 1;
    const next = shotThing(current);
    if (next?.kind === "shot") {
      next.body.setTranslation(launcher, true);
      events.push({ type: "ready", shot: current });
    } else {
      lastWait = LAST_WAIT_TICKS;
    }
  };
  const offPage = (at: Vector): boolean =>
    at.x < -OFF_PAGE ||
    at.x > level.pageWidth + OFF_PAGE ||
    at.y > level.pageHeight + OFF_PAGE ||
    at.y < -level.pageHeight;

  build();

  const sim: SlingshotSimulation = {
    step(pull) {
      events = [];
      tick += 1;
      if (won || lost) return;
      const shot = shotThing(current);
      const isShot = shot?.kind === "shot";
      if (pull && isShot && !flying && lastWait < 0) {
        const velocity = throwVelocity(pull);
        if (velocity.x !== 0 || velocity.y !== 0) {
          shot.body.setBodyType(RigidBodyType.Dynamic, true);
          shot.body.recomputeMassPropertiesFromColliders();
          for (let i = 0; i < shot.body.numColliders(); i++) shot.body.collider(i).setEnabled(true);
          shot.body.setLinvel(velocity, true);
          flying = true;
          turnTicks = 0;
          slowTicks = 0;
          events.push({ type: "thrown", shot: current });
        }
      }
      // Wake what a moving thing is about to touch, before the step: woken
      // after, a fast shot has already bounced off it as off a wall.
      for (const thing of things) {
        if (thing.inPlay && thing.body.isDynamic()) wakeAhead(thing);
      }
      world.step();
      // What each moving thing touches: a block or target that stays put
      // moves now too; a shot hits a target, or burns in fire.
      for (const thing of things) {
        if (!thing.inPlay || !thing.body.isDynamic()) continue;
        for (let i = 0; i < thing.body.numColliders(); i++) {
          const collider = thing.body.collider(i);
          world.contactPairsWith(collider, (other) => {
            const owner = owners.get(other.handle);
            // Pairs are listed once their boxes come close, a step before the
            // two touch: near enough for a kid, and a fast shot that bounces
            // off between steps still counts.
            if (typeof owner !== "object" || owner === thing) return;
            wake(owner);
            if (thing.kind === "shot" && owner.kind === "target") hitTarget(owner);
          });
          // oxlint-disable-next-line typescript/no-unnecessary-condition -- the callback above may have taken it out of play
          if (thing.kind !== "shot" || !thing.inPlay) continue;
          world.intersectionPairsWith(collider, (other) => {
            if (owners.get(other.handle) !== "fire" || !thing.inPlay) return;
            const at = thing.body.translation();
            remove(thing);
            events.push({ type: "burned", shot: thing.index, x: at.x, y: at.y });
          });
        }
      }
      for (const thing of things) {
        if (!thing.inPlay) continue;
        const at = thing.body.translation();
        if (thing.kind === "target") {
          const moved = Math.hypot(at.x - thing.start.x, at.y - thing.start.y);
          const size = Math.max(thing.shape.bounds.width, thing.shape.bounds.height);
          if (
            moved > KNOCK_SHARE * size ||
            Math.abs(thing.body.rotation()) > KNOCK_ANGLE ||
            offPage(at)
          ) {
            hitTarget(thing);
          }
        } else if (offPage(at)) {
          remove(thing);
        }
      }
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- a hit during the step may have won
      if (won) return;
      if (flying && shot) {
        turnTicks += 1;
        const speed = Math.hypot(shot.body.linvel().x, shot.body.linvel().y);
        slowTicks = speed < SETTLE_SPEED ? slowTicks + 1 : 0;
        if (!shot.inPlay || slowTicks >= SETTLE_TICKS || turnTicks >= TURN_TICKS) endTurn();
      } else if (lastWait >= 0) {
        lastWait -= 1;
        // With no targets drawn, it is only for fun: nothing to lose.
        if (lastWait < 0 && targetsLeft > 0) {
          lost = true;
          events.push({ type: "outOfShots" });
        }
      }
    },
    get tick() {
      return tick;
    },
    get events() {
      return events;
    },
    get ready() {
      return !won && !lost && !flying && lastWait < 0 && shotThing(current)?.kind === "shot";
    },
    launcher,
    get shotsLeft() {
      return Math.max(0, level.shots.length - current);
    },
    get targetsLeft() {
      return targetsLeft;
    },
    get won() {
      return won;
    },
    get lost() {
      return lost;
    },
    inPlay(id) {
      return things[id]?.inPlay ?? false;
    },
    restart() {
      world.free();
      build();
    },
    writeTransforms(out) {
      things.forEach((thing, id) => {
        const at = thing.body.translation();
        const base = id * TRANSFORM_STRIDE;
        out[base] = id;
        out[base + 1] = at.x;
        out[base + 2] = at.y;
        out[base + 3] = thing.body.rotation();
      });
    },
    thingCount: level.shots.length + level.blocks.length + level.targets.length,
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
