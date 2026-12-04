import { findEntities } from "../level/entities";
import type { LevelMap } from "../level/level-map";
import type { LevelProblem } from "../platformer/check";

/**
 * What would spoil a level for the slingshot, most important first:
 * `no-hero` when nothing green can be thrown (Play waits for some), and
 * `no-goal` when no blue target can be hit (it still plays, for fun).
 */
export function checkSlingshot(map: LevelMap): LevelProblem[] {
  const problems: LevelProblem[] = [];
  if (findEntities(map, "green").length === 0) problems.push({ kind: "no-hero" });
  if (findEntities(map, "blue").length === 0) problems.push({ kind: "no-goal" });
  return problems;
}
