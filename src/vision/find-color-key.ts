import type { KeyColor } from "../level/level-map";
import type { RgbaImage } from "./image";
import {
  type ColorKey,
  DEFAULT_SHADES,
  LEVEL_MAP_LONG_EDGE,
  pixelRanges,
  type Shade,
} from "./read-colors";

/*
 * Finds the markers a page was drawn with (docs/spec.md, Color reading in
 * v1). Two markers of one key color differ from box to box, and a navy
 * blue in one photo has the hue a purple has in another, so fixed anchors
 * can't tell them apart. Within one photo they can be told apart: its ink
 * falls into a few ink groups by hue, one per marker, and each group is
 * matched to a key color as a whole.
 *
 * Only hue is grouped. A stroke's soft edge and a marker's heavy scribble
 * change how light and how strong its color is, which would split one
 * marker into several groups, but they leave its hue nearly alone.
 */

/** The darkest share of a cell's pixels is taken as its ink, as a teach tap does. */
const INK_SHARE = 0.25;
/** A cell's ink must sit this far from white paper, summed over the channels. */
const MIN_DEPTH = 90;
/**
 * A cell's ink needs at least this much chroma (OKLab) to have a hue worth
 * grouping. Black and gray ink sit below it; the dullest marker measured, a
 * red-violet, sits at 0.06.
 */
const MIN_CHROMA = 0.045;
/** Where blue ends and purple starts on the hue circle, in degrees. */
const BLUE_TO_PURPLE = 276;
/** Hue is counted in bins this many degrees wide. */
const BIN_DEGREES = 5;
const BINS = 360 / BIN_DEGREES;
/** Weights that smooth the hue counts over neighboring bins. */
const SMOOTH: readonly number[] = [1, 2, 3, 2, 1];
/** An ink group needs this many cells at its peak, and this share of all colored cells. */
const MIN_PEAK_CELLS = 12;
const MIN_PEAK_SHARE = 0.004;
/**
 * Two peaks are one marker unless the count between them dips below this
 * share of the lower peak.
 */
const MAX_VALLEY = 0.6;

/**
 * Each colored key color's stretch of the hue circle (OKLab hue, degrees),
 * in order around it; purple runs on past 360 to 5. Measured on the
 * fixtures: red 22 to 29, green 140 to 150 and a teal at 180 to 188, blue
 * 217 to 244 and a navy at 264 to 275, purple from a blue-violet at 279
 * through to a red-violet at 349.
 */
const HUE_RANGES: readonly { readonly color: KeyColor; readonly from: number }[] = [
  { color: "red", from: 5 },
  { color: "green", from: 75 },
  { color: "blue", from: 200 },
  { color: "purple", from: BLUE_TO_PURPLE },
];
/**
 * Navy and blue-violet markers meet at blue's border with purple, a few
 * degrees apart, so the border alone can't be trusted there. When two ink
 * groups land on one of the two and the other has none, the group within
 * this many degrees of the border crosses it: on a page with a navy and a
 * purple, the navy is the blue even if its hue reads a little past the
 * border.
 */
const BORDER_REACH = 25;

/** Ink within this many degrees of hue of an anchor is that marker's ink. */
const SAME_MARKER_GAP = 15;

/** One marker's ink on a page: its shade, hue in degrees, and how many cells show it. */
export interface InkGroup {
  readonly shade: Shade;
  readonly hue: number;
  readonly cells: number;
}

/**
 * The color key of a light-normalized page (see `normalizeLight`): an
 * anchor for each marker found on it, under the key color its hue matches.
 * A marker with the hue of its key color's default shade keeps that shade,
 * which the ink and clean-up thresholds were tuned on; a marker of another
 * hue (a navy, a teal, a red-violet) brings its own. Black keeps its
 * default anchor, and so does a key color no marker matched, so a mark too
 * small to form a group still reads.
 */
export function findColorKey(light: RgbaImage, longEdge: number = LEVEL_MAP_LONG_EDGE): ColorKey {
  const anchors: Record<KeyColor, Shade[]> = {
    black: [],
    green: [],
    blue: [],
    red: [],
    purple: [],
  };
  for (const { group, color } of matchKeyColors(findInkGroups(light, longEdge))) {
    const usual = DEFAULT_SHADES[color];
    const shade = sameMarker(usual, group.shade) ? usual : group.shade;
    if (!anchors[color].includes(shade)) anchors[color].push(shade);
  }
  const withDefault = (color: KeyColor): readonly Shade[] =>
    anchors[color].length > 0 ? anchors[color] : [DEFAULT_SHADES[color]];
  return {
    black: [DEFAULT_SHADES.black],
    green: withDefault("green"),
    blue: withDefault("blue"),
    red: withDefault("red"),
    purple: withDefault("purple"),
  };
}

