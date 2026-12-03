/**
 * What the player is doing during one simulation step. Input devices fill
 * this in; the simulation reads it. Values are "held", not "just pressed".
 */
export interface Actions {
  left: boolean;
  right: boolean;
  jump: boolean;
}

export function noActions(): Actions {
  return { left: false, right: false, jump: false };
}
