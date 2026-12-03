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
  /** The actions held right now. Updated in place as keys go down and up. */
  readonly actions: Readonly<Actions>;
  dispose(): void;
}

type KeyTarget = Pick<EventTarget, "addEventListener" | "removeEventListener">;

/** Listens for game keys on `target`, usually `window`. */
export function createKeyboardInput(target: KeyTarget): KeyboardInput {
  const actions = noActions();
  const held = new Map<string, Action>();

  const refresh = (): void => {
    actions.left = false;
    actions.right = false;
    actions.jump = false;
    for (const action of held.values()) actions[action] = true;
  };
  const onKeyDown = (event: Event): void => {
    const code = keyCode(event);
    const action = code === undefined ? undefined : KEY_ACTIONS[code];
    if (code === undefined || action === undefined) return;
    // Arrows and Space would otherwise scroll the page.
    event.preventDefault();
    held.set(code, action);
    refresh();
  };
  const onKeyUp = (event: Event): void => {
    const code = keyCode(event);
    if (code === undefined || !held.delete(code)) return;
    refresh();
  };
  // Keys released while the page is in the background never send keyup.
  const onBlur = (): void => {
    held.clear();
    refresh();
  };

  target.addEventListener("keydown", onKeyDown);
  target.addEventListener("keyup", onKeyUp);
  target.addEventListener("blur", onBlur);
  return {
    actions,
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
