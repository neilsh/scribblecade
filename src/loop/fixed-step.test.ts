import { describe, expect, it } from "vitest";
import { createFixedStepper } from "./fixed-step";

describe("createFixedStepper", () => {
  it("runs one step per sixtieth of a second at 60 steps per second", () => {
    const stepper = createFixedStepper(60, 5);
    expect(stepper.advance(1 / 60)).toBe(1);
    expect(stepper.advance(2 / 60)).toBe(2);
  });

  it("carries leftover time to the next frame", () => {
    const stepper = createFixedStepper(60, 5);
    // 120 Hz frames: a step every other frame.
    const steps = Array.from({ length: 6 }, () => stepper.advance(1 / 120));
    expect(steps).toEqual([0, 1, 0, 1, 0, 1]);
  });

  it("caps the steps after a long pause and drops the rest", () => {
    const stepper = createFixedStepper(60, 5);
    expect(stepper.advance(3)).toBe(5);
    expect(stepper.advance(1 / 60)).toBe(1);
  });

  it("ignores time going backwards", () => {
    const stepper = createFixedStepper(60, 5);
    expect(stepper.advance(-1)).toBe(0);
    expect(stepper.advance(1 / 60)).toBe(1);
  });
});
