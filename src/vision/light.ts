import type { RgbaImage } from "./image";

/** Blocks across the page's long edge when estimating the paper's shade. */
const BLOCKS_ON_LONG_EDGE = 128;
/**
 * How far, in blocks, to look for bare paper around each block. A filled
 * shape narrower than about twice this (a quarter of the page's long edge)
 * still finds paper around it, so its own color is never taken for the
 * paper's.
 */
const PAPER_SEARCH_BLOCKS = 16;
/** Blocks of smoothing so the paper's shade has no visible steps. */
const SMOOTH_BLOCKS = 4;

/**
 * Evens out the light on a flattened page: shadows, a flash hot spot and a
 * yellow or blue cast. Each pixel is divided, channel by channel, by the
 * shade of bare paper around it, so paper comes out white and marker colors
 * come out the same whatever the light.
 *
 * The paper's shade near each point is the brightest block average within
 * `PAPER_SEARCH_BLOCKS`, smoothed.
 */
export function normalizeLight(page: RgbaImage): RgbaImage {
  const { width, height, data } = page;
  const block = Math.max(1, Math.round(Math.max(width, height) / BLOCKS_ON_LONG_EDGE));
  const columns = Math.ceil(width / block);
  const rows = Math.ceil(height / block);

  const out = new Uint8ClampedArray(data.length);
  for (let channel = 0; channel < 3; channel++) {
    const means = blockMeans(page, channel, block, columns, rows);
    const paper = boxBlur(
      maxFilter(means, columns, rows, PAPER_SEARCH_BLOCKS),
      columns,
      rows,
      SMOOTH_BLOCKS,
    );
    for (let y = 0; y < height; y++) {
      // Sample the block grid at the pixel's center, between block centers.
      const by = clampIndex((y + 0.5) / block - 0.5, rows);
      for (let x = 0; x < width; x++) {
        const bx = clampIndex((x + 0.5) / block - 0.5, columns);
        const white = Math.max(1, bilinear(paper, columns, rows, bx, by));
        const i = (y * width + x) * 4 + channel;
        out[i] = ((data[i] ?? 0) * 255) / white;
      }
    }
  }
  for (let i = 3; i < out.length; i += 4) out[i] = data[i] ?? 255;
  return { width, height, data: out };
}

function blockMeans(
  page: RgbaImage,
  channel: number,
  block: number,
  columns: number,
  rows: number,
): Float32Array {
  const sums = new Float32Array(columns * rows);
  const counts = new Uint32Array(columns * rows);
  for (let y = 0; y < page.height; y++) {
    const row = Math.floor(y / block) * columns;
    for (let x = 0; x < page.width; x++) {
      const b = row + Math.floor(x / block);
      sums[b] = (sums[b] ?? 0) + (page.data[(y * page.width + x) * 4 + channel] ?? 0);
      counts[b] = (counts[b] ?? 0) + 1;
    }
  }
  for (let b = 0; b < sums.length; b++) sums[b] = (sums[b] ?? 0) / Math.max(1, counts[b] ?? 1);
  return sums;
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
