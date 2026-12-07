import { nextType, retypeSticker, type Sticker } from "../level/stickers";
import { INK_COLORS } from "../scene/palette";
import { button, el } from "./dom";
import { cssColor, stickerPicture, TYPE_NAMES } from "./editScreen";

// oxlint-disable-next-line import/no-unassigned-import -- the screen's styles load as a side effect
import "./makeThingsScreen.css";

/** What the Make things screen does when the kid is done. */
interface MakeThingsActions {
  /** Keeps `things`, each as the type the kid set. */
  readonly onKeep: (things: readonly Sticker[]) => void;
  /** Another photo. */
  readonly onNewPhoto: () => void;
  /** Home. */
  readonly onBack: () => void;
}

/**
 * The Make things screen (docs/spec.md, Make things): each thing cut out of
 * a photo as a card, its picture and a Type button that cycles Hero, Goal,
 * Danger and Box. **Keep them** puts them all on My things. With no things
 * found it says how to draw them so they are.
 */
export function showMakeThingsScreen(
  root: HTMLElement,
  found: readonly Sticker[],
  actions: MakeThingsActions,
): void {
  const things = [...found];
  if (things.length === 0) {
    root.replaceChildren(
      el("div", { className: "snap start make-things" }, [
        el("h1", {}, "No things yet"),
        el(
          "p",
          { className: "hint" },
          "Draw each thing big, in one color, with space around it. Then try again!",
        ),
        el("div", { className: "buttons" }, [
          button("New photo", actions.onNewPhoto),
          button("Back", actions.onBack),
        ]),
      ]),
    );
    return;
  }
  const card = (index: number): HTMLElement => {
    const thing = things[index];
    if (!thing) return el("div");
    const type = button(TYPE_NAMES[thing.color], () => {
      things[index] = retypeSticker(thing, nextType(thing.color));
      item.replaceWith(card(index));
    });
    type.classList.add("type");
    type.style.borderColor = cssColor(INK_COLORS[thing.color]);
    type.setAttribute("aria-label", `Thing ${String(index + 1)}, type ${TYPE_NAMES[thing.color]}`);
    const item = el("li", { className: "thing-card" }, [
      el("div", { className: "thing-picture" }, [stickerPicture(thing)]),
      type,
    ]);
    return item;
  };
  const keep = button(things.length === 1 ? "Keep it" : "Keep them", () => {
    keep.disabled = true;
    actions.onKeep(things);
  });
  keep.classList.add("go");
  root.replaceChildren(
    el("div", { className: "snap make-things" }, [
      el(
        "h1",
        {},
        things.length === 1 ? "I found 1 thing!" : `I found ${String(things.length)} things!`,
      ),
      el("p", { className: "hint" }, "Tap a name to pick what each one is."),
      el(
        "ul",
        { className: "thing-cards" },
        things.map((_, index) => card(index)),
      ),
      el("div", { className: "buttons" }, [
        button("Back", actions.onBack),
        button("New photo", actions.onNewPhoto),
        keep,
      ]),
    ]),
  );
}
