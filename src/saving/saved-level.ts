import type { GameMode } from "../level/game-mode";
import type { EntityProps } from "../level/edits";
import type { Background } from "../level/backgrounds";
import type { ShelfSticker } from "../level/repeat-stickers";
import type { Rules } from "../platformer/rules";
import type { Feel } from "../platformer/feel";
import { KEY_COLORS, type KeyColor, type LevelMap } from "../level/level-map";
import type { Corners } from "../vision/flatten";
import type { ColorKey, Shade } from "../vision/read-colors";

/** Saved levels' format version. Unstable, with no migrations, until step 3 ends. */
export const SAVED_LEVEL_VERSION = 1;

/** A spot the kid taught a color at, in page pixels. */
interface SavedTeachTap {
  readonly x: number;
  readonly y: number;
  readonly color: KeyColor;
}

/**
 * A level kept on the device (docs/spec.md, Level format): the photo and
 * the pictures made from it, how it was read, and the kid's fixes. Pictures
 * are encoded image files; everything else is plain data, so the record
 * stores as is in IndexedDB.
 */
export interface SavedLevel {
  readonly version: typeof SAVED_LEVEL_VERSION;
  readonly id: string;
  /** When it was last saved, in milliseconds since 1970. */
  readonly savedAt: number;
  /** The photo, downscaled; missing for a level started from a background. */
  readonly photo?: Blob;
  /**
   * The page flattened from the photo, and with its light evened out; plain
   * white paper for a level started from a background.
   */
  readonly page: Blob;
  readonly evenPage: Blob;
  /** The page's corners on the photo; missing with the photo. */
  readonly corners?: Corners;
  /** The id of the background it was started from, if any. Its map keeps its own copy of the black. */
  readonly background?: string;
  readonly teachTaps: readonly SavedTeachTap[];
  readonly colorKey: ColorKey;
  /** The read level map, before the kid's fixes. */
  readonly map: LevelMap;
  /** The kid's fixes and per-thing settings, as `[cell, value]` pairs. */
  readonly edits: readonly (readonly [number, number])[];
  readonly entityEdits: readonly (readonly [number, EntityProps])[];
  /** The kid's jump and speed tweak; the tuned feel when missing. */
  readonly feel?: Feel;
  /** The game it is played as; the platformer when missing. */
  readonly mode?: GameMode;
  /** The platformer's rule toggles; the Jump preset when missing. */
  readonly rules?: Rules;
  /** Stickers' real ink stamped on the page, as a PNG the size of `evenPage` (see `StampInk`). */
  readonly stampInk?: Blob;
  /** Where that ink is drawn: `[cell, key color code]` pairs. */
  readonly stampCodes?: readonly (readonly [number, number])[];
  /**
   * False until the level is first won: then its things go on the My things
   * shelf, so a wrong color guess fixed before then never lands there.
   * Missing on levels saved before this rule, whose things are on the shelf.
   */
  readonly stickersKept?: boolean;
}

/** Where saved levels are kept. */
export interface LevelStore {
  put(level: SavedLevel): Promise<void>;
  get(id: string): Promise<SavedLevel | undefined>;
  /** Every saved level, last saved first. */
  list(): Promise<SavedLevel[]>;
  delete(id: string): Promise<void>;
  /** Every id kept, including levels this version can't open. */
  ids(): Promise<string[]>;
  /** The kid's stickers, hidden ones too (see `ShelfSticker`). */
  getShelf(): Promise<ShelfSticker[]>;
  putShelf(shelf: readonly ShelfSticker[]): Promise<void>;
  /** The kid's backgrounds (Worlds), hidden ones too. */
  getBackgrounds(): Promise<Background[]>;
  putBackgrounds(backgrounds: readonly Background[]): Promise<void>;
}

/**
 * A stored color key as today's, or `undefined` when it isn't one. A level
 * read straight from the store may still hold the old shape, whatever its
 * type says, so open its key with this. Levels
 * saved before a key color could have several anchors kept one shade per
 * key color; that shade becomes its only anchor.
 */
export function openColorKey(stored: unknown): ColorKey | undefined {
  if (typeof stored !== "object" || stored === null) return undefined;
  const fields = stored as Partial<Record<KeyColor, unknown>>;
  const anchors = (color: KeyColor): readonly Shade[] | undefined => {
    const value = fields[color];
    if (isShade(value)) return [value];
    return Array.isArray(value) && value.length <= MAX_ANCHORS && value.every(isShade)
      ? value
      : undefined;
  };
  const [black, green, blue, red, purple] = KEY_COLORS.map(anchors);
  if (!black || !green || !blue || !red || !purple) return undefined;
  return { black, green, blue, red, purple };
}

/** More anchors per key color than any page's markers and teach taps add up to. */
const MAX_ANCHORS = 64;

function isShade(value: unknown): value is Shade {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((channel) => typeof channel === "number" && channel >= 0 && channel <= 255)
  );
}

/** Whether a stored record is a level this version can open. */
function isSavedLevel(record: unknown): record is SavedLevel {
  if (typeof record !== "object" || record === null) return false;
  const fields = record as Partial<Record<keyof SavedLevel, unknown>>;
  return (
    fields.version === SAVED_LEVEL_VERSION &&
    typeof fields.id === "string" &&
    typeof fields.savedAt === "number" &&
    [fields.page, fields.evenPage].every((file) => file instanceof Blob) &&
    (fields.photo === undefined
      ? fields.corners === undefined
      : fields.photo instanceof Blob && Array.isArray(fields.corners)) &&
    typeof fields.map === "object" &&
    fields.map !== null &&
    [fields.teachTaps, fields.edits, fields.entityEdits].every(Array.isArray)
  );
}

/** Saved levels, last saved first, leaving out any this version can't open. */
export function newestFirst(records: readonly unknown[]): SavedLevel[] {
  // oxlint-disable-next-line unicorn/no-array-sort -- sorts a fresh copy; the app lib lacks toSorted
  return records.filter(isSavedLevel).sort((a, b) => b.savedAt - a.savedAt);
}

/** A store in memory, for tests and when the device won't keep anything. */
export function memoryLevelStore(): LevelStore {
  const levels = new Map<string, SavedLevel>();
  let shelf: ShelfSticker[] = [];
  let backgrounds: Background[] = [];
  return {
    put: (level) => {
      levels.set(level.id, structuredClone(level));
      return Promise.resolve();
    },
    get: (id) => {
      const level = levels.get(id);
      return Promise.resolve(level && structuredClone(level));
    },
    list: () => Promise.resolve(newestFirst([...levels.values()].map((l) => structuredClone(l)))),
    delete: (id) => {
      levels.delete(id);
      return Promise.resolve();
    },
    ids: () => Promise.resolve([...levels.keys()]),
    getShelf: () => Promise.resolve(structuredClone(shelf)),
    putShelf: (next) => {
      shelf = structuredClone([...next]);
      return Promise.resolve();
    },
    getBackgrounds: () => Promise.resolve(structuredClone(backgrounds)),
    putBackgrounds: (next) => {
      backgrounds = structuredClone([...next]);
      return Promise.resolve();
    },
  };
}
