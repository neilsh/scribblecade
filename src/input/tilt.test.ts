import { describe, expect, it } from "vitest";
import { tiltOf } from "./tilt";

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
});
