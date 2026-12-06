import type { LevelProblem } from "../platformer/check";
import type { Doubt } from "../vision/doubts";

/**
 * Whether a new photo's reading may skip the corners and colors steps
 * (issue #126, step 6): only when no phase has any doubt about it and the
 * game's own check finds nothing wrong. The doubt signal hasn't caught a
 * real misread yet, so any clue at all sends the kid to the steps.
 */
export function canSkipChecks(
  pageDoubts: readonly Doubt[],
  inkDoubts: readonly Doubt[],
  problems: readonly LevelProblem[],
): boolean {
  return pageDoubts.length === 0 && inkDoubts.length === 0 && problems.length === 0;
}
