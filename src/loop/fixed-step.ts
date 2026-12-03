/**
 * Turns real elapsed time into a whole number of fixed simulation steps,
 * carrying the leftover time to the next frame. After a long pause (a
 * background tab, a slow device) it runs at most `maxSteps` steps and drops
 * the rest, so the game slows down instead of freezing to catch up.
 */
export interface FixedStepper {
  /** How many steps to run for `elapsedSeconds` of real time. */
  advance(elapsedSeconds: number): number;
}

export function createFixedStepper(stepsPerSecond: number, maxSteps: number): FixedStepper {
  const stepSeconds = 1 / stepsPerSecond;
  let carried = 0;
  return {
    advance(elapsedSeconds) {
      carried += Math.max(0, elapsedSeconds);
      // A tiny tolerance so 1/60 s of real time is one step despite rounding.
      const steps = Math.floor(carried / stepSeconds + 1e-6);
      carried = Math.max(0, carried - steps * stepSeconds);
      if (steps > maxSteps) {
        carried = 0;
        return maxSteps;
      }
      return steps;
    },
  };
}
