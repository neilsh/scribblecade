import { type Edits, applyEdits, paintStroke, type UndoStep, undoStroke } from "../level/edits";
import { findEntities } from "../level/entities";
import {
  EMPTY_CELL,
  KEY_COLORS,
  type KeyColor,
  keyColorCode,
  type LevelMap,
} from "../level/level-map";
import { checkLevel, type LevelProblem } from "../platformer/check";
import { INK_COLORS } from "../scene/palette";
import type { RgbaImage } from "../vision/image";
import { button, el } from "./dom";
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

/** What the hint says for the most important problem with the level. */
const HINTS: Readonly<Record<LevelProblem["kind"] | "ok", string>> = {
  "no-hero": "I can't find a green hero. Paint one in green!",
  "no-goal": "No blue goal yet. Draw one so you can win!",
  "red-at-start": "Red is touching your hero. Erase it or move your hero!",
  ok: "Fix any wrong colors, then play!",
};

const COLOR_NAMES: Readonly<Record<KeyColor, string>> = {
  black: "Black",
  green: "Green",
  blue: "Blue",
  red: "Red",
  purple: "Purple",
};

/** A page being fixed: what was read, and the kid's edits to it. */
export interface EditSession {
  readonly page: RgbaImage;
  readonly read: LevelMap;
  readonly edits: Edits;
  /** What each stroke changed, newest last, for Undo. */
  readonly undo: UndoStep[];
  /** The tool and brush size last picked, kept when coming back from play. */
  brush?: { tool: Tool; size: BrushSize };
}

export function createEditSession(page: RgbaImage, read: LevelMap): EditSession {
  return { page, read, edits: new Map(), undo: [] };
}

type Tool = KeyColor | "eraser";
type BrushSize = keyof typeof BRUSH_RADIUS;

/**
 * The edit step: the read colors drawn over the faded page, where the kid
 * paints with a key color or erases to fix misreads, then plays. Edits stay
 * in `session`, so coming back from play keeps them.
 */
