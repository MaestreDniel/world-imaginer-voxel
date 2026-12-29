/** Ramps: settling them on a target, tones of one colour, and palette indices to RGBA (SP8a spec §2.4, §4.4). */
import type { FlatColor } from '../../flatColors';

/** A tile's colours, by palette index. */
export type Ramp = readonly FlatColor[];

/** The index of a clear pixel. */
export const CLEAR = 255;

/** sRGB byte → linear light, 0 … 1. */
export const LINEAR_OF_BYTE: Float64Array = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  if (c <= 0.04045) { LINEAR_OF_BYTE[i] = c / 12.92; continue; }
  // x^2.4 = x² · y², with y the fifth root of x by Newton's steps.
  const x = (c + 0.055) / 1.055;
  let y = 1;
  for (let k = 0; k < 40; k++) y = (4 * y + x / (y * y * y * y)) / 5;
  LINEAR_OF_BYTE[i] = x * x * y * y;
}

/** The byte whose linear light is nearest. */
export function byteOfLinear(l: number): number {
  let lo = 0, hi = 255;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (LINEAR_OF_BYTE[mid]! < l) lo = mid + 1;
    else hi = mid;
  }
  // `lo` is the first byte at or over l (255 when none is).
  return lo > 0 && l - LINEAR_OF_BYTE[lo - 1]! < LINEAR_OF_BYTE[lo]! - l ? lo - 1 : lo;
}

/** How many pixels of the drawings hold each palette index; CLEAR ones are left out. */
function countsOf(drawings: readonly Uint8Array[]): Float64Array {
  const counts = new Float64Array(256);
  for (const px of drawings) for (const i of px) counts[i]!++;
  counts[CLEAR] = 0;
  return counts;
}

/** The mean colour of a ramp by those counts. */
function meanOf(ramp: Ramp, counts: Float64Array): [number, number, number] {
  const sum: [number, number, number] = [0, 0, 0];
  let n = 0;
  counts.forEach((count, i) => {
    if (count === 0) return;
    n += count;
    const colour = ramp[i]!;
    for (let c = 0; c < 3; c++) sum[c]! += count * colour[c]!;
  });
  return n === 0 ? sum : [sum[0] / n, sum[1] / n, sum[2] / n];
}

/** The ramp moved as a whole until the drawings' common mean is the target; CLEAR pixels do not count. */
export function settle(ramp: Ramp, drawings: readonly Uint8Array[], target: FlatColor): Ramp {
  const counts = countsOf(drawings);
  let out = ramp;
  // More than once, because a colour that stops at 0 or 255 leaves the mean short.
  for (let pass = 0; pass < 6; pass++) {
    const mean = meanOf(out, counts);
    const move = (v: number, c: 0 | 1 | 2): number => Math.max(0, Math.min(255, v + target[c] - mean[c]));
    out = out.map(([r, g, b]) => [move(r, 0), move(g, 1), move(b, 2)]);
  }
  return out.map(([r, g, b]) => [Math.round(r), Math.round(g), Math.round(b)]);
}

/** RGBA. Alpha by palette index, 128 when not given. CLEAR gets alpha 0 and the covered pixels' mean colour. */
export function toRgba(px: Uint8Array, ramp: Ramp, alpha: (i: number) => number = () => 128): Uint8Array {
  const out = new Uint8Array(4 * px.length);
  const [r, g, b] = meanOf(ramp, countsOf([px]));
  const clear: FlatColor = [Math.round(r), Math.round(g), Math.round(b)];
  px.forEach((i, p) => {
    out.set(i === CLEAR ? clear : ramp[i]!, 4 * p);
    out[4 * p + 3] = i === CLEAR ? 0 : alpha(i);
  });
  return out;
}

/** A tone of a colour: `lightness` is added to the cube root of its luminance; warmth −1 is cool, +1 warm. */
export type Tone = readonly [lightness: number, warmth: -1 | 0 | 1];

/** Tones of one colour, without OKLab. */
export function toneRamp(base: FlatColor, tones: readonly Tone[]): Ramp {
  const r = LINEAR_OF_BYTE[base[0]]!, g = LINEAR_OF_BYTE[base[1]]!, b = LINEAR_OF_BYTE[base[2]]!;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  let root = 1;
  for (let k = 0; k < 12; k++) root = (2 * root + luminance / (root * root)) / 3;
  return tones.map(([lightness, warmth]) => {
    const f = Math.max(0, (root + lightness) / root);
    const k = f * f * f;
    return [byteOfLinear(r * k * (1 + 0.03 * warmth)), byteOfLinear(g * k), byteOfLinear(b * k * (1 - 0.03 * warmth))];
  });
}
