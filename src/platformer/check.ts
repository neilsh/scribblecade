import { findEntities } from "../level/entities";
import type { LevelMap } from "../level/level-map";
import { redAtHeroStarts } from "./compile";

/**
 * What would spoil a level for the platformer, most important first, so the
 * editor can tell the kid before they play:
 *
 * - `no-hero`: no green, so there is nothing to move. Play waits for one.
 * - `no-goal`: no blue, so the level can't be won. It still plays.
 * - `red-at-start`: red touching a hero piece where it starts. That red is
 *   drawn but harmless, or the level would restart forever; `cells` are the
 *   red cells to mark.
 */
export type LevelProblem =
  | { readonly kind: "no-hero" }
  | { readonly kind: "no-goal" }
  | { readonly kind: "red-at-start"; readonly cells: readonly number[] };

/** Every problem `map` has, in the order above. */
export function checkLevel(map: LevelMap): LevelProblem[] {
  const problems: LevelProblem[] = [];
  if (findEntities(map, "green").length === 0) problems.push({ kind: "no-hero" });
  if (findEntities(map, "blue").length === 0) problems.push({ kind: "no-goal" });
  const red = redAtHeroStarts(map);
  if (red.length > 0) problems.push({ kind: "red-at-start", cells: red });
  return problems;
}