export function showEditScreen(
  root: HTMLElement,
  session: EditSession,
  actions: { readonly onPlay: (map: LevelMap) => void; readonly onBack: () => void },
): void {
  const { page, read, edits, undo } = session;
  const hasHero = (): boolean => findEntities(applyEdits(read, edits), "green").length > 0;
  let tool: Tool = hasHero() ? (session.brush?.tool ?? "eraser") : "green";
  let size: BrushSize = session.brush?.size ?? "thick";

  const hint = el("p", { className: "hint" });
  const markCanvas = el("canvas", { className: "edit-mark" });
  markCanvas.width = read.width;
  markCanvas.height = read.height;
  /** Says what's wrong with the level, if anything, and marks where. */
  const showHint = (): void => {
    const problems = checkLevel(applyEdits(read, edits));
    hint.textContent = HINTS[problems[0]?.kind ?? "ok"];
    const red = problems.find((problem) => problem.kind === "red-at-start");
    drawMarks(markCanvas, red?.kind === "red-at-start" ? red.cells : []);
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
  const board = el("div", { className: "edit-board" }, [pageCanvas, markCanvas, inkCanvas]);
  // The board keeps the page's shape while it grows to fill the room it has.
  board.style.setProperty("--ratio", String(page.width / page.height));

  // Painting changes single pixels of the ink layer; a frame puts them on screen.
  const setPixel = (index: number, value: number): void => {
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
    if (!painter) return;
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
    board.setPointerCapture(event.pointerId);
    painter = { id: event.pointerId, last: toCells(event).point, step: new Map() };
    paintTo(event);
  });
  board.addEventListener("pointermove", (event) => {
    if (event.pointerId === painter?.id) paintTo(event);
  });
  const endStroke = (event: PointerEvent): void => {
    if (event.pointerId !== painter?.id) return;
    // A stroke that changed nothing leaves nothing to undo.
    if (painter.step.size > 0) {
      undo.push(painter.step);
      if (undo.length > MAX_UNDO) undo.shift();
    }
    painter = undefined;
    undoButton.disabled = undo.length === 0;
    showHint();
  };
  board.addEventListener("pointerup", endStroke);
  board.addEventListener("pointercancel", endStroke);
  board.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });

  const toolButtons = new Map<Tool, HTMLButtonElement>();
  const sizeButtons = new Map<BrushSize, HTMLButtonElement>();
  const showChoices = (): void => {
    session.brush = { tool, size };
    for (const [t, b] of toolButtons) b.setAttribute("aria-pressed", String(t === tool));
    for (const [s, b] of sizeButtons) b.setAttribute("aria-pressed", String(s === size));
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
    // Not in the middle of a stroke: it isn't on the Undo list yet.
    if (painter) return;
    const step = undo.pop();
    if (!step) return;
    undoStroke(read, edits, step, setPixel);
    undoButton.disabled = undo.length === 0;
    showHint();
    redraw();
  });

  const play = (): void => {
    const map = applyEdits(read, edits);
    if (findEntities(map, "green").length === 0) {
      hint.textContent = "Paint a green hero first!";
      tool = "green";
      showChoices();
      return;
    }
    actions.onPlay(map);
  };

  // Fixing the corners reads the page again, so ask first when there is
  // painting to lose.
  const buttons = el("div", { className: "buttons" });
  const showButtons = (): void => {
    buttons.replaceChildren(button("Fix corners", askFirst), playButton(play));
  };
  const askFirst = (): void => {
    if (edits.size === 0) {
      actions.onBack();
      return;
    }
    hint.textContent = "Fix the corners? Your painting will be lost.";
    buttons.replaceChildren(
      button("Keep painting", () => {
        showButtons();
        showHint();
      }),
      button("Start over", actions.onBack),
    );
  };
  showButtons();

  root.replaceChildren(
    el("div", { className: "snap edit" }, [
      hint,
      el("div", { className: "edit-stage" }, [board]),
      el("div", { className: "tools" }, [
        ...toolButtons.values(),
        ...sizeButtons.values(),
        undoButton,
      ]),
      buttons,
    ]),
  );
  showChoices();
  showHint();
  undoButton.disabled = undo.length === 0;
  draw();
}

/**
 * Draws a glow on `canvas`, one pixel per cell, around each of `cells`, so
 * the kid sees what to fix. Hides it when there is nothing to mark.
 */
function drawMarks(canvas: HTMLCanvasElement, cells: readonly number[]): void {
  canvas.hidden = cells.length === 0;
  const context = canvas.getContext("2d");
  // A hidden mark keeps its old pixels; they are redrawn when it shows again.
  if (!context || canvas.hidden) return;
  const { width, height } = canvas;
  const pixels = context.createImageData(width, height);
  for (const index of cells) {
    const x = index % width;
    const y = (index - x) / width;
    for (let my = Math.max(0, y - MARK_SPREAD); my <= Math.min(height - 1, y + MARK_SPREAD); my++) {
      for (
        let mx = Math.max(0, x - MARK_SPREAD);
        mx <= Math.min(width - 1, x + MARK_SPREAD);
        mx++
      ) {
        const offset = (my * width + mx) * 4;
        pixels.data[offset] = MARK_RGB[0];
        pixels.data[offset + 1] = MARK_RGB[1];
        pixels.data[offset + 2] = MARK_RGB[2];
        pixels.data[offset + 3] = 255;
      }
    }
  }
  context.putImageData(pixels, 0, 0);
}

/** Writes a level map's ink into `pixels`, one pixel per cell. */
function fillInk(pixels: ImageData, map: LevelMap): void {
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

function cssColor(rgb: number): string {
  return `#${rgb.toString(16).padStart(6, "0")}`;
}

/** A square tool button; `label` names it for screen readers. */
function toolButton(label: string, text: string, onClick: () => void): HTMLButtonElement {
  const b = el("button", { type: "button", className: "tool" }, text);
  b.setAttribute("aria-label", label);
  b.addEventListener("click", onClick);
  return b;
}

function playButton(onClick: () => void): HTMLButtonElement {
  const b = button("Play!", onClick);
  b.classList.add("go");
  return b;
}
