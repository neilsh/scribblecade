import type { RgbaImage } from "./image";

/** Blocks across the page's long edge when estimating the paper's shade. */
const BLOCKS_ON_LONG_EDGE = 128;
/**
 * Each block's shade is this share of the way up its pixels' brightness, so
 * a thin stroke crossing a block barely darkens it.
 */
const BLOCK_PERCENTILE = 0.9;
/**
 * Neighboring blocks are the same bare paper when the darker is at least
 * this share of the brighter. A shadow darkens paper slowly, a few percent
 * a block, so the paper stays joined through it; a marker's edge is a sharp
 * step down, so a filled shape does not join the paper around it.
 */
const SAME_PAPER = 0.85;
/**
 * A block cut off from the main paper (say, paper inside a thick black
 * outline) still counts as paper if it is at least this share as bright as
 * the paper around it.
 */
const ISLAND_PAPER = 0.85;
/**
 * Each point takes the brightest paper within this many blocks, so the
 * paper's shade errs bright: faint ink edges stay dark enough to read.
 */
const HEADROOM_BLOCKS = 1;
/** Regions at least this share of the biggest one's size may be the paper. */
const BIG_REGION = 0.25;
/** Blocks of smoothing so the paper's shade has no visible steps. */
const SMOOTH_BLOCKS = 2;

/**
 * Evens out the light on a flattened page: shadows, a flash hot spot and a
 * yellow or blue cast. Each pixel is divided, channel by channel, by the
 * shade of bare paper around it, so paper comes out white and marker colors
 * come out the same whatever the light.
 *
 * To find bare paper, the page is cut into blocks, and blocks are joined to
 * their neighbors where the shade changes only a little between them. The
 * brightest of the biggest joined regions is the paper: a soft shadow is still part of it,
 * while a filled marker shape, whose edge is a sharp step, is not. Under ink,
 * the paper's shade is filled in from the paper blocks around it.
 */
export function normalizeLight(page: RgbaImage): RgbaImage {
  const { width, height, data } = page;
  const block = Math.max(1, Math.round(Math.max(width, height) / BLOCKS_ON_LONG_EDGE));
  const columns = Math.ceil(width / block);
  const rows = Math.ceil(height / block);

  const shades = [0, 1, 2].map((channel) => blockShades(page, channel, block, columns, rows));
  const paper = paperBlocks(shades, columns, rows);

  const out = new Uint8ClampedArray(data.length);
  for (let channel = 0; channel < 3; channel++) {
    const white = boxBlur(
      maxFilter(
        fillIn(shades[channel] ?? new Float32Array(columns * rows), paper, columns, rows),
        columns,
        rows,
        HEADROOM_BLOCKS,
      ),
      columns,
      rows,
      SMOOTH_BLOCKS,
    );
    for (let y = 0; y < height; y++) {
      // Sample the block grid at the pixel's center, between block centers.
      const by = clampIndex((y + 0.5) / block - 0.5, rows);
      for (let x = 0; x < width; x++) {
        const bx = clampIndex((x + 0.5) / block - 0.5, columns);
        const shade = Math.max(1, bilinear(white, columns, rows, bx, by));
        const i = (y * width + x) * 4 + channel;
        out[i] = ((data[i] ?? 0) * 255) / shade;
      }
    }
  }
  for (let i = 3; i < out.length; i += 4) out[i] = data[i] ?? 255;
  return { width, height, data: out };
}

/**
 * Which blocks are bare paper: the brightest big region of blocks joined where
 * neighbors are within `SAME_PAPER` of each other in every channel, plus any block nearly as
 * bright as that paper around it.
 */
function paperBlocks(shades: readonly Float32Array[], columns: number, rows: number): Uint8Array {
  const region = new Int32Array(columns * rows).fill(-1);
  const sizes: number[] = [];
  const sums: number[] = [];
  const stack: number[] = [];
  // Every channel must change only a little, so a pale marker fill whose
  // brightness is close to the paper's still differs in hue.
  const joined = (a: number, b: number) =>
    shades.every((shade) => {
      const va = shade[a] ?? 0;
      const vb = shade[b] ?? 0;
      return Math.min(va, vb) >= SAME_PAPER * Math.max(va, vb);
    });
  for (let seed = 0; seed < region.length; seed++) {
    if ((region[seed] ?? 0) >= 0) continue;
    const id = sizes.length;
    let size = 0;
    let sum = 0;
    region[seed] = id;
    stack.push(seed);
    while (stack.length > 0) {
      const b = stack.pop() ?? 0;
      size++;
      sum += shades.reduce((total, shade) => total + (shade[b] ?? 0), 0);
      const x = b % columns;
      const neighbors = [
        x > 0 ? b - 1 : -1,
        x < columns - 1 ? b + 1 : -1,
        b >= columns ? b - columns : -1,
        b + columns < region.length ? b + columns : -1,
      ];
      for (const n of neighbors) {
        if (n < 0 || (region[n] ?? 0) >= 0 || !joined(b, n)) continue;
        region[n] = id;
        stack.push(n);
      }
    }
    sizes.push(size);
    sums.push(sum);
  }
  // The paper is the brightest of the big regions, so a filled sky bigger
  // than the bare paper is still read as ink.
  const big = Math.max(...sizes) * BIG_REGION;
  let main = 0;
  sizes.forEach((size, id) => {
    const mean = (sums[id] ?? 0) / size;
    if (size >= big && mean > (sums[main] ?? 0) / (sizes[main] ?? 1)) main = id;
  });
  const paper = new Uint8Array(columns * rows);
  for (let b = 0; b < paper.length; b++) paper[b] = region[b] === main ? 1 : 0;

  // Paper cut off from the main region by a thick outline is still paper.
  const around = shades.map((shade) => fillIn(shade, paper, columns, rows));
  for (let b = 0; b < paper.length; b++) {
    const bright = shades.every(
      (shade, channel) => (shade[b] ?? 0) >= ISLAND_PAPER * (around[channel]?.[b] ?? 0),
    );
    if (bright) paper[b] = 1;
  }
  return paper;
}

