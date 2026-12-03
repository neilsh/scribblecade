import { PHOTO_LONG_EDGE, type Point, type RgbaImage } from "./image";

/** The four page corners, clockwise on screen: top-left, top-right, bottom-right, bottom-left. */
export type Corners = readonly [Point, Point, Point, Point];

/**
 * Puts four tapped points in page order, whatever order they were tapped in.
 * Returns null unless they form a convex four-sided shape.
 */
export function orderCorners(points: readonly Point[]): Corners | null {
  if (points.length !== 4) return null;
  const cx = points.reduce((sum, p) => sum + p.x, 0) / 4;
  const cy = points.reduce((sum, p) => sum + p.y, 0) / 4;
  // With y pointing down, increasing angle runs clockwise on screen.
  // oxlint-disable-next-line unicorn/no-array-sort -- sorts a copy; toSorted needs ES2023 (iOS 16+)
  const byAngle = [...points].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx),
  );
  // Start from the corner nearest the photo's top-left.
  let first = 0;
  byAngle.forEach((p, i) => {
    const best = byAngle[first];
    if (best && p.x + p.y < best.x + best.y) first = i;
  });
  const [tl, tr, br, bl] = [...byAngle.slice(first), ...byAngle.slice(0, first)];
  if (!tl || !tr || !br || !bl) return null;
  const convex =
    turn(tl, tr, br) > 0 && turn(tr, br, bl) > 0 && turn(br, bl, tl) > 0 && turn(bl, tl, tr) > 0;
  return convex ? [tl, tr, br, bl] : null;
}

/** Area enclosed by the corners, in square pixels. */
export function cornersArea([tl, tr, br, bl]: Corners): number {
  return (turn(tl, tr, br) + turn(br, bl, tl)) / 2;
}

/**
 * Size of the flattened page: the average length of opposite sides, shrunk to
 * fit `maxLongEdge`.
 */
export function flattenedSize(
  corners: Corners,
  maxLongEdge: number = PHOTO_LONG_EDGE,
): { width: number; height: number } {
  const [tl, tr, br, bl] = corners;
  const width = (distance(tl, tr) + distance(bl, br)) / 2;
  const height = (distance(tl, bl) + distance(tr, br)) / 2;
  const scale = Math.min(1, maxLongEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Coefficients of the perspective map from the unit square to the corners:
 * (u, v) goes to ((a u + b v + c) / w, (d u + e v + f) / w) with w = g u + h v + 1.
 * (0, 0), (1, 0), (1, 1) and (0, 1) land on the four corners in order.
 */
export interface SquareToQuad {
  readonly a: number;
  readonly b: number;
  readonly c: number;
  readonly d: number;
  readonly e: number;
  readonly f: number;
  readonly g: number;
  readonly h: number;
}

/** Perspective map from the unit square onto the corners (Heckbert, 1989). */
export function squareToQuad(corners: Corners): SquareToQuad {
  const [p0, p1, p2, p3] = corners;
  const dx1 = p1.x - p2.x;
  const dx2 = p3.x - p2.x;
  const dx3 = p0.x - p1.x + p2.x - p3.x;
  const dy1 = p1.y - p2.y;
  const dy2 = p3.y - p2.y;
  const dy3 = p0.y - p1.y + p2.y - p3.y;
  const det = dx1 * dy2 - dx2 * dy1;
  if (det === 0) throw new RangeError("Corners are degenerate");
  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const h = (dx1 * dy3 - dx3 * dy1) / det;
  return {
    a: p1.x - p0.x + g * p1.x,
    b: p3.x - p0.x + h * p3.x,
    c: p0.x,
    d: p1.y - p0.y + g * p1.y,
    e: p3.y - p0.y + h * p3.y,
    f: p0.y,
    g,
    h,
  };
}

/** Where (u, v) in the unit square lands under `map`. */
export function mapPoint(map: SquareToQuad, u: number, v: number): Point {
  const w = map.g * u + map.h * v + 1;
  return {
    x: (map.a * u + map.b * v + map.c) / w,
    y: (map.d * u + map.e * v + map.f) / w,
  };
}

/**
 * Flattens the page inside `corners` to a rectangle, with bilinear sampling.
 * The corners must be ordered as `orderCorners` returns them.
 */
export function flattenPage(
  photo: RgbaImage,
  corners: Corners,
  size: { width: number; height: number } = flattenedSize(corners),
): RgbaImage {
  const { width, height } = size;
  const map = squareToQuad(corners);
  const out = new Uint8ClampedArray(width * height * 4);
  const src = photo.data;
  const maxX = photo.width - 1;
  const maxY = photo.height - 1;
  let o = 0;
  for (let j = 0; j < height; j++) {
    const v = (j + 0.5) / height;
    for (let i = 0; i < width; i++) {
      const u = (i + 0.5) / width;
      const w = map.g * u + map.h * v + 1;
      // Pixel centers sit at half-pixel positions in photo coordinates.
      const sx = clamp((map.a * u + map.b * v + map.c) / w - 0.5, 0, maxX);
      const sy = clamp((map.d * u + map.e * v + map.f) / w - 0.5, 0, maxY);
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = Math.min(x0 + 1, maxX);
      const y1 = Math.min(y0 + 1, maxY);
      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = (y0 * photo.width + x0) * 4;
      const i10 = (y0 * photo.width + x1) * 4;
      const i01 = (y1 * photo.width + x0) * 4;
      const i11 = (y1 * photo.width + x1) * 4;
      for (let k = 0; k < 4; k++) {
        const c00 = src[i00 + k] ?? 0;
        const c10 = src[i10 + k] ?? 0;
        const c01 = src[i01 + k] ?? 0;
        const c11 = src[i11 + k] ?? 0;
        const top = c00 + (c10 - c00) * fx;
        const bottom = c01 + (c11 - c01) * fx;
        out[o + k] = top + (bottom - top) * fy;
      }
      o += 4;
    }
  }
  return { width, height, data: out };
}

/** Twice the signed area of triangle abc; positive when a, b, c run clockwise on screen. */
function turn(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
