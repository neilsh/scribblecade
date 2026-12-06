import { KEY_COLORS, type KeyColor, type LevelMap } from "../level/level-map";
import { INK_COLORS } from "../scene/palette";
import type { Point, RgbaImage } from "../vision/image";
import { findColorKey } from "../vision/find-color-key";
import type { ColorKey } from "../vision/read-colors";
import { teachColor } from "../vision/read-level";
import { button, el } from "./dom";
import { COLOR_NAMES, cssColor, fillInk, toolButton } from "./editScreen";

/**
 * A teach tap: the kid said the ink at (`x`, `y`) on the flattened page is
 * `color`.
 */
interface TeachTap {
  readonly x: number;
  readonly y: number;
  readonly color: KeyColor;
}

/** A page being checked: its light, the color key taught so far, and what it reads as. */
export interface CheckSession {
  readonly page: RgbaImage;
  readonly light: RgbaImage;
  /** Kept with the level, oldest first. */
  readonly teachTaps: TeachTap[];
  /**
   * The color key before each teach tap made since the page was opened,
   * for Undo. Not kept with the level: a tap from before is undone by
   * teaching the earlier taps again (see `replayTaps`).
   */
  readonly earlierKeys: ColorKey[];
  colorKey: ColorKey;
  map: LevelMap;
}

/**
 * The check step: the colors read from the page, drawn over it. The kid
 * taps a spot that reads wrong and picks its real color; the marker drawn
 * there takes that color (see `teachColor`) and the page is read again.
 */
