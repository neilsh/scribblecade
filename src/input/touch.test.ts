import { describe, expect, it } from "vitest";
import { buttonUnder, createTouchInput } from "./touch";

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
    expect(input.next()).toEqual({
      left: false,
      right: true,
      jump: false,
      down: false,
      tiltX: 0,
      tiltY: 0,
    });
    send("pointerdown", 2, 350);
    expect(input.next()).toEqual({
      left: false,
      right: true,
      jump: true,
      down: false,
      tiltX: 0,
      tiltY: 0,
    });
    send("pointerup", 2, 350);
    expect(input.next()).toEqual({
      left: false,
      right: true,
      jump: false,
      down: false,
      tiltX: 0,
      tiltY: 0,
    });
    send("pointerup", 1, 150);
    expect(input.next()).toEqual({
      left: false,
      right: false,
      jump: false,
      down: false,
      tiltX: 0,
      tiltY: 0,
    });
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
    expect(input.next()).toEqual({
      left: false,
      right: true,
      jump: false,
      down: false,
      tiltX: 0,
      tiltY: 0,
    });
    send("pointermove", 1, 250);
    expect(input.next()).toEqual({
      left: false,
      right: false,
      jump: false,
      down: false,
      tiltX: 0,
      tiltY: 0,
    });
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

  it("stops the mouse events browsers send after a press, on buttons only", () => {
    const { send } = setUp();
    expect(send("pointerdown", 1, 50).defaultPrevented).toBe(true);
    expect(send("pointerdown", 2, 250).defaultPrevented).toBe(false);
  });

  it("lets go when the page is hidden", () => {
    const { target, input, send } = setUp();
    send("pointerdown", 1, 150);
    target.dispatchEvent(new Event("visibilitychange"));
    expect(input.next().right).toBe(false);
  });

  it("presses a button a finger slides onto from the page", () => {
    const { input, send } = setUp();
    send("pointerdown", 1, 250);
    expect(input.next().right).toBe(false);
    send("pointermove", 1, 150);
    expect(input.next().right).toBe(true);
  });

  it("jumps again when a finger slides off jump and back on", () => {
    const { input, send } = setUp();
    send("pointerdown", 1, 350);
    expect(input.next().jump).toBe(true);
    send("pointermove", 1, 250);
    expect(input.next().jump).toBe(false);
    send("pointermove", 1, 350);
    expect(input.next().jump).toBe(true);
  });

  it("stops listening once disposed", () => {
    const { input, send } = setUp();
    input.dispose();
    send("pointerdown", 1, 50);
    expect(input.next().left).toBe(false);
  });
});

describe("buttonUnder", () => {
  // Left at x 0-100, right at x 112-212 (a 12 px gap), and a hidden button.
  const boxes = [
    { left: 0, top: 0, right: 100, bottom: 100 },
    { left: 112, top: 0, right: 212, bottom: 100 },
    { left: 0, top: 0, right: 0, bottom: 0 },
  ];

  it("finds the button under a point", () => {
    expect(buttonUnder(boxes, 50, 50, 12)).toBe(0);
    expect(buttonUnder(boxes, 150, 50, 12)).toBe(1);
  });

  it("counts a point just outside a button, up to the slop", () => {
    expect(buttonUnder(boxes, 50, 110, 12)).toBe(0);
    expect(buttonUnder(boxes, 50, 113, 12)).toBeUndefined();
  });

  it("picks the closer button in the gap between two", () => {
    expect(buttonUnder(boxes, 103, 50, 12)).toBe(0);
    expect(buttonUnder(boxes, 109, 50, 12)).toBe(1);
  });

  it("never picks a hidden button", () => {
    expect(buttonUnder([{ left: 0, top: 0, right: 0, bottom: 0 }], 0, 0, 12)).toBeUndefined();
  });
});
