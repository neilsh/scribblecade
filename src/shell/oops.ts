import { el } from "./dom";
// oxlint-disable-next-line import/no-unassigned-import -- the Oops message and Back button styles load as a side effect
import "./playScreen.css";

/**
 * Replaces the game with a friendly message after something broke, with a
 * Back button when there is somewhere to go back to.
 */
export function showOops(root: HTMLElement, error: unknown, onBack?: () => void): void {
  console.error(error);
  document.body.classList.remove("playing");
  const message = el("p", "oops");
  message.textContent = "Oops! The game stopped.";
  root.replaceChildren(message);
  if (onBack) {
    const back = el("button", "back-button");
    back.type = "button";
    back.textContent = "Back";
    back.addEventListener("click", onBack);
    root.append(back);
  } else {
    message.textContent += " Try reloading the page.";
  }
}
