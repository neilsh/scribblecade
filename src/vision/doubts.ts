import type { Corners } from "./flatten";
import { type FoundPage, findPage } from "./find-page";
import type { RgbaImage } from "./image";
import { type InkGroup, hueFromBorder, matchKeyColors } from "./find-color-key";

/*
 * How sure the photo reading is (docs/spec.md, How sure the reading is):
 * the clues the vision phases already have about a guess that may be
 * wrong, so the app can skip the kid's check when there are none. A doubt
 * says only that a guess may be wrong, never that it is.
 */

/**
 * Ink within this many degrees of hue of a border between two key colors
 * is a doubt. Measured on the fixtures: the nearest correct reads sit 3
 * degrees off the blue/purple border (purples at 279), and a navy at 275,
 * 1 degree off it, read blue only just. So 2 is the most the fixtures
 * allow, not a measured margin: a misread farther off the border is missed.
 */
const BORDER_DOUBT = 2;
/**
 * A found side whose line fewer than this share of its rays met is faint.
 * The fixtures' four-sided frames have 0.72 to 0.94.
 */
const FAINT_SIDE = 0.6;

/**
 * A reason a reading may be wrong:
 *
 * - `no-page`: no page was found; the kid places the corners.
 * - `paper-edge`: the corners came from the paper's edges, not a printed
 *   frame; on plain paper the table or a shadow can fool them.
 * - `side-off-photo`: one side ran off the photo and its edge stood in.
 * - `faint-side`: a side's line was met by few of its rays.
 * - `near-border`: a marker's hue sits on the border of two key colors.
 * - `no-key-color`: a marker of no key color (orange, yellow, pink), so
 *   its ink gets no anchor and mostly reads as
 *   paper. Often that is right (a yellow sun), so this can be a false alarm.
 */
export type Doubt =
  | { readonly kind: "no-page" }
  | { readonly kind: "paper-edge" }
  | { readonly kind: "side-off-photo" }
  | { readonly kind: "faint-side"; readonly agreement: number }
  | { readonly kind: "near-border"; readonly hue: number }
  | { readonly kind: "no-key-color"; readonly hue: number };

/** Phase 1: the page's corners in `photo` (see `findPage`), and the doubts about them. */
export function findCorners(photo: RgbaImage): {
  readonly corners: Corners | null;
  readonly doubts: readonly Doubt[];
} {
  const found = findPage(photo);
  return { corners: found?.corners ?? null, doubts: pageDoubts(found) };
}

/** The doubts about a page `findPage` found, or `null` when it found none. */
export function pageDoubts(found: FoundPage | null): Doubt[] {
  if (!found) return [{ kind: "no-page" }];
  const doubts: Doubt[] = [];
  if (found.from === "edge") doubts.push({ kind: "paper-edge" });
  if (found.sides < 4) doubts.push({ kind: "side-off-photo" });
  if (found.agreement < FAINT_SIDE) doubts.push({ kind: "faint-side", agreement: found.agreement });
  return doubts;
}

/** The doubts about a page's ink groups (see `findInkGroups`). */
export function inkDoubts(groups: readonly InkGroup[]): Doubt[] {
  const matched = new Set(matchKeyColors(groups).map(({ group }) => group));
  return groups.flatMap((group): Doubt[] => {
    if (!matched.has(group)) return [{ kind: "no-key-color", hue: group.hue }];
    if (hueFromBorder(group.hue) <= BORDER_DOUBT) return [{ kind: "near-border", hue: group.hue }];
    return [];
  });
}
