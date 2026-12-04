import type { Actions } from "../platformer/actions";
import { noActions } from "../platformer/actions";

/** Something that turns a player's presses into actions, one step at a time. */
export interface ActionInput {
  /**
   * The actions for the next simulation step: what is held now, plus a jump
   * if jump was tapped since the last call. The returned object is reused.
   */
  next(): Readonly<Actions>;
  dispose(): void;
}

/** Holds an action when any of `inputs` holds it, so keys and touch both work. */
export function combineInputs(inputs: readonly ActionInput[]): ActionInput {
  const actions = noActions();
  return {
    next() {
      actions.left = false;
      actions.right = false;
      actions.jump = false;
      actions.down = false;
      for (const input of inputs) {
        const each = input.next();
        actions.left ||= each.left;
        actions.right ||= each.right;
        actions.jump ||= each.jump;
        actions.down ||= each.down;
      }
      return actions;
    },
    dispose() {
      for (const input of inputs) input.dispose();
    },
  };
}
