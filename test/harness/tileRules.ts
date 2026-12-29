/**
 * The measures of the tile rules (SP8a spec §2.4) on 32 × 32 RGBA tiles. A pixel counts when it is covered: every pixel
 * of an opaque tile, whose alpha is the tint mask and never under 128, and those with alpha ≥ 128 of a cutout tile.
 */
import { LINEAR_OF_BYTE } from '../../src/textures/painters/core/palette';

const N = 32;

const covered = (rgba: Uint8Array, i: number): boolean => rgba[4 * i + 3]! >= 128;

/** The mean over the covered pixels of `value` of each channel's byte. */
function mean(rgba: Uint8Array, cutout: boolean, value: (byte: number) => number): [number, number, number] {
  const sum: [number, number, number] = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < N * N; i++) {
    if (cutout && !covered(rgba, i)) continue;
    n++;
    for (let c = 0; c < 3; c++) sum[c]! += value(rgba[4 * i + c]!);
  }
  return [sum[0] / n, sum[1] / n, sum[2] / n];
}

/** The mean colour, 0-255 a channel. */
export function meanOf(rgba: Uint8Array, cutout: boolean): [number, number, number] {
  return mean(rgba, cutout, (b) => b);
}

/** The mean colour in linear light, 0-255 a channel: what the small mip levels show. */
export function linearMeanOf(rgba: Uint8Array, cutout: boolean): [number, number, number] {
  return mean(rgba, cutout, (b) => 255 * LINEAR_OF_BYTE[b]!);
}

/**
 * How far apart two variants are: the mean |a − b| over the channels of the pixels that at least one of them covers. A
 * hole against a covered pixel is a difference too; the hole holds its tile's mean colour (`toRgba`).
 */
export function pixelGap(a: Uint8Array, b: Uint8Array): number {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < N * N; i++) {
    if (!covered(a, i) && !covered(b, i)) continue;
    n++;
    for (let c = 0; c < 3; c++) sum += Math.abs(a[4 * i + c]! - b[4 * i + c]!);
  }
  return n === 0 ? 0 : sum / (3 * n);
}

/** The number of different colours. */
export function coloursOf(rgba: Uint8Array, cutout: boolean): number {
  const seen = new Set<number>();
  for (let i = 0; i < N * N; i++) {
    if (cutout && !covered(rgba, i)) continue;
    seen.add((rgba[4 * i]! << 16) | (rgba[4 * i + 1]! << 8) | rgba[4 * i + 2]!);
  }
  return seen.size;
}

/**
 * The step across the edge where `b` follows `a`, to the right ('x') or below ('y'), less what the rule allows: 1.2 × the
 * mean step between neighbours inside both, plus 0.5. Over 0 the joint shows. A step counts when both pixels are covered.
 */
export function edgeExcess(a: Uint8Array, b: Uint8Array, axis: 'x' | 'y'): number {
  // Along the axis one pixel is `step` further; line k starts at k × `line`.
  const [step, line] = axis === 'x' ? [1, N] : [N, 1];
  let across = 0, acrossN = 0, inside = 0, insideN = 0;
  const gap = (p: Uint8Array, i: number, q: Uint8Array, j: number): number =>
    Math.abs(p[4 * i]! - q[4 * j]!) + Math.abs(p[4 * i + 1]! - q[4 * j + 1]!) + Math.abs(p[4 * i + 2]! - q[4 * j + 2]!);
  for (let k = 0; k < N; k++) {
    const first = k * line, last = first + (N - 1) * step;
    if (covered(a, last) && covered(b, first)) { across += gap(a, last, b, first); acrossN += 3; }
    for (const p of [a, b]) for (let i = first; i !== last; i += step) {
      if (covered(p, i) && covered(p, i + step)) { inside += gap(p, i, p, i + step); insideN += 3; }
    }
  }
  return (acrossN === 0 ? 0 : across / acrossN) - (1.2 * (insideN === 0 ? 0 : inside / insideN) + 0.5);
}
