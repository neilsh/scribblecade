import type { Background } from "../level/backgrounds";
import { isStarter } from "../level/starters";
import { button, el } from "./dom";
import { fillInk } from "./editScreen";

/** How long a tapped Hide waits for the second tap that confirms it. */
const DISARM_MS = 4000;

/** What the Worlds screen can do. */
export interface WorldsActions {
  /** Starts a new level on this world's black. */
  readonly onOpen: (world: Background) => void;
  readonly onBack: () => void;
  /** Stars, unstars or hides a world; kept at once. */
  readonly onChange: (
    world: Background,
    change: Partial<Pick<Background, "starred" | "hidden">>,
  ) => void;
}

/**
 * The Worlds screen: each kept background (a level's black) as a big
 * picture, in the order given. Tapping one starts a new level on it. Under
 * each, ☆/★ stars it, and Hide, tapped twice, hides it.
 */
export function showWorldsScreen(
  root: HTMLElement,
  worlds: readonly Background[],
  actions: WorldsActions,
): void {
  let shown = [...worlds];
  const hint = el("p", { className: "hint" });
  const grid = el("div", { className: "gallery" });
  const render = (): void => {
    hint.textContent = shown.length > 0 ? "Pick a world, then add your things!" : "No worlds left.";
    grid.replaceChildren(
      ...shown.map((world, n) => {
        // Starters go by their own names, so the kid's worlds keep their numbers.
        const name = isStarter(world)
          ? `Starter ${world.id.replace("starter-", "")}`
          : `World ${String(n + 1)}`;
        const card = el("button", { type: "button", className: "level-card" });
        card.setAttribute("aria-label", name);
        card.append(worldPicture(world));
        card.addEventListener("click", () => {
          actions.onOpen(world);
        });
        const star = button(world.starred ? "★" : "☆", () => {
          const starred = !world.starred;
          actions.onChange(world, { starred });
          shown = shown.map((w) => (w === world ? { ...w, starred } : w));
          render();
        });
        star.setAttribute("aria-label", `${world.starred ? "Unstar" : "Star"} ${name}`);
        const hide = button("Hide", () => {
          // A second tap, on a button that now says so, hides it.
          if (hide.dataset["armed"] === "yes") {
            actions.onChange(world, { hidden: true });
            shown = shown.filter((w) => w !== world);
            render();
            return;
          }
          hide.dataset["armed"] = "yes";
          hide.textContent = "Sure?";
          setTimeout(() => {
            delete hide.dataset["armed"];
            hide.textContent = "Hide";
          }, DISARM_MS);
        });
        hide.setAttribute("aria-label", `Hide ${name}`);
        // Starter worlds ship with the app: they can't be starred or hidden.
        return el("div", { className: "level-slot" }, [
          card,
          ...(isStarter(world) ? [] : [el("div", { className: "level-tools" }, [star, hide])]),
        ]);
      }),
    );
  };
  render();
  root.replaceChildren(
    el("div", { className: "snap gallery-screen" }, [
      hint,
      grid,
      el("div", { className: "buttons" }, [button("Back", actions.onBack)]),
    ]),
  );
}

/** A world's black on white paper, one pixel per cell: its thumbnail. */
function worldPicture({ map }: Background): HTMLCanvasElement {
  const canvas = el("canvas", { className: "level-picture" });
  canvas.width = map.width;
  canvas.height = map.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, map.width, map.height);
  const ink = new ImageData(map.width, map.height);
  fillInk(ink, map);
  const layer = document.createElement("canvas");
  layer.width = map.width;
  layer.height = map.height;
  layer.getContext("2d")?.putImageData(ink, 0, 0);
  ctx.drawImage(layer, 0, 0);
  return canvas;
}
