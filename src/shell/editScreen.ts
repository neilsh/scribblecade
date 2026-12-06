import {
  type EntityEdits,
  type Edits,
  applyEdits,
  paintCells,
  paintStroke,
  propsOf,
  resizeCells,
  hasProps,
  movesOf,
  setPropsOf,
  type UndoStep,
  undoStroke,
} from "../level/edits";
import { boundsOf, type Entity, entityAt, findEntities } from "../level/entities";
import type { EntityProps } from "../level/edits";
import { toLevelFile } from "../level/level-file";
import {
  addToShelf,
  changeSticker,
  sameSticker,
  type ShelfSticker,
} from "../level/repeat-stickers";
import { type StampSize, stampCells, stampPlace } from "../level/stamp";
import { cutSticker, retypeSticker, STICKER_TYPES, type Sticker } from "../level/stickers";
import { emptyStampInk, pasteInk, photoLook, type StampInk } from "../scene/look";
import { decodePicture } from "./pictures";
import { dressSticker } from "./dress-sticker";
import {
  EMPTY_CELL,
  KEY_COLORS,
  type KeyColor,
  keyColorCode,
  type LevelMap,
} from "../level/level-map";
import { checkLevel, type LevelProblem } from "../platformer/check";
import { checkGolf } from "../golf/check";
import { checkHerd } from "../herd/check";
import { checkPinball } from "../pinball/check";
import { checkSlingshot } from "../slingshot/check";
import type { GameMode } from "../level/game-mode";
import { gameName, JUMP_RULES, type Rules, stepRule } from "../platformer/rules";
import type { Feel } from "../platformer/feel";
import { INK_COLORS } from "../scene/palette";
import type { RgbaImage } from "../vision/image";
import type { ReadPage } from "../vision/read-level";
import { isDetailed } from "./detailed";
import { button, el } from "./dom";
import { openGamePicker } from "./gamePicker";
import { rememberGame } from "./lastGame";
// oxlint-disable-next-line import/no-unassigned-import -- the screen's styles load as a side effect
import "./editScreen.css";

/** Brush radius in CSS pixels, so it feels the same on any screen. */
const BRUSH_RADIUS = { thin: 6, thick: 18 } as const;
/**
 * Largest brush radius as a share of the map's width, so a brush stays
 * small enough to fix a detail when the page is shown small.
 */
const MAX_BRUSH_SHARE = { thin: 0.01, thick: 0.03 } as const;
/** A brush always covers at least about one cell. */
const MIN_BRUSH_CELLS = 0.75;
/** Strokes the Undo button can take back. */
const MAX_UNDO = 30;
/** How opaque read ink is drawn over the faded page, 0 to 255. */
const INK_ALPHA = 230;
/** How far around a marked cell the mark spreads, in cells, so a small mark shows. */
const MARK_SPREAD = 6;
/** The color of a mark: what the kid should look at. */
const MARK_RGB = [255, 210, 63] as const;
/** The color around the thing the kid picked. */
const PICK_RGB = [64, 196, 255] as const;
/** A tap this close to a thing, in CSS pixels, picks it. */
const PICK_REACH = 16;
/** How much smaller or bigger one drag or pinch can make a thing. */
const MIN_SCALE = 0.2;
const MAX_SCALE = 5;
/**
 * Dragging the size handle this far, in CSS pixels, at most doubles a
 * thing, so a tiny thing doesn't jump in size at the slightest move.
 */
const MIN_HANDLE_REACH = 48;
/**
 * The size handle's center sits this far up and right of the picked
 * thing's corner, and stays this close to the page's edges (editScreen.css).
 */
const HANDLE_SHIFT = 14;
const HANDLE_HALF = 26;
/** How much one arrow key press grows a thing (or shrinks it, inverted). */
const KEY_SCALE = 1.25;

/** What the hint says for the most important problem with the level. */
const HINTS: Readonly<Record<LevelProblem["kind"] | "ok", string>> = {
  "no-hero": "I can't find a green hero. Paint one in green!",
  "no-goal": "No blue goal yet. Draw one so you can win!",
  "red-at-start": "Red is touching your hero. Erase it or move your hero!",
  specks: "I see tiny dots. Tap Clean up to erase them!",
  "walled-in": "A goal is walled in. Erase some black to open a path!",
  ok: "Fix any wrong colors, then play!",
};
/** What each rule toggle's button says, by value, in Detailed mode. */
const RULE_LABELS: Readonly<Record<keyof Rules, Readonly<Record<string, string>>>> = {
  controls: { jump: "Moves: jump", steer: "Moves: steer", roll: "Moves: roll" },
  bottomEdge: { respawn: "Bottom: fall off", wall: "Bottom: wall" },
  red: { destroys: "Red: destroys", sendsBack: "Red: sends back" },
  redMoves: { stays: "Red: stays", chases: "Red: chases", patrols: "Red: patrols" },
  purple: { falls: "Purple: falls", staysPut: "Purple: stays put" },
};

/** Whether the level plays on the platformer, whose rule toggles apply. */
function isPlatformer(mode: GameMode | undefined): boolean {
  return mode === undefined || mode === "platformer";
}

/** The slingshot's hints, where they differ from the platformer's. */
const SLINGSHOT_HINTS: Readonly<Partial<Record<LevelProblem["kind"] | "ok", string>>> = {
  "no-hero": "Nothing green to throw. Paint something green!",
  "no-goal": "No blue target yet. Draw one to hit!",
  ok: "Looks good! Tap Play to throw.",
};

/** Golf's hints, where they differ from the platformer's. */
const GOLF_HINTS: Readonly<Partial<Record<LevelProblem["kind"] | "ok", string>>> = {
  "no-hero": "No green ball yet. Paint one!",
  "no-goal": "No blue hole yet. Draw one to aim for!",
  ok: "Looks good! Tap Play to putt.",
};

/** Herd's hints, where they differ from the platformer's. */
const HERD_HINTS: Readonly<Partial<Record<LevelProblem["kind"] | "ok", string>>> = {
  "no-hero": "Draw a green door for the walkers to come out of!",
  "no-goal": "No blue home yet. Draw one for the walkers!",
  ok: "Looks good! Draw lines to lead them home. Tap Play!",
};

