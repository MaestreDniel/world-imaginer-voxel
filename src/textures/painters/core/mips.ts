/** The smaller levels of a tile, averaged in linear light (SP8a spec §4.4). */
import { byteOfLinear, LINEAR_OF_BYTE } from './palette';
import { N } from './sheet';

const LINEAR = LINEAR_OF_BYTE;
const BYTE = byteOfLinear;
const SIDE = N;

/** From this alpha on a pixel of a cutout tile is drawn. */
const DRAWN = 128;

/** The least side of a level that draws a pane's frame whole; on a smaller one the frame would cover the pane. */
const FRAMED_FROM = 8;

/**
 * The tile's six levels, 32 × 32 to 1 × 1, the first the tile itself. Each comes from the one before, unrounded, two by
 * two pixels at a time. On a cutout tile a pixel's colour counts by its alpha, so clear pixels darken nothing, and every
 * level draws the same share of its pixels as the first, so thin shapes neither vanish nor fill in. A framed pane may
 * draw more at 8 × 8 (`keepShare`).
 */
export function mipLevels(rgba: Uint8Array, cutout: boolean): readonly Uint8Array[] {
  // Four numbers a pixel: r·w, g·w and b·w in linear light, and the averaged alpha; w = alpha / 255, or 1.
  let above = new Float64Array(rgba.length);
  const total: [number, number, number] = [0, 0, 0];
  let weight = 0, drawn = 0;
  for (let p = 0; p < rgba.length; p += 4) {
    const alpha = rgba[p + 3]!;
    const w = cutout ? alpha / 255 : 1;
    for (let c = 0; c < 3; c++) {
      above[p + c] = LINEAR[rgba[p + c]!]! * w;
      total[c]! += above[p + c]!;
    }
    above[p + 3] = alpha;
    weight += w;
    if (alpha >= DRAWN) drawn++;
  }
  /** What a pixel of weight 0 takes: the tile's mean covered colour. */
  const mean = total.map((sum) => (weight > 0 ? BYTE(sum / weight) : 0));
  const share = drawn / (SIDE * SIDE);
  const framed = cutout && 2 * share < 1 && ringDrawn(rgba);

  const levels = [rgba];
  for (let m = SIDE / 2; m >= 1; m /= 2) {
    const next = new Float64Array(4 * m * m);
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) for (let c = 0; c < 4; c++) {
      const p = 4 * (4 * m * y + 2 * x) + c; // the upper left of the four; a row above is 2m pixels
      next[4 * (m * y + x) + c] = (above[p]! + above[p + 4]! + above[p + 8 * m]! + above[p + 8 * m + 4]!) / 4;
    }
    const out = new Uint8Array(next.length);
    for (let p = 0; p < next.length; p += 4) {
      const w = cutout ? next[p + 3]! / 255 : 1;
      for (let c = 0; c < 3; c++) out[p + c] = w > 0 ? BYTE(next[p + c]! / w) : mean[c]!;
      out[p + 3] = Math.round(next[p + 3]!);
    }
    if (cutout) keepShare(next, out, share, framed && m >= FRAMED_FROM);
    levels.push(out);
    above = next;
  }
  return levels;
}

/** Whether every outermost pixel of the tile is drawn. */
function ringDrawn(rgba: Uint8Array): boolean {
  for (let i = 0; i < SIDE; i++) {
    for (const p of [i, SIDE * (SIDE - 1) + i, SIDE * i, SIDE * i + SIDE - 1]) if (rgba[4 * p + 3]! < DRAWN) return false;
  }
  return true;
}

/**
 * Writes the alphas of one level into `out`: 255 on the rounded share of its pixels, those of most alpha, the first of
 * equals, and 0 on the others. Nothing between: the GPU blends neighbours before the shader discards under one half, so
 * a pixel kept at just 128 would vanish beside a clear one.
 *
 * On a framed pane the top row and the left column come first and are always whole. The share has no room for all four
 * sides, and panes stand side by side, so one line at each joint still draws the grid.
 */
function keepShare(next: Float64Array, out: Uint8Array, share: number, framed: boolean): void {
  const pixels = next.length / 4, m = Math.sqrt(pixels);
  const line = (i: number): number => (framed && (i < m || i % m === 0) ? 1 : 0);
  const order = Array.from({ length: pixels }, (_, i) => i)
    .sort((i, j) => line(j) - line(i) || next[4 * j + 3]! - next[4 * i + 3]! || i - j);
  const keep = Math.max(Math.round(share * pixels), framed ? 2 * m - 1 : 0);
  order.forEach((i, rank) => { out[4 * i + 3] = rank < keep ? 255 : 0; });
}
