import type { LevelMap } from "../level/level-map";
import type { LevelProblem } from "../platformer/check";
import { checkSlingshot } from "../slingshot/check";

/**
 * What would spoil a level for golf: the same as the slingshot's, read as
 * `no-hero` (no green ball), `no-goal` (no blue hole) and `specks`.
 */
export function checkGolf(map: LevelMap): LevelProblem[] {
  return checkSlingshot(map);
}
