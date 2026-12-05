import {
  ColliderDesc,
  JointData,
  QueryFilterFlags,
  Ray,
  RevoluteImpulseJoint,
  RigidBodyDesc,
  RigidBodyType,
  World,
  init as initRapier,
} from "@dimforge/rapier2d-deterministic-compat";
import type { Collider, RigidBody } from "@dimforge/rapier2d-deterministic-compat";
import { TRANSFORM_STRIDE } from "../scene/scene";
import type { Actions } from "./actions";
import type { Box, MovingHazard, PlatformerLevel, Pushable } from "./compile";
import { JUMP_RULES, type Rules } from "./rules";
import {
  CHASE_SPEED,
  PATROL_CHASE_SPEED,
  PATROL_SPEED,
  COYOTE_SECONDS,
  DOUBLE_JUMP_HEIGHT,
  JUMP_BUFFER_SECONDS,
  JUMP_HEIGHT,
  JUMP_RISE_SECONDS,
  MAX_FALL_SPEED,
  PAGE_LONG_EDGE,
  PUSH_EASY_AREA,
  PUSHABLE_FRICTION,
  RESPAWN_DEPTH,
  ROLL_BOUNCE,
  ROLL_DRAG,
  ROLL_TOP_SPEED,
  RUN_SPEED,
  SPEED_STEPS,
  JUMP_STEPS,
  STEP_UP_FRACTION,
  STEPS_PER_SECOND,
  SWING_DAMPING_RATIO,
  SWING_TILT,
  TOPPLE_RATIO,
  TURN_DAMPING,
} from "./tuning";

/** Something that happened during a step, for sounds and effects. */
export type PlatformerEvent =
  /** A hero piece fell off the bottom and is back at its start. */
  | { readonly type: "respawned"; readonly piece: number }
  /** A hero piece touched a goal; `left` goals remain. */
  | { readonly type: "collected"; readonly goal: number; readonly left: number }
  /**
   * A hero piece landed from a fall or a jump; (x, y) is the middle of its
   * feet.
   */
  | { readonly type: "landed"; readonly piece: number; readonly x: number; readonly y: number }
  /**
   * A hero piece jumped again in the air; (x, y) is the middle of its feet
   * as it jumped.
   */
  | {
      readonly type: "doubleJumped";
      readonly piece: number;
      readonly x: number;
      readonly y: number;
    }
  /**
   * A hero piece touched red ink and went back to its start, under the
   * "sends back" rule; (x, y) is where its middle was.
   */
  | { readonly type: "sentBack"; readonly piece: number; readonly x: number; readonly y: number }
  /** A hero piece touched red ink and is gone; (x, y) is where its middle was. */
  | { readonly type: "destroyed"; readonly piece: number; readonly x: number; readonly y: number }
  /** A pushable fell off the bottom and is gone until the level restarts. */
  | { readonly type: "fell"; readonly pushable: number }
  /** Every hero piece was gone, so the whole level started over. */
  | { readonly type: "restarted" }
  /** The last goal was collected. Nothing moves after this. */
  | { readonly type: "won" };

/**
 * Where a hero piece or a pushable is, in world units: the center of a hero
 * piece's collision box, or of a pushable's bounds.
 */
export interface Position {
  readonly x: number;
  readonly y: number;
}

/**
 * The platformer's headless, fixed-step world. Each `step` advances one
 * tick of `1 / STEPS_PER_SECOND` seconds; the same level and the same
 * actions always give the same result.
 */
export interface PlatformerSimulation {
  /** Advances one tick with every hero piece following `actions`. */
  step(actions: Actions): void;
  /** Ticks run so far. */
  readonly tick: number;
  /** What happened during the last step. Replaced on every step. */
  readonly events: readonly PlatformerEvent[];
  heroPosition(piece: number): Position;
  /** Whether a hero piece is still in play, not destroyed. */
  heroAlive(piece: number): boolean;
  readonly heroCount: number;
  pushablePosition(pushable: number): Position;
  /** How far a pushable has turned from how it was drawn, in radians, clockwise. */
  pushableAngle(pushable: number): number;
  /** Whether a pushable is still in play, not fallen off the bottom. */
  pushableInPlay(pushable: number): boolean;
  readonly pushableCount: number;
  /** Where a chasing red thing's middle is. */
  chaserPosition(chaser: number): Position;
  readonly chaserCount: number;
  /** Goals not collected yet. */
  readonly goalsLeft: number;
  /** Whether every goal has been collected. */
  readonly won: boolean;
  /**
   * Puts hero pieces, goals and pushables back to the start, as when every
   * hero piece is destroyed. The tick count carries on.
   */
  restart(): void;
  /** Changes the jump and speed tweak from the next step on. */
  setFeel(feel: Feel): void;
  /**
   * Writes one (id, x, y, angle) entry per moving thing into `out`: the hero
   * pieces, then the pushables, each with its place in that order as its
   * id, then the chasing red things, with ids after the goals' (see
   * `chaserSpriteId`). `out` needs room for `(heroCount + pushableCount +
   * chaserCount) * TRANSFORM_STRIDE` numbers.
   */
  writeTransforms(out: Float32Array): void;
  /** Releases the physics world. The simulation can't be used afterwards. */
  free(): void;
}

const DT = 1 / STEPS_PER_SECOND;
const GRAVITY = (2 * JUMP_HEIGHT * PAGE_LONG_EDGE) / JUMP_RISE_SECONDS ** 2;
const JUMP_SPEED = GRAVITY * JUMP_RISE_SECONDS;
const DOUBLE_JUMP_SPEED = Math.sqrt(2 * GRAVITY * DOUBLE_JUMP_HEIGHT * PAGE_LONG_EDGE);
const COYOTE_TICKS = Math.round(COYOTE_SECONDS * STEPS_PER_SECOND);
const JUMP_BUFFER_TICKS = Math.round(JUMP_BUFFER_SECONDS * STEPS_PER_SECOND);
/** Gap the character controller keeps between a hero and terrain. */
const CONTACT_GAP = 0.001 * PAGE_LONG_EDGE;
/** Thickness of the invisible walls along the page's left, right and top edges. */
const EDGE_WALL = 0.1 * PAGE_LONG_EDGE;
/** Falling faster than this, a hero piece touching down counts as landing. */
const LANDING_SPEED = 0.3 * JUMP_SPEED;
/** How far below a hero piece to look for a pushable it stands on. */
const SUPPORT_REACH = 8 * CONTACT_GAP;
/**
 * A pushed box is lifted onto a step up of at most this height, tried in
 * steps of `LIFT_STEP`: one or two cells of a hand-drawn floor's wobble.
 */