/** Pinball's hints, where they differ from the platformer's. */
const PINBALL_HINTS: Readonly<Partial<Record<LevelProblem["kind"] | "ok", string>>> = {
  "no-hero": "No green ball yet. Paint one in green!",
  "no-goal": "No blue bumpers yet. Draw some to hit!",
  ok: "Looks good! Pull back to launch the ball.",
};

function hintFor(kind: LevelProblem["kind"] | "ok", mode: GameMode | undefined): string {
  const own =
    mode === "slingshot"
      ? SLINGSHOT_HINTS
      : mode === "pinball"
        ? PINBALL_HINTS
        : mode === "golf"
          ? GOLF_HINTS
          : mode === "herd"
            ? HERD_HINTS
            : undefined;
  return own?.[kind] ?? HINTS[kind];
}

/** What a sticker type is called on its button: its role in the Jump game. */
const TYPE_NAMES: Readonly<Record<KeyColor, string>> = {
  black: "Wall",
  green: "Hero",
  blue: "Goal",
  red: "Danger",
  purple: "Box",
};

/** The hint with the Stickers tool, when nothing is wrong. */
const STICKER_HINT = "Pick one of your objects, then tap the page.";
/** The hint with the Stickers tool when there are none yet. */
const NO_STICKERS_HINT = "No objects yet. Big drawn things show up here!";
/** Stickers shown on the shelf at once, so the row fits. */
const SHELF_SHOWN = 4;
/** The whole shelf, hidden stickers too, as the app last loaded or saved it (see `setShelf`). */
let shelf: ShelfSticker[] = [];
/** How long a tapped Hide waits for the second tap that confirms it. */
const DISARM_MS = 4000;

/** The hint with the Pick tool, when nothing is wrong. */
const PICK_HINT = "Tap a thing to change it.";
/** The hint when a thing is picked, when nothing is wrong. */
const PICKED_HINT = "Drag the blue dot to make it bigger or smaller.";

export const COLOR_NAMES: Readonly<Record<KeyColor, string>> = {
  black: "Black",
  green: "Green",
  blue: "Blue",
  red: "Red",
  purple: "Purple",
};

/** A page being fixed: what was read, and the kid's edits to it. */
export interface EditSession {
  readonly page: RgbaImage;
  /** The page with its light evened out, for how the ink looks in the game. */
  readonly evenPage: RgbaImage;
  readonly read: LevelMap;
  readonly edits: Edits;
  /** Properties the kid set per entity, such as a box that stays put. */
  readonly entityEdits: EntityEdits;
  /** What each stroke changed, newest last, for Undo. */
  readonly undo: UndoStep[];
  /** The kid's jump and speed tweak, picked on the play screen. */
  feel?: Feel;
  /** The game it is played as; the platformer when missing. */
  mode?: GameMode;
  /** The platformer's rule toggles; the Jump preset when missing. */
  rules?: Rules;
  /** Stickers' real ink stamped on the page; made at the first stamp. */
  stamped?: StampInk;
  /** The tool and brush size last picked, kept when coming back from play. */
  brush?: { tool: Tool; size: BrushSize };
}

/** Starts fixing a page just read, with no edits yet. */
export function createEditSession({ page, evenPage, map }: ReadPage): EditSession {
  return { page, evenPage, read: map, edits: new Map(), entityEdits: new Map(), undo: [] };
}

type Tool = KeyColor | "eraser" | "pick" | "stickers";
type BrushSize = keyof typeof BRUSH_RADIUS;

/**
 * The edit step: the read colors drawn over the faded page, where the kid
 * paints with a key color or erases to fix misreads, or picks a whole thing
 * to recolor, erase or (for purple) set how it starts, then plays. Edits
 * stay in `session`, so coming back from play keeps them.
 */
