import { noActions } from "../platformer/actions";
import type { ActionInput } from "./combine";

/** Tilting this many degrees from where play started is a full tilt. */
const FULL_TILT = 20;
/** Tilts smaller than this many degrees count as level, so a still ball stays put. */
const DEAD_ZONE = 2;

/** A device orientation reading, in degrees (`DeviceOrientationEvent`). */
export interface Orientation {
  /** Front to back: 0 lying flat, 90 standing up facing you. */
  readonly beta: number;
  /** Left to right: positive with the right side down. */
  readonly gamma: number;
}

/**
 * How far the screen is tilted from `level`, -1 to 1 each way, right and
 * down positive as on the screen, for a screen turned `angle` degrees
 * (`screen.orientation.angle`: 0, 90, 180 or 270).
 */
export function tiltOf(
  reading: Orientation,
  level: Orientation,
  angle: number,
): { readonly x: number; readonly y: number } {
  // Angles wrap round (beta at ±180, gamma at ±90): take the short way.
  const beta = wrap(reading.beta - level.beta, 360);
  const gamma = wrap(reading.gamma - level.gamma, 180);
  const turned = ((Math.round(angle / 90) % 4) + 4) % 4;
  const [x, y] =
    turned === 1
      ? [beta, -gamma]
      : turned === 2
        ? [-gamma, -beta]
        : turned === 3
          ? [-beta, gamma]
          : [gamma, beta];
  return { x: scale(x), y: scale(y) };
}

/** `degrees` moved by whole turns of `turn` into -turn/2 to turn/2. */
function wrap(degrees: number, turn: number): number {
  return degrees - turn * Math.round(degrees / turn);
}

function scale(degrees: number): number {
  if (Math.abs(degrees) < DEAD_ZONE) return 0;
  return Math.max(-1, Math.min(1, degrees / FULL_TILT));
}

/** Safari's `DeviceOrientationEvent.requestPermission`, if this browser has it. */
function permissionAsker(): (() => Promise<unknown>) | undefined {
  if (typeof DeviceOrientationEvent === "undefined") return undefined;
  const ask: unknown = Reflect.get(DeviceOrientationEvent, "requestPermission");
  if (typeof ask !== "function") return undefined;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Safari's documented signature.
  return () => (ask as () => Promise<unknown>).call(DeviceOrientationEvent);
}

/** Whether this browser needs a tap to ask before it tells how the device tilts (iPhone, iPad). */
export function tiltNeedsAsking(): boolean {
  return permissionAsker() !== undefined;
}

/**
 * Asks to read the device's tilt. Call it from a tap. Resolves true when
 * allowed, or when there is nothing to ask.
 */
export async function askForTilt(): Promise<boolean> {
  const ask = permissionAsker();
  if (ask === undefined) return true;
  try {
    return (await ask()) === "granted";
  } catch {
    return false;
  }
}

/** A reading as events give it: null where the device can't tell. */
type OrientationReading = { readonly beta: number | null; readonly gamma: number | null };

/** Where tilt readings come from: usually `window`. */
interface TiltTarget {
  addEventListener(type: "deviceorientation", listener: (event: OrientationReading) => void): void;
  removeEventListener(
    type: "deviceorientation",
    listener: (event: OrientationReading) => void,
  ): void;
  /** Older iPads and iPhones (before iOS 16.4) have no `screen.orientation`. */
  readonly screen: { readonly orientation?: { readonly angle: number } };
}

/**
 * Reads the device's tilt into the tilt actions, counting the way it is
 * held when the first reading comes (or after `level()`) as level. Gives
 * no tilt on computers, or until tilting is allowed.
 */
export function createTiltInput(target: TiltTarget): ActionInput & { level(): void } {
  const actions = noActions();
  let level: Orientation | undefined;
  let latest: Orientation | undefined;
  const onOrientation = (event: OrientationReading): void => {
    if (event.beta === null || event.gamma === null) return;
    latest = { beta: event.beta, gamma: event.gamma };
    level ??= latest;
  };
  target.addEventListener("deviceorientation", onOrientation);
  return {
    next() {
      const tilt =
        latest && level
          ? tiltOf(latest, level, target.screen.orientation?.angle ?? 0)
          : { x: 0, y: 0 };
      actions.tiltX = tilt.x;
      actions.tiltY = tilt.y;
      return actions;
    },
    level() {
      level = latest;
    },
    dispose() {
      target.removeEventListener("deviceorientation", onOrientation);
    },
  };
}