const MAX_LIFT = 0.01 * PAGE_LONG_EDGE;
const LIFT_STEP = 0.001 * PAGE_LONG_EDGE;
/**
 * How far above where it is a pushed box is checked for room ahead, so it
 * doesn't count the floor it rests on (which it may sink into a hair) as a
 * step.
 */
const LIP_CLEARANCE = 0.00025 * PAGE_LONG_EDGE;
/** How far ahead a pushed box looks for a step, at least. */
const LIP_PROBE = 0.0005 * PAGE_LONG_EDGE;
/** A pushable moving faster than this wakes one that stays put by touching it. */
const WAKING_SPEED = 0.02 * PAGE_LONG_EDGE;
/** A swing is sprung for at least this load, for a level with no hero piece. */
const MIN_SWING_LOAD = 1;
/**
 * How quickly a pushed thing slows down when seen from above, per second:
 * with no gravity, nothing else stops it.
 */
const TOP_DOWN_DAMPING = 8;
/** Within this many radians of lying down, a domino counts as fallen. */
const TIPPED = 0.2;
/** A contact counts as a sideways push when its normal is at most about 45° off level. */
const SIDEWAYS = Math.SQRT1_2;

/**
 * Collision groups, as Rapier packs them: which groups a collider is in
 * (high 16 bits), then which it touches (low 16 bits). Hooks touch
 * everything but pushables, so a ring turns freely around its hook.
 */
const HOOK_GROUP = 0x0001;
const PUSHABLE_GROUP = 0x0002;
const HOOK_GROUPS = (HOOK_GROUP << 16) | (0xffff & ~PUSHABLE_GROUP);
const PUSHABLE_GROUPS = (PUSHABLE_GROUP << 16) | 0xffff;

let physicsReady: Promise<void> | undefined;

/** Loads Rapier's WebAssembly once. */
function loadPhysics(): Promise<void> {
  physicsReady ??= initRapier();
  return physicsReady;
}

interface HeroPiece {
  readonly body: RigidBody;
  readonly collider: Collider;
  /** Where the hero starts. */
  readonly start: Position;
  readonly halfHeight: number;
  /** Its weight on a swing: its box's area, as ink weighs (density 1). */
  readonly mass: number;
  /** False once it touched red ink, until the level restarts. */
  alive: boolean;
  /** Vertical speed, positive downwards. */
  fallSpeed: number;
  /** Rolling (the "roll" rule): speed across and down, in units per second. */
  rollX: number;
  rollY: number;
  /** Whether the hero ended the last tick standing on something. */
  grounded: boolean;
  /** Ticks left in which a jump may still start. */
  coyoteTicks: number;
  /** Ticks left in which an early jump press still counts. */
  bufferedJumpTicks: number;
  /** Whether it may still jump in the air before it lands. */
  canDoubleJump: boolean;
}

interface PushableBody {
  readonly body: RigidBody;
  /** Where its center starts. */
  readonly start: Position;
  readonly halfHeight: number;
  /** How fast a hero piece pushes it, in world units per second. */
  readonly pushSpeed: number;
  /**
   * It hangs where drawn until something touches it: set in the editor, or
   * because it hangs on a hook.
   */
  readonly staysPut: boolean;
  /** Hangs on a hook, so a hero piece's weight tilts it. */
  readonly swings: boolean;
  /** Tall and thin: a sideways push tips it over. */
  readonly topples: boolean;
  /** True while it stays put and nothing has touched it yet. */
  waiting: boolean;
  /** False once it fell off the bottom, until the level restarts. */
  inPlay: boolean;
}

/** The kid's tweak: a step of `JUMP_STEPS` and of `SPEED_STEPS`, 1 being as tuned. */
export interface Feel {
  readonly jump: 0 | 1 | 2;
  readonly speed: 0 | 1 | 2;
}

export const DEFAULT_FEEL: Feel = { jump: 1, speed: 1 };

/**
 * Builds the physics world for a compiled level, played by `rules`
 * (purple's rule is already in the level; see `compilePlatformer`).
 */