export function showEditScreen(
  root: HTMLElement,
  session: EditSession,
  actions: {
    readonly onPlay: (map: LevelMap, entityEdits: ReadonlyMap<number, EntityProps>) => void;
    readonly onBack: () => void;
    /**
     * What the back button says when it just leaves, for a level with no
     * photo to read again; without it, it says "Fix colors" and asks first.
     */
    readonly backLabel?: string;
    /** Called after each change the kid makes, to save it. */
    readonly onChange?: () => void;
  },
): void {
  const { page, read, edits, entityEdits, undo } = session;
  const hasHero = (): boolean => findEntities(applyEdits(read, edits), "green").length > 0;
  let tool: Tool = hasHero() ? (session.brush?.tool ?? "eraser") : "green";
  let size: BrushSize = session.brush?.size ?? "thick";

  const hint = el("p", { className: "hint" });
  const markCanvas = el("canvas", { className: "edit-mark" });
  markCanvas.width = read.width;
  markCanvas.height = read.height;
  /** The thing picked with the Pick tool, if any. */
  let picked: Entity | undefined;
  /**
   * Says what's wrong with the level, if anything, and marks where, and
   * what is picked.
   */
  const showHint = (): void => {
    const check =
      session.mode === "slingshot"
        ? checkSlingshot
        : session.mode === "pinball"
          ? checkPinball
          : session.mode === "golf"
            ? checkGolf
            : session.mode === "herd"
              ? checkHerd
              : (map: LevelMap) => checkLevel(map, session.rules ?? JUMP_RULES);
    const problems = check(applyEdits(read, edits));
    const kind = problems[0]?.kind ?? "ok";
    hint.textContent =
      kind !== "ok"
        ? hintFor(kind, session.mode)
        : tool === "stickers"
          ? visibleShelf().length > 0
            ? STICKER_HINT
            : NO_STICKERS_HINT
          : tool !== "pick"
            ? hintFor(kind, session.mode)
            : picked
              ? PICKED_HINT
              : PICK_HINT;
    // The first problem with a one-tap fix gets marked, and its fix offered.
    fixable = problems.find(
      (problem) => problem.kind === "red-at-start" || problem.kind === "specks",
    );
    // With nothing to fix in one tap, a walled-in goal is still marked.
    const walledIn = problems.find((problem) => problem.kind === "walled-in");
    redCells = fixable?.cells ?? walledIn?.cells ?? [];
    fixButton.textContent = fixable?.kind === "specks" ? "Clean up" : "Erase red";
    fixButton.hidden = !fixable;
    showMarks();
  };
  /** The problem the Fix button erases, if any. */
  let fixable: Extract<LevelProblem, { cells: readonly number[] }> | undefined;
  /**
   * Erases what the top problem marks, as one Undo step: an ordinary edit
   * the kid asked for, never done by itself.
   */
  const fixButton = button("", () => {
    if (!fixable || painter || resize || stamper !== undefined) return;
    const step: UndoStep = new Map();
    if (!paintCells(read, edits, fixable.cells, EMPTY_CELL, step, setPixel)) return;
    addUndo(step);
    picked = undefined;
    showPicked();
    redraw();
    showHint();
  });
  fixButton.hidden = true;
  /** Cells marked for the kid to fix: red too close to a hero, or specks. */
  let redCells: readonly number[] = [];
  const showMarks = (): void => {
    drawMarks(markCanvas, [
      { cells: redCells, rgb: MARK_RGB },
      { cells: picked?.cells ?? [], rgb: PICK_RGB },
    ]);
  };

  const pageCanvas = el("canvas", { className: "edit-page" });
  pageCanvas.width = page.width;
  pageCanvas.height = page.height;
  pageCanvas
    .getContext("2d")
    ?.putImageData(new ImageData(page.data, page.width, page.height), 0, 0);
  const inkCanvas = el("canvas", { className: "edit-ink" });
  inkCanvas.width = read.width;
  inkCanvas.height = read.height;
  const ink = inkCanvas.getContext("2d");
  const pixels = new ImageData(read.width, read.height);
  fillInk(pixels, applyEdits(read, edits));
  // Drags the picked thing bigger or smaller; it sits on the thing's top
  // right corner, over the page, so it is no button.
  const handle = el("div", { className: "size-handle", tabIndex: 0 });
  handle.setAttribute("role", "slider");
  handle.setAttribute("aria-label", "Size");
  handle.setAttribute("aria-valuemin", "1");
  handle.setAttribute("aria-valuemax", String(Math.max(read.width, read.height)));
  const board = el("div", { className: "edit-board" }, [pageCanvas, markCanvas, inkCanvas, handle]);
  // The board keeps the page's shape while it grows to fill the room it has.
  board.style.setProperty("--ratio", String(page.width / page.height));

  // Painting changes single pixels of the ink layer; a frame puts them on screen.
  const setPixel = (index: number, value: number): void => {
    // Paint or Undo over a stamp draws flat from then on; a stamp sets its ink after.
    if (session.stamped) session.stamped.codes[index] = 0;
    writeInk(pixels.data, index, value);
  };
  let drawRequest = 0;
  const draw = (): void => {
    drawRequest = 0;
    if (!inkCanvas.isConnected || !ink) return;
    ink.putImageData(pixels, 0, 0);
  };
  const redraw = (): void => {
    drawRequest ||= requestAnimationFrame(draw);
  };

  // One finger paints at a time, so a second finger doesn't smear the page.
  let painter: { id: number; last: { x: number; y: number }; step: UndoStep } | undefined;
  const toCells = (event: PointerEvent) => {
    const box = inkCanvas.getBoundingClientRect();
    const radius = Math.min(
      (BRUSH_RADIUS[size] * read.width) / box.width,
      MAX_BRUSH_SHARE[size] * read.width,
    );
    return {
      point: {
        x: ((event.clientX - box.left) * read.width) / box.width,
        y: ((event.clientY - box.top) * read.height) / box.height,
      },
      radius: Math.max(MIN_BRUSH_CELLS, radius),
    };
  };
  const paintTo = (event: PointerEvent): void => {
    if (!painter || tool === "pick" || tool === "stickers") return;
    const { point, radius } = toCells(event);
    const value = tool === "eraser" ? EMPTY_CELL : keyColorCode(tool);
    if (paintStroke(read, edits, painter.last, point, radius, value, painter.step, setPixel)) {
      redraw();
    }
    painter.last = point;
  };
  board.addEventListener("pointerdown", (event) => {
    if (painter || event.button !== 0) return;
    event.preventDefault();
    if (tool === "pick") {
      fingerDown(event);
      return;
    }
    if (tool === "stickers") {
      stampDown(event);
      return;
    }
    board.setPointerCapture(event.pointerId);
    painter = { id: event.pointerId, last: toCells(event).point, step: new Map() };
    paintTo(event);
  });
  board.addEventListener("pointermove", (event) => {
    if (event.pointerId === stamper) moveStamp(event);
    else if (event.pointerId === painter?.id) paintTo(event);
    else fingerMove(event);
  });
  const endStroke = (event: PointerEvent): void => {
    if (event.pointerId === stamper) {
      endStamp(event);
      return;
    }
    if (event.pointerId !== painter?.id) {
      fingerUp(event);
      return;
    }
    // A stroke that changed nothing leaves nothing to undo.
    if (painter.step.size > 0) addUndo(painter.step);
    painter = undefined;
    showHint();
  };
  board.addEventListener("pointerup", endStroke);
  board.addEventListener("pointercancel", endStroke);
  board.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });

  // The Stickers tool: pick a sticker on the shelf, then tap or drag on the
  // page; a see-through preview follows the finger, and letting go stamps.
  const previewCanvas = el("canvas", { className: "edit-preview" });
  previewCanvas.width = read.width;
  previewCanvas.height = read.height;
  previewCanvas.hidden = true;
  board.append(previewCanvas);
  let chosen: ShelfSticker | undefined;
  /** The tool to go back to when the shelf closes. */
  let beforeStickers: Exclude<Tool, "stickers"> = "pick";
  let stampSize: StampSize = "drawn";
  let flip = false;
  /** The finger placing a sticker. */
  let stamper: number | undefined;
  const stampAt = (event: PointerEvent): number[] => {
    if (!chosen) return [];
    const { point } = toCells(event);
    return stampCells(chosen, read.width, read.height, {
      x: point.x,
      y: point.y,
      size: stampSize,
      flip,
    });
  };
  const showPreview = (cells: readonly number[]): void => {
    previewCanvas.hidden = cells.length === 0;
    const context = previewCanvas.getContext("2d");
    if (!context || !chosen) return;
    const preview = context.createImageData(read.width, read.height);
    const code = keyColorCode(chosen.color);
    for (const index of cells) writeInk(preview.data, index, code);
    context.putImageData(preview, 0, 0);
  };
  const stampDown = (event: PointerEvent): void => {
    if (!chosen || stamper !== undefined) return;
    board.setPointerCapture(event.pointerId);
    stamper = event.pointerId;
    showPreview(stampAt(event));
  };
  const moveStamp = (event: PointerEvent): void => {
    showPreview(stampAt(event));
  };
  const endStamp = (event: PointerEvent): void => {
    stamper = undefined;
    showPreview([]);
    if (event.type === "pointercancel" || !chosen) return;
    const step: UndoStep = new Map();
    const stamped = stampAt(event);
    const code = keyColorCode(chosen.color);
    if (paintCells(read, edits, stamped, code, step, setPixel)) {
      addUndo(step);
      // The sticker's real colors go where it was stamped.
      const real = chosen.ink === undefined ? undefined : inks.get(chosen.ink);
      if (real) {
        session.stamped ??= emptyStampInk(
          session.evenPage.width,
          session.evenPage.height,
          read.cells.length,
        );
        const { point } = toCells(event);
        const place = stampPlace(chosen, read.width, read.height, {
          x: point.x,
          y: point.y,
          size: stampSize,
          flip,
        });
        pasteInk(session.stamped, read.width, read.height, real, { ...place, flip }, stamped, code);
      }
      // A sticker kept from a thing set to stay put makes its stamp stay put.
      const first = stamped[0];
      const thing =
        chosen.staysPut && first !== undefined && entityAt(applyEdits(read, edits), first);
      if (thing)
        setPropsOf(entityEdits, thing.cells, {
          ...propsOf(entityEdits, thing.cells),
          staysPut: true,
        });
      redraw();
      showHint();
    }
  };

  /** Each sticker's real ink, decoded once it is chosen. */
  const inks = new Map<string, RgbaImage>();
  const loadInk = (sticker: Sticker | undefined): void => {
    const url = sticker?.ink;
    if (url === undefined || inks.has(url)) return;
    void fetch(url)
      .then(async (response) => decodePicture(await response.blob()))
      .then((image) => inks.set(url, image))
      .catch((error: unknown) => {
        // Its stamps are then drawn flat in the key color.
        console.error("Couldn't load the sticker's ink:", error);
      });
  };
  const stickerRow = el("div", { className: "tools stickers" });
  /** Shows the shelf and the stamp's size and flip in place of the tools. */
  const showStickers = (): void => {
    const open = tool === "stickers";
    stickerRow.hidden = !open;
    toolsRow.hidden = open || picked !== undefined;
    buttons.hidden = open || picked !== undefined;
    if (!open) return;
    const shown = shelfOrder(visibleShelf()).slice(0, SHELF_SHOWN);
    // The shelf may have been read again since: keep the same sticker chosen.
    const before = chosen;
    chosen = before && shown.find((sticker) => sameSticker(sticker, before));
    chosen ??= shown[0];
    // Every shown sticker's ink loads now, so a stamp right after choosing has it.
    for (const sticker of shown) loadInk(sticker);
    stickerRow.replaceChildren();
    shown.forEach((sticker, n) => {
      const thumb = toolButton(`Object ${String(n + 1)}`, "", () => {
        chosen = sticker;
        showStickers();
      });
      thumb.classList.add("thumb");
      thumb.append(stickerPicture(sticker));
      thumb.setAttribute("aria-pressed", String(sticker === chosen));
      stickerRow.append(thumb);
    });
    const current = chosen;
    if (current) {
      // Starred stickers come first and are never hidden by the cap.
      const star = toolButton("Star", current.starred ? "\u2605" : "\u2606", () => {
        chosen = editShelf(current, { starred: !current.starred });
        showStickers();
      });
      star.setAttribute("aria-pressed", String(current.starred));
      // Hiding takes a second tap, so a slip doesn't lose a sticker.
      const hide = toolButton("Hide", "Hide", () => {
        if (hide.dataset["armed"] === "yes") {
          editShelf(current, { hidden: true });
          chosen = undefined;
          showStickers();
          showHint();
          return;
        }
        hide.dataset["armed"] = "yes";
        hide.textContent = "Sure?";
        setTimeout(() => {
          delete hide.dataset["armed"];
          hide.textContent = "Hide";
        }, DISARM_MS);
      });
      // What it plays as: the drawing keeps its colors, the type picks the color key's role.
      const types: readonly KeyColor[] = STICKER_TYPES;
      const next = types[(types.indexOf(current.color) + 1) % types.length] ?? "green";
      const type = toolButton(
        `Type: ${TYPE_NAMES[current.color]}`,
        TYPE_NAMES[current.color],
        () => {
          chosen = editShelf(current, (sticker) => ({
            ...sticker,
            ...retypeSticker(sticker, next),
          }));
          showStickers();
        },
      );
      type.classList.add("type");
      type.style.borderColor = cssColor(INK_COLORS[current.color]);
      stickerRow.append(star, hide, type);
    }
    for (const [s, label, text] of [
      ["small", "Small", "S"],
      ["drawn", "As drawn", "M"],
      ["big", "Big", "L"],
    ] as const) {
      const sizeButton = toolButton(label, text, () => {
        stampSize = s;
        showStickers();
      });
      sizeButton.setAttribute("aria-pressed", String(s === stampSize));
      stickerRow.append(sizeButton);
    }
    const flipButton = toolButton("Flip", "Flip", () => {
      flip = !flip;
      showStickers();
    });
    flipButton.setAttribute("aria-pressed", String(flip));
    stickerRow.append(
      flipButton,
      undoButton,
      toolButton("Done", "Done", () => {
        tool = beforeStickers;
        showChoices();
        showHint();
      }),
    );
  };

  // The Pick tool: tap a thing, then change all of it at once.
  // What can be done to a picked thing takes the tools' place while it is
  // picked, so the screen still fits; Undo moves along.
  const toolsRow = el("div", { className: "tools" });
  const pickedRow = el("div", { className: "tools picked" });
  const pickAt = (event: PointerEvent): void => {
    const box = inkCanvas.getBoundingClientRect();
    const x = Math.floor(((event.clientX - box.left) * read.width) / box.width);
    const y = Math.floor(((event.clientY - box.top) * read.height) / box.height);
    if (x < 0 || y < 0 || x >= read.width || y >= read.height) return;
    const reach = Math.ceil((PICK_REACH * read.width) / box.width);
    picked = entityAt(applyEdits(read, edits), y * read.width + x, reach);
    showPicked();
  };

  // With the Pick tool, a tap picks a thing, and two fingers on the page
  // pinch the picked thing bigger or smaller. Once a thing is picked, a tap
  // picks only when the finger lifts, so a pinch doesn't pick something else.
  const fingers = new Map<number, { x: number; y: number }>();
  /** The finger that may be tapping, while it is the only one down. */
  let tapper: number | undefined;
  /** A pinch: how far apart its two fingers started. */
  let pinch: { ids: readonly [number, number]; distance: number } | undefined;
  const fingerDown = (event: PointerEvent): void => {
    board.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    // A finger on the page while the size handle is held does nothing.
    if (resize) return;
    if (fingers.size === 1) {
      if (picked) tapper = event.pointerId;
      else pickAt(event);
      return;
    }
    tapper = undefined;
    const [a, b] = [...fingers.keys()];
    if (fingers.size !== 2 || a === undefined || b === undefined) return;
    const distance = fingerDistance(a, b);
    if (distance > 0 && startResize()) pinch = { ids: [a, b], distance };
  };
  const fingerMove = (event: PointerEvent): void => {
    if (!fingers.has(event.pointerId)) return;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch?.ids.includes(event.pointerId)) {
      resizeTo(fingerDistance(...pinch.ids) / pinch.distance);
    }
  };
  const fingerUp = (event: PointerEvent): void => {
    if (!fingers.delete(event.pointerId)) return;
    if (pinch?.ids.includes(event.pointerId)) {
      pinch = undefined;
      endResize();
    }
    if (event.pointerId === tapper) {
      tapper = undefined;
      if (event.type === "pointerup") pickAt(event);
    }
  };
  const fingerDistance = (a: number, b: number): number => {
    const p = fingers.get(a);
    const q = fingers.get(b);
    return p && q ? Math.hypot(p.x - q.x, p.y - q.y) : 0;
  };

  /** A resize in progress: the thing as it was, and what it changed so far. */
  let resize: { base: Entity; step: UndoStep } | undefined;
  const startResize = (): boolean => {
    if (!picked || resize) return false;
    resize = { base: picked, step: new Map() };
    // A finger already on the page isn't tapping any more.
    tapper = undefined;
    return true;
  };
  /** Shows the picked thing `scale` times its size when the resize started. */
  const resizeTo = (scale: number): void => {
    if (!resize) return;
    const { base } = resize;
    undoStroke(read, edits, resize.step, setPixel);
    resize.step = new Map();
    const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
    const cells =
      resizeCells(read, edits, base.cells, clamped, resize.step, setPixel) ?? base.cells;
    picked = { color: base.color, bounds: boundsOf(cells, read.width), cells };
    redraw();
    showMarks();
    placeHandle();
  };
  /** Ends a resize as one Undo step, and picks the thing as it is now. */
  const endResize = (): void => {
    if (!resize || !picked) return;
    const { base, step } = resize;
    resize = undefined;
    if (step.size > 0) addUndo(step);
    // Grown, it may have joined a neighbor of its color. It keeps its own
    // settings, even when its first cell, the anchor, is gone.
    const first = picked.cells[0];
    picked = first === undefined ? undefined : entityAt(applyEdits(read, edits), first);
    const props = propsOf(entityEdits, base.cells);
    const anchor = picked?.cells[0];
    if (picked && anchor !== undefined && hasProps(props)) {
      if (!hasProps(propsOf(entityEdits, picked.cells))) entityEdits.set(anchor, props);
    }
    showPicked();
  };

  // The size handle: dragging it away from the thing's bottom middle, the
  // point a resize keeps still, grows the thing; toward it, shrinks it.
  let handleDrag:
    | { id: number; start: { x: number; y: number }; unit: { x: number; y: number }; reach: number }
    | undefined;
  handle.addEventListener("pointerdown", (event) => {
    event.stopPropagation();
    event.preventDefault();
    if (handleDrag || event.button !== 0 || !startResize() || !picked) return;
    handle.setPointerCapture(event.pointerId);
    const box = inkCanvas.getBoundingClientRect();
    const { bounds } = picked;
    // From the bottom middle to the top right corner, in CSS pixels.
    const dx = ((bounds.width / 2) * box.width) / read.width;
    const dy = -(bounds.height * box.height) / read.height;
    const length = Math.hypot(dx, dy) || 1;
    handleDrag = {
      id: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      unit: { x: dx / length, y: dy / length },
      reach: Math.max(MIN_HANDLE_REACH, length),
    };
  });
  handle.addEventListener("pointermove", (event) => {
    if (event.pointerId !== handleDrag?.id) return;
    const { start, unit, reach } = handleDrag;
    const along = (event.clientX - start.x) * unit.x + (event.clientY - start.y) * unit.y;
    resizeTo((reach + along) / reach);
  });
  const endHandleDrag = (event: PointerEvent): void => {
    if (event.pointerId !== handleDrag?.id) return;
    handleDrag = undefined;
    endResize();
  };
  handle.addEventListener("pointerup", endHandleDrag);
  handle.addEventListener("pointercancel", endHandleDrag);
  // Arrow keys and + and - grow and shrink it, by at least a cell.
  handle.addEventListener("keydown", (event) => {
    const grow = ["ArrowUp", "ArrowRight", "+", "="].includes(event.key);
    if (!grow && !["ArrowDown", "ArrowLeft", "-"].includes(event.key)) return;
    event.preventDefault();
    if (!picked || !startResize()) return;
    const side = Math.max(picked.bounds.width, picked.bounds.height);
    resizeTo(
      grow ? Math.max(KEY_SCALE, (side + 1) / side) : Math.min(1 / KEY_SCALE, (side - 1) / side),
    );
    endResize();
    handle.focus();
  });
  /** Puts the size handle by the picked thing's top right corner, or hides it. */
  const placeHandle = (): void => {
    handle.hidden = picked === undefined;
    if (!picked) return;
    const { bounds } = picked;
    // Kept whole inside the page, so a finger can always reach it.
    handle.style.left = insidePage((bounds.x + bounds.width) / read.width, HANDLE_SHIFT);
    handle.style.top = insidePage(bounds.y / read.height, -HANDLE_SHIFT);
    handle.setAttribute("aria-valuenow", String(Math.max(bounds.width, bounds.height)));
  };
  /** Changes every cell of the picked thing to `value`, as one Undo step. */
  const repaintPicked = (value: number): void => {
    // Not while a resize is under way: it would undo this change.
    if (!picked || resize) return;
    const step: UndoStep = new Map();
    if (!paintCells(read, edits, picked.cells, value, step, setPixel)) return;
    addUndo(step);
    // Its color changed, so it may have joined a neighbor; erased, it's gone.
    const first = picked.cells[0];
    picked =
      value === EMPTY_CELL || first === undefined
        ? undefined
        : entityAt(applyEdits(read, edits), first);
    redraw();
    showPicked();
  };
  /** Shows what can be done to the picked thing, in place of the tools. */
  const showPicked = (): void => {
    pickedRow.hidden = picked === undefined;
    // The open shelf keeps the tools and buttons hidden, even after an Undo.
    toolsRow.hidden = picked !== undefined || tool === "stickers";
    buttons.hidden = picked !== undefined || tool === "stickers";
    placeHandle();
    pickedRow.replaceChildren();
    if (picked) {
      const current = picked;
      for (const color of KEY_COLORS) {
        if (color === current.color) continue;
        const swatch = toolButton(`Make it ${COLOR_NAMES[color].toLowerCase()}`, "", () => {
          repaintPicked(keyColorCode(color));
        });
        swatch.classList.add("swatch");
        swatch.style.background = cssColor(INK_COLORS[color]);
        pickedRow.append(swatch);
      }
      pickedRow.append(
        toolButton("Erase it", "Erase it", () => {
          repaintPicked(EMPTY_CELL);
        }),
      );
      // Black is always terrain, never a sticker.
      if (current.color !== "black") {
        const keep = toolButton("Keep it", "Keep it", () => {
          if (resize) return;
          keepSticker(
            dressSticker(
              cutSticker(applyEdits(read, edits), current),
              read.width,
              // A level with no photo leaves out back's "Fix colors": its page is blank paper.
              actions.backLabel === undefined ? page : undefined,
              entityEdits,
              session.rules,
              photoLook(session.evenPage, read, applyEdits(read, edits), session.stamped),
            ),
          );
          keep.textContent = "Kept!";
          keep.disabled = true;
        });
        pickedRow.append(keep);
      }
      // Red's own rules, over the level's, in the platformer.
      if (current.color === "red" && isPlatformer(session.mode)) {
        const rules = session.rules ?? JUMP_RULES;
        const props = propsOf(entityEdits, current.cells);
        const sendsBack = props.sendsBack ?? rules.red === "sendsBack";
        const moves = movesOf(props) ?? rules.redMoves;
        const choices = [
          ["Destroys", { sendsBack: false }, !sendsBack],
          ["Sends back", { sendsBack: true }, sendsBack],
          ["Stays", { moves: "stays" }, moves === "stays"],
          ["Chases", { moves: "chases" }, moves === "chases"],
          ["Patrols", { moves: "patrols" }, moves === "patrols"],
        ] as const;
        for (const [label, change, pressed] of choices) {
          const choice = toolButton(label, label, () => {
            if (resize) return;
            setPropsOf(entityEdits, current.cells, {
              ...propsOf(entityEdits, current.cells),
              ...change,
            });
            actions.onChange?.();
            showPicked();
          });
          choice.setAttribute("aria-pressed", String(pressed));
          pickedRow.append(choice);
        }
      }
      if (
        current.color === "purple" &&
        session.mode !== "pinball" &&
        session.mode !== "golf" &&
        session.mode !== "herd"
      ) {
        const staysPut =
          propsOf(entityEdits, current.cells).staysPut ??
          (session.rules ?? JUMP_RULES).purple === "staysPut";
        for (const [label, stays] of [
          ["Falls", false],
          ["Stays put", true],
        ] as const) {
          const choice = toolButton(label, label, () => {
            if (resize) return;
            setPropsOf(entityEdits, current.cells, {
              ...propsOf(entityEdits, current.cells),
              staysPut: stays,
            });
            actions.onChange?.();
            showPicked();
          });
          choice.setAttribute("aria-pressed", String(stays === staysPut));
          pickedRow.append(choice);
        }
      }
      pickedRow.append(
        undoButton,
        toolButton("Done", "Done", () => {
          if (resize) return;
          picked = undefined;
          showPicked();
        }),
      );
    } else if (tool !== "stickers") {
      toolsRow.append(undoButton);
    }
    showHint();
  };

  const toolButtons = new Map<Tool, HTMLButtonElement>();
  const sizeButtons = new Map<BrushSize, HTMLButtonElement>();
  const showChoices = (): void => {
    // The shelf is a place to visit, not a brush: coming back opens the tools.
    session.brush = { tool: tool === "stickers" ? beforeStickers : tool, size };
    board.classList.toggle("picking", tool === "pick");
    if (tool !== "pick" && picked) {
      picked = undefined;
      showPicked();
    }
    for (const [t, b] of toolButtons) b.setAttribute("aria-pressed", String(t === tool));
    for (const [s, b] of sizeButtons) b.setAttribute("aria-pressed", String(s === size));
    if (tool !== "stickers" && !toolsRow.contains(undoButton) && !picked)
      toolsRow.append(undoButton);
    showStickers();
  };
  shelfChanged = () => {
    if (!root.isConnected || !stickerRow.isConnected) return;
    showStickers();
    showHint();
  };
  for (const color of KEY_COLORS) {
    const swatch = toolButton(COLOR_NAMES[color], "", () => {
      tool = color;
      showChoices();
    });
    swatch.classList.add("swatch");
    swatch.style.background = cssColor(INK_COLORS[color]);
    toolButtons.set(color, swatch);
  }
  toolButtons.set(
    "eraser",
    toolButton("Eraser", "Eraser", () => {
      tool = "eraser";
      showChoices();
    }),
  );
  toolButtons.set(
    "stickers",
    toolButton("My objects", "★", () => {
      if (tool !== "stickers") beforeStickers = tool;
      tool = "stickers";
      showChoices();
      showHint();
    }),
  );
  toolButtons.set(
    "pick",
    toolButton("Pick a thing", "Pick", () => {
      tool = "pick";
      showChoices();
      showHint();
    }),
  );
  for (const s of ["thin", "thick"] as const) {
    const sizeButton = toolButton(s === "thin" ? "Thin brush" : "Thick brush", "", () => {
      size = s;
      showChoices();
    });
    sizeButton.classList.add("size", s);
    sizeButton.append(el("span", { className: "dot" }));
    sizeButtons.set(s, sizeButton);
  }
  const undoButton = toolButton("Undo", "Undo", () => {
    // Not in the middle of a stroke or resize: it isn't on the Undo list yet.
    if (painter || resize || stamper !== undefined) return;
    const step = undo.pop();
    if (!step) return;
    undoStroke(read, edits, step, setPixel);
    actions.onChange?.();
    undoButton.disabled = undo.length === 0;
    picked = undefined;
    showPicked();
    showHint();
    redraw();
  });

  /** Puts a stroke or other change on the Undo list. */
  const addUndo = (step: UndoStep): void => {
    actions.onChange?.();
    undo.push(step);
    if (undo.length > MAX_UNDO) undo.shift();
    undoButton.disabled = false;
  };

  const play = (): void => {
    const map = applyEdits(read, edits);
    if (findEntities(map, "green").length === 0) {
      hint.textContent =
        session.mode === "slingshot"
          ? "Paint something green to throw first!"
          : session.mode === "pinball" || session.mode === "golf"
            ? "Paint a green ball first!"
            : session.mode === "herd"
              ? "Paint a green door first!"
              : "Paint a green hero first!";
      tool = "green";
      showChoices();
      return;
    }
    actions.onPlay(map, entityEdits);
  };

  // Going back to fix the colors reads the page again, so ask first when
  // there is painting to lose.
  const buttons = el("div", { className: "buttons" });
  const showButtons = (): void => {
    // Which game the drawing plays as: one button that opens a picker with
    // every game as a picture. Jump, Maze and Roll are presets of the rule toggles.
    const name = gameName(session.mode, session.rules);
    const game = button(`🎮 ${name}`, () => {
      // Inside the screen, so the picker takes its fonts and big buttons.
      openGamePicker(root.querySelector<HTMLElement>(".snap") ?? root, name, (next) => {
        rememberGame(next);
        session.mode = next.mode;
        if (next.rules) session.rules = next.rules;
        actions.onChange?.();
        showButtons();
        showHint();
        // The old game button is gone, so put focus on the new one.
        buttons.querySelector<HTMLElement>('[aria-label^="Game: "]')?.focus();
      });
    });
    game.setAttribute("aria-label", `Game: ${name}`);
    buttons.replaceChildren(
      actions.backLabel === undefined
        ? button("Fix colors", askFirst)
        : button(actions.backLabel, actions.onBack),
      game,
      fixButton,
      playButton(play),
    );
    showRules();
    if (devSave)
      buttons.append(
        button("Save", () => {
          saveLevel(read, edits);
        }),
      );
  };
  // In Detailed mode, a grown-up can set each rule on its own; the game
  // button then says "My rules" unless they match a preset.
  const rulesRow = el("div", { className: "buttons rules" });
  const showRules = (): void => {
    rulesRow.hidden = !isDetailed() || !isPlatformer(session.mode);
    if (rulesRow.hidden) return;
    const toggle = (name: keyof Rules): HTMLButtonElement => {
      const rules = session.rules ?? JUMP_RULES;
      return button(RULE_LABELS[name][rules[name]] ?? name, () => {
        session.rules = stepRule(rules, name);
        actions.onChange?.();
        showButtons();
        if (picked) showPicked();
      });
    };
    rulesRow.replaceChildren(
      toggle("controls"),
      toggle("bottomEdge"),
      toggle("red"),
      toggle("redMoves"),
      toggle("purple"),
    );
  };
  const askFirst = (): void => {
    if (edits.size === 0) {
      actions.onBack();
      return;
    }
    hint.textContent = "Fix the colors? Your painting will be lost.";
    buttons.replaceChildren(
      button("Keep painting", () => {
        showButtons();
        showHint();
      }),
      button("Start over", actions.onBack),
    );
  };
  showButtons();

  toolsRow.append(...toolButtons.values(), ...sizeButtons.values(), undoButton);
  root.replaceChildren(
    el("div", { className: "snap edit" }, [
      hint,
      el("div", { className: "edit-stage" }, [board]),
      toolsRow,
      pickedRow,
      stickerRow,
      buttons,
      rulesRow,
    ]),
  );
  showChoices();
  showPicked();
  undoButton.disabled = undo.length === 0;
  draw();
}

