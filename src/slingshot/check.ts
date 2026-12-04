import { findEntities } from "../level/entities";
import type { LevelMap } from "../level/level-map";
import { findSpecks, type LevelProblem } from "../platformer/check";

/**
 * What would spoil a level for the slingshot, most important first:
 * `no-hero` when nothing green can be thrown (Play waits for some), and
 * `no-goal` when no blue target can be hit (it still plays, for fun), and
 * `specks` as in the platformer.
 */
export function checkSlingshot(map: LevelMap): LevelProblem[] {
  const problems: LevelProblem[] = [];
  if (findEntities(map, "green").length === 0) problems.push({ kind: "no-hero" });
  if (findEntities(map, "blue").length === 0) problems.push({ kind: "no-goal" });
  const specks = findSpecks(map);
  if (specks.length > 0) problems.push({ kind: "specks", cells: specks });
  return problems;
}
