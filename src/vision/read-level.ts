import type { LevelMap } from "../level/level-map";
import { cleanUp } from "./clean-up";
import { type Corners, flattenPage } from "./flatten";
import type { RgbaImage } from "./image";
import { normalizeLight } from "./light";
import { type ColorKey, DEFAULT_COLOR_KEY, readColors } from "./read-colors";

/**
 * Reads a flattened page into a level map: evens out the light, reads each
 * cell's key color, then cleans it up (see `cleanUp`).
 */
export function readLevelMap(page: RgbaImage, colorKey: ColorKey = DEFAULT_COLOR_KEY): LevelMap {
  return readEvenPage(normalizeLight(page), colorKey);
}

/** Reads a page whose light is already evened out (see `readLevelMap`). */
function readEvenPage(evenPage: RgbaImage, colorKey: ColorKey = DEFAULT_COLOR_KEY): LevelMap {
  return cleanUp(readColors(evenPage, colorKey));
}

/** The flattened page and the level map read from it. */
export interface ReadPage {
  readonly page: RgbaImage;
  /**
   * The page with its light evened out (see `normalizeLight`): what the
   * colors were read from, and how the ink looks in the game.
   */
  readonly evenPage: RgbaImage;
  readonly map: LevelMap;
}

/** Flattens the page inside `corners` and reads it into a level map. */
export function readPage(photo: RgbaImage, corners: Corners): ReadPage {
  const page = flattenPage(photo, corners);
  const evenPage = normalizeLight(page);
  return { page, evenPage, map: readEvenPage(evenPage) };
}
