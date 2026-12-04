import { findEntities } from "../level/entities";
import type { LevelMap } from "../level/level-map";
import { redAtHeroStarts } from "./compile";

/**
 * What would spoil a level for the platformer, most important first, so the
 * editor can tell the kid before they play:
 *
 * - `no-hero`: no green, so there is nothing to move. Play waits for one.
 * - `red-at-start`: red touching a hero piece where it starts. That red is
 *   drawn but harmless, or the level would restart forever; `cells` are the
 *   red cells to mark. It comes before `no-goal` because the editor marks
 *   it on the page, and the hint should say what the mark is.
 * - `no-goal`: no blue, so the level can't be won. It still plays.
 */
export type LevelProblem =
  | { readonly kind: "no-hero" }
  | { readonly kind: "red-at-start"; readonly cells: readonly number[] }
  | { readonly kind: "no-goal" };

/** Every problem `map` has, in the order above. */
export function checkLevel(map: LevelMap): LevelProblem[] {
  const problems: LevelProblem[] = [];
  if (findEntities(map, "green").length === 0) problems.push({ kind: "no-hero" });
  const red = redAtHeroStarts(map);
  if (red.length > 0) problems.push({ kind: "red-at-start", cells: red });
  if (findEntities(map, "blue").length === 0) problems.push({ kind: "no-goal" });
  return problems;
}