export async function createPlatformerSimulation(
  level: PlatformerLevel,
  feel: Feel = DEFAULT_FEEL,
  rules: Rules = JUMP_RULES,
): Promise<PlatformerSimulation> {
  await loadPhysics();
  // Height goes as speed squared under the same gravity.
  let jumpScale = Math.sqrt(JUMP_STEPS[feel.jump]);
  let speedScale = SPEED_STEPS[feel.speed];

  // y points down, like the level map and the screen. The world's gravity
  // pulls pushables; heroes are kinematic and apply their own.
  // Steering, the page is seen from above, so nothing falls.
  const topDown = rules.controls !== "jump";
  const rolls = rules.controls === "roll";
  const world = new World({ x: 0, y: topDown ? 0 : GRAVITY });
  world.timestep = DT;

  for (const box of level.terrain) addStaticBox(world, box);
  for (const box of level.hooks) addStaticBox(world, box).setCollisionGroups(HOOK_GROUPS);
  addPageEdgeWalls(world, level, rules.bottomEdge === "wall");
  // Goals and hazards are sensors: heroes pass into them, and a query after
  // each step finds what they touch.
  const touchables = new Map<number, Touchable>();
  level.goals.forEach((goal, index) => {
    for (const box of goal.boxes) {
      touchables.set(addSensorBox(world, box).handle, { kind: "goal", index });
    }
  });
  for (const hazard of level.hazards) {
    for (const box of hazard.boxes) {
      touchables.set(addSensorBox(world, box).handle, {
        kind: "hazard",
        sendsBack: hazard.sendsBack,
      });
    }
  }
  const chasers = level.chasers.map((hazard, index) =>
    createChaser(world, hazard, index, touchables),
  );
  // Chasers slide along black ink and the page edges, and pass through
  // everything else.
  const chaseController = world.createCharacterController(CONTACT_GAP);
  chaseController.setSlideEnabled(true);
  const collected = level.goals.map(() => false);
  let goalsLeft = collected.length;
  let won = false;

  // Swings are sprung for the heaviest hero piece, so standing on one shows.
  const heroMass = Math.max(0, ...level.heroStarts.map((box) => box.width * box.height));
  const pushables = level.pushables.map((shape) => createPushable(world, shape, heroMass, topDown));
  /** Pushable index by collider handle, to find what a hero touches or stands on. */
  const pushableColliders = new Map<number, number>();
  pushables.forEach((pushable, index) => {
    for (let i = 0; i < pushable.body.numColliders(); i++) {
      pushableColliders.set(pushable.body.collider(i).handle, index);
    }
  });

  const controller = world.createCharacterController(CONTACT_GAP);
  controller.setUp({ x: 0, y: -1 });
  controller.setSlideEnabled(true);
  // Heroes push pushables by setting their speed (see `pushAside`), not by
  // the controller's impulses: those moved every pushable at about half
  // walking speed, light or heavy.
  controller.setApplyImpulsesToDynamicBodies(false);

  const heroes = level.heroStarts.map((box) => createHero(world, box));
  if (heroes.length > 0 && !topDown) {
    const smallest = Math.min(...heroes.map((hero) => hero.halfHeight * 2));
    controller.enableAutostep(smallest * STEP_UP_FRACTION, CONTACT_GAP, false);
    controller.enableSnapToGround(smallest * STEP_UP_FRACTION);
  }

  // Collision checks only see colliders that have been through a step, so
  // take one empty step before the first real one. Gravity moved the
  // pushables in it, so put them back, so they start falling with the heroes.
  world.step();
  for (const pushable of pushables) {
    pushable.body.setTranslation(pushable.start, false);
    pushable.body.setLinvel({ x: 0, y: 0 }, true);
  }
  world.propagateModifiedBodyPositionsToColliders();

  const respawnY = level.pageHeight + RESPAWN_DEPTH * PAGE_LONG_EDGE;
  let events: PlatformerEvent[] = [];
  let tick = 0;
  let jumpWasHeld = false;

  const moveHero = (
    hero: HeroPiece,
    piece: number,
    actions: Actions,
    jumpPressed: boolean,
  ): void => {
    const wasGrounded = hero.grounded;
    const direction = Number(actions.right) - Number(actions.left);
    hero.bufferedJumpTicks = jumpPressed
      ? JUMP_BUFFER_TICKS
      : Math.max(0, hero.bufferedJumpTicks - 1);
    if (hero.bufferedJumpTicks > 0 && hero.coyoteTicks > 0) {
      hero.fallSpeed = -JUMP_SPEED * jumpScale;
      hero.bufferedJumpTicks = 0;
      hero.coyoteTicks = 0;
    } else if (jumpPressed && hero.canDoubleJump && !landingSoon(hero)) {
      // In the air, too late for a jump from the ground. A double jump
      // starts afresh, whether the hero was rising or falling.
      hero.fallSpeed = -DOUBLE_JUMP_SPEED * jumpScale;
      hero.bufferedJumpTicks = 0;
      hero.canDoubleJump = false;
      const at = hero.body.translation();
      events.push({ type: "doubleJumped", piece, x: at.x, y: at.y + hero.halfHeight });
    }
    if (hero.grounded && hero.fallSpeed >= 0) {
      // Resting on the ground: snap-to-ground keeps the hero there, and
      // pushing it into the floor every tick makes walking stutter.
      hero.fallSpeed = 0;
    } else {
      hero.fallSpeed = Math.min(hero.fallSpeed + GRAVITY * DT, MAX_FALL_SPEED * PAGE_LONG_EDGE);
    }

    const wanted = {
      x: direction * RUN_SPEED * speedScale * PAGE_LONG_EDGE * DT,
      y: hero.fallSpeed * DT,
    };
    // Standing on a pushable: ride along as it slides or sinks. Standing on
    // one that stays put touches it, so it starts to fall.
    const support = hero.grounded ? pushableUnder(hero) : undefined;
    if (support) {
      wake(support);
      // Ride the point under its feet, which on a swing or a tipping domino
      // moves differently from the thing's middle.
      const at = hero.body.translation();
      const feet = { x: at.x, y: at.y + hero.halfHeight };
      const velocity = support.body.velocityAtPoint(feet);
      wanted.x += velocity.x * DT;
      if (velocity.y > 0) wanted.y += velocity.y * DT;
      // A hero piece is kinematic, so it weighs nothing to the physics; on a
      // swing, press down with its weight where it stands.
      if (support.swings) {
        support.body.applyImpulseAtPoint({ x: 0, y: hero.mass * GRAVITY * DT }, feet, true);
      }
    }
    controller.computeColliderMovement(hero.collider, wanted, MOVE_FILTER);
    let moved = controller.computedMovement();
    if (wanted.y > 0 && moved.y < wanted.y * 0.5 && Math.abs(moved.x) < Math.abs(wanted.x) * 0.5) {
      // Falling while pushing into a wall on the right: Rapier's controller
      // (0.21) holds the hero still instead of letting it slide down. Fall
      // straight down instead. A pushable beside the hero then only gets
      // pushed once it lands, since this movement doesn't touch it.
      controller.computeColliderMovement(hero.collider, { x: 0, y: wanted.y }, MOVE_FILTER);
      moved = controller.computedMovement();
    }
    touchPushables(direction, 0);
    const grounded = controller.computedGrounded();
    hero.grounded = grounded;

    if (grounded && !wasGrounded && hero.fallSpeed > 0) {
      // Landing on a swing knocks it with the hero piece's momentum.
      const landedOn = pushableUnder(hero);
      if (landedOn?.swings) {
        const at = hero.body.translation();
        landedOn.body.applyImpulseAtPoint(
          { x: 0, y: hero.mass * hero.fallSpeed },
          { x: at.x + moved.x, y: at.y + moved.y + hero.halfHeight },
          true,
        );
      }
    }
    if (grounded) {
      hero.coyoteTicks = COYOTE_TICKS;
      hero.canDoubleJump = true;
      hero.fallSpeed = Math.min(hero.fallSpeed, 0);
    } else {
      hero.coyoteTicks = Math.max(0, hero.coyoteTicks - 1);
    }
    // Bumped a ceiling: start falling instead of sticking to it.
    if (wanted.y < 0 && moved.y > wanted.y * 0.5) hero.fallSpeed = 0;

    const at = hero.body.translation();
    hero.body.setNextKinematicTranslation({ x: at.x + moved.x, y: at.y + moved.y });
    if (grounded && !wasGrounded && wanted.y > LANDING_SPEED * DT) {
      events.push({
        type: "landed",
        piece,
        x: at.x + moved.x,
        y: at.y + moved.y + hero.halfHeight,
      });
    }
  };

  /**
   * Moves a hero piece seen from above: the arrows steer it in four
   * directions at running speed, with jump as up.
   */
  const steerHero = (hero: HeroPiece, actions: Actions): void => {
    let dx = Number(actions.right) - Number(actions.left);
    let dy = Number(actions.down) - Number(actions.jump);
    if (dx !== 0 && dy !== 0) {
      dx *= Math.SQRT1_2;
      dy *= Math.SQRT1_2;
    }
    const step = RUN_SPEED * speedScale * PAGE_LONG_EDGE * DT;
    controller.computeColliderMovement(hero.collider, { x: dx * step, y: dy * step }, MOVE_FILTER);
    const moved = controller.computedMovement();
    touchPushables(dx, dy);
    const at = hero.body.translation();
    hero.body.setNextKinematicTranslation({ x: at.x + moved.x, y: at.y + moved.y });
  };

  /**
   * Moves a hero piece that rolls (seen from above): the tilt, or the
   * arrows when there is none, speed it up that way; it slows a little on
   * its own and bounces off walls.
   */
  const rollHero = (hero: HeroPiece, actions: Actions): void => {
    let pushX = actions.tiltX;
    let pushY = actions.tiltY;
    if (pushX === 0 && pushY === 0) {
      pushX = Number(actions.right) - Number(actions.left);
      pushY = Number(actions.down) - Number(actions.jump);
      if (pushX !== 0 && pushY !== 0) {
        pushX *= Math.SQRT1_2;
        pushY *= Math.SQRT1_2;
      }
    }
    const top = ROLL_TOP_SPEED * speedScale * PAGE_LONG_EDGE;
    const speedUp = top * ROLL_DRAG * DT;
    const keep = 1 - ROLL_DRAG * DT;
    hero.rollX = hero.rollX * keep + pushX * speedUp;
    hero.rollY = hero.rollY * keep + pushY * speedUp;
    const wanted = { x: hero.rollX * DT, y: hero.rollY * DT };
    controller.computeColliderMovement(hero.collider, wanted, MOVE_FILTER);
    const moved = controller.computedMovement();
    touchPushables(Math.sign(wanted.x), Math.sign(wanted.y));
    // Stopped by a wall one way: bounce back off it a little.
    if (Math.abs(moved.x) < Math.abs(wanted.x) * 0.5) hero.rollX *= -ROLL_BOUNCE;
    if (Math.abs(moved.y) < Math.abs(wanted.y) * 0.5) hero.rollY *= -ROLL_BOUNCE;
    const at = hero.body.translation();
    hero.body.setNextKinematicTranslation({ x: at.x + moved.x, y: at.y + moved.y });
  };

  /**
   * Whether a falling hero piece will touch down within the jump buffer's
   * time, so a press now should be a full jump on landing, not a double jump.
   */
  const landingSoon = (hero: HeroPiece): boolean => {
    if (hero.fallSpeed <= 0) return false;
    const reach = hero.fallSpeed * JUMP_BUFFER_TICKS * DT;
    const hit = world.castShape(
      hero.collider.translation(),
      hero.collider.rotation(),
      { x: 0, y: 1 },
      hero.collider.shape,
      0,
      reach,
      true,
      MOVE_FILTER,
      undefined,
      hero.collider,
    );
    return hit !== null;
  };

  /**
   * Wakes every pushable the hero just touched, and gets every one it walked
   * into moving the same way at its pushing speed. (`direction`, `down`) is
   * where the hero is heading: each -1, 0 or 1, or `SQRT1_2` in size on a
   * diagonal. Only a hero seen from above heads up or down. The hero then
   * follows it.
   */
  const touchPushables = (direction: number, down: number): void => {
    for (let i = 0; i < controller.numComputedCollisions(); i++) {
      const collision = controller.computedCollision(i);
      const pushable = pushableOf(collision?.collider ?? undefined);
      if (!collision || !pushable) continue;
      wake(pushable);
      if (down !== 0 && collision.normal2.y * Math.sign(down) >= SIDEWAYS) {
        const velocity = pushable.body.linvel();
        const speed = Math.sign(down) * pushable.pushSpeed * speedScale;
        if (Math.abs(velocity.y) < Math.abs(speed) || velocity.y * down < 0) {
          pushable.body.setLinvel({ x: velocity.x, y: speed }, true);
        }
      }
      if (direction === 0 || collision.normal2.x * Math.sign(direction) < SIDEWAYS) continue;
      const velocity = pushable.body.linvel();
      const speed = direction * pushable.pushSpeed * speedScale;
      if (Math.abs(velocity.x) < Math.abs(speed) || velocity.x * direction < 0) {
        pushable.body.setLinvel({ x: speed, y: velocity.y }, true);
      }
      // Pushed partway up, a domino tips over instead of only sliding. With
      // y pointing down, a positive turn tips the top to the right.
      // Once it lies down, it only slides, like any box.
      if (pushable.topples && Math.abs(pushable.body.rotation()) < Math.PI / 2 - TIPPED) {
        const tip = (direction * pushable.pushSpeed * speedScale) / pushable.halfHeight;
        if (Math.abs(pushable.body.angvel()) < Math.abs(tip)) pushable.body.setAngvel(tip, true);
      }
      liftOverLip(pushable.body, direction * Math.max(Math.abs(speed) * DT, LIP_PROBE));
    }
  };

  /**
   * A pushed box would stop dead at a small step up in a drawn floor, so
   * when it is blocked `ahead`, lift it onto the step if the step is at
   * most `MAX_LIFT` high. Against a wall nothing changes.
   */
  const liftOverLip = (body: RigidBody, ahead: number): void => {
    const at = body.translation();
    if (fits(body, at.x + ahead, at.y - LIP_CLEARANCE)) return;
    for (let lift = LIP_CLEARANCE + LIFT_STEP; lift <= MAX_LIFT; lift += LIFT_STEP) {
      if (!fits(body, at.x + ahead, at.y - lift)) continue;
      body.setTranslation({ x: at.x, y: at.y - lift }, true);
      return;
    }
  };

  /** Whether `body` would overlap nothing solid but heroes with its center at (x, y). */
  const fits = (body: RigidBody, x: number, y: number): boolean => {
    const at = body.translation();
    for (let i = 0; i < body.numColliders(); i++) {
      const collider = body.collider(i);
      const offset = collider.translation();
      // An object, as the query's callback sets it.
      const blocked = { hit: false };
      world.intersectionsWithShape(
        { x: offset.x - at.x + x, y: offset.y - at.y + y },
        0,
        collider.shape,
        () => {
          blocked.hit = true;
          return false;
        },
        QueryFilterFlags.EXCLUDE_SENSORS | QueryFilterFlags.EXCLUDE_KINEMATIC,
        undefined,
        undefined,
        body,
      );
      if (blocked.hit) return false;
    }
    return true;
  };

  const pushableOf = (collider: Collider | undefined): PushableBody | undefined => {
    const index = collider ? pushableColliders.get(collider.handle) : undefined;
    return index === undefined ? undefined : pushables[index];
  };

  /** Lets a pushable that stays put start to move. */
  const wake = (pushable: PushableBody): void => {
    if (!pushable.waiting) return;
    pushable.waiting = false;
    pushable.body.setBodyType(RigidBodyType.Dynamic, true);
  };

  /**
   * Wakes each pushable that stays put and was touched in the last step by
   * a pushable that was moving before it, such as a cart landing on a lamp.
   */
  const wakeTouchedByMoving = (moving: ReadonlySet<PushableBody>): void => {
    if (moving.size === 0) return;
    for (const pushable of pushables) {
      if (!pushable.waiting) continue;
      // An object, as the queries' callbacks set it.
      const touched = { yes: false };
      for (let i = 0; i < pushable.body.numColliders() && !touched.yes; i++) {
        const collider = pushable.body.collider(i);
        world.contactPairsWith(collider, (other) => {
          const toucher = pushableOf(other);
          if (!toucher || !moving.has(toucher)) return;
          world.contactPair(collider, other, (manifold) => {
            if (manifold.numContacts() > 0) touched.yes = true;
          });
        });
      }
      if (touched.yes) wake(pushable);
    }
  };

  /** The pushable right under a hero piece, if any. */
  const pushableUnder = (hero: HeroPiece): PushableBody | undefined => {
    const hit = world.castShape(
      hero.collider.translation(),
      hero.collider.rotation(),
      { x: 0, y: 1 },
      hero.collider.shape,
      0,
      SUPPORT_REACH,
      true,
      MOVE_FILTER,
      undefined,
      hero.collider,
      undefined,
      (other) => pushableColliders.has(other.handle),
    );
    return pushableOf(hit?.collider);
  };

  const dropFallenPushables = (): void => {
    pushables.forEach((pushable, index) => {
      if (!pushable.inPlay || pushable.body.translation().y < respawnY + pushable.halfHeight) {
        return;
      }
      pushable.inPlay = false;
      pushable.body.setEnabled(false);
      events.push({ type: "fell", pushable: index });
    });
  };

  const respawnFallenHeroes = (): void => {
    heroes.forEach((hero, piece) => {
      if (!hero.alive || hero.body.translation().y - hero.halfHeight < respawnY) return;
      putBack(hero);
      events.push({ type: "respawned", piece });
    });
  };

  /**
   * Moves each chasing red thing a step towards the nearest hero piece in
   * play, sliding along anything fixed in its way.
   */
  const moveChasers = (): void => {
    const step = CHASE_SPEED * PAGE_LONG_EDGE * DT;
    for (const chaser of chasers) {
      if (chaser.moves === "patrols") {
        patrol(chaser);
        continue;
      }
      const at = chaser.body.translation();
      let target: Position | undefined;
      let nearest = Infinity;
      for (const hero of heroes) {
        if (!hero.alive) continue;
        const { x, y } = hero.body.translation();
        const distance = Math.hypot(x - at.x, y - at.y);
        if (distance < nearest) {
          nearest = distance;
          target = { x, y };
        }
      }
      if (!target || nearest < step) continue;
      const wanted = {
        x: ((target.x - at.x) / nearest) * step,
        y: ((target.y - at.y) / nearest) * step,
      };
      const moved = moveBlocked(chaser, wanted);
      chaser.body.setNextKinematicTranslation({ x: at.x + moved.x, y: at.y + moved.y });
    }
  };

  /**
   * How far a moving red thing can go of `wanted`: on each axis, as far as
   * its most blocked ink box can, so no box enters black ink or the page
   * edges. (Its bounds would start inside black traced beside it.)
   */
  const moveBlocked = (chaser: Chaser, wanted: Position): Position => {
    let x = wanted.x;
    let y = wanted.y;
    for (const box of chaser.boxes) {
      chaseController.computeColliderMovement(box, wanted, SOLID_FIXED);
      const each = chaseController.computedMovement();
      if (Math.abs(each.x) < Math.abs(x)) x = each.x;
      if (Math.abs(each.y) < Math.abs(y)) y = each.y;
    }
    return { x, y };
  };

  /**
   * The nearest hero piece in play that a patrolling red thing sees straight
   * across, with nothing fixed between them: its x, if any.
   */
  const heroInSight = (chaser: Chaser, at: Position): number | undefined => {
    let seen: number | undefined;
    for (const hero of heroes) {
      if (!hero.alive) continue;
      const { x, y } = hero.body.translation();
      if (Math.abs(y - at.y) > chaser.halfHeight + hero.halfHeight) continue;
      const gap = Math.abs(x - at.x);
      if (seen !== undefined && gap >= Math.abs(seen - at.x)) continue;
      // From just outside its own bounds, which may overlap black traced
      // beside it.
      const side = Math.sign(x - at.x) || 1;
      const from = chaser.halfWidth + CONTACT_GAP;
      const hit =
        gap <= from
          ? null
          : world.castRay(
              new Ray({ x: at.x + side * from, y }, { x: side, y: 0 }),
              gap - from,
              true,
              SOLID_FIXED,
            );
      if (hit === null) seen = x;
    }
    return seen;
  };

  /**
   * Walks a patrolling red thing a step: back and forth, turning at walls
   * and (in Jump, where it falls and stands on the ground) at ledges,
   * running at a hero piece it sees straight across. Falling off the
   * bottom puts it back where it was drawn.
   */
  const patrol = (chaser: Chaser): void => {
    const at = chaser.body.translation();
    if (at.y - chaser.halfHeight > respawnY) {
      putChaserBack(chaser);
      return;
    }
    const seen = heroInSight(chaser, at);
    if (seen !== undefined && Math.abs(seen - at.x) > CONTACT_GAP) {
      chaser.direction = Math.sign(seen - at.x);
    }
    const speed = (seen === undefined ? PATROL_SPEED : PATROL_CHASE_SPEED) * PAGE_LONG_EDGE;
    if (!topDown) {
      chaser.fallSpeed = Math.min(chaser.fallSpeed + GRAVITY * DT, MAX_FALL_SPEED * PAGE_LONG_EDGE);
    }
    const wanted = { x: chaser.direction * speed * DT, y: chaser.fallSpeed * DT };
    if (chaser.grounded && ledgeAhead(chaser, at, wanted.x) === "open") {
      // Turn back at a ledge; facing a hero it sees, wait at the edge.
      wanted.x = 0;
      if (seen === undefined) chaser.direction = -chaser.direction;
    }
    const moved = moveBlocked(chaser, wanted);
    if (wanted.x !== 0 && Math.abs(moved.x) < Math.abs(wanted.x) * 0.5 && seen === undefined) {
      chaser.direction = -chaser.direction;
    }
    // Landed, or standing: the ground stopped its fall this step.
    chaser.grounded = !topDown && moved.y < wanted.y * 0.5;
    if (chaser.grounded) chaser.fallSpeed = 0;
    chaser.body.setNextKinematicTranslation({ x: at.x + moved.x, y: at.y + moved.y });
  };

  /**
   * Whether there is ground under a patrolling red thing's leading bottom
   * corner once it moves `ahead`: "open" when there's none within a little
   * of its feet.
   */
  const ledgeAhead = (chaser: Chaser, at: Position, ahead: number): "ground" | "open" => {
    const side = ahead === 0 ? 0 : Math.sign(ahead) * chaser.halfWidth;
    const origin = { x: at.x + side + ahead, y: at.y + chaser.halfHeight - CONTACT_GAP };
    const reach = Math.max(4 * CONTACT_GAP, 0.25 * chaser.halfHeight);
    const hit = world.castRay(new Ray(origin, { x: 0, y: 1 }), reach, true, SOLID_FIXED);
    return hit === null ? "open" : "ground";
  };

  /** Pushables moving before this step, reused every step. */
  const moving = new Set<PushableBody>();

  const restart = (): void => {
    for (const hero of heroes) {
      hero.alive = true;
      hero.collider.setEnabled(true);
      putBack(hero);
    }
    for (const pushable of pushables) {
      pushable.inPlay = true;
      pushable.waiting = pushable.staysPut;
      pushable.body.setBodyType(
        pushable.staysPut ? RigidBodyType.Fixed : RigidBodyType.Dynamic,
        true,
      );
      pushable.body.setEnabled(true);
      pushable.body.setTranslation(pushable.start, true);
      pushable.body.setRotation(0, true);
      pushable.body.setLinvel({ x: 0, y: 0 }, true);
      pushable.body.setAngvel(0, true);
    }
    for (const chaser of chasers) putChaserBack(chaser);
    collected.fill(false);
    goalsLeft = collected.length;
    won = false;
    world.propagateModifiedBodyPositionsToColliders();
  };

  /** Collects touched goals and destroys heroes touching red ink. */
  const touchThings = (): void => {
    heroes.forEach((hero, piece) => {
      if (!hero.alive) return;
      // An object, as the query's callback sets it.
      const touched = { destroys: false, sendsBack: false };
      const touchedChasers = new Set<number>();
      const goals = new Set<number>();
      world.intersectionsWithShape(
        hero.collider.translation(),
        hero.collider.rotation(),
        hero.collider.shape,
        (other) => {
          const thing = touchables.get(other.handle);
          if (thing?.kind === "hazard" && thing.chaser !== undefined) {
            touchedChasers.add(thing.chaser);
          }
          if (thing?.kind === "hazard" && thing.sendsBack) touched.sendsBack = true;
          else if (thing?.kind === "hazard") touched.destroys = true;
          else if (thing?.kind === "goal") goals.add(thing.index);
          return true;
        },
        QueryFilterFlags.EXCLUDE_SOLIDS,
      );
      // Goals in index order, so events don't depend on the query's order.
      for (let goal = 0; goal < collected.length; goal++) {
        if (!goals.has(goal) || collected[goal] === true) continue;
        collected[goal] = true;
        goalsLeft--;
        events.push({ type: "collected", goal, left: goalsLeft });
      }
      // Red that destroys wins over red that sends back.
      if (touched.sendsBack && !touched.destroys) {
        const { x, y } = hero.body.translation();
        putBack(hero);
        // A chaser that sent it back goes back too, or it would wait on the
        // hero's start and send it back forever.
        for (const index of touchedChasers) {
          const chaser = chasers[index];
          if (chaser) putChaserBack(chaser);
        }
        events.push({ type: "sentBack", piece, x, y });
      } else if (touched.destroys) {
        hero.alive = false;
        hero.collider.setEnabled(false);
        const { x, y } = hero.body.translation();
        events.push({ type: "destroyed", piece, x, y });
      }
    });
    if (goalsLeft === 0 && collected.length > 0) {
      won = true;
      events.push({ type: "won" });
    } else if (heroes.length > 0 && heroes.every((hero) => !hero.alive)) {
      restart();
      events.push({ type: "restarted" });
    }
  };

  const heroAt = (piece: number): HeroPiece => {
    const hero = heroes[piece];
    if (!hero) throw new RangeError(`No hero piece ${String(piece)}.`);
    return hero;
  };
  const pushableAt = (index: number): PushableBody => {
    const pushable = pushables[index];
    if (!pushable) throw new RangeError(`No pushable ${String(index)}.`);
    return pushable;
  };

  return {
    step(actions) {
      events = [];
      tick++;
      if (won) return;
      const jumpPressed = actions.jump && !jumpWasHeld;
      jumpWasHeld = actions.jump;
      heroes.forEach((hero, piece) => {
        if (!hero.alive) return;
        if (rolls) rollHero(hero, actions);
        else if (topDown) steerHero(hero, actions);
        else moveHero(hero, piece, actions, jumpPressed);
      });
      moveChasers();
      moving.clear();
      for (const pushable of pushables) {
        const { x, y } = pushable.body.linvel();
        if (!pushable.waiting && x * x + y * y > WAKING_SPEED ** 2) moving.add(pushable);
      }
      world.step();
      wakeTouchedByMoving(moving);
      respawnFallenHeroes();
      dropFallenPushables();
      // Move respawned colliders with their bodies now, so the next step's
      // collision checks start from the right place.
      world.propagateModifiedBodyPositionsToColliders();
      touchThings();
    },
    get tick() {
      return tick;
    },
    get events() {
      return events;
    },
    heroCount: heroes.length,
    heroPosition(piece) {
      const { x, y } = heroAt(piece).body.translation();
      return { x, y };
    },
    heroAlive(piece) {
      return heroAt(piece).alive;
    },
    pushableCount: pushables.length,
    chaserCount: chasers.length,
    chaserPosition(index) {
      const chaser = chasers[index];
      if (!chaser) throw new RangeError(`No chaser ${String(index)}.`);
      const { x, y } = chaser.body.translation();
      return { x, y };
    },
    pushablePosition(index) {
      const { x, y } = pushableAt(index).body.translation();
      return { x, y };
    },
    pushableAngle(index) {
      return pushableAt(index).body.rotation();
    },
    pushableInPlay(index) {
      return pushableAt(index).inPlay;
    },
    get goalsLeft() {
      return goalsLeft;
    },
    get won() {
      return won;
    },
    restart,
    setFeel(next) {
      jumpScale = Math.sqrt(JUMP_STEPS[next.jump]);
      speedScale = SPEED_STEPS[next.speed];
    },
    writeTransforms(out) {
      const write = (id: number, body: RigidBody): void => {
        const at = body.translation();
        const offset = id * TRANSFORM_STRIDE;
        out[offset] = id;
        out[offset + 1] = at.x;
        out[offset + 2] = at.y;
        out[offset + 3] = body.rotation();
      };
      heroes.forEach((hero, piece) => {
        write(piece, hero.body);
      });
      pushables.forEach((pushable, index) => {
        write(heroes.length + index, pushable.body);
      });
      const firstChaser = heroes.length + pushables.length;
      chasers.forEach((chaser, index) => {
        const at = chaser.body.translation();
        const offset = (firstChaser + index) * TRANSFORM_STRIDE;
        out[offset] = firstChaser + level.goals.length + index;
        out[offset + 1] = at.x;
        out[offset + 2] = at.y;
        out[offset + 3] = 0;
      });
    },
    free() {
      world.removeCharacterController(controller);
      world.removeCharacterController(chaseController);
      world.free();
    },
  };
}

