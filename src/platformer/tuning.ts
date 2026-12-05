/**
 * Platformer feel. Lengths are fractions of the page's long edge and times
 * are in seconds, so a level plays the same whatever its cell count
 * (docs/spec.md, World rules).
 */

/** Simulation steps per second. */
export const STEPS_PER_SECOND = 60;

/** Length of the page's long edge in physics units (meters for Rapier). */
export const PAGE_LONG_EDGE = 16;

/** Highest jump, from feet on the ground to feet at the top. */
export const JUMP_HEIGHT = 0.16;
/** Time from leaving the ground to the top of a full jump. */
export const JUMP_RISE_SECONDS = 0.4;
/** Walking speed, in page long edges per second. */
export const RUN_SPEED = 0.35;
/**
 * How fast red ink that chases moves, in page long edges per second: slower
 * than a hero piece, so a kid can get away.
 */
export const CHASE_SPEED = 0.12;
/**
 * Rolling (the "roll" rule): the ball's top speed with the device tilted
 * all the way, in page long edges per second, and how quickly it gets there
 * and slows down again, per second. Lower drag rolls on for longer.
 */
export const ROLL_TOP_SPEED = 0.5;
export const ROLL_DRAG = 1.5;
/** How much of its speed a rolling ball keeps when it bounces off a wall. */
export const ROLL_BOUNCE = 0.3;
/** How fast red ink that patrols walks, in page long edges per second, until it sees a hero piece. */
export const PATROL_SPEED = 0.07;
/** How fast patrolling red ink runs at a hero piece it sees: still slower than a hero. */
export const PATROL_CHASE_SPEED = 0.18;
/**
 * The kid's jump and speed tweak: three steps each, the middle one as
 * tuned above. Jumps scale in height (gravity stays), runs in speed, and a
 * pushable moves with the hero's speed.
 */
export const JUMP_STEPS = [0.75, 1, 1.3] as const;
export const SPEED_STEPS = [0.7, 1, 1.35] as const;

/** Fastest fall, in page long edges per second. */
export const MAX_FALL_SPEED = 1.2;

/**
 * Highest double jump, from where it starts. A hero piece has one double
 * jump, a jump in the air, given back each time it lands or starts again.
 */
export const DOUBLE_JUMP_HEIGHT = 0.12;

/** A jump still works this long after walking off a ledge. */
export const COYOTE_SECONDS = 0.1;
/** A jump pressed this long before landing still happens on landing. */
export const JUMP_BUFFER_SECONDS = 0.1;

/** The hero's collision box stays within these sizes; its look does not. */
export const HERO_MIN_WIDTH = 0.02;
export const HERO_MAX_WIDTH = 0.06;
export const HERO_MIN_HEIGHT = 0.03;
export const HERO_MAX_HEIGHT = 0.09;

/** Steps up to this fraction of the hero's height are climbed by walking. */
export const STEP_UP_FRACTION = 0.3;

/** How far below the page a hero piece falls before it respawns. */
export const RESPAWN_DEPTH = 0.1;

/**
 * A hero piece pushes a pushable of this much ink at half walking speed. The
 * area is in page long edges squared, so 0.01 is a square a tenth of the
 * page's long edge across. Smaller pushables go faster, bigger ones slower:
 * the speed is walking speed times `PUSH_EASY_AREA / (PUSH_EASY_AREA + area)`.
 */
export const PUSH_EASY_AREA = 0.01;
/** How much a pushable sticks to what it rests on, 0 to 1. */
export const PUSHABLE_FRICTION = 0.5;

/**
 * A pushable at least this many times taller than it is wide can tip over,
 * like a domino. Squatter ones stay upright, so a hero can't roll them along
 * or ride up over them (docs/adr/0007).
 */
export const TOPPLE_RATIO = 2;
/** How quickly a swinging or toppling pushable's turning dies down, per second. */
export const TURN_DAMPING = 1.5;
/**
 * How far, in radians, a swing tilts with a hero piece standing at its far
 * end: about 20°, enough to see.
 */
export const SWING_TILT = 0.35;
/**
 * How damped a swing's spring is: 1 settles without overshooting, lower
 * values swing past and back a little first.
 */
export const SWING_DAMPING_RATIO = 0.7;
