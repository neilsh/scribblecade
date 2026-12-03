import type { Actions } from "../platformer/actions";
import { noActions } from "../platformer/actions";

type Action = keyof Actions;

/** Arrow keys, WASD and Space, by physical key so any keyboard layout works. */
const KEY_ACTIONS: Readonly<Record<string, Action>> = {
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  ArrowUp: "jump",
  KeyW: "jump",
  Space: "jump",
};

export interface KeyboardInput {
  /**
   * The actions for the next simulation step: what is held now, plus a jump
   * if jump was tapped since the last call, so a tap shorter than one step
   * still jumps. The returned object is reused.
   */
  next(): Readonly<Actions>;
  dispose(): void;
}

type KeyTarget = Pick<EventTarget, "addEventListener" | "removeEventListener">;

/** Listens for game keys on `target`, usually `window`. */
export function createKeyboardInput(target: KeyTarget): KeyboardInput {
  const actions = noActions();
  const held = new Map<string, Action>();
  let jumpTapped = false;

  const onKeyDown = (event: Event): void => {
    const code = keyCode(event);
    const action = code === undefined ? undefined : KEY_ACTIONS[code];
    // Leave browser shortcuts such as Ctrl+D alone. On macOS a key pressed
    // with Cmd never sends keyup, so it would stay held.
    if (code === undefined || action === undefined || hasModifier(event)) return;
    // Arrows and Space would otherwise scroll the page.
    event.preventDefault();
    held.set(code, action);
    if (action === "jump") jumpTapped = true;
  };
  const onKeyUp = (event: Event): void => {
    const code = keyCode(event);
    if (code !== undefined) held.delete(code);
  };
  // Keys released while the page is in the background never send keyup.
  const onBlur = (): void => {
    held.clear();
    jumpTapped = false;
  };

  target.addEventListener("keydown", onKeyDown);
  target.addEventListener("keyup", onKeyUp);
  target.addEventListener("blur", onBlur);
  return {
    next() {
      actions.left = false;
      actions.right = false;
      actions.jump = jumpTapped;
      jumpTapped = false;
      for (const action of held.values()) actions[action] = true;
      return actions;
    },
    dispose() {
      target.removeEventListener("keydown", onKeyDown);
      target.removeEventListener("keyup", onKeyUp);
      target.removeEventListener("blur", onBlur);
    },
  };
}

/** The physical key of a keyboard event (`KeyboardEvent.code`). */
function keyCode(event: Event): string | undefined {
  return "code" in event && typeof event.code === "string" ? event.code : undefined;
}

function hasModifier(event: Event): boolean {
  return (
    ("ctrlKey" in event && event.ctrlKey === true) ||
    ("metaKey" in event && event.metaKey === true) ||
    ("altKey" in event && event.altKey === true)
  );
}