/**
 * Keeps `values` on paper blocks and fills every other block from the paper
 * nearest it: ring by ring inward, each block takes the mean of its
 * already-known neighbors.
 */
function fillIn(
  values: Float32Array,
  paper: Uint8Array,
  columns: number,
  rows: number,
): Float32Array {
  const out = new Float32Array(values.length);
  const known = new Uint8Array(values.length);
  let frontier: number[] = [];
  for (let b = 0; b < values.length; b++) {
    if (paper[b]) {
      out[b] = values[b] ?? 0;
      known[b] = 1;
    } else {
      frontier.push(b);
    }
  }
  // No paper at all: leave the page as it is.
  if (frontier.length === values.length) return values;
  while (frontier.length > 0) {
    const next: number[] = [];
    const filled: [number, number][] = [];
    for (const b of frontier) {
      const x = b % columns;
      const y = Math.floor(b / columns);
      let sum = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= columns || ny >= rows) continue;
          const n = ny * columns + nx;
          if (!known[n]) continue;
          sum += out[n] ?? 0;
          count++;
        }
      }
      if (count > 0) filled.push([b, sum / count]);
      else next.push(b);
    }
    for (const [b, v] of filled) {
      out[b] = v;
      known[b] = 1;
    }
    frontier = next;
  }
  return out;
}

/** Each block's `BLOCK_PERCENTILE` shade in one channel. */
function blockShades(
  page: RgbaImage,
  channel: number,
  block: number,
  columns: number,
  rows: number,
): Float32Array {
  const shades = new Float32Array(columns * rows);
  const histogram = new Uint32Array(256);
  for (let by = 0; by < rows; by++) {
    for (let bx = 0; bx < columns; bx++) {
      histogram.fill(0);
      let count = 0;
      const yEnd = Math.min(page.height, (by + 1) * block);
      const xEnd = Math.min(page.width, (bx + 1) * block);
      for (let y = by * block; y < yEnd; y++) {
        for (let x = bx * block; x < xEnd; x++) {
          const v = page.data[(y * page.width + x) * 4 + channel] ?? 0;
          histogram[v] = (histogram[v] ?? 0) + 1;
          count++;
        }
      }
      let below = Math.floor(BLOCK_PERCENTILE * count);
      let v = 0;
      while (v < 255 && below >= (histogram[v] ?? 0)) {
        below -= histogram[v] ?? 0;
        v++;
      }
      shades[by * columns + bx] = v;
    }
  }
  return shades;
}

/** Largest value within `radius` of each cell, in both directions. */
function maxFilter(values: Float32Array, columns: number, rows: number, radius: number) {
  return separable(values, columns, rows, radius, (window) => Math.max(...window));
}

/** Mean within `radius` of each cell, in both directions. */
function boxBlur(values: Float32Array, columns: number, rows: number, radius: number) {
  return separable(
    values,
    columns,
    rows,
    radius,
    (window) => window.reduce((sum, v) => sum + v, 0) / window.length,
  );
}

/** Applies a 1D window reduction along rows, then along columns. */
function separable(
  values: Float32Array,
  columns: number,
  rows: number,
  radius: number,
  reduce: (window: number[]) => number,
): Float32Array {
  const across = new Float32Array(values.length);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const window: number[] = [];
      for (let k = Math.max(0, x - radius); k <= Math.min(columns - 1, x + radius); k++) {
        window.push(values[y * columns + k] ?? 0);
      }
      across[y * columns + x] = reduce(window);
    }
  }
  const out = new Float32Array(values.length);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const window: number[] = [];
      for (let k = Math.max(0, y - radius); k <= Math.min(rows - 1, y + radius); k++) {
        window.push(across[k * columns + x] ?? 0);
      }
      out[y * columns + x] = reduce(window);
    }
  }
  return out;
}

function clampIndex(value: number, size: number): number {
  return Math.min(size - 1, Math.max(0, value));
}

function bilinear(values: Float32Array, columns: number, rows: number, x: number, y: number) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(columns - 1, x0 + 1);
  const y1 = Math.min(rows - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const v00 = values[y0 * columns + x0] ?? 0;
  const v10 = values[y0 * columns + x1] ?? 0;
  const v01 = values[y1 * columns + x0] ?? 0;
  const v11 = values[y1 * columns + x1] ?? 0;
  const top = v00 + (v10 - v00) * fx;
  return top + (v01 + (v11 - v01) * fx - top) * fy;
}