/** Something a hero piece can touch: a goal (by index) or red ink. */
type Touchable =
  | { readonly kind: "goal"; readonly index: number }
  | {
      readonly kind: "hazard";
      readonly sendsBack: boolean;
      /** The chaser it is part of, if it moves. */
      readonly chaser?: number;
    };

/** Fixed colliders that aren't sensors: terrain, hooks and the page edges. */
const SOLID_FIXED: QueryFilterFlags =
  QueryFilterFlags.ONLY_FIXED | QueryFilterFlags.EXCLUDE_SENSORS;

/** A red thing that chases or patrols. */
interface Chaser {
  readonly moves: "chases" | "patrols";
  readonly halfWidth: number;
  readonly halfHeight: number;
  /** Which way a patroller walks: -1 left, 1 right. */
  direction: number;
  /** A patroller's vertical speed in Jump, positive downwards. */
  fallSpeed: number;
  /** Whether a patroller in Jump stood on something at the end of its last step. */
  grounded: boolean;
  readonly body: RigidBody;
  /** Its ink boxes, deadly sensors that the chase controller moves. */
  readonly boxes: readonly Collider[];
  /** Where its middle starts. */
  readonly start: Position;
}

/**
 * A chasing red thing: a kinematic body at its bounds' middle, holding a
 * deadly sensor per ink box (added to `touchables`).
 */
