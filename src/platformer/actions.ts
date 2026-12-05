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
  /**
   * How far the device is tilted, -1 to 1 each way (right and down
   * positive), for the "roll" rule; 0 without tilt.
   */
  tiltX: number;
  tiltY: number;
}

/** The actions a button or key holds: on or off. */
export type ButtonAction = "left" | "right" | "jump" | "down";

export function noActions(): Actions {
  return { left: false, right: false, jump: false, down: false, tiltX: 0, tiltY: 0 };
}
