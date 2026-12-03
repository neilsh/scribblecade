import { describe, expect, it } from "vitest";
import { createKeyboardInput } from "./keyboard";

function key(type: "keydown" | "keyup", code: string): Event {
  return Object.assign(new Event(type, { cancelable: true }), { code });
}

describe("createKeyboardInput", () => {
  it("holds actions while their keys are down", () => {
    const target = new EventTarget();
    const input = createKeyboardInput(target);
    target.dispatchEvent(key("keydown", "ArrowRight"));
    target.dispatchEvent(key("keydown", "Space"));
    expect(input.actions).toEqual({ left: false, right: true, jump: true });
    target.dispatchEvent(key("keyup", "Space"));
    expect(input.actions).toEqual({ left: false, right: true, jump: false });
  });

  it("keeps an action held while another key for it is still down", () => {
    const target = new EventTarget();
    const input = createKeyboardInput(target);
    target.dispatchEvent(key("keydown", "KeyA"));
    target.dispatchEvent(key("keydown", "ArrowLeft"));
    target.dispatchEvent(key("keyup", "KeyA"));
    expect(input.actions.left).toBe(true);
  });

  it("stops game keys from scrolling the page but leaves other keys alone", () => {
    const target = new EventTarget();
    createKeyboardInput(target);
    const space = key("keydown", "Space");
    const tab = key("keydown", "Tab");
    target.dispatchEvent(space);
    target.dispatchEvent(tab);
    expect(space.defaultPrevented).toBe(true);
    expect(tab.defaultPrevented).toBe(false);
  });

  it("lets go of everything when the page loses focus", () => {
    const target = new EventTarget();
    const input = createKeyboardInput(target);
    target.dispatchEvent(key("keydown", "KeyD"));
    target.dispatchEvent(new Event("blur"));
    expect(input.actions).toEqual({ left: false, right: false, jump: false });
  });

  it("stops listening once disposed", () => {
    const target = new EventTarget();
    const input = createKeyboardInput(target);
    input.dispose();
    target.dispatchEvent(key("keydown", "KeyD"));
    expect(input.actions.right).toBe(false);
  });
});
