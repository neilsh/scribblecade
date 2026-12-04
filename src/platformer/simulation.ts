import {
  CoefficientCombineRule,
  ColliderDesc,
  QueryFilterFlags,
  RigidBodyDesc,
  World,
  init as initRapier,
} from "@dimforge/rapier2d-deterministic-compat";
import type { Collider, RigidBody } from "@dimforge/rapier2d-deterministic-compat";
import { TRANSFORM_STRIDE } from "../scene/scene";
import type { Actions } from "./actions";
import type { Box, PlatformerLevel } from "./compile";
import {
  COYOTE_SECONDS,
  JUMP_BUFFER_SECONDS,
  JUMP_HEIGHT,
  JUMP_RISE_SECONDS,
  MAX_FALL_SPEED,
  PAGE_LONG_EDGE,
  RESPAWN_DEPTH,
  RUN_SPEED,
  STEP_UP_FRACTION,
  STEPS_PER_SECOND,
} from "./tuning";

/** Something that happened during a step, for sounds and effects. */
export type PlatformerEvent =
  /** A hero piece fell off the bottom and is back at its start. */
  | { readonly type: "respawned"; readonly piece: number }
  /** A hero piece touched a goal; `left` goals remain. */
  | { readonly type: "collected"; readonly goal: number; readonly left: number }
  /** A hero piece touched red ink and is gone. */
  | { readonly type: "destroyed"; readonly piece: number }
  /** Every hero piece was gone, so the whole level started over. */
  | { readonly type: "restarted" }
  /** The last goal was collected. Nothing moves after this. */
  | { readonly type: "won" };

/** Where a hero piece is: the center of its collision box, in world units. */
export interface HeroPosition {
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
  heroPosition(piece: number): HeroPosition;
  /** Whether a hero piece is still in play, not destroyed. */
  heroAlive(piece: number): boolean;
  readonly heroCount: number;
  /** Goals not collected yet. */
  readonly goalsLeft: number;
  /** Whether every goal has been collected. */
  readonly won: boolean;
  /**
   * Puts hero pieces and goals back to the start, as when every hero piece
   * is destroyed. The tick count carries on.
   */
  restart(): void;
  /**
   * Writes one (id, x, y, angle) entry per hero piece into `out`, with the
   * piece's index as its id. `out` needs room for
   * `heroCount * TRANSFORM_STRIDE` numbers.
   */
  writeTransforms(out: Float32Array): void;
  /** Releases the physics world. The simulation can't be used afterwards. */
  free(): void;
}

const DT = 1 / STEPS_PER_SECOND;
const GRAVITY = (2 * JUMP_HEIGHT * PAGE_LONG_EDGE) / JUMP_RISE_SECONDS ** 2;
const JUMP_SPEED = GRAVITY * JUMP_RISE_SECONDS;
const COYOTE_TICKS = Math.round(COYOTE_SECONDS * STEPS_PER_SECOND);
const JUMP_BUFFER_TICKS = Math.round(JUMP_BUFFER_SECONDS * STEPS_PER_SECOND);
/** Gap the character controller keeps between a hero and terrain. */
const CONTACT_GAP = 0.001 * PAGE_LONG_EDGE;
/** Thickness of the invisible walls along the page's left, right and top edges. */
const EDGE_WALL = 0.1 * PAGE_LONG_EDGE;

let physicsReady: Promise<void> | undefined;

/** Loads Rapier's WebAssembly once. */
function loadPhysics(): Promise<void> {
  physicsReady ??= initRapier();
  return physicsReady;
}

/**
 * How a hero piece moves (spike, issue #9): Rapier's kinematic character
 * controller, or a dynamic capsule that can't rotate, driven by setting its
 * velocity.
 */
export type HeroController = "kinematic" | "dynamic";

export interface SimulationOptions {
  readonly hero?: HeroController;
  /** Spike only: purple boxes become loose boxes that fall and can be pushed. */
  readonly pushables?: boolean;
  /** Spike only: pushables can't tip over. */
  readonly lockPushables?: boolean;
}

/** Collision groups: heroes (group 2) touch everything but other heroes. */
const HERO_GROUPS = (0x0002 << 16) | 0xfffd;
/** How far below a dynamic hero to look for ground. */
const GROUND_PROBE = 2 * 0.001 * PAGE_LONG_EDGE;

