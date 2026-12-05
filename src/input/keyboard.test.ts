import { describe, expect, it } from "vitest";
import { createKeyboardInput } from "./keyboard";

function key(type: "keydown" | "keyup", code: string, extra: object = {}): Event {
  return Object.assign(new Event(type, { cancelable: true }), { code }, extra);
}

describe("createKeyboardInput", () => {
  it("holds actions while their keys are down", () => {
    const target = new EventTarget();
    const input = createKeyboardInput(target);
    target.dispatchEvent(key("keydown", "ArrowRight"));
    target.dispatchEvent(key("keydown", "Space"));
    expect(input.next()).toEqual({
      left: false,
      right: true,
      jump: true,
      down: false,
      tiltX: 0,
      tiltY: 0,
    });
    target.dispatchEvent(key("keyup", "Space"));
    expect(input.next()).toEqual({
      left: false,
      right: true,
      jump: false,
      down: false,
      tiltX: 0,
      tiltY: 0,
    });
  });

  it("keeps an action held while another key for it is still down", () => {
    const target = new EventTarget();
    const input = createKeyboardInput(target);
    target.dispatchEvent(key("keydown", "KeyA"));
    target.dispatchEvent(key("keydown", "ArrowLeft"));
    target.dispatchEvent(key("keyup", "KeyA"));
    expect(input.next().left).toBe(true);
  });

  it("keeps a quick jump tap for the next step", () => {
    const target = new EventTarget();
    const input = createKeyboardInput(target);
    target.dispatchEvent(key("keydown", "ArrowUp"));
    target.dispatchEvent(key("keyup", "ArrowUp"));
    expect(input.next().jump).toBe(true);
    expect(input.next().jump).toBe(false);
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

  it("leaves browser shortcuts like Ctrl+D and Cmd+D alone", () => {
    const target = new EventTarget();
    const input = createKeyboardInput(target);
    const ctrlD = key("keydown", "KeyD", { ctrlKey: true });
    target.dispatchEvent(ctrlD);
    target.dispatchEvent(key("keydown", "KeyD", { metaKey: true }));
    expect(ctrlD.defaultPrevented).toBe(false);
    expect(input.next().right).toBe(false);
  });

  it("lets go of everything when the page loses focus", () => {
    const target = new EventTarget();
    const input = createKeyboardInput(target);
    target.dispatchEvent(key("keydown", "KeyD"));
    target.dispatchEvent(key("keydown", "Space"));
    target.dispatchEvent(new Event("blur"));
    expect(input.next()).toEqual({
      left: false,
      right: false,
      jump: false,
      down: false,
      tiltX: 0,
      tiltY: 0,
    });
  });

  it("stops listening once disposed", () => {
    const target = new EventTarget();
    const input = createKeyboardInput(target);
    input.dispose();
    target.dispatchEvent(key("keydown", "KeyD"));
    expect(input.next().right).toBe(false);
  });
});
