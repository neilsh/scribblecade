import { findEntities } from "../level/entities";
import { KEY_COLORS, keyColorCode, type LevelMap } from "../level/level-map";
import { cellSizeOf, findHeroStarts, redAtHeroStarts } from "./compile";
import { JUMP_RULES, type Rules } from "./rules";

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
 * - `walled-in`: in Maze and Roll (no gravity), blue goals that no hero
 *   piece can reach because black walls shut them in; `cells` are their
 *   cells. The editor marks them; the kid opens a path. Jump is not
 *   checked: what a jump reaches is too hard to tell for sure.
 *
 * `red-at-start` and `specks` have a one-tap fix: erase `cells`.
 */
export type LevelProblem =
  | { readonly kind: "no-hero" }
  | { readonly kind: "red-at-start"; readonly cells: readonly number[] }
  | { readonly kind: "no-goal" }
  | { readonly kind: "specks"; readonly cells: readonly number[] }
  | { readonly kind: "walled-in"; readonly cells: readonly number[] };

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

/**
 * The cells of blue goals that no hero piece can get to in a game seen from
 * above. A hero piece's middle can be wherever a square as wide as its
 * collision box's short side, less a cell to spare, holds no black; the
 * page edges are walls. Red, purple and other ink don't block: red only
 * sends a piece back, and purple can be pushed. A goal counts as reached
 * when it comes within that half-width of somewhere a middle can be, so
 * the check errs toward saying a goal is fine.
 */
export function findWalledInGoals(map: LevelMap): number[] {
  const { width, height, cells } = map;
  const starts = findHeroStarts(map);
  const goals = findEntities(map, "blue");
  if (starts.length === 0 || goals.length === 0) return [];
  const cellSize = cellSizeOf(map);
  const shortSide = Math.min(...starts.map((box) => Math.min(box.width, box.height)));
  const reach = Math.max(0, Math.floor(shortSide / cellSize / 2) - 1);
  const black = keyColorCode("black");
  // Black grown by `reach` in every direction: where a middle can't be.
  const blocked = grow(
    Uint8Array.from(cells, (value) => (value === black ? 1 : 0)),
    width,
    height,
    reach,
  );
  const open = new Uint8Array(width * height);
  const queue: number[] = [];
  for (const box of starts) {
    const x = clampCell(width, Math.floor((box.x + box.width / 2) / cellSize));
    const y = clampCell(height, Math.floor((box.y + box.height / 2) / cellSize));
    const index = y * width + x;
    // A start already in black stays put; it reaches only what it touches.
    if (open[index] === 0) {
      open[index] = 1;
      queue.push(index);
    }
  }
  const visit = (next: number): void => {
    if (next < 0 || next >= open.length || open[next] === 1 || blocked[next] === 1) return;
    open[next] = 1;
    queue.push(next);
  };
  for (let head = 0; head < queue.length; head++) {
    const index = queue[head] ?? 0;
    const x = index % width;
    visit(x > 0 ? index - 1 : -1);
    visit(x < width - 1 ? index + 1 : -1);
    visit(index - width);
    visit(index + width);
  }
  const touched = grow(open, width, height, reach + 1);
  return goals
    .filter((goal) => !goal.cells.some((cell) => touched[cell] === 1))
    .flatMap((goal) => goal.cells);
}

/** `value` kept within the cells 0 to `size - 1`. */
function clampCell(size: number, value: number): number {
  return Math.max(0, Math.min(size - 1, value));
}

/** `mask` grown by `by` cells in every direction (a square), as a new mask. */
function grow(mask: Uint8Array, width: number, height: number, by: number): Uint8Array {
  if (by <= 0) return mask.slice();
  const rows = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    let last = -Infinity;
    // Two sweeps: the nearest set cell to the left, then to the right.
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x] === 1) last = x;
      if (x - last <= by) rows[y * width + x] = 1;
    }
    last = Infinity;
    for (let x = width - 1; x >= 0; x--) {
      if (mask[y * width + x] === 1) last = x;
      if (last - x <= by) rows[y * width + x] = 1;
    }
  }
  const out = new Uint8Array(mask.length);
  for (let x = 0; x < width; x++) {
    let last = -Infinity;
    for (let y = 0; y < height; y++) {
      if (rows[y * width + x] === 1) last = y;
      if (y - last <= by) out[y * width + x] = 1;
    }
    last = Infinity;
    for (let y = height - 1; y >= 0; y--) {
      if (rows[y * width + x] === 1) last = y;
      if (last - y <= by) out[y * width + x] = 1;
    }
  }
  return out;
}

/** Every problem `map` has under `rules`, in the order above. */
export function checkLevel(map: LevelMap, rules: Rules = JUMP_RULES): LevelProblem[] {
  const problems: LevelProblem[] = [];
  if (findEntities(map, "green").length === 0) problems.push({ kind: "no-hero" });
  const red = redAtHeroStarts(map);
  if (red.length > 0) problems.push({ kind: "red-at-start", cells: red });
  if (findEntities(map, "blue").length === 0) problems.push({ kind: "no-goal" });
  const specks = findSpecks(map);
  if (specks.length > 0) problems.push({ kind: "specks", cells: specks });
  if (rules.controls !== "jump") {
    const walledIn = findWalledInGoals(map);
    if (walledIn.length > 0) problems.push({ kind: "walled-in", cells: walledIn });
  }
  return problems;
}