function createChaser(
  world: World,
  hazard: MovingHazard,
  index: number,
  touchables: Map<number, Touchable>,
): Chaser {
  const { bounds } = hazard;
  const start = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  const body = world.createRigidBody(
    RigidBodyDesc.kinematicPositionBased().setTranslation(start.x, start.y),
  );
  const boxes = hazard.boxes.map((box) => {
    const collider = world.createCollider(
      ColliderDesc.cuboid(box.width / 2, box.height / 2)
        .setTranslation(box.x + box.width / 2 - start.x, box.y + box.height / 2 - start.y)
        .setSensor(true),
      body,
    );
    touchables.set(collider.handle, {
      kind: "hazard",
      sendsBack: hazard.sendsBack,
      chaser: index,
    });
    return collider;
  });
  return {
    body,
    boxes,
    start,
    moves: hazard.moves,
    halfWidth: bounds.width / 2,
    halfHeight: bounds.height / 2,
    direction: 1,
    fallSpeed: 0,
    grounded: false,
  };
}

/** Puts a chaser back where it was drawn. */
function putChaserBack(chaser: Chaser): void {
  chaser.direction = 1;
  chaser.fallSpeed = 0;
  chaser.grounded = false;
  chaser.body.setTranslation(chaser.start, true);
  chaser.body.setNextKinematicTranslation(chaser.start);
}

