/**
 * The games a level can be played as (docs/spec.md, Color rules): each
 * gives the same key colors its own roles.
 */
export type GameMode = "platformer" | "slingshot" | "pinball" | "golf" | "herd";

/** Whether `value` is a game mode this version knows. */
export function isGameMode(value: unknown): value is GameMode {
  return (
    value === "platformer" ||
    value === "slingshot" ||
    value === "pinball" ||
    value === "golf" ||
    value === "herd"
  );
}
