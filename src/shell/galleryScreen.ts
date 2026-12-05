import { applyEdits } from "../level/edits";
import { gameName, GAME_CHOICES } from "../platformer/rules";
import type { SavedLevel } from "../saving/saved-level";
import { isDetailed, setDetailed } from "./detailed";
import { button, el } from "./dom";
import { fillInk } from "./editScreen";
import { guidePicture } from "./guidePicture";
import { GUIDES } from "./guides";
import { savedWhen } from "./savedWhen";

/** How long a grown-up holds the Grown-ups button to turn Detailed mode on. */
const HOLD_MS = 1500;

/** How long a tapped Delete waits for the second tap that confirms it. */
const DISARM_MS = 4000;

/** What the gallery can do with levels; the grown-up ones show in Detailed mode. */
export interface GalleryActions {
  readonly onOpen: (level: SavedLevel) => void;
  readonly onBack: () => void;
  readonly onDelete: (level: SavedLevel) => void;
  readonly onCorners: (level: SavedLevel) => void;
  readonly onExport: (levels: readonly SavedLevel[]) => void;
  readonly onImport: (file: File) => void;
}

/**
 * The gallery: every saved level as a big picture, last saved first. Tapping
 * one opens it. Detailed mode, for grown-ups, adds delete, export, import
 * and moving a level's corners. Returns a way to tell the kid how things went.
 */
export function showGalleryScreen(
  root: HTMLElement,
  levels: readonly SavedLevel[],
  actions: GalleryActions,
): { readonly say: (text: string) => void } {
  const hint = el("p", { className: "hint" });
  const grid = el("div", { className: "gallery" });
  const bottom = el("div", { className: "buttons" });
  const render = (): void => {
    hint.textContent = isDetailed()
      ? "Detailed mode: delete, move corners, export and import."
      : levels.length > 0
        ? "Pick a level to play!"
        : "No levels yet. Snap a photo!";
    grid.replaceChildren(
      ...levels.map((level, n) => {
        const card = el("button", { type: "button", className: "level-card" });
        const game = gameName(level.mode, level.rules);
        const when = savedWhen(level.savedAt, Date.now(), "en");
        card.setAttribute("aria-label", `Level ${String(n + 1)}: ${game}, ${when}`);
        card.append(levelPicture(level), levelLabel(game, when));
        card.addEventListener("click", () => {
          actions.onOpen(level);
        });
        if (!isDetailed()) return card;
        const sure = button("Delete", () => {
          // A second tap, on a button that now says so, deletes.
          if (sure.dataset["armed"] === "yes") {
            actions.onDelete(level);
            return;
          }
          sure.dataset["armed"] = "yes";
          sure.textContent = "Sure? Delete";
          // Unasked, it goes back to plain Delete after a few seconds.
          setTimeout(() => {
            delete sure.dataset["armed"];
            sure.textContent = "Delete";
          }, DISARM_MS);
        });
        sure.setAttribute("aria-label", `Delete level ${String(n + 1)}`);
        const tools = [sure];
        // A level started from a World has no photo, so no corners to move.
        if (level.photo) {
          const corners = button("Corners", () => {
            actions.onCorners(level);
          });
          corners.setAttribute("aria-label", `Move the corners of level ${String(n + 1)}`);
          tools.push(corners);
        }
        const one = button("Export", () => {
          actions.onExport([level]);
        });
        one.setAttribute("aria-label", `Export level ${String(n + 1)}`);
        return el("div", { className: "level-slot" }, [
          card,
          el("div", { className: "level-tools" }, [...tools, one]),
        ]);
      }),
    );
    const back = button("Back", actions.onBack);
    if (!isDetailed()) {
      bottom.replaceChildren(back, grownUps());
      return;
    }
    const picker = el("input", { type: "file", accept: ".json,application/json" });
    picker.hidden = true;
    picker.addEventListener("change", () => {
      const file = picker.files?.[0];
      picker.value = "";
      if (file) actions.onImport(file);
    });
    bottom.replaceChildren(
      back,
      button("Export all", () => {
        actions.onExport(levels);
      }),
      button("Import", () => {
        picker.click();
      }),
      button("Done", () => {
        setDetailed(false);
        render();
      }),
      picker,
    );
  };
  /** Turns Detailed mode on when held, so a kid's tap does nothing. */
  const grownUps = (): HTMLButtonElement => {
    const hold = button("Grown-ups", () => {
      hint.textContent = "Grown-ups: press and hold.";
    });
    hold.classList.add("small-button", "hold-button");
    // A long press must not open the browser's own menu instead.
    hold.addEventListener("contextmenu", (event) => {
      event.preventDefault();
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    hold.addEventListener("pointerdown", () => {
      timer = setTimeout(() => {
        setDetailed(true);
        render();
      }, HOLD_MS);
    });
    for (const end of ["pointerup", "pointerleave", "pointercancel"] as const) {
      hold.addEventListener(end, () => {
        clearTimeout(timer);
      });
    }
    return hold;
  };
  render();
  root.replaceChildren(el("div", { className: "snap gallery-screen" }, [hint, grid, bottom]));
  return {
    say: (text) => {
      hint.textContent = text;
    },
  };
}

/** A level's evened page with its fixed ink on top, one pixel per cell. */
function levelPicture(level: SavedLevel): HTMLCanvasElement {
  const map = applyEdits(level.map, new Map(level.edits));
  const canvas = el("canvas", { className: "level-picture" });
  canvas.width = map.width;
  canvas.height = map.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const ink = new ImageData(map.width, map.height);
  fillInk(ink, map);
  const drawInk = (): void => {
    const layer = document.createElement("canvas");
    layer.width = map.width;
    layer.height = map.height;
    layer.getContext("2d")?.putImageData(ink, 0, 0);
    ctx.drawImage(layer, 0, 0);
  };
  const drawPage = async (): Promise<void> => {
    try {
      const page = await createImageBitmap(level.evenPage);
      ctx.globalAlpha = 0.5;
      ctx.drawImage(page, 0, 0, map.width, map.height);
      ctx.globalAlpha = 1;
      page.close();
    } catch {
      // Without its page the ink alone still shows which level it is.
    }
    drawInk();
  };
  void drawPage();
  return canvas;
}

/**
 * The strip under a level's picture: its game's little picture and name,
 * and when it was last saved. Screen readers get these from the card's label.
 */
function levelLabel(game: string, when: string): HTMLElement {
  // "My rules" is a platformer with its own toggles: show it with Jump's picture.
  const known = GAME_CHOICES.some((choice) => choice.name === game) ? game : "Jump";
  const guide = GUIDES.find((g) => g.name === known);
  const icon = guide ? [guidePicture(guide)] : [];
  for (const picture of icon) picture.classList.add("level-game-icon");
  const label = el("span", { className: "level-label" }, [
    ...icon,
    el("span", { className: "level-game" }, game),
    el("span", { className: "level-when" }, when),
  ]);
  label.setAttribute("aria-hidden", "true");
  return label;
}
