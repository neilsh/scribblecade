import { checkGolf } from "../golf/check";
import { checkHerd } from "../herd/check";
import type { GameMode } from "../level/game-mode";
import type { LevelMap } from "../level/level-map";
import { checkPinball } from "../pinball/check";
import { checkLevel, type LevelProblem } from "../platformer/check";
import { JUMP_RULES, type Rules } from "../platformer/rules";
import { checkSlingshot } from "../slingshot/check";

/**
 * What would spoil `map` as a level of `mode`, most important first (see
 * `checkLevel`): the editor's hint, and (issue #126, step 6) a reason to
 * doubt a photo's reading. `rules` picks Jump, Maze or Roll for the platformer.
 */
export function checkFor(
  mode: GameMode | undefined,
  map: LevelMap,
  rules: Rules = JUMP_RULES,
): LevelProblem[] {
  return mode === undefined || mode === "platformer" ? checkLevel(map, rules) : CHECKS[mode](map);
}

const CHECKS: Readonly<Record<Exclude<GameMode, "platformer">, (map: LevelMap) => LevelProblem[]>> =
  { slingshot: checkSlingshot, pinball: checkPinball, golf: checkGolf, herd: checkHerd };
