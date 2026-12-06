import { GAME_CHOICES, type GameChoice } from "../platformer/rules";
import { el } from "./dom";
import { guidePicture } from "./guidePicture";
import { GUIDES } from "./guides";

/**
 * Opens a picker over the editor showing every game as a big picture card,
 * with its name and one line on how it plays. Calls `onPick` with the game
 * the kid taps; tapping outside the cards or Back closes it unchanged.
 */
export function openGamePicker(
  root: HTMLElement,
  current: string,
  onPick: (game: GameChoice) => void,
): void {
  const dialog = el("dialog", { className: "game-picker" });
  dialog.setAttribute("aria-label", "Pick a game");
  const close = (): void => {
    dialog.close();
    dialog.remove();
  };
  const cards = GAME_CHOICES.map((game) => {
    const card = gameCard(game);
    card.setAttribute("aria-pressed", String(game.name === current));
    card.addEventListener("click", () => {
      close();
      onPick(game);
    });
    return card;
  });
  const back = el("button", { type: "button", className: "big-button" }, "Back");
  back.addEventListener("click", close);
  dialog.append(el("h2", {}, "Pick a game"), el("div", { className: "game-cards" }, cards), back);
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

/**
 * A game as a big picture card: its How to draw picture, its name and one
 * line on how it plays. Used by the picker and the home screen.
 */
export function gameCard(game: GameChoice): HTMLButtonElement {
  const guide = GUIDES.find((g) => g.name === game.name);
  const picture = guide ? guidePicture(guide) : undefined;
  // The name is enough for a screen reader; the goal is its description.
  picture?.setAttribute("aria-hidden", "true");
  const goalId = `game-goal-${game.name.toLowerCase()}`;
  const card = el("button", { type: "button", className: "game-card" }, [
    ...(picture ? [picture] : []),
    el("span", { className: "game-card-name" }, game.name),
    el("span", { className: "game-card-goal", id: goalId }, guide?.goal ?? ""),
  ]);
  card.setAttribute("aria-label", game.name);
  card.setAttribute("aria-describedby", goalId);
  return card;
}
