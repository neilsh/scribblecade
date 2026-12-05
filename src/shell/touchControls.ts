import type { ActionInput } from "../input/combine";
import { buttonUnder, createTouchInput } from "../input/touch";
import type { ButtonAction } from "../platformer/actions";

/** Extra room around each button that still counts as pressing it, in CSS pixels. */
const SLOP = 12;

/**
 * The on-screen left, right and jump buttons: left and right in `leftPad`
 * for the left thumb, jump in `rightPad` for the right thumb. With `steer`
 * (seen from above), `rightPad` holds up and down instead. They show on
 * touch screens (see `watchForTouch`). They do nothing while `isActive`
 * says no.
 */
export function mountTouchControls(
  leftPad: HTMLElement,
  rightPad: HTMLElement,
  isActive: () => boolean,
  steer = false,
): ActionInput {
  // U+FE0E asks for the plain symbol, not the emoji some phones draw instead.
  const buttons: [ButtonAction, HTMLElement][] = [
    ["left", padButton("\u25C0\uFE0E")],
    ["right", padButton("\u25B6\uFE0E")],
    ["jump", padButton("\u25B2\uFE0E")],
    ...(steer ? [["down", padButton("\u25BC\uFE0E")] as [ButtonAction, HTMLElement]] : []),
  ];
  leftPad.append(...buttons.slice(0, 2).map(([, button]) => button));
  rightPad.append(...buttons.slice(2).map(([, button]) => button));

  const input = createTouchInput(window, (x, y) => {
    if (!isActive()) return undefined;
    const boxes = buttons.map(([, button]) => button.getBoundingClientRect());
    const index = buttonUnder(boxes, x, y, SLOP);
    return index === undefined ? undefined : buttons[index]?.[0];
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

function padButton(symbol: string): HTMLElement {
  // A div, not a button: pointer events drive it, and a button would also
  // take keyboard focus and clicks. Hidden from screen readers, since the
  // keyboard does the same things.
  const button = document.createElement("div");
  button.className = "pad-button";
  button.textContent = symbol;
  button.setAttribute("aria-hidden", "true");
  return button;
}