interface HeroPiece {
  readonly kind: HeroController;
  readonly body: RigidBody;
  readonly collider: Collider;
  /** Where the hero starts. */
  readonly start: HeroPosition;
  readonly halfHeight: number;
  /** False once it touched red ink, until the level restarts. */
  alive: boolean;
  /** Vertical speed, positive downwards. */
  fallSpeed: number;
  /** Whether the hero ended the last tick standing on something. */
  grounded: boolean;
  /** Ticks left in which a jump may still start. */
  coyoteTicks: number;
  /** Ticks left in which an early jump press still counts. */
  bufferedJumpTicks: number;
}

/** Builds the physics world for a compiled level. */
export async function createPlatformerSimulation(
  level: PlatformerLevel,
  options: SimulationOptions = {},
): Promise<PlatformerSimulation & { pushablePosition(index: number): HeroPosition }> {
  await loadPhysics();
  const heroKind = options.hero ?? "kinematic";

  // y points down, like the level map and the screen. Heroes apply their own
  // gravity; the world's gravity moves only loose boxes.
  const world = new World({ x: 0, y: GRAVITY });
  world.timestep = DT;

  for (const box of level.terrain) addStaticBox(world, box);
  addPageEdgeWalls(world, level);
  // Goals and hazards are sensors: heroes pass into them, and a query after
  // each step finds what they touch.
  const touchables = new Map<number, Touchable>();
  level.goals.forEach((goal, index) => {
    for (const box of goal.boxes) {
      touchables.set(addSensorBox(world, box).handle, { kind: "goal", index });
    }
  });
  for (const box of level.hazards) {
    touchables.set(addSensorBox(world, box).handle, { kind: "hazard", index: 0 });
  }
  const collected = level.goals.map(() => false);
  let goalsLeft = collected.length;
  let won = false;

  const controller = world.createCharacterController(CONTACT_GAP);
  controller.setUp({ x: 0, y: -1 });
  controller.setSlideEnabled(true);

  const pushables = options.pushables
    ? level.otherInk
        .filter((ink) => ink.color === "purple")
        .map(({ box }) => {
          const body = world.createRigidBody(
            (options.lockPushables
              ? RigidBodyDesc.dynamic().lockRotations()
              : RigidBodyDesc.dynamic()
            ).setTranslation(box.x + box.width / 2, box.y + box.height / 2),
          );
          world.createCollider(
            ColliderDesc.cuboid(box.width / 2, box.height / 2).setFriction(0.5),
            body,
          );
          return body;
        })
    : [];
  controller.setApplyImpulsesToDynamicBodies(true);

  const heroes = level.heroStarts.map((box) => createHero(world, box, heroKind));
  if (heroes.length > 0) {
    const smallest = Math.min(...heroes.map((hero) => hero.halfHeight * 2));
    controller.enableAutostep(smallest * STEP_UP_FRACTION, CONTACT_GAP, false);
    controller.enableSnapToGround(smallest * STEP_UP_FRACTION);
  }

  // Collision checks only see colliders that have been through a step, so
  // take one empty step before the first real one.
  world.step();

  const respawnY = level.pageHeight + RESPAWN_DEPTH * PAGE_LONG_EDGE;
  let events: PlatformerEvent[] = [];
  let tick = 0;
  let jumpWasHeld = false;

  const moveHero = (hero: HeroPiece, actions: Actions, jumpPressed: boolean): void => {
    const direction = Number(actions.right) - Number(actions.left);
    hero.bufferedJumpTicks = jumpPressed
      ? JUMP_BUFFER_TICKS
      : Math.max(0, hero.bufferedJumpTicks - 1);
    if (hero.bufferedJumpTicks > 0 && hero.coyoteTicks > 0) {
      hero.fallSpeed = -JUMP_SPEED;
      hero.bufferedJumpTicks = 0;
      hero.coyoteTicks = 0;
    }
    if (hero.grounded && hero.fallSpeed >= 0) {
      // Resting on the ground: snap-to-ground keeps the hero there, and
      // pushing it into the floor every tick makes walking stutter.
      hero.fallSpeed = 0;
    } else {
      hero.fallSpeed = Math.min(hero.fallSpeed + GRAVITY * DT, MAX_FALL_SPEED * PAGE_LONG_EDGE);
    }

    const wanted = {
      x: direction * RUN_SPEED * PAGE_LONG_EDGE * DT,
      y: hero.fallSpeed * DT,
    };
    controller.computeColliderMovement(hero.collider, wanted, MOVE_FILTER);
    let moved = controller.computedMovement();
    if (wanted.y > 0 && moved.y < wanted.y * 0.5 && Math.abs(moved.x) < Math.abs(wanted.x) * 0.5) {
      // Falling while pushing into a wall on the right: Rapier's controller
      // (0.21) holds the hero still instead of letting it slide down. Fall
      // straight down instead.
      controller.computeColliderMovement(hero.collider, { x: 0, y: wanted.y }, MOVE_FILTER);
      moved = controller.computedMovement();
    }
    const grounded = controller.computedGrounded();
    hero.grounded = grounded;

    if (grounded) {
      hero.coyoteTicks = COYOTE_TICKS;
      hero.fallSpeed = Math.min(hero.fallSpeed, 0);
    } else {
      hero.coyoteTicks = Math.max(0, hero.coyoteTicks - 1);
    }
    // Bumped a ceiling: start falling instead of sticking to it.
    if (wanted.y < 0 && moved.y > wanted.y * 0.5) hero.fallSpeed = 0;

    const at = hero.body.translation();
    hero.body.setNextKinematicTranslation({ x: at.x + moved.x, y: at.y + moved.y });
  };

  /** Sets a dynamic hero's velocity; the physics step moves it. */
  const pushHero = (hero: HeroPiece, actions: Actions, jumpPressed: boolean): void => {
    const direction = Number(actions.right) - Number(actions.left);
    hero.bufferedJumpTicks = jumpPressed
      ? JUMP_BUFFER_TICKS
      : Math.max(0, hero.bufferedJumpTicks - 1);
    if (hero.bufferedJumpTicks > 0 && hero.coyoteTicks > 0) {
      hero.fallSpeed = -JUMP_SPEED;
      hero.bufferedJumpTicks = 0;
      hero.coyoteTicks = 0;
      hero.grounded = false;
    }
    // On the ground, keep pressing down gently so it stays in contact.
    if (hero.grounded && hero.fallSpeed >= 0) hero.fallSpeed = GRAVITY * DT;
    else hero.fallSpeed = Math.min(hero.fallSpeed + GRAVITY * DT, MAX_FALL_SPEED * PAGE_LONG_EDGE);
    // Standing still on the ground: grip, so it doesn't slide down slopes.
    const grip = direction === 0 && hero.grounded;
    hero.collider.setFriction(grip ? 1 : 0);
    hero.collider.setFrictionCombineRule(
      grip ? CoefficientCombineRule.Max : CoefficientCombineRule.Min,
    );
    hero.body.setLinvel({ x: direction * RUN_SPEED * PAGE_LONG_EDGE, y: hero.fallSpeed }, true);
  };

  /** After the physics step: what the solver did to a dynamic hero. */
  const settleHero = (hero: HeroPiece): void => {
    hero.fallSpeed = hero.body.linvel().y;
    const hit = world.castShape(
      hero.collider.translation(),
      hero.collider.rotation(),
      { x: 0, y: 1 },
      hero.collider.shape,
      0,
      GROUND_PROBE,
      true,
      QueryFilterFlags.EXCLUDE_SENSORS,
      HERO_GROUPS,
      hero.collider,
    );
    hero.grounded = hit !== null && hit.normal1.y < -0.5;
    if (hero.grounded) {
      hero.coyoteTicks = COYOTE_TICKS;
      // Not min(..., 0): the solver's upward push on a slope isn't a jump.
      hero.fallSpeed = 0;
    } else {
      hero.coyoteTicks = Math.max(0, hero.coyoteTicks - 1);
    }
  };

  const respawnFallenHeroes = (): void => {
    heroes.forEach((hero, piece) => {
      if (!hero.alive || hero.body.translation().y - hero.halfHeight < respawnY) return;
      putBack(hero);
      events.push({ type: "respawned", piece });
    });
  };

  const restart = (): void => {
    for (const hero of heroes) {
      hero.alive = true;
      hero.collider.setEnabled(true);
      putBack(hero);
    }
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
      const touched = { red: false };
      const goals = new Set<number>();
      world.intersectionsWithShape(
        hero.collider.translation(),
        hero.collider.rotation(),
        hero.collider.shape,
        (other) => {
          const thing = touchables.get(other.handle);
          if (thing?.kind === "hazard") touched.red = true;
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
      if (touched.red) {
        hero.alive = false;
        hero.collider.setEnabled(false);
        freeze(hero);
        events.push({ type: "destroyed", piece });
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

  return {
    step(actions) {
      events = [];
      tick++;
      if (won) return;
      const jumpPressed = actions.jump && !jumpWasHeld;
      jumpWasHeld = actions.jump;
      for (const hero of heroes) {
        if (!hero.alive) continue;
        if (hero.kind === "kinematic") moveHero(hero, actions, jumpPressed);
        else pushHero(hero, actions, jumpPressed);
      }
      world.step();
      for (const hero of heroes) if (hero.alive && hero.kind === "dynamic") settleHero(hero);
      respawnFallenHeroes();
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
    get goalsLeft() {
      return goalsLeft;
    },
    get won() {
      return won;
    },
    restart,
    writeTransforms(out) {
      heroes.forEach((hero, piece) => {
        const at = hero.body.translation();
        const offset = piece * TRANSFORM_STRIDE;
        out[offset] = piece;
        out[offset + 1] = at.x;
        out[offset + 2] = at.y;
        out[offset + 3] = 0;
      });
    },
    pushablePosition(index) {
      const body = pushables[index];
      if (!body) throw new RangeError(`No pushable ${String(index)}.`);
      const { x, y } = body.translation();
      return { x, y };
    },
    free() {
      world.free();
    },
  };
}

/** Something a hero piece can touch: a goal (by index) or red ink. */
interface Touchable {
  readonly kind: "goal" | "hazard";
  readonly index: number;
}

/**
 * Hero movement ignores other heroes (the only kinematic bodies, so hero
 * pieces don't push each other) and sensors (goals and red ink).
 */
const MOVE_FILTER: QueryFilterFlags =
  QueryFilterFlags.EXCLUDE_KINEMATIC | QueryFilterFlags.EXCLUDE_SENSORS;

/** A destroyed dynamic hero stays where it was. */
function freeze(hero: HeroPiece): void {
  if (hero.kind === "dynamic") hero.body.setLinvel({ x: 0, y: 0 }, false);
}

/** Puts a hero piece back at its start, at rest. */
function putBack(hero: HeroPiece): void {
  hero.body.setTranslation(hero.start, true);
  if (hero.kind === "dynamic") hero.body.setLinvel({ x: 0, y: 0 }, true);
  hero.fallSpeed = 0;
  hero.grounded = false;
  hero.coyoteTicks = 0;
  hero.bufferedJumpTicks = 0;
}

function addSensorBox(world: World, box: Box): Collider {
  return world.createCollider(
    ColliderDesc.cuboid(box.width / 2, box.height / 2)
      .setTranslation(box.x + box.width / 2, box.y + box.height / 2)
      .setSensor(true),
  );
}

function addStaticBox(world: World, box: Box): void {
  world.createCollider(
    ColliderDesc.cuboid(box.width / 2, box.height / 2).setTranslation(
      box.x + box.width / 2,
      box.y + box.height / 2,
    ),
  );
}

/**
 * The left, right and top page edges are walls. The side walls reach well
 * below the page so a falling hero can't slip around them before it
 * respawns.
 */
function addPageEdgeWalls(world: World, level: PlatformerLevel): void {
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
}

function createHero(world: World, box: Box, kind: HeroController): HeroPiece {
  // Start just above where it was drawn: a hero touching the floor at the
  // start would count as stuck in it.
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 - 2 * CONTACT_GAP };
  const body = world.createRigidBody(
    kind === "kinematic"
      ? RigidBodyDesc.kinematicPositionBased().setTranslation(start.x, start.y)
      : RigidBodyDesc.dynamic()
          .setTranslation(start.x, start.y)
          .lockRotations()
          .setGravityScale(0)
          .setCcdEnabled(true)
          // Contacts from this far, so a fast hero doesn't sink in first.
          .setSoftCcdPrediction(0.4),
  );
  // A capsule, not a box: Rapier's character controller (0.21) gets stuck
  // on the small steps between cell rectangles with a box, but climbs them
  // with a capsule. The hero still looks like a rectangle. A hero wider than
  // it is tall gets a capsule lying on its side, so it is as wide as it looks.
  const radius = Math.min(box.width, box.height) / 2;
  const lying = box.width > box.height;
  const halfSegment = Math.max(box.width, box.height) / 2 - radius;
  const collider = world.createCollider(
    ColliderDesc.capsule(halfSegment, radius)
      .setRotation(lying ? Math.PI / 2 : 0)
      .setCollisionGroups(HERO_GROUPS)
      .setFriction(0)
      .setFrictionCombineRule(CoefficientCombineRule.Min),
    body,
  );
  return {
    kind,
    body,
    collider,
    start,
    halfHeight: box.height / 2,
    alive: true,
    fallSpeed: 0,
    grounded: false,
    coyoteTicks: 0,
    bufferedJumpTicks: 0,
  };
}
