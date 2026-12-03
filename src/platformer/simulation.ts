import {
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
export type PlatformerEvent = { readonly type: "respawned"; readonly piece: number };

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
  readonly heroCount: number;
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

interface HeroPiece {
  readonly body: RigidBody;
  readonly collider: Collider;
  /** Where the hero starts. */
  readonly start: HeroPosition;
  readonly halfHeight: number;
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
): Promise<PlatformerSimulation> {
  await loadPhysics();

  // y points down, like the level map and the screen. Heroes apply their own
  // gravity; the world has none because nothing else moves yet.
  const world = new World({ x: 0, y: 0 });
  world.timestep = DT;

  for (const box of level.terrain) addStaticBox(world, box);
  addPageEdgeWalls(world, level);

  const controller = world.createCharacterController(CONTACT_GAP);
  controller.setUp({ x: 0, y: -1 });
  controller.setSlideEnabled(true);

  const heroes = level.heroStarts.map((box) => createHero(world, box));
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
    // Heroes are the only kinematic bodies, so this keeps them from blocking
    // each other.
    controller.computeColliderMovement(hero.collider, wanted, QueryFilterFlags.EXCLUDE_KINEMATIC);
    let moved = controller.computedMovement();
    if (wanted.y > 0 && moved.y < wanted.y * 0.5 && Math.abs(moved.x) < Math.abs(wanted.x) * 0.5) {
      // Falling while pushing into a wall on the right: Rapier's controller
      // (0.21) holds the hero still instead of letting it slide down. Fall
      // straight down instead.
      controller.computeColliderMovement(
        hero.collider,
        { x: 0, y: wanted.y },
        QueryFilterFlags.EXCLUDE_KINEMATIC,
      );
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

  const respawnFallenHeroes = (): void => {
    heroes.forEach((hero, piece) => {
      if (hero.body.translation().y - hero.halfHeight < respawnY) return;
      hero.body.setTranslation(hero.start, true);
      hero.fallSpeed = 0;
      hero.grounded = false;
      hero.coyoteTicks = 0;
      hero.bufferedJumpTicks = 0;
      events.push({ type: "respawned", piece });
    });
  };

  const heroAt = (piece: number): HeroPiece => {
    const hero = heroes[piece];
    if (!hero) throw new RangeError(`No hero piece ${String(piece)}.`);
    return hero;
  };

  return {
    step(actions) {
      events = [];
      const jumpPressed = actions.jump && !jumpWasHeld;
      jumpWasHeld = actions.jump;
      for (const hero of heroes) moveHero(hero, actions, jumpPressed);
      world.step();
      respawnFallenHeroes();
      // Move respawned colliders with their bodies now, so the next step's
      // collision checks start from the right place.
      world.propagateModifiedBodyPositionsToColliders();
      tick++;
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
    free() {
      world.free();
    },
  };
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

function createHero(world: World, box: Box): HeroPiece {
  // Start just above where it was drawn: a hero touching the floor at the
  // start would count as stuck in it.
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 - 2 * CONTACT_GAP };
  const body = world.createRigidBody(
    RigidBodyDesc.kinematicPositionBased().setTranslation(start.x, start.y),
  );
  // A capsule, not a box: Rapier's character controller (0.21) gets stuck
  // on the small steps between cell rectangles with a box, but climbs them
  // with a capsule. The hero still looks like a rectangle. A hero wider than
  // it is tall gets a capsule lying on its side, so it is as wide as it looks.
  const radius = Math.min(box.width, box.height) / 2;
  const lying = box.width > box.height;
  const halfSegment = Math.max(box.width, box.height) / 2 - radius;
  const collider = world.createCollider(
    ColliderDesc.capsule(halfSegment, radius).setRotation(lying ? Math.PI / 2 : 0),
    body,
  );
  return {
    body,
    collider,
    start,
    halfHeight: box.height / 2,
    fallSpeed: 0,
    grounded: false,
    coyoteTicks: 0,
    bufferedJumpTicks: 0,
  };
}
