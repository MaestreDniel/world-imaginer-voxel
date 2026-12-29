/** The smaller levels of a tile, averaged in linear light (SP8a spec §4.4). */
import { byteOfLinear, LINEAR_OF_BYTE } from './palette';
import { N } from './sheet';

const LINEAR = LINEAR_OF_BYTE;
const BYTE = byteOfLinear;
const SIDE = N;

/** From this alpha on a pixel of a cutout tile is drawn. */
const DRAWN = 128;

/**
 * The tile's six levels, 32 × 32 to 1 × 1, the first the tile itself. Each comes from the one before, unrounded, two by
 * two pixels at a time. On a cutout tile a pixel's colour counts by its alpha, so clear pixels darken nothing, and every
 * level draws the same share of its pixels as the first, so thin shapes neither vanish nor fill in.
 */
export function mipLevels(rgba: Uint8Array, cutout: boolean): readonly Uint8Array[] {
  // Four numbers a pixel: r·w, g·w and b·w in linear light, and the alpha before any scaling; w = alpha / 255, or 1.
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
    if (cutout) keepShare(next, out, share);
    levels.push(out);
    above = next;
  }
  return levels;
}

/**
 * Scales the alphas of one level into `out`, so that the rounded share of its pixels is drawn and no other: those of
 * most alpha, the first of equals.
 */
function keepShare(next: Float64Array, out: Uint8Array, share: number): void {
  const pixels = next.length / 4;
  const order = Array.from({ length: pixels }, (_, i) => i).sort((i, j) => next[4 * j + 3]! - next[4 * i + 3]! || i - j);
  const keep = Math.round(share * pixels);
  const cut = keep === 0 ? 0 : next[4 * order[keep - 1]! + 3]!;
  const scale = cut > 0 ? DRAWN / cut : 1;
  order.forEach((i, rank) => {
    const alpha = Math.round(next[4 * i + 3]! * scale);
    out[4 * i + 3] = rank < keep ? Math.max(DRAWN, Math.min(255, alpha)) : Math.min(DRAWN - 1, alpha);
  });
}