/** The ink groups of a light-normalized page, in hue order. */
export function findInkGroups(
  light: RgbaImage,
  longEdge: number = LEVEL_MAP_LONG_EDGE,
): InkGroup[] {
  const samples = colorSamples(light, longEdge);
  const counts = new Float64Array(BINS);
  for (let s = 0; s < samples.count; s++) {
    const bin = binOf(samples.hue[s] ?? 0);
    counts[bin] = (counts[bin] ?? 0) + 1;
  }
  const smooth = smoothed(counts);
  const peaks = findPeaks(smooth, Math.max(MIN_PEAK_CELLS, MIN_PEAK_SHARE * samples.count));
  if (peaks.length === 0) return [];

  // Each sample joins the peak nearest in hue.
  const members: number[][] = peaks.map(() => []);
  for (let s = 0; s < samples.count; s++) {
    let nearest = 0;
    let nearestGap = Infinity;
    for (const [p, peak] of peaks.entries()) {
      const gap = hueGap(samples.hue[s] ?? 0, (peak + 0.5) * BIN_DEGREES);
      if (gap < nearestGap) {
        nearest = p;
        nearestGap = gap;
      }
    }
    members[nearest]?.push(s);
  }

  const groups: InkGroup[] = [];
  for (const group of members) {
    if (group.length === 0) continue;
    // The marker's own shade is its darker cells; the lighter are stroke edges.
    group.sort((a, b) => (samples.depth[b] ?? 0) - (samples.depth[a] ?? 0));
    const core = group.slice(0, Math.max(1, Math.ceil(group.length / 2)));
    const shade: Shade = [
      middle(core.map((s) => samples.rgb[s * 3] ?? 0)),
      middle(core.map((s) => samples.rgb[s * 3 + 1] ?? 0)),
      middle(core.map((s) => samples.rgb[s * 3 + 2] ?? 0)),
    ];
    groups.push({ shade, hue: hueAndChroma(shade).hue, cells: group.length });
  }
  // oxlint-disable-next-line unicorn/no-array-sort -- sorts its own fresh list; the app lib lacks toSorted
  return groups.sort((a, b) => a.hue - b.hue);
}

/**
 * The key color each ink group reads as: the one whose stretch of the hue
 * circle holds the group's hue, then the border rule (`BORDER_REACH`).
 */
export function matchKeyColors(
  groups: readonly InkGroup[],
): { readonly group: InkGroup; readonly color: KeyColor }[] {
  const matched = groups.map((group) => ({ group, color: keyColorAt(group.hue) }));
  const pairs: readonly (readonly [KeyColor, KeyColor])[] = [
    ["blue", "purple"],
    ["purple", "blue"],
  ];
  for (const [crowded, empty] of pairs) {
    if (matched.some((match) => match.color === empty)) continue;
    const sharing = matched.filter((match) => match.color === crowded);
    if (sharing.length < 2) continue;
    const gap = (match: (typeof matched)[number]): number =>
      hueGap(match.group.hue, BLUE_TO_PURPLE);
    const nearest = sharing.reduce((best, match) => (gap(match) < gap(best) ? match : best));
    if (gap(nearest) <= BORDER_REACH) nearest.color = empty;
  }
  return matched;
}

/**
 * Whether two shades are one marker's ink: both colored, with hues no
 * further apart than one ink group spreads.
 */
export function sameMarker(a: Shade, b: Shade): boolean {
  const first = hueAndChroma(a);
  const second = hueAndChroma(b);
  return (
    first.chroma >= MIN_CHROMA &&
    second.chroma >= MIN_CHROMA &&
    hueGap(first.hue, second.hue) <= SAME_MARKER_GAP
  );
}

/** The key color whose stretch of the hue circle holds `hue`. */
function keyColorAt(hue: number): KeyColor {
  let color: KeyColor = "purple";
  for (const range of HUE_RANGES) if (hue >= range.from) color = range.color;
  return color;
}

/** The angle between two hues, 0 to 180 degrees. */
function hueGap(a: number, b: number): number {
  const gap = Math.abs(a - b) % 360;
  return gap > 180 ? 360 - gap : gap;
}

function binOf(hue: number): number {
  return Math.min(BINS - 1, Math.floor(hue / BIN_DEGREES));
}

/** `counts` smoothed with `SMOOTH` around the circle. */
function smoothed(counts: Float64Array): Float64Array {
  const total = SMOOTH.reduce((sum, weight) => sum + weight, 0);
  const half = (SMOOTH.length - 1) / 2;
  const out = new Float64Array(BINS);
  for (let bin = 0; bin < BINS; bin++) {
    let sum = 0;
    for (const [k, weight] of SMOOTH.entries()) {
      sum += weight * (counts[(bin + k - half + BINS) % BINS] ?? 0);
    }
    out[bin] = sum / total;
  }
  return out;
}