/**
 * Hero movement ignores other heroes (the only kinematic bodies, so hero
 * pieces don't push each other) and sensors (goals and red ink).
 */
const MOVE_FILTER: QueryFilterFlags =
  QueryFilterFlags.EXCLUDE_KINEMATIC | QueryFilterFlags.EXCLUDE_SENSORS;

/** Puts a hero piece back at its start, at rest. */
function putBack(hero: HeroPiece): void {
  hero.body.setTranslation(hero.start, true);
  hero.fallSpeed = 0;
  hero.rollX = 0;
  hero.rollY = 0;
  hero.grounded = false;
  hero.coyoteTicks = 0;
  hero.bufferedJumpTicks = 0;
  hero.canDoubleJump = true;
}

function addSensorBox(world: World, box: Box): Collider {
  return world.createCollider(
    ColliderDesc.cuboid(box.width / 2, box.height / 2)
      .setTranslation(box.x + box.width / 2, box.y + box.height / 2)
      .setSensor(true),
  );
}

function addStaticBox(world: World, box: Box): Collider {
  return world.createCollider(
    ColliderDesc.cuboid(box.width / 2, box.height / 2).setTranslation(
      box.x + box.width / 2,
      box.y + box.height / 2,
    ),
  );
}

/**
 * The left, right and top page edges are walls, and the bottom one too
 * with `bottomWall`. The side walls reach well below the page so a falling
 * hero can't slip around them before it respawns.
 */