export function showCheckScreen(
  root: HTMLElement,
  session: CheckSession,
  actions: {
    /** Reads the page's colors again with a new color key. */
    readonly recolor: (colorKey: ColorKey) => Promise<LevelMap>;
    readonly onDone: () => void;
    readonly onBack: () => void;
  },
): void {
  const hint = el("p", { className: "hint" }, START_HINT);
  const pageCanvas = el("canvas", { className: "edit-page" });
  pageCanvas.width = session.page.width;
  pageCanvas.height = session.page.height;
  pageCanvas
    .getContext("2d")
    ?.putImageData(new ImageData(session.page.data, session.page.width, session.page.height), 0, 0);
  const inkCanvas = el("canvas", { className: "edit-ink" });
  const ring = el("div", { className: "tap-ring" });
  ring.hidden = true;
  const board = el("div", { className: "edit-board check-board" }, [pageCanvas, inkCanvas, ring]);
  // Laid out like the edit step's page: as big as fits, keeping its shape.
  board.style.setProperty("--ratio", String(session.page.width / session.page.height));
  const chooser = el("div", { className: "tools picked" });
  const buttonsRow = el("div", { className: "buttons" });
  chooser.hidden = true;
  const undo = button("Undo", () => {
    void untrain();
  });
  let busy = false;
  let tapped: Point | undefined;

  const drawInk = (): void => {
    const { map } = session;
    inkCanvas.width = map.width;
    inkCanvas.height = map.height;
    const pixels = new ImageData(map.width, map.height);
    fillInk(pixels, map);
    inkCanvas.getContext("2d")?.putImageData(pixels, 0, 0);
    undo.disabled = busy || session.teachTaps.length === 0;
  };

  const forget = (): void => {
    tapped = undefined;
    ring.hidden = true;
    chooser.hidden = true;
    buttonsRow.hidden = false;
  };

  /**
   * Reads the page again with `colorKey`, saying `after` when done. False
   * when it failed, leaving the last read in place.
   */
  const reread = async (colorKey: ColorKey, after: string): Promise<boolean> => {
    busy = true;
    hint.textContent = "Looking again…";
    drawInk();
    let ok = false;
    try {
      session.map = await actions.recolor(colorKey);
      session.colorKey = colorKey;
      hint.textContent = after;
      ok = true;
    } catch (error) {
      console.error(error);
      hint.textContent = "Oops, that didn't work. Try again.";
    }
    busy = false;
    if (root.contains(board)) drawInk();
    return ok;
  };

  const teach = async (color: KeyColor): Promise<void> => {
    const at = tapped;
    forget();
    if (!at || busy) return;
    const colorKey = teachColor(session.colorKey, session.light, at, color);
    if (!colorKey) {
      hint.textContent = "That looks like paper. Tap right on the ink.";
      return;
    }
    if (colorKey === session.colorKey) {
      hint.textContent = "I know that one already. Try the paint brush on the next step.";
      return;
    }
    // Kept for Undo only once the page was read with it.
    const tap = { x: at.x, y: at.y, color };
    const earlier = session.colorKey;
    if (await reread(colorKey, "Better? Tap another wrong spot, or tap Looks good.")) {
      session.teachTaps.push(tap);
      session.earlierKeys.push(earlier);
      drawInk();
    }
  };

  const untrain = async (): Promise<void> => {
    if (busy || session.teachTaps.length === 0) return;
    forget();
    const kept = session.teachTaps.slice(0, -1);
    const earlier = session.earlierKeys.at(-1) ?? replayTaps(session.light, kept);
    if (await reread(earlier, START_HINT)) {
      session.teachTaps.pop();
      session.earlierKeys.pop();
      drawInk();
    }
  };

  for (const color of KEY_COLORS) {
    const swatch = toolButton(`It's ${COLOR_NAMES[color].toLowerCase()}`, "", () => {
      void teach(color);
    });
    swatch.classList.add("swatch");
    swatch.style.background = cssColor(INK_COLORS[color]);
    chooser.append(swatch);
  }
  chooser.append(toolButton("Cancel", "Cancel", forget));

  board.addEventListener("click", (event) => {
    if (busy) return;
    // A wrong spot is easiest to fix where its color shows.
    if (peeking) peek.click();
    const box = board.getBoundingClientRect();
    const x = (event.clientX - box.left - board.clientLeft) / board.clientWidth;
    const y = (event.clientY - box.top - board.clientTop) / board.clientHeight;
    if (x < 0 || y < 0 || x > 1 || y > 1) return;
    tapped = { x: x * session.light.width, y: y * session.light.height };
    ring.style.left = `${String(x * 100)}%`;
    ring.style.top = `${String(y * 100)}%`;
    ring.hidden = false;
    chooser.hidden = false;
    // The color choice stands in for the buttons, so the page keeps its room.
    buttonsRow.hidden = true;
    hint.textContent = "What color is it really?";
  });

  // Flips between the colors read and the photo alone, so the kid can see
  // which spots read wrong without guessing through the faded page.
  let peeking = false;
  const peek = button("👀 Photo", () => {
    peeking = !peeking;
    board.classList.toggle("peeking", peeking);
    peek.setAttribute("aria-pressed", String(peeking));
  });
  peek.setAttribute("aria-pressed", "false");

  const done = button("Looks good!", () => {
    if (!busy) actions.onDone();
  });
  done.classList.add("go");
  buttonsRow.append(button("Fix corners", actions.onBack), peek, undo, done);
  root.replaceChildren(
    el("div", { className: "snap edit check" }, [
      hint,
      el("div", { className: "edit-stage" }, [board]),
      chooser,
      buttonsRow,
    ]),
  );
  drawInk();
}

/** What the check step says before any teaching. */
const START_HINT = "Are the colors right? Tap a wrong spot to fix it.";

/**
 * The color key the page's own (see `findColorKey`) becomes after `taps`,
 * in order. A tap on bare paper teaches nothing.
 */
function replayTaps(light: RgbaImage, taps: readonly TeachTap[]): ColorKey {
  let colorKey = findColorKey(light);
  for (const tap of taps) colorKey = teachColor(colorKey, light, tap, tap.color) ?? colorKey;
  return colorKey;
}