/**
 * Draws a glow on `canvas`, one pixel per cell, around each cell of each
 * group in its color, so the kid sees what to fix or what is picked. Hides
 * it when there is nothing to mark.
 */
function drawMarks(
  canvas: HTMLCanvasElement,
  groups: readonly { readonly cells: readonly number[]; readonly rgb: readonly number[] }[],
): void {
  canvas.hidden = groups.every(({ cells }) => cells.length === 0);
  const context = canvas.getContext("2d");
  // A hidden mark keeps its old pixels; they are redrawn when it shows again.
  if (!context || canvas.hidden) return;
  const { width, height } = canvas;
  const pixels = context.createImageData(width, height);
  for (const { cells, rgb } of groups)
    for (const index of cells) {
      const x = index % width;
      const y = (index - x) / width;
      for (
        let my = Math.max(0, y - MARK_SPREAD);
        my <= Math.min(height - 1, y + MARK_SPREAD);
        my++
      ) {
        for (
          let mx = Math.max(0, x - MARK_SPREAD);
          mx <= Math.min(width - 1, x + MARK_SPREAD);
          mx++
        ) {
          const offset = (my * width + mx) * 4;
          pixels.data[offset] = rgb[0] ?? 0;
          pixels.data[offset + 1] = rgb[1] ?? 0;
          pixels.data[offset + 2] = rgb[2] ?? 0;
          pixels.data[offset + 3] = 255;
        }
      }
    }
  context.putImageData(pixels, 0, 0);
}

