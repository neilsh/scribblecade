import { type Corners, orderCorners } from "./flatten";
import type { Point, RgbaImage } from "./image";

/** The photo is shrunk to about this long edge before looking for the page. */
const WORK_LONG_EDGE = 1024;
/** Rays across each side, spread along it. */
const RAYS_PER_SIDE = 96;
/** Rays start this share in from the photo's ends, away from its corners. */
const RAY_MARGIN = 0.04;
/** A ray looks this share of the photo inward for its side's line. */
const RAY_REACH = 0.4;
/** Lines a ray remembers on its way in: the frame, and what is near it. */
const HITS_PER_RAY = 4;
/** Darker than this share of the paper around it counts as a line. */
const DARK_SHARE = 0.82;
/** A printed frame line is at most this thick, as a share of the long edge. */
const MAX_LINE_SHARE = 0.006;
/** The paper around a line is looked for within this many line widths. */
const PAPER_REACH = 3;
/** Clear paper inside a frame line, at least, in work pixels. */
const MIN_CLEAR_INSIDE = 3;
/** A paper edge brightens by at least this share of the paper's brightness. */
const EDGE_STEP_SHARE = 0.12;
/** A ray hit within this many work pixels of a line counts for it. */
const LINE_TOLERANCE = 1.5;
/**
 * Near a corner, hits this far off the side's straight line still count:
 * lenses bow a photo's straight lines a little.
 */
const BOW_TOLERANCE = 4;
/** A side's line needs at least this share of its rays to agree. */
const MIN_AGREEING_SHARE = 0.35;
/** Pairs of hits tried as a side's line. */
const LINE_TRIES = 1500;
/** Smaller pages than this share of the photo are probably a wrong guess. */
const MIN_PAGE_SHARE = 0.2;

type Side = "top" | "right" | "bottom" | "left";
const SIDES: readonly Side[] = ["top", "right", "bottom", "left"];

