import { describe, expect, it } from "vitest";
import { createTouchInput } from "./touch";

/** Buttons side by side on one row: left at x 0-99, right 100-199, jump 300-399. */
function buttonAt(x: number): "left" | "right" | "jump" | undefined {
  if (x < 100) return "left";
  if (x < 200) return "right";
  if (x >= 300 && x < 400) return "jump";
  return undefined;
}

function pointer(type: string, pointerId: number, clientX: number): Event {
  return Object.assign(new Event(type, { cancelable: true }), { pointerId, clientX, clientY: 0 });
}

function setUp() {
  const target = new EventTarget();
  const input = createTouchInput(target, (x) => buttonAt(x));
  const send = (type: string, id: number, x = 0): Event => {
    const event = pointer(type, id, x);
    target.dispatchEvent(event);
    return event;
  };
  return { target, input, send };
}

describe("createTouchInput", () => {
  it("holds right while another finger taps jump", () => {
    const { input, send } = setUp();
    send("pointerdown", 1, 150);
    expect(input.next()).toEqual({ left: false, right: true, jump: false });
    send("pointerdown", 2, 350);
    expect(input.next()).toEqual({ left: false, right: true, jump: true });
    send("pointerup", 2, 350);
    expect(input.next()).toEqual({ left: false, right: true, jump: false });
    send("pointerup", 1, 150);
    expect(input.next()).toEqual({ left: false, right: false, jump: false });
  });

  it("keeps a quick jump tap for the next step", () => {
    const { input, send } = setUp();
    send("pointerdown", 1, 350);
    send("pointerup", 1, 350);
    expect(input.next().jump).toBe(true);
    expect(input.next().jump).toBe(false);
  });

  it("switches action when a finger slides to the other button, and lets go off them", () => {
    const { input, send } = setUp();
    send("pointerdown", 1, 50);
    expect(input.next().left).toBe(true);
    send("pointermove", 1, 150);
    expect(input.next()).toEqual({ left: false, right: true, jump: false });
    send("pointermove", 1, 250);
    expect(input.next()).toEqual({ left: false, right: false, jump: false });
  });

  it("ignores moves of fingers that aren't down", () => {
    const { input, send } = setUp();
    send("pointermove", 7, 50);
    expect(input.next().left).toBe(false);
  });

  it("lets go on cancel and when the page loses focus", () => {
    const { target, input, send } = setUp();
    send("pointerdown", 1, 50);
    send("pointercancel", 1, 50);
    expect(input.next().left).toBe(false);
    send("pointerdown", 2, 150);
    target.dispatchEvent(new Event("blur"));
    expect(input.next().right).toBe(false);
  });

  it("stops scrolling and zooming from presses on buttons only", () => {
    const { send } = setUp();
    expect(send("pointerdown", 1, 50).defaultPrevented).toBe(true);
    expect(send("pointerdown", 2, 250).defaultPrevented).toBe(false);
  });

  it("stops listening once disposed", () => {
    const { input, send } = setUp();
    input.dispose();
    send("pointerdown", 1, 50);
    expect(input.next().left).toBe(false);
  });
});
