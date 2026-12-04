import { applyEdits } from "../level/edits";
import type { SavedLevel } from "../saving/saved-level";
import { button, el } from "./dom";
import { fillInk } from "./editScreen";

/**
 * The gallery: every saved level as a big picture, last saved first. Tapping
 * one opens it. Returns a way to tell the kid how opening went.
 */
export function showGalleryScreen(
  root: HTMLElement,
  levels: readonly SavedLevel[],
  actions: { readonly onOpen: (level: SavedLevel) => void; readonly onBack: () => void },
): { readonly say: (text: string) => void } {
  const hint = el("p", { className: "hint" }, "Pick a level to play!");
  const grid = el("div", { className: "gallery" });
  levels.forEach((level, n) => {
    const card = el("button", { type: "button", className: "level-card" });
    card.setAttribute("aria-label", `Level ${String(n + 1)}`);
    card.append(levelPicture(level));
    card.addEventListener("click", () => {
      actions.onOpen(level);
    });
    grid.append(card);
  });
  root.replaceChildren(
    el("div", { className: "snap gallery-screen" }, [
      hint,
      grid,
      el("div", { className: "buttons" }, [button("Back", actions.onBack)]),
    ]),
  );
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
