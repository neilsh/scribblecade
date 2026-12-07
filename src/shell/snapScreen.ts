import type { EntityProps } from "../level/edits";
import { KEY_COLORS, keyColorCode, type LevelMap } from "../level/level-map";
import { INK_COLORS } from "../scene/palette";
import { cornersArea, type Corners, orderCorners } from "../vision/flatten";
import type { Point, RgbaImage } from "../vision/image";
import { DEFAULT_COLOR_KEY } from "../vision/read-colors";
import type { PageColors } from "../vision/read-level";
import { button, el } from "./dom";
import { type CheckSession, showCheckScreen } from "./checkScreen";
import {
  createEditSession,
  type EditSession,
  saveShelfWith,
  setShelf,
  showEditScreen,
} from "./editScreen";
import {
  addToShelf,
  capShelf,
  keepLevelStickers,
  type ShelfSticker,
} from "../level/repeat-stickers";
import { loadPhoto } from "./loadPhoto";
import { isGameMode } from "../level/game-mode";
import { GAME_CHOICES, type GameChoice, gameName, validRules } from "../platformer/rules";
import { DEFAULT_FEEL, type Feel } from "../platformer/feel";
// oxlint-disable-next-line import/no-unassigned-import -- the screen's styles load as a side effect
import "./snapScreen.css";
import { VisionClient } from "./visionClient";
import { openLevelStore } from "../saving/indexeddb-store";
import { openColorKey, SAVED_LEVEL_VERSION, type SavedLevel } from "../saving/saved-level";
import { decodePicture, encodeClearPicture, encodePicture } from "./pictures";
import { photoLook } from "../scene/look";
import { exportLevels, importLevels, MAX_IMPORT_BYTES, withFreshIds } from "../saving/level-export";
import { showOops } from "./oops";
import { showGalleryScreen } from "./galleryScreen";
import { gameCard } from "./gamePicker";
import { gameNamed, lastGame, rememberGame } from "./lastGame";
import type { PlayMenu } from "./playMenu";
import { applyEdits } from "../level/edits";
import { findEntities } from "../level/entities";
import { collectStickers } from "../level/stickers";
import { dressSticker } from "./dress-sticker";
import {
  type Background,
  changeBackground,
  keepLevelBackground,
  mergeBackgrounds,
  shownBackgrounds,
} from "../level/backgrounds";
import { isStarter, STARTER_BACKGROUNDS } from "../level/starters";
import { showWorldsScreen } from "./worldsScreen";
import { guideColors, showGuideScreen } from "./guideScreen";
import { guidePicture } from "./guidePicture";
import { showMakeThingsScreen } from "./makeThingsScreen";
import type { Sticker } from "../level/stickers";
import { freeColorThings } from "../level/free-things";
import { inkCells } from "../vision/ink-cells";
import { GUIDES } from "./guides";
import { checkFor } from "./check-level";
import { canSkipChecks } from "./quick-read";
import { fillInk } from "./editScreen";
import type { GameMode } from "../level/game-mode";

/** How long after the kid's last change the level is saved, in milliseconds. */
const SAVE_DELAY = 800;

/** What a level is saved with besides its edit session. */
interface LevelSource {
  readonly id: string;
  /** The photo and its corners; missing for a level started from a background. */
  readonly shot?: { readonly photo: RgbaImage; readonly corners: Corners };
  /** The background it was started from, if any. */
  readonly background?: string;
  /** Whether this level's stickers went on the shelf yet: on its first win. */
  stickersKept?: boolean;
  /** Whether they are on the shelf for sure: what a save records. */
  stickersOnShelf?: boolean;
  /** The pictures encoded, once per level. */
  pictures?: Promise<Pick<SavedLevel, "photo" | "page" | "evenPage">> | undefined;
  /** The black last kept as its background, so a save that didn't change it skips that. */
  keptBlack?: Uint8Array;
}

/** What the corners step says when a saved level's corners are moved. */
const CORNERS_AGAIN_HINT = "Move the corners, then tap Done. The colors start over.";

/** Corners that enclose less than this share of the photo are probably a mistake. */
const MIN_PAGE_SHARE = 0.05;
/** A touch this close to a handle, in CSS pixels, grabs it. */
const GRAB_REACH = 48;
/** A handle's radius, in CSS pixels. */
const HANDLE_RADIUS = 18;
/** Where the handles start when no page is found: this share in from the photo's corners. */
const START_INSET = 0.08;
/** What the corners step asks once the handles are on the photo. */
const DRAG_HINT = "Drag the dots to your page's corners, then tap Done.";

/**
 * The snap, corners, check and edit steps: take or pick a photo, drag the
 * four page corners into place, teach any misread colors, fix the rest by
 * painting, then play the drawing.
 */