/** Writes a level map's ink into `pixels`, one pixel per cell. */
export function fillInk(pixels: ImageData, map: LevelMap): void {
  for (let i = 0; i < map.cells.length; i++) writeInk(pixels.data, i, map.cells[i] ?? EMPTY_CELL);
}

/** Colors one cell's pixel by its cell value; empty cells stay clear. */
function writeInk(data: Uint8ClampedArray, index: number, value: number): void {
  const color = value === EMPTY_CELL ? undefined : KEY_COLORS[value - 1];
  const rgb = color ? INK_COLORS[color] : 0;
  data[index * 4] = (rgb >> 16) & 0xff;
  data[index * 4 + 1] = (rgb >> 8) & 0xff;
  data[index * 4 + 2] = rgb & 0xff;
  data[index * 4 + 3] = color ? INK_ALPHA : 0;
}

/**
 * A CSS position at `share` of the page across or down, for the size
 * handle, which is shifted `shift` pixels from it: kept so the whole handle
 * stays inside the page.
 */
function insidePage(share: number, shift: number): string {
  const low = HANDLE_HALF - shift;
  const high = HANDLE_HALF + shift;
  return `clamp(${String(low)}px, ${String(share * 100)}%, 100% - ${String(high)}px)`;
}

export function cssColor(rgb: number): string {
  return `#${rgb.toString(16).padStart(6, "0")}`;
}

