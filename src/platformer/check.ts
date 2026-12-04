import { findEntities } from "../level/entities";
import { KEY_COLORS, type LevelMap } from "../level/level-map";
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
 * - `specks`: tiny dots of ink, likely smudges the camera read; `cells`
 *   are their cells. A green speck would be a hero piece, a blue one a goal
 *   too small to see. The only thing of a color is never a speck, so the
 *   fix can't erase the level's one hero or goal. The editor offers to
 *   erase them in one tap.
 *
 * `red-at-start` and `specks` have a one-tap fix: erase `cells`.
 */
export type LevelProblem =
  | { readonly kind: "no-hero" }
  | { readonly kind: "red-at-start"; readonly cells: readonly number[] }
  | { readonly kind: "no-goal" }
  | { readonly kind: "specks"; readonly cells: readonly number[] };

/**
 * On a map 512 cells long, things of fewer cells than this are specks:
 * about a 5 by 5 dot. The clean-up already drops ones of 9 cells or fewer;
 * the smallest drawn things in the platformer fixtures (the dot of "1.")
 * have over 30. Smaller maps scale it by area, so a hand-made map a few
 * cells across has no specks.
 */
const SPECK_CELLS = 24;
const SPECK_LONG_EDGE = 512;

/** The cells of every thing, of any color, small enough to be a speck. */
export function findSpecks(map: LevelMap): number[] {
  const scale = Math.max(map.width, map.height) / SPECK_LONG_EDGE;
  const limit = SPECK_CELLS * scale * scale;
  return KEY_COLORS.flatMap((color) => {
    const entities = findEntities(map, color);
    // The only thing of its color is kept: it may be the level's one goal.
    if (entities.length < 2) return [];
    return entities.filter((entity) => entity.cells.length < limit).flatMap((e) => e.cells);
  });
}

/** Every problem `map` has, in the order above. */
export function checkLevel(map: LevelMap): LevelProblem[] {
  const problems: LevelProblem[] = [];
  if (findEntities(map, "green").length === 0) problems.push({ kind: "no-hero" });
  const red = redAtHeroStarts(map);
  if (red.length > 0) problems.push({ kind: "red-at-start", cells: red });
  if (findEntities(map, "blue").length === 0) problems.push({ kind: "no-goal" });
  const specks = findSpecks(map);
  if (specks.length > 0) problems.push({ kind: "specks", cells: specks });
  return problems;
}