/** A grayscale image, one byte per pixel. */
interface Gray {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

/**
 * Where a ray met a line, in work pixels. `along` runs along the side (y
 * for the left and right sides, x for the top and bottom) and `across`
 * across it.
 */
interface Hit {
  readonly ray: number;
  readonly along: number;
  readonly across: number;
}

/** A straight line as `across = slope * along + offset`. */
interface Line {
  readonly slope: number;
  readonly offset: number;
}

/** A side's line and the hits that agree with it. */
interface SideFit {
  readonly line: Line;
  readonly hits: readonly Hit[];
}

/** What a ray looks for on its way in from the photo's edge. */
type HitKind = "frame" | "edge";

/**
 * A page found in a photo, with the clues to how sure the guess is
 * (docs/spec.md, How sure the reading is).
 */
export interface FoundPage {
  readonly corners: Corners;
  /** Whether the corners came from the printed frame or the paper's edges. */
  readonly from: HitKind;
  /** Sides whose line was found: 4, or 3 when one runs off the photo. */
  readonly sides: number;
  /**
   * The least share of a found side's rays that met its line, 0 to 1. Low
   * when ink, glare or a fold hid much of a side.
   */
  readonly agreement: number;
}

/**
 * Guesses the page's four corners in `photo`: the printed frame's when at
 * least three of its sides show (a side running off the photo is taken to
 * be the photo's edge), else the paper's edges the same way. `null` when neither gives
 * a believable page, so the kid places the corners from scratch.
 */
export function findPageCorners(photo: RgbaImage): Corners | null {
  return findPage(photo)?.corners ?? null;
}

/** `findPageCorners` with the clues to how sure it is. */
export function findPage(photo: RgbaImage): FoundPage | null {
  const factor = Math.max(1, Math.ceil(Math.max(photo.width, photo.height) / WORK_LONG_EDGE));
  const gray = shrinkToGray(photo, factor);
  for (const kind of ["frame", "edge"] as const) {
    const found = cornersFrom(gray, kind);
    if (!found) continue;
    const corners = orderCorners(found.corners.map((p) => ({ x: p.x * factor, y: p.y * factor })));
    if (corners) return { ...found, corners, from: kind };
  }
  return null;
}

/** The page's corners from each side's `kind` of line, in `gray`'s pixels. */
function cornersFrom(gray: Gray, kind: HitKind): Omit<FoundPage, "from"> | null {
  const { width, height } = gray;
  const fits = SIDES.map((side) => fitSide(gray, side, kind));
  // One side may run off the photo; then the photo's edge stands in for it.
  if (fits.filter((fit) => fit === null).length > 1) return null;
  const [top, right, bottom, left] = SIDES.map(
    (side, i) => fits[i] ?? { line: photoEdge(side, width, height), hits: [] },
  );
  if (!top || !right || !bottom || !left) return null;
  // Each corner from the halves of its two sides nearest it.
  const points = [
    corner(nearHalf(left, height, false), nearHalf(top, width, false)),
    corner(nearHalf(right, height, false), nearHalf(top, width, true)),
    corner(nearHalf(right, height, true), nearHalf(bottom, width, true)),
    corner(nearHalf(left, height, true), nearHalf(bottom, width, false)),
  ];
  const found = points.filter((p): p is Point => p !== null);
  const corners = found.length === 4 ? orderCorners(found) : null;
  if (!corners) return null;
  // Corners a little past the photo's edge still make sense: the frame
  // can run off it. Far past, the guess is wrong.
  const slack = 0.05 * Math.max(width, height);
  const inside = corners.every(
    (p) => p.x >= -slack && p.y >= -slack && p.x <= width + slack && p.y <= height + slack,
  );
  if (!inside || area(corners) < MIN_PAGE_SHARE * width * height) return null;
  const seen = fits.filter((fit): fit is SideFit => fit !== null);
  const agreement = Math.min(...seen.map((fit) => fit.hits.length / RAYS_PER_SIDE));
  return { corners, sides: seen.length, agreement };
}

/** The photo's own edge on `side`, as a side's line. */
function photoEdge(side: Side, width: number, height: number): Line {
  const across = { top: 0, right: width, bottom: height, left: 0 }[side];
  return { slope: 0, offset: across };
}

/**
 * A side's line refitted to its hits in the half nearer one end (`far`:
 * the bottom or right end), so a slightly bowed side still meets its
 * neighbors in the right place.
 */
function nearHalf(fit: SideFit, length: number, far: boolean): Line {
  const near = fit.hits.filter((hit) => hit.along >= length / 2 === far);
  return near.length >= 4 ? leastSquares(near) : fit.line;
}

/** Where an upright line, x = a·y + b, meets a level one, y = c·x + d. */
function corner(upright: Line, level: Line): Point | null {
  const { slope: a, offset: b } = upright;
  const { slope: c, offset: d } = level;
  const det = 1 - a * c;
  if (Math.abs(det) < 1e-6) return null;
  const x = (a * d + b) / det;
  return { x, y: c * x + d };
}

/** The shoelace area of four corners in order. */
function area([a, b, c, d]: Corners): number {
  const twice =
    a.x * b.y - b.x * a.y + b.x * c.y - c.x * b.y + c.x * d.y - d.x * c.y + d.x * a.y - a.x * d.y;
  return Math.abs(twice) / 2;
}

/** Averages `factor`×`factor` blocks of `photo` into one gray pixel each. */
function shrinkToGray(photo: RgbaImage, factor: number): Gray {
  const width = Math.floor(photo.width / factor);
  const height = Math.floor(photo.height / factor);
  const data = new Uint8Array(width * height);
  const count = factor * factor;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let dy = 0; dy < factor; dy++) {
        let i = ((y * factor + dy) * photo.width + x * factor) * 4;
        for (let dx = 0; dx < factor; dx++, i += 4) {
          // Rec. 601 luma.
          sum +=
            0.299 * (photo.data[i] ?? 0) +
            0.587 * (photo.data[i + 1] ?? 0) +
            0.114 * (photo.data[i + 2] ?? 0);
        }
      }
      data[y * width + x] = Math.round(sum / count);
    }
  }
  return { width, height, data };
}

/**
 * Casts rays in from `side` of the photo and fits a line to where they meet
 * `kind`; `null` when too few rays agree on one.
 */
function fitSide(gray: Gray, side: Side, kind: HitKind): SideFit | null {
  const upright = side === "left" || side === "right";
  const alongSize = upright ? gray.height : gray.width;
  const acrossSize = upright ? gray.width : gray.height;
  const fromFar = side === "right" || side === "bottom";
  const reach = Math.floor(acrossSize * RAY_REACH);
  const maxLine = Math.max(2, Math.round(MAX_LINE_SHARE * Math.max(gray.width, gray.height)));
  const values = new Uint8Array(reach);
  const hits: Hit[] = [];
  for (let ray = 0; ray < RAYS_PER_SIDE; ray++) {
    const along = Math.floor(
      alongSize * (RAY_MARGIN + ((1 - 2 * RAY_MARGIN) * (ray + 0.5)) / RAYS_PER_SIDE),
    );
    for (let t = 0; t < reach; t++) {
      const across = fromFar ? acrossSize - 1 - t : t;
      values[t] =
        gray.data[upright ? along * gray.width + across : across * gray.width + along] ?? 0;
    }
    const found = kind === "frame" ? lineHits(values, maxLine) : edgeHits(values);
    for (const t of found) {
      // Pixel centers, measured from the photo's top-left.
      const across = (fromFar ? acrossSize - 1 - t : t) + 0.5;
      hits.push({ ray, along: along + 0.5, across });
    }
  }
  return fitLine(hits, MIN_AGREEING_SHARE * RAYS_PER_SIDE);
}

