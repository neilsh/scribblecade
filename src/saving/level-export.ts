import type { EntityProps } from "../level/edits";
import { isGameMode } from "../level/game-mode";
import { validRules } from "../platformer/rules";
import { KEY_COLORS, type LevelMap } from "../level/level-map";
import type { Feel } from "../platformer/feel";
import type { ShelfSticker } from "../level/repeat-stickers";
import { type Background, fromRuns, toRuns } from "../level/backgrounds";
import { SAVED_LEVEL_VERSION, type SavedLevel } from "./saved-level";

/** An export file: saved levels as JSON, their pictures as data URLs. */
const FORMAT = "scribblecade-levels";
const VERSION = 1;

async function toDataUrl(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:${file.type};base64,${btoa(binary)}`;
}

function fromDataUrl(url: unknown): Blob | undefined {
  if (typeof url !== "string") return undefined;
  // Pictures only: a saved level's pictures are always images.
  const match = /^data:(image\/[\w+.-]+);base64,(.*)$/u.exec(url);
  if (!match) return undefined;
  try {
    const binary = atob(match[2] ?? "");
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new Blob([bytes], { type: match[1] ?? "" });
  } catch {
    return undefined;
  }
}

/** Saved levels, and the shelf and backgrounds if given, as the text of an export file. */
export async function exportLevels(
  levels: readonly SavedLevel[],
  shelf: readonly ShelfSticker[] = [],
  backgrounds: readonly Background[] = [],
): Promise<string> {
  const records = await Promise.all(
    levels.map(async (level) => {
      const [photo, page, evenPage, stampInk] = await Promise.all([
        level.photo && toDataUrl(level.photo),
        toDataUrl(level.page),
        toDataUrl(level.evenPage),
        level.stampInk && toDataUrl(level.stampInk),
      ]);
      // A level map's cells are a typed array; JSON keeps them as a plain list.
      return {
        ...level,
        ...(photo === undefined ? {} : { photo }),
        page,
        evenPage,
        ...(stampInk === undefined ? {} : { stampInk }),
        map: { ...level.map, cells: [...level.map.cells] },
      };
    }),
  );
  const stickers = shelf.map((sticker) => ({ ...sticker, cells: [...sticker.cells] }));
  // A background's black is kept as runs: plain lists of its cells would be huge.
  const worlds = backgrounds.map(({ map, ...rest }) => ({
    ...rest,
    width: map.width,
    height: map.height,
    runs: toRuns(map),
  }));
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    levels: records,
    stickers,
    backgrounds: worlds,
  });
}

/** What reading an export file found. */
export interface ImportResult {
  readonly levels: SavedLevel[];
  /** Levels in the file this version can't open, left out. */
  readonly skipped: number;
  /** The shelf's stickers in the file; any that don't read are left out. */
  readonly stickers: ShelfSticker[];
  /** The backgrounds in the file; any that don't read are left out. */
  readonly backgrounds: Background[];
}

/**
 * Reads an export file's levels. Throws when the text isn't an export file at
 * all; levels inside it that don't read are counted in `skipped`.
 */
/** Export files bigger than this are refused, so a tablet doesn't run out of memory. */
export const MAX_IMPORT_BYTES = 200 * 1024 * 1024;

export function importLevels(text: string): ImportResult {
  const file: unknown = JSON.parse(text);
  if (typeof file !== "object" || file === null) throw new Error("Not a levels file.");
  const { format, version, levels, stickers, backgrounds } = file as Partial<
    Record<string, unknown>
  >;
  if (format !== FORMAT || version !== VERSION || !Array.isArray(levels)) {
    throw new Error("Not a levels file this version can read.");
  }
  const read: SavedLevel[] = [];
  for (const record of levels as unknown[]) {
    const level = readLevel(record);
    if (level) read.push(level);
  }
  const shelf = Array.isArray(stickers)
    ? stickers.map(readSticker).filter((sticker) => sticker !== undefined)
    : [];
  const worlds = Array.isArray(backgrounds)
    ? backgrounds.map(readBackground).filter((background) => background !== undefined)
    : [];
  return {
    levels: read,
    skipped: levels.length - read.length,
    stickers: shelf,
    backgrounds: worlds,
  };
}

function readLevel(record: unknown): SavedLevel | undefined {
  if (typeof record !== "object" || record === null) return undefined;
  const fields = record as Partial<Record<keyof SavedLevel, unknown>>;
  const map = readMap(fields.map);
  const [photo, page, evenPage] = [fields.photo, fields.page, fields.evenPage].map(fromDataUrl);
  const { id, savedAt, version, corners, teachTaps, colorKey, edits, entityEdits } = fields;
  // A level started from a background has neither photo nor corners.
  const noPhoto = fields.photo === undefined && corners === undefined;
  if (
    !map ||
    (!noPhoto && (!photo || !isCorners(corners))) ||
    !page ||
    !evenPage ||
    version !== SAVED_LEVEL_VERSION ||
    typeof id !== "string" ||
    typeof savedAt !== "number" ||
    !isList<SavedLevel["teachTaps"][number]>(teachTaps, isTeachTap) ||
    !isColorKey(colorKey) ||
    !isList<SavedLevel["edits"][number]>(edits, (edit) =>
      isPair(edit, map.cells.length, (value) => isWhole(value) && value < CELL_VALUES),
    ) ||
    !isList<SavedLevel["entityEdits"][number]>(entityEdits, (edit) =>
      isPair(edit, map.cells.length, isProps),
    )
  ) {
    return undefined;
  }
  const shot = photo && isCorners(corners) ? { photo, corners } : undefined;
  // Built field by field, so nothing else in the file is kept.
  const level: SavedLevel = {
    version,
    id,
    savedAt,
    ...shot,
    page,
    evenPage,
    ...(typeof fields.background === "string" ? { background: fields.background } : {}),
    teachTaps,
    colorKey,
    map,
    edits,
    entityEdits,
    ...(isFeel(fields.feel) ? { feel: fields.feel } : {}),
    ...stampInkOf(fields.stampInk, fields.stampCodes, map.cells.length),
    ...(isGameMode(fields.mode) ? { mode: fields.mode } : {}),
    ...(fields.rules === undefined ? {} : { rules: validRules(fields.rules) }),
  };
  return level;
}

function readSticker(record: unknown): ShelfSticker | undefined {
  if (typeof record !== "object" || record === null) return undefined;
  const fields = record as Partial<Record<keyof ShelfSticker, unknown>>;
  const { color, box, cells, size, level, savedAt, starred, hidden, staysPut, picture, ink } =
    fields;
  const drawnAs = KEY_COLORS.find((key) => key === fields.drawnAs && key !== "black");
  const colorName = KEY_COLORS.find((key) => key === color);
  if (!colorName || colorName === "black" || typeof box !== "object" || box === null) {
    return undefined;
  }
  const { x, y, width, height } = box as Partial<Record<"x" | "y" | "width" | "height", unknown>>;
  if (![x, y, width, height].every(isWhole) || !isWhole(width) || !isWhole(height))
    return undefined;
  if (!isWhole(x) || !isWhole(y) || width < 1 || height < 1) return undefined;
  if (!Array.isArray(cells) || cells.length !== width * height) return undefined;
  if (!cells.every((cell) => isWhole(cell) && cell < CELL_VALUES)) return undefined;
  if (typeof size !== "number" || !(size > 0 && size <= 1)) return undefined;
  if (typeof level !== "string" || typeof savedAt !== "number" || typeof starred !== "boolean") {
    return undefined;
  }
  return {
    color: colorName,
    box: { x, y, width, height },
    cells: Uint8Array.from(cells),
    size,
    level,
    savedAt,
    starred,
    ...(hidden === true ? { hidden } : {}),
    ...(staysPut === true && colorName === "purple" ? { staysPut } : {}),
    ...(isPictureUrl(picture) ? { picture } : {}),
    ...(isPictureUrl(ink) ? { ink } : {}),
    ...(drawnAs && drawnAs !== colorName ? { drawnAs } : {}),
  };
}

/** Whether `value` is a sticker's picture: an image data URL. */
function isPictureUrl(value: unknown): value is string {
  return typeof value === "string" && /^data:image\/(?:jpeg|png|webp);base64,/u.test(value);
}

function readBackground(record: unknown): Background | undefined {
  if (typeof record !== "object" || record === null) return undefined;
  const { id, level, savedAt, starred, hidden, width, height, runs } = record as Partial<
    Record<string, unknown>
  >;
  if (typeof id !== "string" || typeof level !== "string" || !Number.isFinite(savedAt))
    return undefined;
  if (typeof starred !== "boolean" || !isWhole(width) || !isWhole(height) || !Array.isArray(runs))
    return undefined;
  if (width < 1 || height < 1 || width * height > MAX_BACKGROUND_CELLS) return undefined;
  const map = fromRuns(width, height, runs as unknown[]);
  if (!map) return undefined;
  return {
    id,
    level,
    savedAt: Number(savedAt),
    map,
    starred,
    ...(hidden === true ? { hidden } : {}),
  };
}

/** A background bigger than this many cells isn't one this app made. */
const MAX_BACKGROUND_CELLS = 1024 * 1024;

/** Cell values: empty plus the five key colors. */
const CELL_VALUES = KEY_COLORS.length + 1;

function readMap(value: unknown): LevelMap | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { width, height, cells } = value as Partial<Record<keyof LevelMap, unknown>>;
  if (!isWhole(width) || !isWhole(height) || width < 1 || height < 1) return undefined;
  if (!Array.isArray(cells) || cells.length !== width * height) return undefined;
  if (!cells.every((cell) => isWhole(cell) && cell < CELL_VALUES)) return undefined;
  return { width, height, cells: Uint8Array.from(cells) };
}

function isWhole(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isPoint(value: unknown): value is { x: number; y: number } {
  if (typeof value !== "object" || value === null) return false;
  const { x, y } = value as Partial<Record<"x" | "y", unknown>>;
  return Number.isFinite(x) && Number.isFinite(y);
}

function isCorners(value: unknown): value is NonNullable<SavedLevel["corners"]> {
  return Array.isArray(value) && value.length === 4 && value.every(isPoint);
}

function isTeachTap(value: unknown): boolean {
  if (!isPoint(value) || !("color" in value)) return false;
  const { color } = value;
  return KEY_COLORS.some((key) => key === color);
}

function isColorKey(value: unknown): value is SavedLevel["colorKey"] {
  if (typeof value !== "object" || value === null) return false;
  const shades = value as Partial<Record<string, unknown>>;
  return KEY_COLORS.every((color) => {
    const shade = shades[color];
    return Array.isArray(shade) && shade.length === 3 && shade.every(Number.isFinite);
  });
}

function isProps(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const fields = value as Partial<Record<keyof EntityProps, unknown>>;
  return (
    [fields.staysPut, fields.sendsBack, fields.chases].every(
      (field) => field === undefined || typeof field === "boolean",
    ) && [undefined, "stays", "chases", "patrols"].some((moves) => moves === fields.moves)
  );
}

function isFeel(value: unknown): value is Feel {
  if (typeof value !== "object" || value === null) return false;
  const { jump, speed } = value as Partial<Record<keyof Feel, unknown>>;
  return [jump, speed].every((step) => step === 0 || step === 1 || step === 2);
}

function isPair(value: unknown, cells: number, isValue: (value: unknown) => boolean): boolean {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    isWhole(value[0]) &&
    value[0] < cells &&
    isValue(value[1])
  );
}

function isList<T>(value: unknown, isItem: (item: unknown) => boolean): value is T[] {
  return Array.isArray(value) && value.every(isItem);
}

/**
 * Where imported levels go: one whose id is already kept gets a new id, so
 * importing never overwrites a level on the device.
 */
export function withFreshIds(
  incoming: readonly SavedLevel[],
  kept: ReadonlySet<string>,
  newId: () => string,
): SavedLevel[] {
  const taken = new Set(kept);
  return incoming.map((level) => {
    const id = taken.has(level.id) ? newId() : level.id;
    taken.add(id);
    return id === level.id ? level : { ...level, id };
  });
}

/** A level's stamped sticker ink from an export file, when it reads as one. */
function stampInkOf(
  file: unknown,
  codes: unknown,
  cells: number,
): Pick<SavedLevel, "stampInk" | "stampCodes"> {
  const stampInk = typeof file === "string" ? fromDataUrl(file) : undefined;
  if (
    !stampInk ||
    !isList<NonNullable<SavedLevel["stampCodes"]>[number]>(codes, (pair) =>
      isPair(pair, cells, (value) => isWhole(value) && value > 0 && value < CELL_VALUES),
    )
  )
    return {};
  return { stampInk, stampCodes: codes };
}