export function mountSnapScreen(root: HTMLElement): void {
  // The game picked on Home, for a new level; kept here as well as in
  // storage, so it holds even when storage is blocked.
  let pickedGame: GameChoice = lastGame() ?? JUMP;
  /**
   * The level being fixed from play, so its game, rules and feel carry over
   * to the edit step that the corners or colors step makes afresh.
   */
  let fixing: EditSession | undefined;
  /** Whether the photo being read is for Make things: its things go on My things, not into a level. */
  let making = false;
  /** A line Home shows once, such as what Make things kept. */
  let homeNote = "";
  const vision = new VisionClient();
  let photo: RgbaImage | undefined;
  // The corners the photo was last read with, to start from on the way back.
  let lastCorners: Corners | undefined;
  // Bumped on every screen change, so late results from an old screen are dropped.
  let view = 0;
  const store = openLevelStore();
  const sources = new WeakMap<EditSession, LevelSource>();
  // The shelf as kept on the device, for the editor's My objects.
  void (async () => {
    setShelf(await (await store).getShelf());
  })().catch((error: unknown) => {
    console.error("Couldn't load stickers:", error);
  });
  /** The last shelf change in line: changes run one at a time, so none is lost. */
  let shelfQueue: Promise<void> = Promise.resolve();
  /**
   * Changes the shelf kept on the device: reads it fresh, applies `change`,
   * caps it, writes it back and shows it. Every shelf write goes through
   * here, in order, so a save, an import and the kid's stars never overwrite
   * each other.
   */
  const changeShelf = (
    change: (stickers: readonly ShelfSticker[]) => ShelfSticker[],
  ): Promise<void> => {
    const run = (async () => {
      await shelfQueue;
      const levelStore = await store;
      const shelf = capShelf(change(await levelStore.getShelf()));
      await levelStore.putShelf(shelf);
      setShelf(shelf);
    })();
    // A failed change doesn't stop the ones after it.
    shelfQueue = run.catch(() => undefined);
    return run;
  };
  /** The last background change in line, like `shelfQueue`. */
  let backgroundQueue: Promise<void> = Promise.resolve();
  /** Changes the backgrounds kept on the device, one change at a time, like `changeShelf`. */
  const changeBackgrounds = (
    change: (backgrounds: readonly Background[]) => Background[],
  ): Promise<void> => {
    const run = (async () => {
      await backgroundQueue;
      const levelStore = await store;
      await levelStore.putBackgrounds(change(await levelStore.getBackgrounds()));
    })();
    backgroundQueue = run.catch(() => undefined);
    return run;
  };
  saveShelfWith((change) => {
    changeShelf(change).catch((error: unknown) => {
      console.error("Couldn't keep stickers:", error);
    });
  });
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  /** A change waiting to be saved. */
  let pending: { session: EditSession; check: CheckSession } | undefined;
  /** The saved level the current photo goes to: one per photo, kept on the way back. */
  let levelId: string | undefined;

  /** Saves a change still waiting, now, such as when the tab is hidden. */
  function flush(): void {
    if (pending) void saveNow(pending.session, pending.check);
  }
  addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });

  /** Saves the level being fixed, now. Failing to save never stops play. */
  async function saveNow(session: EditSession, check: CheckSession): Promise<void> {
    // Another level's waiting change goes first, so it isn't dropped.
    if (pending && pending.session !== session) {
      const other = pending;
      pending = undefined;
      void saveNow(other.session, other.check);
    }
    clearTimeout(saveTimer);
    pending = undefined;
    const source = sources.get(session);
    if (!source) return;
    try {
      source.pictures ??= Promise.all([
        source.shot && encodePicture(source.shot.photo),
        encodePicture(session.page),
        encodePicture(session.evenPage),
      ]).then(([photoFile, page, evenPage]) => ({
        ...(photoFile ? { photo: photoFile } : {}),
        page,
        evenPage,
      }));
      const level: SavedLevel = {
        version: SAVED_LEVEL_VERSION,
        id: source.id,
        savedAt: Date.now(),
        ...(await source.pictures),
        ...(source.shot ? { corners: source.shot.corners } : {}),
        ...(source.background === undefined ? {} : { background: source.background }),
        teachTaps: [...check.teachTaps],
        colorKey: check.colorKey,
        map: session.read,
        edits: [...session.edits],
        entityEdits: [...session.entityEdits],
        ...(session.feel ? { feel: session.feel } : {}),
        ...(session.mode ? { mode: session.mode } : {}),
        ...(session.rules ? { rules: session.rules } : {}),
        stickersKept: source.stickersOnShelf === true,
        ...(session.stamped
          ? {
              stampInk: await encodeClearPicture(session.stamped.image),
              stampCodes: codePairs(session.stamped.codes),
            }
          : {}),
      };
      const levelStore = await store;
      await levelStore.put(level);
      const fixed = applyEdits(session.read, session.edits);
      const black = blackCells(fixed);
      // Only a change to the black can change the background.
      if (!sameCells(source.keptBlack, black)) {
        await changeBackgrounds((backgrounds) =>
          keepLevelBackground(backgrounds, fixed, source.id, level.savedAt, () =>
            crypto.randomUUID(),
          ),
        );
        source.keptBlack = black;
      }
    } catch (error) {
      source.pictures = undefined;
      console.error("Couldn't save the level:", error);
    }
  }
  /**
   * Puts the level's things on the shelf the first time it is won, as
   * they are then: colors fixed and each thing's Type set, so a wrong
   * guess fixed before winning never lands on the shelf. Saves the level
   * too, so they are not collected again.
   */
  async function keepStickers(session: EditSession, check: CheckSession): Promise<void> {
    const source = sources.get(session);
    if (!source || source.stickersKept) return;
    source.stickersKept = true;
    try {
      await changeShelf((shelf) =>
        keepLevelStickers(
          shelf,
          collectStickers(session.read).map((sticker) =>
            dressSticker(
              sticker,
              session.read.width,
              source.shot ? session.page : undefined,
              session.entityEdits,
              session.rules,
              photoLook(session.evenPage, session.read, session.read),
            ),
          ),
          source.id,
          Date.now(),
        ),
      );
    } catch (error) {
      source.stickersKept = false;
      console.error("Couldn't keep stickers:", error);
      return;
    }
    source.stickersOnShelf = true;
    await saveNow(session, check);
  }
  function saveSoon(session: EditSession, check: CheckSession): void {
    if (pending && pending.session !== session) flush();
    clearTimeout(saveTimer);
    pending = { session, check };
    saveTimer = setTimeout(() => {
      void saveNow(session, check);
    }, SAVE_DELAY);
  }

  /**
   * Opens a saved level as it was left: to play, when it has a hero, with
   * Back going to the edit step; else in the edit step.
   */
  async function reopen(level: SavedLevel, toPlay = false): Promise<void> {
    const shown = view;
    const [shownPhoto, page, evenPage, stampInk] = await Promise.all([
      level.photo && decodePicture(level.photo),
      decodePicture(level.page),
      decodePicture(level.evenPage),
      // Ink that won't decode leaves the stamps flat, never the level unopened.
      level.stampInk && decodePicture(level.stampInk).catch(() => undefined),
    ]);
    // The kid moved on while it opened.
    if (shown !== view) return;
    photo = shownPhoto;
    levelId = level.id;
    lastCorners = level.corners;
    const check: CheckSession = {
      page,
      light: evenPage,
      teachTaps: [...level.teachTaps],
      earlierKeys: [],
      colorKey: openColorKey(level.colorKey) ?? DEFAULT_COLOR_KEY,
      map: level.map,
    };
    const session = createEditSession({ page, evenPage, map: level.map });
    for (const [index, value] of level.edits) session.edits.set(index, value);
    for (const [index, props] of level.entityEdits) session.entityEdits.set(index, props);
    if (level.feel) session.feel = validFeel(level.feel);
    if (isGameMode(level.mode)) session.mode = level.mode;
    if (level.rules) session.rules = validRules(level.rules);
    if (stampInk && stampInk.width === evenPage.width && stampInk.height === evenPage.height) {
      const codes = new Uint8Array(level.map.cells.length);
      for (const [index, code] of level.stampCodes ?? []) codes[index] = code;
      session.stamped = { image: stampInk, codes };
    }
    sources.set(session, {
      id: level.id,
      ...(shownPhoto && level.corners
        ? { shot: { photo: shownPhoto, corners: level.corners } }
        : {}),
      ...(level.background === undefined ? {} : { background: level.background }),
      pictures: Promise.resolve({
        ...(level.photo ? { photo: level.photo } : {}),
        page: level.page,
        evenPage: level.evenPage,
      }),
      // Levels saved before stickers waited for a win kept them on first save.
      stickersKept: level.stickersKept ?? true,
      stickersOnShelf: level.stickersKept ?? true,
      keptBlack: blackCells(applyEdits(level.map, session.edits)),
    });
    const map = applyEdits(session.read, session.edits);
    if (toPlay && findEntities(map, "green").length > 0)
      play(map, session.entityEdits, session, check);
    else showEdit(session, check);
  }

  /** The saved levels; tapping one plays it. */
  async function showGallery(): Promise<{ readonly say: (text: string) => void } | undefined> {
    const before = view;
    const levels = await (await store).list();
    // The kid moved on while the levels loaded.
    if (before !== view) return undefined;
    view++;
    const galleryView = view;
    const current = (): unknown => (galleryView === view ? gallery : undefined);
    let opening = false;
    const gallery: { readonly say: (text: string) => void } = showGalleryScreen(root, levels, {
      onOpen: (level) => {
        if (opening) return;
        opening = true;
        gallery.say("Opening…");
        reopen(level, true).catch((error: unknown) => {
          console.error(error);
          opening = false;
          gallery.say("Can't open that one. Try another!");
        });
      },
      onBack: showHome,
      onDelete: (level) => {
        void (async () => {
          await (await store).delete(level.id);
          await showGallery();
        })().catch((error: unknown) => {
          console.error(error);
          gallery.say("Couldn't delete that one.");
        });
      },
      onCorners: (level) => {
        void (async () => {
          // A level started from a background has no photo to move corners on.
          if (!level.photo || !level.corners) return;
          const { corners } = level;
          const shownPhoto = await decodePicture(level.photo);
          if (gallery !== current()) return;
          photo = shownPhoto;
          levelId = level.id;
          lastCorners = corners;
          showCorners(shownPhoto, corners, CORNERS_AGAIN_HINT);
        })().catch((error: unknown) => {
          console.error(error);
          gallery.say("Can't open that one.");
        });
      },
      onExport: (chosen) => {
        void (async () => {
          // Export all brings the shelf and the backgrounds along; one level goes alone.
          const all = chosen.length === levels.length;
          const levelStore = await store;
          const shelf = all ? await levelStore.getShelf() : [];
          const backgrounds = all ? await levelStore.getBackgrounds() : [];
          const text = await exportLevels(chosen, shelf, backgrounds);
          download(
            text,
            chosen.length === 1 ? "scribblecade-level.json" : "scribblecade-levels.json",
          );
        })().catch((error: unknown) => {
          console.error(error);
          gallery.say("Couldn't export.");
        });
      },
      onImport: (file) => {
        void (async () => {
          if (file.size > MAX_IMPORT_BYTES) {
            gallery.say("That file is too big.");
            return;
          }
          let read: ReturnType<typeof importLevels>;
          try {
            read = importLevels(await file.text());
          } catch (error) {
            console.error(error);
            gallery.say("That file isn't a levels file.");
            return;
          }
          const { levels: incoming, skipped } = read;
          const levelStore = await store;
          const kept = new Set(await levelStore.ids());
          const fresh = withFreshIds(incoming, kept, () => crypto.randomUUID());
          await Promise.all(fresh.map((level) => levelStore.put(level)));
          if (read.stickers.length > 0) {
            // withFreshIds keeps order, so a renamed level's stickers follow it.
            const renamed = new Map(
              incoming.map((level, at) => [level.id, fresh[at]?.id ?? level.id]),
            );
            await changeShelf((stored) => {
              let shelf = [...stored];
              for (const sticker of read.stickers) {
                shelf = addToShelf(shelf, {
                  ...sticker,
                  level: renamed.get(sticker.level) ?? sticker.level,
                });
              }
              return shelf;
            });
          }
          if (read.backgrounds.length > 0) {
            const renamed = new Map(
              incoming.map((level, at) => [level.id, fresh[at]?.id ?? level.id]),
            );
            const worlds: Background[] = [];
            for (const background of read.backgrounds) {
              worlds.push({
                ...background,
                level: renamed.get(background.level) ?? background.level,
              });
            }
            await changeBackgrounds((stored) => mergeBackgrounds(stored, worlds));
          }
          const shownAgain = await showGallery();
          const added = `Added ${String(fresh.length)} level${fresh.length === 1 ? "" : "s"}.`;
          shownAgain?.say(skipped > 0 ? `${added} ${String(skipped)} couldn't be read.` : added);
        })().catch((error: unknown) => {
          console.error(error);
          gallery.say("Couldn't add those levels. Is the device full?");
        });
      },
    });
    return gallery;
  }

  /**
   * Home: every game as a big card, the last one played first, then My
   * levels (once there are any) and How to draw. Tapping a game opens its
   * game page, and a new level made there plays that game.
   */
  function showHome(): void {
    const shown = ++view;
    const note = homeNote;
    homeNote = "";
    making = false;
    fixing = undefined;
    photo = undefined;
    lastCorners = undefined;
    const message = el("p", { className: "note" }, note);
    const cards = el(
      "div",
      { className: "game-cards" },
      gamesLastFirst().map((game) => {
        const card = gameCard(game);
        card.addEventListener("click", () => {
          rememberGame(game);
          showPick(game);
        });
        return card;
      }),
    );
    const homeButtons = el("div", { className: "buttons" }, [
      button("Make things", showMake),
      button("How to draw", () => {
        ++view;
        showGuideScreen(root, showHome);
      }),
    ]);
    root.replaceChildren(
      el("div", { className: "snap start home" }, [
        el("h1", {}, "Scribblecade"),
        el("p", { className: "hint" }, "Pick a game!"),
        cards,
        homeButtons,
        message,
      ]),
    );
    // Saved levels, once there are any.
    let opening = false;
    const offerLevels = async (): Promise<void> => {
      const levels = await (await store).list();
      if (levels.length === 0 || shown !== view) return;
      homeButtons.prepend(
        button("My levels", () => {
          if (opening) return;
          opening = true;
          message.textContent = "Opening…";
          showGallery().catch((error: unknown) => {
            console.error(error);
            opening = false;
            if (shown === view) message.textContent = "Can't open your levels. Pick a game!";
          });
        }),
      );
    };
    offerLevels().catch((error: unknown) => {
      console.error(error);
    });
  }

  /**
   * A game's page: its name, goal line and start buttons up top, then its
   * How to draw picture and what each color does. A photo of a drawing, or
   * a World, makes a new level of it.
   */
  function showPick(game: GameChoice): void {
    const shown = ++view;
    pickedGame = game;
    making = false;
    fixing = undefined;
    photo = undefined;
    lastCorners = undefined;
    const message = el("p", { className: "note" });
    const back = button("Back", showHome);
    const startButtons = el("div", { className: "buttons" }, [
      ...photoButtons(shown, message),
      button("From my things", () => {
        showWorlds(game);
      }),
      back,
    ]);
    const guide = GUIDES.find((g) => g.name === game.name);
    root.replaceChildren(
      el("div", { className: "snap start game-page" }, [
        el("h1", {}, game.name),
        el("p", { className: "hint" }, guide?.goal ?? "Snap a photo of your drawing."),
        startButtons,
        message,
        ...(guide
          ? [
              el("div", { className: "guide-body" }, [
                guidePicture(guide),
                el("div", {}, [el("h2", {}, "How to draw"), guideColors(guide)]),
              ]),
            ]
          : []),
      ]),
    );
  }

  /**
   * Make things (docs/spec.md, Make things): a photo of drawn things, read
   * like a level's, whose things go straight on My things, each as the type
   * the kid picks.
   */
  function showMake(): void {
    const shown = ++view;
    making = true;
    fixing = undefined;
    photo = undefined;
    lastCorners = undefined;
    const message = el("p", { className: "note" });
    root.replaceChildren(
      el("div", { className: "snap start make-page" }, [
        el("h1", {}, "Make things"),
        el(
          "p",
          { className: "hint" },
          "Draw heroes, goals, dangers and boxes, in any colors. Snap them, and they go in My things!",
        ),
        el("div", { className: "buttons" }, [
          ...photoButtons(shown, message),
          button("Back", showHome),
        ]),
        message,
      ]),
    );
  }

  /** Take a photo and Pick a photo: the photo picked is read for this screen. */
  function photoButtons(shown: number, message: HTMLElement): HTMLElement[] {
    const open = async (file: File) => {
      message.textContent = "Opening…";
      let loaded: RgbaImage;
      try {
        loaded = await loadPhoto(file);
      } catch (error) {
        console.error(error);
        if (shown === view) message.textContent = "Can't open that picture. Try another one.";
        return;
      }
      if (shown !== view) return;
      photo = loaded;
      levelId = crypto.randomUUID();
      void quickRead(loaded);
    };
    const onFile = (input: HTMLInputElement) => {
      const file = input.files?.[0];
      input.value = "";
      if (file) void open(file);
    };
    return [fileButton("Take a photo", true, onFile), fileButton("Pick a photo", false, onFile)];
  }

  /** Back to where the photo was picked: the game's page, or Make things. */
  function newPhoto(): void {
    if (making) showMake();
    else showPick(pickedGame);
  }

  /** The kid's Worlds: tapping one starts a new level on its black. */
  function showWorlds(game: GameChoice): void {
    const shown = ++view;
    void (async () => {
      const worlds = await (await store).getBackgrounds();
      if (shown !== view) return;
      showWorldsScreen(root, [...shownBackgrounds(worlds), ...STARTER_BACKGROUNDS], {
        onOpen: startFromWorld,
        onBack: () => {
          showPick(game);
        },
        onChange: (world, change) => {
          changeBackgrounds((backgrounds) => changeBackground(backgrounds, world, change)).catch(
            (error: unknown) => {
              console.error("Couldn't keep that:", error);
            },
          );
        },
      });
    })().catch((error: unknown) => {
      console.error(error);
      if (shown === view) showPick(game);
    });
  }

  /**
   * A new level on plain white paper holding only `world`'s black, opened in
   * the edit step. It is saved with no photo and keeps its own copy of the
   * black.
   */
  function startFromWorld(world: Background): void {
    photo = undefined;
    lastCorners = undefined;
    levelId = crypto.randomUUID();
    const map = { ...world.map, cells: world.map.cells.slice() };
    const paper = paperWith(map);
    const check: CheckSession = {
      page: paper,
      light: paper,
      teachTaps: [],
      earlierKeys: [],
      colorKey: DEFAULT_COLOR_KEY,
      map,
    };
    const session = createEditSession({ page: paper, evenPage: paper, map });
    useGame(session, pickedGame);
    // Its black is the world's own: saving it unchanged keeps no new one.
    // A starter world is never stored, so the level doesn't point at it.
    sources.set(session, {
      id: levelId,
      ...(isStarter(world) ? {} : { background: world.id }),
      keptBlack: blackCells(map),
    });
    // It opens on My things, ready to stamp a hero, goals and more.
    session.brush = { tool: "stickers", size: "thick" };
    showEdit(session, check);
    void saveNow(session, check);
  }

  /**
   * The corners step: four big handles on the photo that the kid drags to
   * the page's corners. They start where the page was found (`start`, or
   * found now), else a little inside the photo's own corners.
   */
  function showCorners(current: RgbaImage, start?: Corners, hintText = DRAG_HINT): void {
    const shown = ++view;
    const canvas = el("canvas", { className: "photo" });
    canvas.width = current.width;
    canvas.height = current.height;
    canvas.style.setProperty("--ratio", String(current.width / current.height));
    const ctx = canvas.getContext("2d");
    const pixels = new ImageData(current.data, current.width, current.height);
    const hint = el("p", { className: "hint" }, start ? hintText : "Finding your page…");
    let corners: Point[] | undefined = start ? [...start] : undefined;
    // Set while the page is being found or read; the handles are frozen meanwhile.
    let busy = !start;
    let drag: { index: number; pointer: number; offset: Point } | undefined;
    const done = button("Done", () => {
      if (busy || !corners) return;
      const ordered = orderCorners(corners);
      if (!ordered || cornersArea(ordered) < MIN_PAGE_SHARE * current.width * current.height) {
        hint.textContent = "Hmm, that's not a page shape. Drag the corners to your page.";
        return;
      }
      hint.textContent = "Reading your drawing…";
      busy = true;
      draw();
      void read(ordered);
    });
    done.classList.add("go");

    function draw(): void {
      if (ctx) {
        ctx.putImageData(pixels, 0, 0);
        if (corners) drawHandles(ctx, corners, cssScale(), drag?.index);
      }
      done.disabled = busy;
    }

    /** Photo pixels per CSS pixel, as the photo is shown now. */
    function cssScale(): number {
      return canvas.clientWidth > 0 ? canvas.width / canvas.clientWidth : 1;
    }

    /** Where a pointer is, in photo pixels. */
    function photoPoint(event: PointerEvent): Point {
      const box = canvas.getBoundingClientRect();
      // Content box only: skip the canvas border.
      const scale = cssScale();
      return {
        x: (event.clientX - box.left - canvas.clientLeft) * scale,
        y: (event.clientY - box.top - canvas.clientTop) * scale,
      };
    }

    // The padded frame around the photo also takes touches, so a handle
    // right at the photo's edge is easy to grab with a finger.
    const frame = el("div", { className: "photo-frame" }, [canvas]);
    frame.addEventListener("pointerdown", (event) => {
      if (busy || !corners || drag || !event.isPrimary || event.button !== 0) return;
      const at = photoPoint(event);
      const reach = GRAB_REACH * cssScale();
      let index = -1;
      let nearest = reach;
      for (const [i, corner] of corners.entries()) {
        const distance = Math.hypot(corner.x - at.x, corner.y - at.y);
        if (distance <= nearest) {
          nearest = distance;
          index = i;
        }
      }
      const grabbed = corners[index];
      if (!grabbed) return;
      event.preventDefault();
      frame.setPointerCapture(event.pointerId);
      drag = {
        index,
        pointer: event.pointerId,
        offset: { x: grabbed.x - at.x, y: grabbed.y - at.y },
      };
      draw();
    });
    frame.addEventListener("pointermove", (event) => {
      if (!drag || !corners || event.pointerId !== drag.pointer) return;
      const at = photoPoint(event);
      corners[drag.index] = {
        x: clamp(at.x + drag.offset.x, 0, current.width),
        y: clamp(at.y + drag.offset.y, 0, current.height),
      };
      draw();
    });
    const letGo = (event: PointerEvent): void => {
      if (drag?.pointer !== event.pointerId) return;
      drag = undefined;
      draw();
    };
    frame.addEventListener("pointerup", letGo);
    frame.addEventListener("pointercancel", letGo);

    async function read(ordered: Corners): Promise<void> {
      let result: PageColors & { readonly map: LevelMap };
      try {
        result = await vision.readPage(current, ordered);
      } catch (error) {
        console.error(error);
        if (shown === view) showCorners(current, ordered, "Oops, that didn't work. Try again.");
        return;
      }
      if (shown !== view) return;
      lastCorners = ordered;
      showCheck({
        page: result.page,
        light: result.light,
        teachTaps: [],
        earlierKeys: [],
        colorKey: result.colorKey,
        map: result.map,
      });
    }

    async function find(): Promise<void> {
      let found: Corners | null = null;
      try {
        found = (await vision.findCorners(current)).corners;
      } catch (error) {
        console.error(error);
      }
      if (shown !== view) return;
      // A frame running off the photo can put a corner outside it, where a
      // finger can't reach it: keep the handles on the photo, as a drag does.
      corners = [...onPhoto(found ?? insetCorners(current), current)];
      hint.textContent = found ? DRAG_HINT : "Drag the corners to your page's corners.";
      busy = false;
      draw();
    }

    root.replaceChildren(
      el("div", { className: "snap corners" }, [
        hint,
        el("div", { className: "photo-stage" }, [frame]),
        el("div", { className: "buttons" }, [
          // Back to where this photo was picked.
          button("New photo", newPhoto),
          done,
        ]),
      ]),
    );
    draw();
    if (!start) void find();
    // Handles are drawn at a fixed size on screen, so redraw them when the
    // photo's shown size changes, such as when a tablet is turned.
    new ResizeObserver(() => {
      if (shown === view) draw();
    }).observe(canvas);
  }

  /**
   * A fresh edit session for a checked page: the game picked, or the game,
   * rules and feel of the level being fixed, and the photo it came from.
   */
  function startSession(check: CheckSession): EditSession {
    const session = createEditSession({ page: check.page, evenPage: check.light, map: check.map });
    if (fixing) {
      if (fixing.mode) session.mode = fixing.mode;
      if (fixing.rules) session.rules = fixing.rules;
      if (fixing.feel) session.feel = fixing.feel;
    } else useGame(session, pickedGame);
    if (photo && lastCorners) {
      levelId ??= crypto.randomUUID();
      const before = fixing && sources.get(fixing);
      sources.set(session, {
        id: levelId,
        shot: { photo, corners: lastCorners },
        // Fixing a level that already shelved its things doesn't shelve them again.
        ...(before?.stickersOnShelf ? { stickersKept: true, stickersOnShelf: true } : {}),
      });
    }
    return session;
  }

  /**
   * A new photo, read without asking (issue #126, step 6): its corners
   * found and its colors read. With no doubt at all (see `canSkipChecks`)
   * it goes straight to what I saw; a doubt about the page opens the
   * corners step, and one about the colors or the level the check step.
   */
  async function quickRead(current: RgbaImage): Promise<void> {
    const shown = ++view;
    root.replaceChildren(
      el("div", { className: "snap" }, [
        el("p", { className: "hint" }, "Looking at your drawing…"),
        // A slow read never strands the kid: Back drops its late result.
        el("div", { className: "buttons" }, [button("New photo", newPhoto)]),
      ]),
    );
    let found: Awaited<ReturnType<VisionClient["findCorners"]>>;
    try {
      found = await vision.findCorners(current);
    } catch (error) {
      console.error(error);
      if (shown === view) showCorners(current);
      return;
    }
    if (shown !== view) return;
    const { corners } = found;
    if (!corners || !canSkipChecks(found.doubts, [], [])) {
      showCorners(current, corners ? onPhoto(corners, current) : undefined);
      return;
    }
    let result: PageColors & { readonly map: LevelMap };
    try {
      result = await vision.readPage(current, corners);
    } catch (error) {
      console.error(error);
      if (shown === view) showCorners(current, onPhoto(corners, current));
      return;
    }
    if (shown !== view) return;
    lastCorners = onPhoto(corners, current);
    const check: CheckSession = {
      page: result.page,
      light: result.light,
      teachTaps: [],
      earlierKeys: [],
      colorKey: result.colorKey,
      map: result.map,
    };
    if (making) {
      // Things have no level to check: only the page and colors can be in doubt.
      if (canSkipChecks(found.doubts, result.doubts, [])) showFound(check);
      else showCheck(check);
      return;
    }
    const session = startSession(check);
    const problems = checkFor(session.mode, session.read, session.rules);
    if (canSkipChecks(found.doubts, result.doubts, problems)) showSeen(session, check);
    else showCheck(check);
  }

  /**
   * What I saw: the page with the colors read on it, a giant Play and a
   * small Fix it (the check step), shown while the game downloads. It is
   * always shown after a read that skipped the steps, so a wrong guess is
   * there to see before playing.
   */
  function showSeen(session: EditSession, check: CheckSession): void {
    const shown = ++view;
    void saveNow(session, check);
    preloadGame(session.mode);
    const pageCanvas = el("canvas", { className: "edit-page" });
    pageCanvas.width = check.page.width;
    pageCanvas.height = check.page.height;
    pageCanvas
      .getContext("2d")
      ?.putImageData(new ImageData(check.page.data, check.page.width, check.page.height), 0, 0);
    const { map } = check;
    const inkCanvas = el("canvas", { className: "edit-ink" });
    inkCanvas.width = map.width;
    inkCanvas.height = map.height;
    const pixels = new ImageData(map.width, map.height);
    fillInk(pixels, map);
    inkCanvas.getContext("2d")?.putImageData(pixels, 0, 0);
    const board = el("div", { className: "edit-board seen-board" }, [pageCanvas, inkCanvas]);
    board.style.setProperty("--ratio", String(check.page.width / check.page.height));
    const playButton = button("▶ Play", () => {
      if (shown === view) play(session.read, session.entityEdits, session, check);
    });
    playButton.classList.add("go", "seen-play");
    const fix = button("🔧 Fix it", () => {
      showCheck(check);
    });
    fix.classList.add("small");
    root.replaceChildren(
      el("div", { className: "snap edit seen" }, [
        el("p", { className: "hint" }, "Here's what I saw!"),
        el("div", { className: "edit-stage" }, [board]),
        el("div", { className: "buttons" }, [fix, playButton]),
      ]),
    );
  }

  /** The check step; Looks good moves on to a fresh edit step. */
  function showCheck(check: CheckSession): void {
    const shown = ++view;
    showCheckScreen(root, check, {
      recolor: async (colorKey) => {
        const { map } = await vision.recolor(check.light, colorKey);
        if (shown !== view) throw new Error("The check step was left.");
        return map;
      },
      onDone: () => {
        if (making) {
          showFound(check);
          return;
        }
        const session = startSession(check);
        showEdit(session, check);
        void saveNow(session, check);
      },
      onBack: backToCorners,
    });
  }

  function showEdit(session: EditSession, check: CheckSession): void {
    view++;
    // A level with no photo has no colors to fix: Back leaves it, saved.
    const noPhoto = sources.get(session)?.shot === undefined;
    showEditScreen(root, session, {
      onPlay: (map, entityEdits) => {
        play(map, entityEdits, session, check);
      },
      onBack: () => {
        if (noPhoto) {
          void saveNow(session, check);
          showHome();
        } else showCheck(check);
      },
      ...(noPhoto ? { backLabel: "Back" } : {}),
      onChange: () => {
        saveSoon(session, check);
      },
    });
  }

  /**
   * Plays the fixed map. Back goes to the level's edit step, even for one
   * never edited (from My levels or straight from a photo). Fix it goes to the
   * corners, the colors or the edit step; the game switch plays it as
   * another game. The level is saved first.
   */
  function play(
    map: LevelMap,
    entityEdits: ReadonlyMap<number, EntityProps>,
    session: EditSession,
    check: CheckSession,
  ): void {
    const shown = ++view;
    void saveNow(session, check);
    const source = sources.get(session);
    const shot = source?.shot;
    const name = gameName(session.mode, session.rules);
    const back = (): void => {
      showEdit(session, check);
    };
    const menu: PlayMenu = {
      onBack: back,
      fixes: shot ? ["shape", "colors", "draw"] : ["draw"],
      onFix: (fix) => {
        if (fix === "draw" || !shot) {
          showEdit(session, check);
          return;
        }
        // The level may have been opened from My levels: fix that one.
        photo = shot.photo;
        lastCorners = shot.corners;
        levelId = source.id;
        pickedGame = gameNamed(name) ?? pickedGame;
        fixing = session;
        if (fix === "shape") showCorners(shot.photo, shot.corners);
        else showCheck(check);
      },
      hasPainting: session.edits.size > 0,
      game: name,
      onWin: () => {
        void keepStickers(session, check);
      },
      onSwitchGame: (game) => {
        rememberGame(game);
        pickedGame = game;
        useGame(session, game);
        play(map, entityEdits, session, check);
      },
    };
    const look = {
      evenPage: session.evenPage,
      read: session.read,
      ...(session.stamped ? { stamped: session.stamped } : {}),
    };
    const fail = (error: unknown): void => {
      // Back was tapped before the game failed to start: stay where we are.
      if (shown === view) showOops(root, error, back);
      else console.error(error);
    };
    if (session.mode === "golf") {
      import("./golfScreen")
        .then(async ({ playGolf }) => {
          // Back was tapped while the game loaded: stay where we are.
          return shown === view ? playGolf(root, map, menu, look) : undefined;
        })
        .catch(fail);
      return;
    }
    if (session.mode === "herd") {
      import("./herdScreen")
        .then(async ({ playHerd }) => {
          // Back was tapped while the game loaded: stay where we are.
          return shown === view ? playHerd(root, map, menu, look) : undefined;
        })
        .catch(fail);
      return;
    }
    if (session.mode === "pinball") {
      import("./pinballScreen")
        .then(async ({ playPinball }) => {
          // Back was tapped while the game loaded: stay where we are.
          return shown === view ? playPinball(root, map, menu, look) : undefined;
        })
        .catch(fail);
      return;
    }
    if (session.mode === "slingshot") {
      import("./slingshotScreen")
        .then(async ({ playSlingshot }) => {
          // Back was tapped while the game loaded: stay where we are.
          return shown === view ? playSlingshot(root, map, menu, look) : undefined;
        })
        .catch(fail);
      return;
    }
    const tweak = {
      feel: session.feel ?? DEFAULT_FEEL,
      onChange: (feel: Feel) => {
        session.feel = feel;
        saveSoon(session, check);
      },
    };
    // Each game loads on first play, so the start screen downloads without
    // the physics engine and renderer.
    import("./playScreen")
      .then(async ({ playLevel }) => {
        // Back was tapped while the game loaded: stay where we are.
        return shown === view
          ? playLevel(root, map, menu, entityEdits, look, tweak, session.rules)
          : undefined;
      })
      .catch(fail);
  }

  /**
   * The things found on a Make things photo, each cut out with its picture
   * and real ink; Keep them puts them on My things and goes Home.
   */
  function showFound(check: CheckSession): void {
    const shown = ++view;
    const { map } = check;
    let things: Sticker[] = [];
    try {
      // Any colors: ink outside the key counts too, and keeps its own colors.
      let free = freeColorThings(map, inkCells(check.light, map.width, map.height));
      // Ink joined into one thing too big to keep: the key colors alone, as a level's.
      if (free.things.length === 0) free = { map, things: collectStickers(map) };
      const look = photoLook(check.light, free.map, free.map);
      things = free.things.map((sticker) =>
        dressSticker(sticker, map.width, check.page, new Map(), undefined, look),
      );
    } catch (error) {
      console.error("Couldn't cut out the things:", error);
    }
    // One id for the photo, so the shelf finds repeats from it as it does a level's.
    const from = crypto.randomUUID();
    showMakeThingsScreen(root, things, {
      onKeep: (kept) => {
        // Made on purpose, like Keep it: starred, so they show first and are never hidden.
        const savedAt = Date.now();
        void (async () => {
          try {
            await changeShelf((shelf) =>
              kept.reduce<ShelfSticker[]>(
                (next, thing) =>
                  addToShelf(next, { ...thing, level: from, savedAt, starred: true }),
                [...shelf],
              ),
            );
          } catch (error) {
            console.error("Couldn't keep things:", error);
            if (shown !== view) return;
            homeNote = "Oops, I couldn't keep them. Try again.";
            showHome();
            return;
          }
          if (shown !== view) return;
          // Look-alikes replace each other on the shelf, so no count is promised.
          homeNote = kept.length === 1 ? "Kept it in My things!" : "Kept them in My things!";
          showHome();
        })();
      },
      onNewPhoto: showMake,
      onBack: showHome,
    });
  }

  /** The corners again, to fix them or pick a new photo. */
  function backToCorners(): void {
    if (photo) showCorners(photo, lastCorners);
    else showHome();
  }

  showHome();
}

