import type { KeyColor } from "../level/level-map";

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
 * are small integers.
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

/** Draws a scene. Implementations live in `src/renderer/`. */
export interface Renderer {
  /** Places each sprite listed in `transforms` and draws a frame. */
  render(transforms: Float32Array): void;
  /** Shows or hides a sprite, such as a collected goal. */
  setVisible(id: number, visible: boolean): void;
  destroy(): void;
}
