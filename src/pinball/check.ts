import { findEntities } from "../level/entities";
import type { LevelMap } from "../level/level-map";
import { findSpecks, type LevelProblem } from "../platformer/check";

/**
 * What would spoil a level for pinball, most important first: `no-hero`
 * when there is no green ball (Play waits for one), `no-goal` when there is no
 * blue bumper to light (it still plays, for fun), and `specks` as in the
 * platformer.
 */
export function checkPinball(map: LevelMap): LevelProblem[] {
  const problems: LevelProblem[] = [];
  if (findEntities(map, "green").length === 0) problems.push({ kind: "no-hero" });
  if (findEntities(map, "blue").length === 0) problems.push({ kind: "no-goal" });
  const specks = findSpecks(map);
  if (specks.length > 0) problems.push({ kind: "specks", cells: specks });
  return problems;
}