/**
 * Starts downloading `mode`'s game, so it is ready by the time Play is
 * tapped. A failed download shows when the game is played.
 */
function preloadGame(mode: GameMode | undefined): void {
  const load: Promise<unknown> =
    mode === "golf"
      ? import("./golfScreen")
      : mode === "herd"
        ? import("./herdScreen")
        : mode === "pinball"
          ? import("./pinballScreen")
          : mode === "slingshot"
            ? import("./slingshotScreen")
            : import("./playScreen");
  load.catch(() => undefined);
}

/** `corners` kept on `image`, where a finger can reach them, as a drag does. */
function onPhoto(corners: Corners, image: RgbaImage): Corners {
  const keep = ({ x, y }: Point): Point => ({
    x: clamp(x, 0, image.width),
    y: clamp(y, 0, image.height),
  });
  const [a, b, c, d] = corners;
  return [keep(a), keep(b), keep(c), keep(d)];
}

/**
 * Plain white paper with `map`'s ink drawn flat in its key colors, one pixel
 * per cell: the page of a level with no photo, so its black shows in the
 * editor and the game as it does on a photo.
 */
function paperWith(map: LevelMap): RgbaImage {
  const data = new Uint8ClampedArray(map.cells.length * 4).fill(255);
  map.cells.forEach((code, i) => {
    const color = KEY_COLORS[code - 1];
    if (!color) return;
    const rgb = INK_COLORS[color];
    data[i * 4] = rgb >> 16;
    data[i * 4 + 1] = (rgb >> 8) & 0xff;
    data[i * 4 + 2] = rgb & 0xff;
  });
  return { width: map.width, height: map.height, data };
}

