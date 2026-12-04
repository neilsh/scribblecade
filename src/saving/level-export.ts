import { isSavedLevel, type SavedLevel } from "./saved-level";

/** An export file: saved levels as JSON, their pictures as data URLs. */
const FORMAT = "scribblecade-levels";
const VERSION = 1;

type Picture = "photo" | "page" | "evenPage";
const PICTURES: readonly Picture[] = ["photo", "page", "evenPage"];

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
  const match = /^data:([\w/+.-]*);base64,(.*)$/u.exec(url);
  if (!match) return undefined;
  try {
    const binary = atob(match[2] ?? "");
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new Blob([bytes], { type: match[1] ?? "" });
  } catch {
    return undefined;
  }
}

/** Saved levels as the text of an export file. */
export async function exportLevels(levels: readonly SavedLevel[]): Promise<string> {
  const records = await Promise.all(
    levels.map(async (level) => {
      const [photo, page, evenPage] = await Promise.all(
        PICTURES.map((key) => toDataUrl(level[key])),
      );
      // A level map's cells are a typed array; JSON keeps them as a plain list.
      return {
        ...level,
        photo,
        page,
        evenPage,
        map: { ...level.map, cells: [...level.map.cells] },
      };
    }),
  );
  return JSON.stringify({ format: FORMAT, version: VERSION, levels: records });
}

/** What reading an export file found. */
export interface ImportResult {
  readonly levels: SavedLevel[];
  /** Levels in the file this version can't open, left out. */
  readonly skipped: number;
}

/**
 * Reads an export file's levels. Throws when the text isn't an export file at
 * all; levels inside it that don't read are counted in `skipped`.
 */
export function importLevels(text: string): ImportResult {
  const file: unknown = JSON.parse(text);
  if (typeof file !== "object" || file === null) throw new Error("Not a levels file.");
  const { format, version, levels } = file as Partial<Record<string, unknown>>;
  if (format !== FORMAT || version !== VERSION || !Array.isArray(levels)) {
    throw new Error("Not a levels file this version can read.");
  }
  const read: SavedLevel[] = [];
  for (const record of levels as unknown[]) {
    const level = readLevel(record);
    if (level) read.push(level);
  }
  return { levels: read, skipped: levels.length - read.length };
}

function readLevel(record: unknown): SavedLevel | undefined {
  if (typeof record !== "object" || record === null) return undefined;
  const fields = record as Partial<Record<keyof SavedLevel, unknown>>;
  const { map } = fields;
  if (typeof map !== "object" || map === null) return undefined;
  const { width, height, cells } = map as Partial<Record<"width" | "height" | "cells", unknown>>;
  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    !Array.isArray(cells) ||
    cells.length !== width * height ||
    !cells.every((cell) => typeof cell === "number")
  ) {
    return undefined;
  }
  const pictures = PICTURES.map((key) => fromDataUrl(fields[key]));
  if (pictures.some((picture) => picture === undefined)) return undefined;
  const [photo, page, evenPage] = pictures;
  const level: unknown = {
    ...fields,
    photo,
    page,
    evenPage,
    map: { width, height, cells: Uint8Array.from(cells) },
  };
  return isSavedLevel(level) ? level : undefined;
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
