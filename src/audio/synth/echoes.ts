/**
 * The three echoes, as samples for the browser to convolve with (SP8c1 spec §4.4, §5.3): a tail of noise whose treble
 * dies first, and a few early bounces. Ported from the trial's `impulse`. How far under the dry sound they play, and the
 * high-pass before them, are the player's.
 */
import { detCos, detSin } from '../../core/detMath';
import type { EchoId, SoundKey } from '../keys';
import type { Rand } from '../types';
import type { Recipe } from './index';
import { kitAt, type Kit } from './kit';

const KIT = kitAt;
const COS = detCos;
const SIN = detSin;

const TAU = 6.283185307179586;

export interface Space {
  /** Seconds until the tail has fallen 60 dB: under 700 Hz, and over 3,000. Between them, their geometric mean. */
  readonly t60: number;
  readonly bright: number;
  /** ms before the tail. */
  readonly pre: number;
  /** A low-pass over it all, Hz. */
  readonly tone: number;
  /** The early bounces: ms, dB, pan (−1…1). */
  readonly echoes: readonly (readonly [ms: number, level: number, pan: number])[];
}

const SPACES: Readonly<Record<EchoId, Space>> = {
  tunnel: {
    t60: 0.5, bright: 0.28, pre: 2, tone: 5000,
    echoes: [[5.5, -3, -0.5], [9, -5, 0.5], [12.5, -7, -0.3], [18, -9, 0.4], [26, -12, 0]],
  },
  cave: { t60: 2.2, bright: 0.8, pre: 20, tone: 3800, echoes: [[27, -7, -0.7], [43, -9, 0.6], [68, -11, 0.1]] },
  air: { t60: 1, bright: 0.35, pre: 12, tone: 3600, echoes: [[60, -14, -0.6], [110, -17, 0.6]] },
};

/** The root of the sum of squares. */
function norm(x: Float32Array): number {
  let e = 0;
  for (let i = 0; i < x.length; i++) e += x[i] * x[i];
  return Math.sqrt(e);
}

/**
 * A place's answer to one click, left and right, `pre` and `t60` long. Each side has a gain of 1 between 200 and 2,000
 * Hz, so that a steady sound comes back about as loud as it went in.
 */
export function impulse(k: Kit, space: Space, r: Rand): [Float32Array, Float32Array] {
  const n = k.secs(space.t60 + space.pre / 1000), pre = k.secs(space.pre / 1000);
  const fall = (t60: number): Float32Array => k.decay(n - pre, { attack: 0, t60 });
  const slow = fall(space.t60), middle = fall(Math.sqrt(space.t60 * space.bright)), fast = fall(space.bright);
  const side = (name: string): Float32Array => {
    const w = k.white(n, r.fork(name)), low = k.lp(w, 700), high = k.hp(w, 3000), y = new Float32Array(n);
    for (let i = pre; i < n; i++) {
      const j = i - pre;
      y[i] = (low[i] * slow[j] + (w[i] - low[i] - high[i]) * middle[j] + high[i] * fast[j]) * k.smooth(j / k.rate / 0.03);
    }
    return k.gain(y, 1 / norm(y));
  };
  const left = side('0'), right = side('1');
  // A bounce is a smear of 2 ms, not a click.
  const smear = k.decay(k.secs(0.004), { attack: 0.0005, t60: 0.004 }), bounce = k.gain(smear, 1 / norm(smear));
  for (const [ms, level, pan] of space.echoes) {
    const at = k.secs(ms / 1000), turn = (pan + 1) * Math.PI / 4;
    k.put(left, k.gain(bounce, COS(turn)), at, level);
    k.put(right, k.gain(bounce, SIN(turn)), at, level);
  }
  const click = new Float32Array(k.secs(0.25));
  click[0] = 1;
  const heard = (x: Float32Array): number => norm(k.hp(k.lp(x, 2000), 200));
  const whole = heard(click);
  const finish = (x: Float32Array): Float32Array => {
    const y = k.hp(k.lp(x, space.tone), 90);
    return k.fade(k.gain(y, whole / heard(y)), { in: 0.0005, out: 0.05 });
  };
  return [finish(left), finish(right)];
}

/** The fast Fourier transform of `re` and `im` in place; their length is a power of two. */
function transform(re: Float64Array, im: Float64Array): void {
  const size = re.length, turnRe = new Float64Array(size / 2), turnIm = new Float64Array(size / 2);
  for (let k = 0; k < size / 2; k++) {
    turnRe[k] = COS(TAU * k / size);
    turnIm[k] = -SIN(TAU * k / size);
  }
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; (j & bit) !== 0; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i >= j) continue;
    const a = re[i], b = im[i];
    re[i] = re[j];
    im[i] = im[j];
    re[j] = a;
    im[j] = b;
  }
  for (let half = 1; half < size; half *= 2) {
    const step = size / (2 * half);
    for (let from = 0; from < size; from += 2 * half) for (let k = 0; k < half; k++) {
      const a = from + k, b = a + half, c = turnRe[k * step], d = turnIm[k * step];
      const x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c;
      re[b] = re[a] - x;
      im[b] = im[a] - y;
      re[a] += x;
      im[a] += y;
    }
  }
}

/** The first `n` samples of what comes back of `x` from a place, left and right: for a sound that carries its own echo. */
export function through(x: Float32Array, [left, right]: readonly [Float32Array, Float32Array], n: number): [Float32Array, Float32Array] {
  let size = 1;
  while (size < x.length + n) size *= 2;
  const re = new Float64Array(size), im = new Float64Array(size), hRe = new Float64Array(size), hIm = new Float64Array(size);
  re.set(x.subarray(0, n));
  // The two sides as one complex signal: what is real comes back with the left as its real part.
  hRe.set(left.subarray(0, n));
  hIm.set(right.subarray(0, n));
  transform(re, im);
  transform(hRe, hIm);
  for (let k = 0; k < size; k++) {
    const a = re[k], b = im[k];
    re[k] = a * hRe[k] - b * hIm[k];
    im[k] = -(a * hIm[k] + b * hRe[k]); // the conjugate: the transform is then the inverse
  }
  transform(re, im);
  const l = new Float32Array(n), r = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    l[i] = re[i] / size;
    r[i] = -im[i] / size;
  }
  return [l, r];
}

const echo = (id: EchoId): readonly [SoundKey, { readonly variants: number; readonly make: Recipe }] =>
  [`echo.${id}`, { variants: 1, make: (r) => ({ rate: 48000, channels: impulse(KIT(48000), SPACES[id], r) }) }];

/** Their rows in `RECIPES`. */
export const ECHO_RECIPES = [echo('tunnel'), echo('cave'), echo('air')] as const;
