import { describe, expect, it } from "vitest";
import { createTiltInput, type Orientation, tiltOf } from "./tilt";

const HELD = { beta: 40, gamma: 0 };

describe("tiltOf", () => {
  it("is level the way play started", () => {
    expect(tiltOf(HELD, HELD, 0)).toEqual({ x: 0, y: 0 });
  });

  it("ignores a small wobble", () => {
    expect(tiltOf({ beta: 41, gamma: -1 }, HELD, 0)).toEqual({ x: 0, y: 0 });
  });

  it("rolls right with the right side down and up with the top down, upright", () => {
    expect(tiltOf({ beta: 30, gamma: 10 }, HELD, 0)).toEqual({ x: 0.5, y: -0.5 });
  });

  it("stops at a full tilt", () => {
    expect(tiltOf({ beta: 40, gamma: 60 }, HELD, 0)).toEqual({ x: 1, y: 0 });
  });

  it("follows the screen when it is turned sideways", () => {
    // Turned 90°: the device's top is on the screen's left.
    expect(tiltOf({ beta: 50, gamma: -10 }, HELD, 90)).toEqual({ x: 0.5, y: 0.5 });
    expect(tiltOf({ beta: 50, gamma: -10 }, HELD, 270)).toEqual({ x: -0.5, y: -0.5 });
    expect(tiltOf({ beta: 50, gamma: 10 }, HELD, 180)).toEqual({ x: -0.5, y: -0.5 });
  });

  it("takes the short way where the angles wrap round", () => {
    expect(tiltOf({ beta: -175, gamma: 0 }, { beta: 175, gamma: 0 }, 0)).toEqual({ x: 0, y: 0.5 });
    expect(tiltOf({ beta: 0, gamma: -85 }, { beta: 0, gamma: 85 }, 0)).toEqual({ x: 0.5, y: 0 });
  });
});

describe("createTiltInput", () => {
  it("counts the first reading as level, and levels again when asked", () => {
    let listener: ((event: Orientation) => void) | undefined;
    const input = createTiltInput({
      addEventListener: (_type, added) => {
        listener = added;
      },
      removeEventListener: () => {
        listener = undefined;
      },
      screen: {},
    });
    const tilt = (beta: number, gamma: number): void => {
      listener?.({ beta, gamma });
    };
    expect(input.next().tiltX).toBe(0);
    tilt(40, 0);
    tilt(40, 10);
    expect(input.next().tiltX).toBe(0.5);
    input.level();
    expect(input.next().tiltX).toBe(0);
    input.dispose();
  });
});
