/**
 * The platformer's rule toggles (docs/spec.md, Rule toggles). Each has a
 * level-wide value here; red's and purple's can also be set per thing in
 * the editor (see `EntityProps`).
 * Jump and Maze are named presets of them.
 */
export interface Rules {
  /**
   * `jump`: seen from the side, with gravity; left, right and jump.
   * `steer`: seen from above, with no gravity; move in four directions.
   * `roll`: seen from above, with no gravity; tilting the device (or the
   * arrows) speeds a ball up that way, and it rolls on.
   */
  readonly controls: "jump" | "steer" | "roll";
  /** What the bottom page edge does: lets things fall off, or is a wall. */
  readonly bottomEdge: "respawn" | "wall";
  /** What red ink does to a hero piece: destroys it, or sends it back to its start. */
  readonly red: "destroys" | "sendsBack";
  /**
   * How red ink moves: stays where drawn; chases the nearest hero piece,
   * gliding through the air; or patrols, walking back and forth on the
   * ground (in Jump) and running at a hero piece it can see straight
   * across.
   */
  readonly redMoves: RedMoves;
  /** What purple things do at the start, unless set per thing. */
  readonly purple: "falls" | "staysPut";
}

export type RedMoves = "stays" | "chases" | "patrols";

export const JUMP_RULES: Rules = {
  controls: "jump",
  bottomEdge: "respawn",
  red: "destroys",
  redMoves: "stays",
  purple: "falls",
};

export const MAZE_RULES: Rules = {
  controls: "steer",
  bottomEdge: "wall",
  red: "sendsBack",
  redMoves: "stays",
  purple: "falls",
};

export const ROLL_RULES: Rules = {
  controls: "roll",
  bottomEdge: "wall",
  red: "sendsBack",
  redMoves: "stays",
  purple: "falls",
};

import type { GameMode } from "../level/game-mode";

/** One game the kid can pick in the editor: its name and what it sets. */
export interface GameChoice {
  readonly name: string;
  readonly mode: GameMode;
  /** The preset's rules; left out for games on their own engine. */
  readonly rules?: Rules;
}

/**
 * Every game the editor's game picker offers, in order: Jump, Maze and Roll
 * are presets of the platformer's rule toggles; the rest are their own engines.
 */
export const GAME_CHOICES: readonly GameChoice[] = [
  { name: "Jump", mode: "platformer", rules: JUMP_RULES },
  { name: "Maze", mode: "platformer", rules: MAZE_RULES },
  { name: "Roll", mode: "platformer", rules: ROLL_RULES },
  { name: "Throw", mode: "slingshot" },
  { name: "Pinball", mode: "pinball" },
  { name: "Golf", mode: "golf" },
  { name: "Herd", mode: "herd" },
];

/** A named set of rules, shown to the kid as a game. */
export type Preset = "jump" | "maze" | "roll";

const PRESETS: Readonly<Record<Preset, Rules>> = {
  jump: JUMP_RULES,
  maze: MAZE_RULES,
  roll: ROLL_RULES,
};

/** The preset `rules` match, if any. */
export function presetOf(rules: Rules): Preset | undefined {
  const names: readonly Preset[] = ["jump", "maze", "roll"];
  return names.find((name) => sameRules(PRESETS[name], rules));
}

function sameRules(a: Rules, b: Rules): boolean {
  return (
    a.controls === b.controls &&
    a.bottomEdge === b.bottomEdge &&
    a.red === b.red &&
    a.redMoves === b.redMoves &&
    a.purple === b.purple
  );
}

const CHOICES: { readonly [K in keyof Rules]: readonly Rules[K][] } = {
  controls: ["jump", "steer", "roll"],
  bottomEdge: ["respawn", "wall"],
  red: ["destroys", "sendsBack"],
  redMoves: ["stays", "chases", "patrols"],
  purple: ["falls", "staysPut"],
};

/** `rules` with `toggle` stepped to its next value, wrapping round. */
export function stepRule(rules: Rules, toggle: keyof Rules): Rules {
  if (toggle === "controls") {
    const next = { jump: "steer", steer: "roll", roll: "jump" } as const;
    return { ...rules, controls: next[rules.controls] };
  }
  if (toggle === "bottomEdge") {
    return { ...rules, bottomEdge: rules.bottomEdge === "respawn" ? "wall" : "respawn" };
  }
  if (toggle === "red") {
    return { ...rules, red: rules.red === "destroys" ? "sendsBack" : "destroys" };
  }
  if (toggle === "redMoves") {
    const next = { stays: "chases", chases: "patrols", patrols: "stays" } as const;
    return { ...rules, redMoves: next[rules.redMoves] };
  }
  return { ...rules, purple: rules.purple === "falls" ? "staysPut" : "falls" };
}

/** Saved rules, with any value this version doesn't know set as in Jump. */
export function validRules(saved: unknown): Rules {
  const fields =
    typeof saved === "object" && saved !== null
      ? (saved as Partial<Record<keyof Rules, unknown>>)
      : {};
  const pick = <K extends keyof Rules>(toggle: K): Rules[K] =>
    CHOICES[toggle].find((choice) => choice === fields[toggle]) ?? JUMP_RULES[toggle];
  return {
    controls: pick("controls"),
    bottomEdge: pick("bottomEdge"),
    red: pick("red"),
    redMoves: pick("redMoves"),
    purple: pick("purple"),
  };
}

/** What the kid sees a level's game called, on the button that swaps them. */
export function gameName(mode: GameMode | undefined, rules: Rules | undefined): string {
  if (mode === "slingshot") return "Throw";
  if (mode === "pinball") return "Pinball";
  if (mode === "golf") return "Golf";
  if (mode === "herd") return "Herd";
  const preset = presetOf(rules ?? JUMP_RULES);
  const names = { jump: "Jump", maze: "Maze", roll: "Roll" } as const;
  return preset === undefined ? "My rules" : names[preset];
}
