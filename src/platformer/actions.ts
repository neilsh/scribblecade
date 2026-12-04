/**
 * What the player is doing during one simulation step. Input devices fill
 * this in; the simulation reads it. Values are "held", not "just pressed".
 */
export interface Actions {
  left: boolean;
  right: boolean;
  /** Jump; seen from above (the "steer" rule), move up. */
  jump: boolean;
  /** Seen from above, move down; otherwise unused. */
  down: boolean;
}

export function noActions(): Actions {
  return { left: false, right: false, jump: false, down: false };
}
