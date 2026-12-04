import type { Background } from "../level/backgrounds";
import type { ShelfSticker } from "../level/repeat-stickers";
import { type LevelStore, memoryLevelStore, newestFirst, type SavedLevel } from "./saved-level";

const DATABASE = "scribblecade";
const LEVELS = "levels";
/** One record, `SHELF_KEY`, holding the whole shelf, so it saves in one go. */
const STICKERS = "stickers";
const SHELF_KEY = "shelf";
/** The backgrounds (Worlds), one record beside the shelf in the same store. */
const BACKGROUNDS_KEY = "backgrounds";

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => {
      resolve(request.result);
    });
    request.addEventListener("error", () => {
      reject(request.error ?? new Error("IndexedDB request failed"));
    });
  });
}

/**
 * The device's level store: an IndexedDB database, with persistent storage
 * asked for so the browser doesn't clear it when space runs low. Falls back
 * to memory where IndexedDB can't open (a private window, say), so play
 * still works; levels then last until the page closes.
 */
export async function openLevelStore(): Promise<LevelStore> {
  let db: IDBDatabase;
  try {
    const request = indexedDB.open(DATABASE, 2);
    request.addEventListener("upgradeneeded", () => {
      const upgrading = request.result;
      if (!upgrading.objectStoreNames.contains(LEVELS)) {
        upgrading.createObjectStore(LEVELS, { keyPath: "id" });
      }
      if (!upgrading.objectStoreNames.contains(STICKERS)) upgrading.createObjectStore(STICKERS);
    });
    db = await done(request);
  } catch (error) {
    console.warn("Levels won't be kept:", error);
    return memoryLevelStore();
  }
  // A newer version of the app opened in another tab: let it upgrade.
  db.addEventListener("versionchange", () => {
    db.close();
  });
  // Old Safari has no storage manager, whatever the types say.
  // oxlint-disable-next-line typescript/no-unnecessary-condition -- see above
  void navigator.storage?.persist().catch(() => false);
  const levels = (mode: IDBTransactionMode) => db.transaction(LEVELS, mode).objectStore(LEVELS);
  const stickers = (mode: IDBTransactionMode) =>
    db.transaction(STICKERS, mode).objectStore(STICKERS);
  return {
    put: async (level: SavedLevel) => {
      await done(levels("readwrite").put(level));
    },
    get: async (id: string) => {
      const [level] = newestFirst([await done(levels("readonly").get(id))]);
      return level;
    },
    list: async () => newestFirst(await done(levels("readonly").getAll())),
    delete: async (id: string) => {
      await done(levels("readwrite").delete(id));
    },
    ids: async () => (await done(levels("readonly").getAllKeys())).map(String),
    getShelf: async () => {
      const shelf: unknown = await done(stickers("readonly").get(SHELF_KEY));
      // Only this app writes the record, always as a list of stickers.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see above
      return Array.isArray(shelf) ? (shelf as ShelfSticker[]) : [];
    },
    putShelf: async (shelf) => {
      await done(stickers("readwrite").put([...shelf], SHELF_KEY));
    },
    getBackgrounds: async () => {
      const backgrounds: unknown = await done(stickers("readonly").get(BACKGROUNDS_KEY));
      // Only this app writes the record, always as a list of backgrounds.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- see above
      return Array.isArray(backgrounds) ? (backgrounds as Background[]) : [];
    },
    putBackgrounds: async (backgrounds) => {
      await done(stickers("readwrite").put([...backgrounds], BACKGROUNDS_KEY));
    },
  };
}