/** 1 where `map` is black, 0 elsewhere. */
function blackCells(map: LevelMap): Uint8Array {
  const black = keyColorCode("black");
  return map.cells.map((cell) => (cell === black ? 1 : 0));
}

/** Whether `a` holds the same cells as `b`. */
function sameCells(a: Uint8Array | undefined, b: Uint8Array): boolean {
  if (a?.length !== b.length) return false;
  for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Draws the page's outline and a big handle on each corner, `radius` CSS
 * pixels across at `scale` photo pixels per CSS pixel; the `active` one is
 * being dragged.
 */
function drawHandles(
  ctx: CanvasRenderingContext2D,
  corners: readonly Point[],
  scale: number,
  active?: number,
): void {
  const radius = HANDLE_RADIUS * scale;
  const [tl, tr, br, bl] = corners;
  if (tl && tr && br && bl) drawOutline(ctx, [tl, tr, br, bl], 4 * scale);
  for (const [i, corner] of corners.entries()) {
    ctx.beginPath();
    ctx.arc(corner.x, corner.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = i === active ? "rgba(255, 200, 0, 0.9)" : "rgba(255, 200, 0, 0.5)";
    ctx.fill();
    ctx.lineWidth = 3 * scale;
    ctx.strokeStyle = "#000";
    ctx.stroke();
    // A dot in the middle shows exactly where the corner goes.
    ctx.beginPath();
    ctx.arc(corner.x, corner.y, 2 * scale, 0, Math.PI * 2);
    ctx.fillStyle = "#000";
    ctx.fill();
  }
}

/** Corners a little inside the photo's own, for when no page was found. */
function insetCorners({ width, height }: RgbaImage): Corners {
  const dx = width * START_INSET;
  const dy = height * START_INSET;
  return [
    { x: dx, y: dy },
    { x: width - dx, y: dy },
    { x: width - dx, y: height - dy },
    { x: dx, y: height - dy },
  ];
}

function drawOutline(ctx: CanvasRenderingContext2D, corners: Corners, width: number): void {
  const [tl, tr, br, bl] = corners;
  ctx.beginPath();
  ctx.moveTo(tl.x, tl.y);
  ctx.lineTo(tr.x, tr.y);
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(bl.x, bl.y);
  ctx.closePath();
  ctx.lineWidth = width;
  ctx.strokeStyle = "rgb(255, 200, 0)";
  ctx.stroke();
}

/** A big button that opens the camera (`camera`) or the photo library. */
function fileButton(
  label: string,
  camera: boolean,
  onFile: (input: HTMLInputElement) => void,
): HTMLLabelElement {
  const input = el("input", { type: "file", accept: "image/*" });
  // "environment" asks for the back camera; without it the phone offers its library too.
  if (camera) input.setAttribute("capture", "environment");
  input.addEventListener("change", () => {
    onFile(input);
  });
  return el("label", { className: "big-button" }, [label, input]);
}

/** The first game, for when none was picked. */
const JUMP: GameChoice = GAME_CHOICES[0] ?? { name: "Jump", mode: "platformer" };

/** Every game, the one the kid last picked first. */
function gamesLastFirst(): GameChoice[] {
  const last = lastGame();
  return last ? [last, ...GAME_CHOICES.filter((game) => game !== last)] : [...GAME_CHOICES];
}

/** A new level plays the game the kid picked on Home. */
function useGame(session: EditSession, game: GameChoice): void {
  session.mode = game.mode;
  if (game.rules) session.rules = game.rules;
}

/** A saved tweak, or the tuned feel if it isn't one this version knows. */
function validFeel(feel: Feel): Feel {
  return isStep(feel.jump) && isStep(feel.speed) ? feel : DEFAULT_FEEL;
}

function isStep(value: unknown): value is 0 | 1 | 2 {
  return value === 0 || value === 1 || value === 2;
}

/** Hands the browser a text file to save. */
function download(text: string, name: string): void {
  const link = el("a", {
    href: URL.createObjectURL(new Blob([text], { type: "application/json" })),
    download: name,
  });
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(link.href);
  }, 1000);
}

/** The stamped codes as `[cell, code]` pairs, leaving out cells with none. */
function codePairs(codes: Uint8Array): [number, number][] {
  const pairs: [number, number][] = [];
  codes.forEach((code, index) => {
    if (code !== 0) pairs.push([index, code]);
  });
  return pairs;
}
