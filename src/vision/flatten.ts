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
 * Size of the flattened page, shrunk to fit `maxLongEdge`.
 *
 * The height is the average of the left and right sides; the width follows
 * from the page's true shape (see `pageAspect`).
 */
export function flattenedSize(
  corners: Corners,
  photo: { readonly width: number; readonly height: number },
  maxLongEdge: number = PHOTO_LONG_EDGE,
): { width: number; height: number } {
  const [tl, tr, br, bl] = corners;
  const height = (distance(tl, bl) + distance(tr, br)) / 2;
  const width = height * pageAspect(corners, photo);
  const scale = Math.min(1, maxLongEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Focal lengths as a share of the photo's long edge: very wide to 5x zoom. */
const FOCAL_MIN = 0.4;
const FOCAL_MAX = 4;
/** A phone's main camera, about 26 mm full-frame equivalent. */
const FOCAL_TYPICAL = 0.75;

/**
 * Width over height of the real page, undoing the camera's tilt.
 *
 * Averaging opposite sides squashes a page photographed at an angle (about
 * 13% at 30 degrees). Instead this recovers the camera's focal length from the
 * corners, assuming square pixels and the optical center at the photo's
 * center, then measures the page's sides in 3D (Zhang and He, "Whiteboard
 * scanning and image enhancement", 2007).
 *
 * The focal length is clamped to what phone and tablet cameras use. When a
 * pair of sides is parallel in the photo (the camera tipped straight forward)
 * the corners can't pin it down, so a typical main-camera focal length stands
 * in. Tipped forward 40 degrees, that is within about 6% for main cameras
 * and about 15% for a 2x zoom, against 13% to 30% for averaging sides.
 */
export function pageAspect(
  [tl, tr, br, bl]: Corners,
  photo: { readonly width: number; readonly height: number },
): number {
  const cx = photo.width / 2;
  const cy = photo.height / 2;
  const longEdge = Math.max(photo.width, photo.height);
  // Homogeneous corners relative to the optical center.
  const m1: Vec3 = [tl.x - cx, tl.y - cy, 1];
  const m2: Vec3 = [tr.x - cx, tr.y - cy, 1];
  const m3: Vec3 = [bl.x - cx, bl.y - cy, 1];
  const m4: Vec3 = [br.x - cx, br.y - cy, 1];
  const m14 = cross(m1, m4);
  const k2 = dot(m14, m3) / dot(cross(m2, m4), m3);
  const k3 = dot(m14, m2) / dot(cross(m3, m4), m2);
  // Directions of the top and left sides, with z scaled by the focal length.
  const n2: Vec3 = [k2 * m2[0] - m1[0], k2 * m2[1] - m1[1], k2 - 1];
  const n3: Vec3 = [k3 * m3[0] - m1[0], k3 * m3[1] - m1[1], k3 - 1];
  // The two sides are square to each other in 3D, which fixes the focal length,
  // unless a pair of sides is parallel in the photo (z is then rounding noise).
  const parallel =
    Math.abs(n2[2]) * longEdge < 1e-9 * Math.hypot(n2[0], n2[1]) ||
    Math.abs(n3[2]) * longEdge < 1e-9 * Math.hypot(n3[0], n3[1]);
  const estimate = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
  const f2 =
    !parallel && estimate > 0
      ? clamp(estimate, (FOCAL_MIN * longEdge) ** 2, (FOCAL_MAX * longEdge) ** 2)
      : (FOCAL_TYPICAL * longEdge) ** 2;
  const ratio = Math.sqrt(
    (n2[0] ** 2 + n2[1] ** 2 + f2 * n2[2] ** 2) / (n3[0] ** 2 + n3[1] ** 2 + f2 * n3[2] ** 2),
  );
  // Corners that aren't a real page can give nonsense; fall back to averaging.
  const naive = (distance(tl, tr) + distance(bl, br)) / (distance(tl, bl) + distance(tr, br));
  return Number.isFinite(ratio) && ratio > naive / 3 && ratio < naive * 3 ? ratio : naive;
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
  size: { width: number; height: number } = flattenedSize(corners, photo),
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

type Vec3 = readonly [number, number, number];

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
