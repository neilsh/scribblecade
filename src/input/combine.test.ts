import { describe, expect, it } from "vitest";
import type { Actions } from "../platformer/actions";
import { type ActionInput, combineInputs } from "./combine";

function fixed(actions: Actions): ActionInput & { disposed: boolean } {
  return {
    disposed: false,
    next: () => actions,
    dispose() {
      this.disposed = true;
    },
  };
}

describe("combineInputs", () => {
  it("holds an action when any input holds it", () => {
    const keys = fixed({ left: false, right: true, jump: false });
    const touch = fixed({ left: false, right: false, jump: true });
    const both = combineInputs([keys, touch]);
    expect(both.next()).toEqual({ left: false, right: true, jump: true });
    both.dispose();
    expect([keys.disposed, touch.disposed]).toEqual([true, true]);
  });
});