function addPageEdgeWalls(world: World, level: PlatformerLevel, bottomWall: boolean): void {
  const { pageWidth, pageHeight } = level;
  const sideHeight = pageHeight + 2 * EDGE_WALL + RESPAWN_DEPTH * PAGE_LONG_EDGE;
  addStaticBox(world, { x: -EDGE_WALL, y: -EDGE_WALL, width: EDGE_WALL, height: sideHeight });
  addStaticBox(world, { x: pageWidth, y: -EDGE_WALL, width: EDGE_WALL, height: sideHeight });
  addStaticBox(world, {
    x: -EDGE_WALL,
    y: -EDGE_WALL,
    width: pageWidth + 2 * EDGE_WALL,
    height: EDGE_WALL,
  });
  if (bottomWall) {
    addStaticBox(world, {
      x: -EDGE_WALL,
      y: pageHeight,
      width: pageWidth + 2 * EDGE_WALL,
      height: EDGE_WALL,
    });
  }
}

/**
 * A pushable is one dynamic body made of its cell rectangles, centered on its
 * bounds. Most can't rotate: a box that tips lets a hero ride up over it
 * (docs/adr/0007). One hanging on a hook swings around it, and a tall, thin
 * one can topple like a domino, unless the page is seen from above
 * (`topDown`), where pushed things slide to a stop.
 */