/** A square tool button; `label` names it for screen readers. */
export function toolButton(label: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = el("button", { type: "button", className: "tool" }, text);
  b.setAttribute("aria-label", label);
  b.addEventListener("click", onClick);
  return b;
}

/**
 * In development with `?dev-save` in the address, a Save button downloads
 * the level as a level file, for golden tests (fixtures/goldens/).
 */
const devSave = import.meta.env.DEV && new URLSearchParams(location.search).has("dev-save");

function saveLevel(map: LevelMap, edits: Edits): void {
  const text = `${JSON.stringify(toLevelFile({ map, edits }), null, 2)}\n`;
  const link = el("a", {
    href: URL.createObjectURL(new Blob([text], { type: "application/json" })),
    // Rename it to <fixture>.level.json in fixtures/goldens/.
    download: "level.level.json",
  });
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(link.href);
  }, 1000);
}

function playButton(onClick: () => void): HTMLButtonElement {
  const b = button("Play!", onClick);
  b.classList.add("go");
  return b;
}

/** Shows `stickers` on the shelf from now on (the ones not hidden). */
export function setShelf(stickers: readonly ShelfSticker[]): void {
  shelf = [...stickers];
  shelfChanged?.();
}

/** A change to the shelf, applied to the shelf as kept on the device. */
type ShelfChange = (stickers: readonly ShelfSticker[]) => ShelfSticker[];

