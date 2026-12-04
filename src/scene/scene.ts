import type { KeyColor } from "../level/level-map";
import type { Look } from "./look";

/**
 * The plain scene description a renderer draws (docs/adr/0002). Everything is
 * in world units with (0, 0) at the page's top-left corner and y pointing
 * down. Nothing here depends on a rendering library.
 */
export interface SceneSetup {
  readonly width: number;
  readonly height: number;
  /** Things that never move, drawn once. */
  readonly rects: readonly SceneRect[];
  /** Things that move, placed every frame by a transform array. */
  readonly sprites: readonly SceneSprite[];
  /**
   * How the ink looks, spread over the whole page (see `photoLook`). Each
   * rectangle and sprite shows the part of it inside its own rectangles, at
   * the place it was drawn. Without it, ink is drawn flat in its key
   * color's ink, as for a hand-made level.
   */
  readonly look?: Look;
}

/** A rectangle, from its top-left corner. */
interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A still rectangle. */
interface SceneRect extends Rect {
  readonly color: KeyColor;
}

/**
 * Something that can move or vanish, made of rectangles of one color. Ids
 * are small integers. Its rectangles at its starting position cover where
 * it was drawn on the page.
 */
export interface SceneSprite {
  readonly id: number;
  /** Where it is drawn until a transform moves it. */
  readonly x: number;
  readonly y: number;
  /** Its shape, relative to its position. */
  readonly rects: readonly Rect[];
  readonly color: KeyColor;
}

/**
 * Numbers per sprite in a transform array: id, x, y, angle (radians). The
 * array is reused every frame to avoid allocations.
 */
export const TRANSFORM_STRIDE = 4;

/**
 * A short burst of particles that says something happened, for juice:
 *
 * - `collect`: a sparkle where a goal was picked up.
 * - `destroyed`: a puff where a hero piece vanished.
 * - `land`: a little dust at a hero piece's feet, as it lands or double
 *   jumps.
 * - `win`: confetti raining down over the whole page.
 */
export type Effect = "collect" | "destroyed" | "land" | "win";

/** Draws a scene. Implementations live in `src/renderer/`. */
export interface Renderer {
  /** Places each sprite listed in `transforms` and draws a frame. */
  render(transforms: Float32Array): void;
  /** Shows or hides a sprite, such as a collected goal. */
  setVisible(id: number, visible: boolean): void;
  /**
   * Starts an effect at (x, y) in world units, in the colors of `color`'s
   * ink. It plays out over the next frames by itself.
   */
  effect(effect: Effect, x: number, y: number, color: KeyColor): void;
  destroy(): void;
}
