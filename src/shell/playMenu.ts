import type { GameChoice } from "../platformer/rules";
import { el } from "./dom";
import { openGamePicker } from "./gamePicker";

/** A way to fix a level from the play screen, shown as a picture. */
type Fix = "shape" | "colors" | "draw";

/** Where the play screen's own buttons lead, beside the game's buttons. */
export interface PlayMenu {
  /** The level's edit step. */
  readonly onBack: () => void;
  /**
   * The fixes this level offers, in order: a level with no photo has no
   * corners or colors to fix, only drawing.
   */
  readonly fixes: readonly Fix[];
  /** Opens the step that makes `fix`. */
  readonly onFix: (fix: Fix) => void;
  /** Fixing the colors reads the page again, so the kid's painting goes. */
  readonly hasPainting: boolean;
  /** The game the level plays now, by name. */
  readonly game: string;
  /** Plays the level as `game` instead. */
  readonly onSwitchGame: (game: GameChoice) => void;
  /** The kid won: the level's things go on the My things shelf the first time. */
  readonly onWin?: () => void;
}

/**
 * A screen's own button shown in the Fix it picker, not the corner, so the
 * corner stays roomy: the platformer's jump and speed tweak.
 */
export interface PickerExtra {
  readonly label: string;
  readonly name: string;
  readonly onClick: () => void;
}

/**
 * Stops the game and leaves its screen, then runs `then`. Each play screen
 * passes its own, since only it knows how to stop.
 */
type Leave = (then: () => void) => void;

const FIXES: Readonly<Record<Fix, { readonly label: string; readonly picture: string }>> = {
  shape: {
    label: "Wrong shape",
    // A page seen crooked, with its corners.
    picture:
      '<polygon points="14,20 82,10 88,80 8,72" fill="#fff" stroke="#222" stroke-width="4"/>' +
      '<g fill="#ffd84d" stroke="#222" stroke-width="3">' +
      '<circle cx="14" cy="20" r="7"/><circle cx="82" cy="10" r="7"/>' +
      '<circle cx="88" cy="80" r="7"/><circle cx="8" cy="72" r="7"/></g>',
  },
  colors: {
    label: "Wrong colors",
    // Marker dots in the key colors.
    picture:
      '<circle cx="28" cy="30" r="15" fill="#2e9e44"/><circle cx="68" cy="30" r="15" fill="#d6332a"/>' +
      '<circle cx="28" cy="68" r="15" fill="#2f6fd6"/><circle cx="68" cy="68" r="15" fill="#8a3fc0"/>',
  },
  draw: {
    label: "Draw on it",
    // A pencil and the line it drew.
    picture:
      '<path d="M10 80 Q30 60 48 74 T86 62" fill="none" stroke="#222" stroke-width="5" stroke-linecap="round"/>' +
      '<g transform="rotate(45 58 34)"><rect x="50" y="4" width="16" height="50" fill="#ffd84d" stroke="#222" stroke-width="3"/>' +
      '<polygon points="50,54 66,54 58,68" fill="#f3c9a0" stroke="#222" stroke-width="3"/></g>',
  },
};

/**
 * The corner buttons every play screen shares: Back to the level's edit step and
 * Fix it, a wrench that opens the fix pictures and the game switch. One
 * button for both keeps the corner roomy on a phone. `className` is the
 * screen's corner button class.
 */
export function menuCornerButtons(
  root: HTMLElement,
  menu: PlayMenu,
  leave: Leave,
  extras: readonly PickerExtra[] = [],
  className = "corner-button",
): HTMLButtonElement[] {
  const fix = menuButton("🔧", className, () => {
    openFixPicker(root, menu, leave, extras);
  });
  fix.setAttribute("aria-label", "Fix it");
  return [
    menuButton("Back", className, () => {
      leave(menu.onBack);
    }),
    fix,
  ];
}

/** The end-of-game buttons after Play again: Fix it and Back. */
export function menuEndButtons(
  root: HTMLElement,
  menu: PlayMenu,
  leave: Leave,
  className = "big-button",
): HTMLButtonElement[] {
  return [
    menuButton("Fix it", className, () => {
      openFixPicker(root, menu, leave);
    }),
    menuButton("Back", className, () => {
      leave(menu.onBack);
    }),
  ];
}

/**
 * Opens a picker over the game with a big picture for each fix, and the
 * game switch. Wrong colors asks first when there is painting to lose;
 * Back or a tap outside closes it and the game goes on.
 */
function openFixPicker(
  root: HTMLElement,
  menu: PlayMenu,
  leave: Leave,
  extras: readonly PickerExtra[] = [],
): void {
  const dialog = el("dialog", { className: "game-picker fix-picker" });
  dialog.setAttribute("aria-label", "Fix it");
  const close = (): void => {
    dialog.close();
    dialog.remove();
  };
  const go = (fix: Fix): void => {
    close();
    leave(() => {
      menu.onFix(fix);
    });
  };
  const title = el("h2", {}, "What looks wrong?");
  const cards = el("div", { className: "game-cards" });
  const back = el("button", { type: "button", className: "big-button" }, "Back");
  back.addEventListener("click", close);
  const game = el("button", { type: "button", className: "big-button" }, `🎮 ${menu.game}`);
  game.setAttribute("aria-label", `Game: ${menu.game}`);
  game.addEventListener("click", () => {
    close();
    openGamePicker(root, menu.game, (next) => {
      if (next.name === menu.game) return;
      leave(() => {
        menu.onSwitchGame(next);
      });
    });
  });
  const more = extras.map(({ label, name, onClick }) => {
    const node = menuButton(label, "big-button", () => {
      close();
      onClick();
    });
    node.setAttribute("aria-label", name);
    return node;
  });
  const showCards = (): void => {
    title.textContent = "What looks wrong?";
    cards.replaceChildren(
      ...menu.fixes.map((fix) => {
        const card = fixCard(fix);
        card.addEventListener("click", () => {
          if (fix === "colors" && menu.hasPainting) askFirst();
          else go(fix);
        });
        return card;
      }),
    );
  };
  const askFirst = (): void => {
    title.textContent = "Fix the colors? Your painting will be lost.";
    const keep = el("button", { type: "button", className: "big-button" }, "Keep painting");
    keep.addEventListener("click", showCards);
    const over = el("button", { type: "button", className: "big-button" }, "Start over");
    over.addEventListener("click", () => {
      go("colors");
    });
    cards.replaceChildren(keep, over);
    keep.focus();
  };
  showCards();
  dialog.append(title, cards, el("div", { className: "buttons" }, [game, ...more, back]));
  // A tap on the dim backdrop lands on the dialog itself.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) close();
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    close();
  });
  root.append(dialog);
  dialog.showModal();
}

/** A fix as a big picture card with its name. */
function fixCard(fix: Fix): HTMLButtonElement {
  const { label, picture } = FIXES[fix];
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 96 90");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("fix-picture");
  // A constant picture from FIXES, never the kid's text.
  svg.innerHTML = picture;
  return el("button", { type: "button", className: "game-card" }, [
    svg,
    el("span", { className: "game-card-name" }, label),
  ]);
}

function menuButton(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const node = el("button", { type: "button", className }, label);
  node.addEventListener("click", onClick);
  return node;
}