function createPushable(
  world: World,
  shape: Pushable,
  heroMass: number,
  topDown: boolean,
): PushableBody {
  const { bounds, pivot } = shape;
  const start = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  const turns = pivot !== undefined || (!topDown && bounds.height >= TOPPLE_RATIO * bounds.width);
  // One that stays put, or hangs on a hook, is fixed until touched (see `wake`).
  const staysPut = shape.staysPut || pivot !== undefined;
  const desc = (staysPut ? RigidBodyDesc.fixed() : RigidBodyDesc.dynamic())
    .setCcdEnabled(true)
    .setAngularDamping(TURN_DAMPING)
    .setLinearDamping(topDown ? TOP_DOWN_DAMPING : 0)
    // A swing hangs as drawn: a spring on its hinge, not gravity, holds it there.
    .setGravityScale(pivot ? 0 : 1)
    .setTranslation(start.x, start.y);
  const body = world.createRigidBody(turns ? desc : desc.lockRotations());
  for (const box of shape.boxes) {
    world.createCollider(
      ColliderDesc.cuboid(box.width / 2, box.height / 2)
        .setTranslation(box.x + box.width / 2 - start.x, box.y + box.height / 2 - start.y)
        .setFriction(PUSHABLE_FRICTION)
        .setCollisionGroups(PUSHABLE_GROUPS),
      body,
    );
  }
  if (pivot) hangOnHook(world, body, pivot, start, bounds, heroMass);
  const area = shape.boxes.reduce((sum, box) => sum + box.width * box.height, 0);
  const pageArea = area / PAGE_LONG_EDGE ** 2;
  return {
    body,
    start,
    halfHeight: bounds.height / 2,
    pushSpeed: RUN_SPEED * PAGE_LONG_EDGE * (PUSH_EASY_AREA / (PUSH_EASY_AREA + pageArea)),
    staysPut,
    waiting: staysPut,
    swings: pivot !== undefined,
    topples: turns && pivot === undefined,
    inPlay: true,
  };
}

/**
 * Hangs `body` on a hinge at `pivot`, with a spring that pulls it back to
 * the angle it was drawn at. The spring is as stiff as tilts it by
 * `SWING_TILT` radians under a hero piece of `heroMass` at its far end, and
 * damped by `SWING_DAMPING_RATIO`.
 */
function hangOnHook(
  world: World,
  body: RigidBody,
  pivot: Position,
  start: Position,
  bounds: Box,
  heroMass: number,
): void {
  const hook = world.createRigidBody(RigidBodyDesc.fixed().setTranslation(pivot.x, pivot.y));
  const joint = world.createImpulseJoint(
    JointData.revolute({ x: 0, y: 0 }, { x: pivot.x - start.x, y: pivot.y - start.y }),
    hook,
    body,
    true,
  );
  if (!(joint instanceof RevoluteImpulseJoint)) throw new TypeError("Expected a hinge.");
  const reach = Math.max(
    Math.hypot(bounds.x - pivot.x, bounds.y - pivot.y),
    Math.hypot(bounds.x + bounds.width - pivot.x, bounds.y - pivot.y),
    Math.hypot(bounds.x - pivot.x, bounds.y + bounds.height - pivot.y),
    Math.hypot(bounds.x + bounds.width - pivot.x, bounds.y + bounds.height - pivot.y),
  );
  const stiffness = (Math.max(heroMass, MIN_SWING_LOAD) * GRAVITY * reach) / SWING_TILT;
  // Damped against its turning inertia about the hook, so a long, heavy arm
  // settles as calmly as a small ring.
  const com = body.worldCom();
  const inertia =
    body.principalInertia() + body.mass() * ((com.x - pivot.x) ** 2 + (com.y - pivot.y) ** 2);
  joint.configureMotorPosition(
    0,
    stiffness,
    2 * SWING_DAMPING_RATIO * Math.sqrt(stiffness * inertia),
  );
}

function createHero(world: World, box: Box): HeroPiece {
  // Start just above where it was drawn: a hero touching the floor at the
  // start would count as stuck in it.
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 - 2 * CONTACT_GAP };
  const body = world.createRigidBody(
    RigidBodyDesc.kinematicPositionBased().setTranslation(start.x, start.y),
  );
  // A capsule, not a box: Rapier's character controller (0.21) gets stuck
  // on the small steps between cell rectangles with a box, but climbs them
  // with a capsule. A hero box wider than it is tall gets a capsule lying
  // on its side, so it is as wide as its box.
  const radius = Math.min(box.width, box.height) / 2;
  const lying = box.width > box.height;
  const halfSegment = Math.max(box.width, box.height) / 2 - radius;
  // The contact skin keeps a pushable that lands on the hero a hair away
  // from it; touching, it froze the hero in place.
  const collider = world.createCollider(
    ColliderDesc.capsule(halfSegment, radius)
      .setRotation(lying ? Math.PI / 2 : 0)
      .setContactSkin(2 * CONTACT_GAP),
    body,
  );
  return {
    body,
    collider,
    start,
    halfHeight: box.height / 2,
    mass: box.width * box.height,
    alive: true,
    fallSpeed: 0,
    rollX: 0,
    rollY: 0,
    grounded: false,
    coyoteTicks: 0,
    bufferedJumpTicks: 0,
    canDoubleJump: true,
  };
}
