import { type Edits, applyEdits, paintStroke } from "../level/edits";
import { findEntities } from "../level/entities";
import {
  EMPTY_CELL,
  KEY_COLORS,
  type KeyColor,
  keyColorCode,
  type LevelMap,
} from "../level/level-map";
import { INK_COLORS } from "../scene/palette";
import type { RgbaImage } from "../vision/image";
import { button, el } from "./dom";
// oxlint-disable-next-line import/no-unassigned-import -- the screen's styles load as a side effect
import "./editScreen.css";

/** Brush radius in CSS pixels, so it feels the same on any screen. */
const BRUSH_RADIUS = { thin: 6, thick: 18 } as const;
/** A brush always covers at least about one cell. */
const MIN_BRUSH_CELLS = 0.75;
/** Strokes the Undo button can take back. */
const MAX_UNDO = 30;
/** How opaque read ink is drawn over the faded page, 0 to 255. */
const INK_ALPHA = 230;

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
  /** Edits before each stroke, newest last, for Undo. */
  readonly undo: Edits[];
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
  const noHero = findEntities(applyEdits(read, edits), "green").length === 0;
  let tool: Tool = noHero ? "green" : (session.brush?.tool ?? "eraser");
  let size: BrushSize = session.brush?.size ?? "thick";

  const hint = el(
    "p",
    { className: "hint" },
    noHero ? "I can't find a green hero. Paint one in green!" : "Fix any wrong colors, then play!",
  );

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
  const board = el("div", { className: "edit-board" }, [pageCanvas, inkCanvas]);

  let drawRequest = 0;
  const draw = (): void => {
    drawRequest = 0;
    if (!inkCanvas.isConnected || !ink) return;
    fillInk(pixels, applyEdits(read, edits));
    ink.putImageData(pixels, 0, 0);
    undoButton.disabled = undo.length === 0;
  };
  const redraw = (): void => {
    drawRequest ||= requestAnimationFrame(draw);
  };

  // One finger paints at a time, so a resting palm or a second finger
  // doesn't smear the page.
  let painter: { id: number; last: { x: number; y: number }; changed: boolean } | undefined;
  const toCells = (event: PointerEvent) => {
    const box = inkCanvas.getBoundingClientRect();
    return {
      point: {
        x: ((event.clientX - box.left) * read.width) / box.width,
        y: ((event.clientY - box.top) * read.height) / box.height,
      },
      radius: Math.max(MIN_BRUSH_CELLS, (BRUSH_RADIUS[size] * read.width) / box.width),
    };
  };
  const paintTo = (event: PointerEvent): void => {
    if (!painter) return;
    const { point, radius } = toCells(event);
    const value = tool === "eraser" ? EMPTY_CELL : keyColorCode(tool);
    if (paintStroke(read, edits, painter.last, point, radius, value)) {
      painter.changed = true;
      redraw();
    }
    painter.last = point;
  };
  board.addEventListener("pointerdown", (event) => {
    if (painter || event.button !== 0) return;
    event.preventDefault();
    board.setPointerCapture(event.pointerId);
    undo.push(new Map(edits));
    if (undo.length > MAX_UNDO) undo.shift();
    painter = { id: event.pointerId, last: toCells(event).point, changed: false };
    paintTo(event);
  });
  board.addEventListener("pointermove", (event) => {
    if (event.pointerId === painter?.id) paintTo(event);
  });
  const endStroke = (event: PointerEvent): void => {
    if (event.pointerId !== painter?.id) return;
    // A tap that changed nothing leaves nothing to undo.
    if (!painter.changed) undo.pop();
    painter = undefined;
    undoButton.disabled = undo.length === 0;
    redraw();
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
    const previous = undo.pop();
    if (!previous) return;
    edits.clear();
    for (const [index, value] of previous) edits.set(index, value);
    undoButton.disabled = undo.length === 0;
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

  root.replaceChildren(
    el("div", { className: "snap edit" }, [
      hint,
      board,
      el("div", { className: "tools" }, [
        ...toolButtons.values(),
        ...sizeButtons.values(),
        undoButton,
      ]),
      el("div", { className: "buttons" }, [
        button("Fix corners", actions.onBack),
        playButton(play),
      ]),
    ]),
  );
  showChoices();
  draw();
}

/** Writes a level map's ink into `pixels`, one pixel per cell; empty cells stay clear. */
function fillInk(pixels: ImageData, map: LevelMap): void {
  const { data } = pixels;
  for (let i = 0; i < map.cells.length; i++) {
    const code = map.cells[i] ?? EMPTY_CELL;
    const color = code === EMPTY_CELL ? undefined : KEY_COLORS[code - 1];
    const rgb = color ? INK_COLORS[color] : 0;
    data[i * 4] = (rgb >> 16) & 0xff;
    data[i * 4 + 1] = (rgb >> 8) & 0xff;
    data[i * 4 + 2] = rgb & 0xff;
    data[i * 4 + 3] = color ? INK_ALPHA : 0;
  }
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