/**
 * Each value's paper brightness: the dimmer of the brightest values within
 * `reach` before and after it. So a line between shaded table and bright
 * paper is dark, the table beside it isn't, and the falloff of a flash
 * doesn't make far paper look dark. Within `edge` of the ray's start, where
 * a frame line can touch the photo's edge, only the values after count.
 */
function paperAround(values: Uint8Array, reach: number, edge: number): Uint8Array {
  const paper = new Uint8Array(values.length);
  for (let t = 0; t < values.length; t++) {
    let before = 0;
    for (let k = Math.max(0, t - reach); k < t; k++) before = Math.max(before, values[k] ?? 0);
    let after = 0;
    const end = Math.min(values.length - 1, t + reach);
    for (let k = t + 1; k <= end; k++) after = Math.max(after, values[k] ?? 0);
    paper[t] = t < edge ? after : Math.min(before, after);
  }
  return paper;
}

/**
 * The middles of the first few thin dark lines a ray crosses that have
 * clear paper just inside them.
 */
function lineHits(values: Uint8Array, maxLine: number): number[] {
  const paper = paperAround(values, PAPER_REACH * maxLine, maxLine);
  const isDark = (t: number): boolean => (values[t] ?? 0) < (paper[t] ?? 0) * DARK_SHARE;
  const hits: number[] = [];
  let t = 0;
  while (t < values.length && hits.length < HITS_PER_RAY) {
    if (!isDark(t)) {
      t++;
      continue;
    }
    const start = t;
    while (t < values.length && isDark(t)) t++;
    if (t - start > maxLine) continue;
    let clear = 0;
    while (clear < MIN_CLEAR_INSIDE && t + clear < values.length && !isDark(t + clear)) clear++;
    if (clear >= MIN_CLEAR_INSIDE) hits.push((start + t - 1) / 2);
  }
  return hits;
}

/** Where a ray first steps from darker surroundings onto bright paper. */
function edgeHits(values: Uint8Array): number[] {
  const span = 3;
  let paper = 0;
  for (const v of values) paper = Math.max(paper, v);
  for (let t = span; t + span <= values.length; t++) {
    let outside = 0;
    let inside = 0;
    for (let k = 1; k <= span; k++) outside += values[t - k] ?? 0;
    for (let k = 0; k < span; k++) inside += values[t + k] ?? 0;
    const steps = inside - outside >= span * paper * EDGE_STEP_SHARE;
    if (steps && inside >= span * paper * DARK_SHARE) return [t - 0.5];
  }
  return [];
}

/**
 * The line most rays agree on, refined by least squares over the nearest
 * hit of each agreeing ray; `null` when fewer than `minRays` agree. Tries
 * pairs of hits from a fixed sequence, so it is deterministic.
 */
function fitLine(hits: readonly Hit[], minRays: number): SideFit | null {
  if (hits.length < 2) return null;
  let best: Hit[] = [];
  let seed = 1;
  // A small linear congruential generator: the same tries every time.
  const next = (): number => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648;
  };
  for (let attempt = 0; attempt < LINE_TRIES; attempt++) {
    const a = hits[Math.floor(next() * hits.length)];
    const b = hits[Math.floor(next() * hits.length)];
    if (!a || !b || a.ray === b.ray) continue;
    const slope = (b.across - a.across) / (b.along - a.along);
    const agreeing = agreeingHits(hits, { slope, offset: a.across - slope * a.along });
    if (agreeing.length > best.length) best = agreeing;
  }
  if (best.length < minRays) return null;
  const line = leastSquares(best);
  return { line, hits: agreeingHits(hits, line, BOW_TOLERANCE) };
}

/** The nearest hit of each ray within `tolerance` of `line`. */
function agreeingHits(hits: readonly Hit[], line: Line, tolerance = LINE_TOLERANCE): Hit[] {
  const nearest = new Map<number, { hit: Hit; off: number }>();
  for (const hit of hits) {
    const off = Math.abs(hit.across - (line.slope * hit.along + line.offset));
    if (off > tolerance) continue;
    const kept = nearest.get(hit.ray);
    if (!kept || off < kept.off) nearest.set(hit.ray, { hit, off });
  }
  return [...nearest.values()].map(({ hit }) => hit);
}

/** The least-squares line through `hits`. */
function leastSquares(hits: readonly Hit[]): Line {
  let sumA = 0;
  let sumC = 0;
  let sumAA = 0;
  let sumAC = 0;
  for (const { along, across } of hits) {
    sumA += along;
    sumC += across;
    sumAA += along * along;
    sumAC += along * across;
  }
  const n = hits.length;
  const spread = n * sumAA - sumA * sumA;
  const slope = spread === 0 ? 0 : (n * sumAC - sumA * sumC) / spread;
  return { slope, offset: (sumC - slope * sumA) / n };
}
