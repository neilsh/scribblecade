import type { ButtonAction } from "../platformer/actions";
import { noActions } from "../platformer/actions";
import type { ActionInput } from "./combine";

type Action = ButtonAction;

type PointerTarget = Pick<EventTarget, "addEventListener" | "removeEventListener">;

/**
 * Turns touches on the on-screen buttons into actions. Every finger counts
 * on its own, so a kid can hold right and tap jump. A finger that slides
 * from one button to another switches action, and one that slides off lets
 * go. Mouse and pen presses work the same way.
 *
 * `buttonAt` says which button, if any, is under a point in client
 * coordinates.
 */
export function createTouchInput(
  target: PointerTarget,
  buttonAt: (x: number, y: number) => Action | undefined,
): ActionInput {
  const actions = noActions();
  // The button under each finger that is down, by pointer id.
  const fingers = new Map<number, Action | undefined>();
  let jumpTapped = false;

  const press = (event: Event, isNew: boolean): void => {
    if (!isPointer(event) || (!isNew && !fingers.has(event.pointerId))) return;
    const action = buttonAt(event.clientX, event.clientY);
    if (action === "jump" && fingers.get(event.pointerId) !== "jump") jumpTapped = true;
    fingers.set(event.pointerId, action);
    // No mouse events or text drag after a press on the controls. (CSS
    // touch-action stops scrolling and zooming; this can't.)
    if (isNew && action !== undefined) event.preventDefault();
  };
  const onDown = (event: Event): void => {
    press(event, true);
  };
  const onMove = (event: Event): void => {
    press(event, false);
  };
  const onUp = (event: Event): void => {
    if (isPointer(event)) fingers.delete(event.pointerId);
  };
  // Fingers lifted while the page is in the background, or another app is
  // in front, never send pointerup.
  const onBlur = (): void => {
    fingers.clear();
    jumpTapped = false;
  };

  target.addEventListener("pointerdown", onDown);
  target.addEventListener("pointermove", onMove);
  target.addEventListener("pointerup", onUp);
  target.addEventListener("pointercancel", onUp);
  target.addEventListener("blur", onBlur);
  target.addEventListener("visibilitychange", onBlur);
  return {
    next() {
      actions.left = false;
      actions.right = false;
      actions.down = false;
      actions.jump = jumpTapped;
      jumpTapped = false;
      for (const action of fingers.values()) if (action) actions[action] = true;
      return actions;
    },
    dispose() {
      target.removeEventListener("pointerdown", onDown);
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
      target.removeEventListener("pointercancel", onUp);
      target.removeEventListener("blur", onBlur);
      target.removeEventListener("visibilitychange", onBlur);
    },
  };
}

/** A button's box in client coordinates. */
interface ButtonBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/**
 * Which of `boxes` a point presses: the nearest one within `slop` pixels,
 * so a finger in the gap between two buttons picks the closer. Boxes with
 * no size (hidden buttons) never count.
 */
export function buttonUnder(
  boxes: readonly ButtonBox[],
  x: number,
  y: number,
  slop: number,
): number | undefined {
  let best: number | undefined;
  let bestDistance = slop;
  boxes.forEach((box, index) => {
    if (box.right <= box.left || box.bottom <= box.top) return;
    const dx = Math.max(box.left - x, 0, x - box.right);
    const dy = Math.max(box.top - y, 0, y - box.bottom);
    const distance = Math.hypot(dx, dy);
    if (distance <= bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

interface PointerFields {
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
}

function isPointer(event: Event): event is Event & PointerFields {
  return (
    "pointerId" in event &&
    typeof event.pointerId === "number" &&
    "clientX" in event &&
    typeof event.clientX === "number" &&
    "clientY" in event &&
    typeof event.clientY === "number"
  );
}
