import type { PlatformerEvent } from "../platformer/simulation";

/** The game's sounds. */
export type Cue = "collect" | "destroyed" | "win";

const CUES: Readonly<Record<PlatformerEvent["type"], Cue | undefined>> = {
  collected: "collect",
  destroyed: "destroyed",
  sentBack: "destroyed",
  won: "win",
  respawned: undefined,
  landed: undefined,
  doubleJumped: undefined,
  fell: undefined,
  restarted: undefined,
};

/** The sound for a platformer event, if it has one. */
export function cueFor(event: PlatformerEvent): Cue | undefined {
  return CUES[event.type];
}
