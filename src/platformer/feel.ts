// Kept apart from the simulation so screens can use it without loading physics.

/** The kid's tweak: a step of `JUMP_STEPS` and of `SPEED_STEPS`, 1 being as tuned. */
export interface Feel {
  readonly jump: 0 | 1 | 2;
  readonly speed: 0 | 1 | 2;
}

export const DEFAULT_FEEL: Feel = { jump: 1, speed: 1 };
