import type { KeyColor } from "../level/level-map";

/**
 * How each key color looks on screen, as 0xRRGGBB: in the editor, in a
 * hand-made level, where the kid painted, and in effects. Ink read from a
 * photo keeps the photo's own shades instead (see `photoLook`).
 */
export const INK_COLORS: Readonly<Record<KeyColor, number>> = {
  black: 0x26231f,
  green: 0x2f9e4a,
  blue: 0x2f6fd6,
  red: 0xd93d3d,
  purple: 0x8b4fc6,
};
