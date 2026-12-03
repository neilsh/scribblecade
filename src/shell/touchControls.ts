import type { ActionInput } from "../input/combine";
import { createTouchInput } from "../input/touch";
import type { Actions } from "../platformer/actions";

/** Extra room around each button that still counts as pressing it, in CSS pixels. */
const SLOP = 12;

/**
 * The on-screen left, right and jump buttons: left and right in `leftPad`
 * for the left thumb, jump in `rightPad` for the right thumb. They show on
 * touch screens (see `watchForTouch`).
 */
export function mountTouchControls(leftPad: HTMLElement, rightPad: HTMLElement): ActionInput {
  const buttons: [keyof Actions, HTMLElement][] = [
    ["left", padButton("◀", "Left")],
    ["right", padButton("▶", "Right")],
    ["jump", padButton("▲", "Jump")],
  ];
  leftPad.append(...buttons.slice(0, 2).map(([, button]) => button));
  rightPad.append(...buttons.slice(2).map(([, button]) => button));

  const input = createTouchInput(window, (x, y) => {
    for (const [action, button] of buttons) {
      const box = button.getBoundingClientRect();
      if (box.width === 0) continue;
      const inside =
        x >= box.left - SLOP &&
        x <= box.right + SLOP &&
        y >= box.top - SLOP &&
        y <= box.bottom + SLOP;
      if (inside) return action;
    }
    return undefined;
  });
  for (const pad of [leftPad, rightPad]) pad.addEventListener("contextmenu", noMenu);
  return {
    next() {
      const actions = input.next();
      for (const [action, button] of buttons) button.classList.toggle("pressed", actions[action]);
      return actions;
    },
    dispose() {
      input.dispose();
      for (const pad of [leftPad, rightPad]) pad.removeEventListener("contextmenu", noMenu);
    },
  };
}

/**
 * Marks the page as a touch screen (the `touch` class on `<body>`) when the
 * main pointer is a finger, or as soon as a finger touches it, so the
 * buttons show. Returns a function that stops watching.
 */
export function watchForTouch(): () => void {
  const body = document.body;
  if (matchMedia("(pointer: coarse)").matches) body.classList.add("touch");
  const onPointer = (event: PointerEvent): void => {
    if (event.pointerType !== "touch" || body.classList.contains("touch")) return;
    body.classList.add("touch");
  };
  window.addEventListener("pointerdown", onPointer, { capture: true });
  return () => {
    window.removeEventListener("pointerdown", onPointer, { capture: true });
  };
}

/** A long press would otherwise open a menu on some phones. */
function noMenu(event: Event): void {
  event.preventDefault();
}

function padButton(symbol: string, label: string): HTMLElement {
  // A div, not a button: pointer events drive it, and a button would also
  // take keyboard focus and clicks.
  const button = document.createElement("div");
  button.className = "pad-button";
  button.textContent = symbol;
  button.setAttribute("role", "button");
  button.setAttribute("aria-label", label);
  return button;
}