/** Keeps each change the kid makes to the shelf: a star, a hide, a kept thing. */
export function saveShelfWith(save: (change: ShelfChange) => void): void {
  saveShelf = save;
}
let saveShelf: ((change: ShelfChange) => void) | undefined;

/** Makes `change` here at once, and on the device in turn (see `saveShelfWith`). */
function applyShelfChange(change: ShelfChange): void {
  shelf = change(shelf);
  saveShelf?.(change);
}

function visibleShelf(): ShelfSticker[] {
  return shelf.filter((sticker) => sticker.hidden !== true);
}

/** Stars, hides or retypes `target`, keeps the shelf, and returns `target` as it is now. */
function editShelf(
  target: ShelfSticker,
  change: Parameters<typeof changeSticker>[2],
): ShelfSticker | undefined {
  const at = shelf.indexOf(target);
  applyShelfChange((stickers) => changeSticker(stickers, target, change));
  return shelf[at];
}

/**
 * Adds a thing the kid kept by hand to the shelf, starred, since the kid
 * chose it: it shows first and the cap never hides it.
 */
function keepSticker(sticker: Sticker): void {
  const kept: ShelfSticker = {
    ...sticker,
    level: `kept-${String(Date.now())}`,
    savedAt: Date.now(),
    starred: true,
  };
  applyShelfChange((stickers) => addToShelf(stickers, kept));
}

/** Redraws the open editor's shelf when it changes, say once a save added a page's stickers. */
let shelfChanged: (() => void) | undefined;

/** The shelf as shown: starred first, then newest first. */
function shelfOrder(stickers: readonly ShelfSticker[]): ShelfSticker[] {
  // oxlint-disable-next-line unicorn/no-array-sort -- sorts a fresh copy; the app lib lacks toSorted
  return [...stickers].sort(
    (a, b) => Number(b.starred) - Number(a.starred) || b.savedAt - a.savedAt,
  );
}

/** A sticker's shelf picture: cropped from its photo, or else drawn one pixel per cell. */
function stickerPicture(sticker: Sticker): HTMLElement {
  if (sticker.picture) {
    const image = el("img", { className: "thumb-picture" });
    image.src = sticker.picture;
    image.alt = "";
    return image;
  }
  const { width, height } = sticker.box;
  const canvas = el("canvas", { className: "thumb-picture" });
  canvas.width = width;
  canvas.height = height;
  const pixels = new ImageData(width, height);
  sticker.cells.forEach((value, index) => {
    writeInk(pixels.data, index, value);
  });
  canvas.getContext("2d")?.putImageData(pixels, 0, 0);
  return canvas;
}