/**
 * The bins where the smoothed count peaks at `floor` or more, in order,
 * after joining peaks with no real valley between them (`MAX_VALLEY`).
 */
function findPeaks(smooth: Float64Array, floor: number): number[] {
  const at = (bin: number): number => smooth[(bin + BINS) % BINS] ?? 0;
  const peaks: number[] = [];
  for (let bin = 0; bin < BINS; bin++) {
    if (at(bin) >= floor && at(bin) >= at(bin - 1) && at(bin) > at(bin + 1)) peaks.push(bin);
  }
  for (let joined = true; joined && peaks.length > 1;) {
    joined = false;
    for (const [p, peak] of peaks.entries()) {
      const next = peaks[(p + 1) % peaks.length] ?? peak;
      let valley = Math.min(at(peak), at(next));
      for (let bin = peak + 1; bin % BINS !== next; bin++) valley = Math.min(valley, at(bin));
      if (valley > MAX_VALLEY * Math.min(at(peak), at(next))) {
        // The lower peak is a bump on the higher one's side.
        peaks.splice(at(peak) < at(next) ? p : (p + 1) % peaks.length, 1);
        joined = true;
        break;
      }
    }
  }
  return peaks;
}

/** The colored ink of each cell that has some: its shade, depth and hue. */
interface ColorSamples {
  readonly count: number;
  /** Three channels per sample. */
  readonly rgb: Uint8Array;
  readonly depth: Uint16Array;
  readonly hue: Float32Array;
}

/**
 * One sample per level-map cell with colored ink: the middle shade of its
 * darkest pixels, so a cell on a stroke's edge still shows the ink more
 * than the paper.
 */
function colorSamples(light: RgbaImage, longEdge: number): ColorSamples {
  const scale = longEdge / Math.max(light.width, light.height);
  const width = Math.max(1, Math.round(light.width * scale));
  const height = Math.max(1, Math.round(light.height * scale));
  const xs = pixelRanges(width, light.width);
  const ys = pixelRanges(height, light.height);
  const { data } = light;
  const rgb = new Uint8Array(width * height * 3);
  const depth = new Uint16Array(width * height);
  const hue = new Float32Array(width * height);
  let count = 0;
  const pixels: number[] = [];
  for (let cy = 0; cy < height; cy++) {
    for (let cx = 0; cx < width; cx++) {
      pixels.length = 0;
      let deepest = 0;
      for (let y = ys[cy * 2] ?? 0; y < (ys[cy * 2 + 1] ?? 0); y++) {
        for (let x = xs[cx * 2] ?? 0; x < (xs[cx * 2 + 1] ?? 0); x++) {
          const i = (y * light.width + x) * 4;
          pixels.push(i);
          deepest = Math.max(deepest, depthAt(data, i));
        }
      }
      if (deepest < MIN_DEPTH) continue;
      pixels.sort((a, b) => depthAt(data, b) - depthAt(data, a));
      const ink = pixels.slice(0, Math.max(1, Math.round(pixels.length * INK_SHARE)));
      const shade: Shade = [
        middle(ink.map((i) => data[i] ?? 255)),
        middle(ink.map((i) => data[i + 1] ?? 255)),
        middle(ink.map((i) => data[i + 2] ?? 255)),
      ];
      const shadeDepth = 765 - shade[0] - shade[1] - shade[2];
      if (shadeDepth < MIN_DEPTH) continue;
      const color = hueAndChroma(shade);
      if (color.chroma < MIN_CHROMA) continue;
      rgb.set(shade, count * 3);
      depth[count] = shadeDepth;
      hue[count] = color.hue;
      count++;
    }
  }
  return { count, rgb, depth, hue };
}

/** How far the pixel at `i` is from white, summed over the channels. */
function depthAt(data: Uint8ClampedArray, i: number): number {
  return 765 - (data[i] ?? 255) - (data[i + 1] ?? 255) - (data[i + 2] ?? 255);
}

/** The middle of `values`, which it sorts. */
function middle(values: number[]): number {
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)] ?? 0;
}

/** An sRGB channel, 0 to 255, as linear light, 0 to 1. */
function linear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/**
 * A shade's hue (degrees, 0 to 360) and chroma in OKLab (Björn Ottosson,
 * 2020), where a marker's light and dark strokes keep nearly one hue.
 */
function hueAndChroma([r, g, b]: Shade): { readonly hue: number; readonly chroma: number } {
  const lr = linear(r);
  const lg = linear(g);
  const lb = linear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const hue = (Math.atan2(bb, a) * 180) / Math.PI;
  return { hue: hue < 0 ? hue + 360 : hue, chroma: Math.hypot(a, bb) };
}
