/**
 * What a sound measures (SP8c1 spec §8.2): its loudness, its thirds of an octave, its peak and its faults. `x` is a list
 * of one or two channels. It imports nothing, so that plain Node loads it too: the tool outside the repository that takes
 * the chosen sounds' figures measures with the same code.
 */

/** Hz: the middles of the thirds of an octave that are compared. */
export const THIRDS: readonly number[] = [
  63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000,
];

/** Where the weighting and the thirds are taken: what Chrome plays at. */
const PLAYED = 48000;

/** `x` at another rate by a straight line between its samples, as Chrome plays it; past the last sample, that one. */
export function toRate(x: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return x;
  const y = new Float32Array(Math.round(x.length * to / from)), last = x.length - 1;
  for (let i = 0; i < y.length; i++) {
    const p = i * from / to, k = Math.min(last, Math.floor(p)), a = x[k]!;
    y[i] = a + (p - k) * (x[Math.min(last, k + 1)]! - a);
  }
  return y;
}

/** Nothing beside any sound: it keeps the filters' tails, in a long silence, out of the numbers near 0 that a CPU is slow at. */
const HUSH = 1e-30;

/** Samples: 0.1 s, a step of the loudness's 0.4 s. */
const HOP = 0.1 * PLAYED;
/**
 * The energy of two channels together in the `HOP` samples from `at` on, as the head hears them: its shelf, then the
 * high-pass, at 48 kHz. `z`: the four numbers each channel's filters keep. Side by side they take little longer than one.
 */
function energy(a: Float32Array, b: Float32Array, at: number, z: Float64Array): number {
  let [a1, a2, a3, a4, b1, b2, b3, b4] = z as unknown as [number, number, number, number, number, number, number, number], sum = 0;
  for (let i = at; i < at + HOP; i++) {
    const x = a[i]! + HUSH, u = 1.53512485958697 * x + a1, v = u + a3;
    a1 = 1.69065929318241 * u - 2.69169618940638 * x + a2;
    a2 = 1.19839281085285 * x - 0.73248077421585 * u;
    a3 = 1.99004745483398 * v - 2 * u + a4;
    a4 = u - 0.99007225036621 * v;
    const X = b[i]! + HUSH, U = 1.53512485958697 * X + b1, V = U + b3;
    b1 = 1.69065929318241 * U - 2.69169618940638 * X + b2;
    b2 = 1.19839281085285 * X - 0.73248077421585 * U;
    b3 = 1.99004745483398 * V - 2 * U + b4;
    b4 = U - 0.99007225036621 * V;
    sum += v * v + V * V;
  }
  z.set([a1, a2, a3, a4, b1, b2, b3, b4]);
  return sum;
}

/**
 * Loudness by ITU-R BS.1770, in LUFS: the gated mean, and the loudest 0.4 s, which is a single sound's. One channel counts
 * as both speakers. A sound under 0.8 s is taken with 0.4 s of silence at each end. Silence is at about −121.
 */
export function loudness(x: readonly Float32Array[], rate: number): { integrated: number; max: number } {
  const n = Math.round(x[0]!.length * PLAYED / rate), pad = n < 8 * HOP ? 4 * HOP : 0;
  const [left, right = left] = x.map((c) => {
    const y = toRate(c, rate, PLAYED);
    if (pad === 0) return y;
    const wide = new Float32Array(n + 2 * pad);
    wide.set(y, pad);
    return wide;
  });
  const z = new Float64Array(8), steps = Array.from({ length: Math.floor(left!.length / HOP) }, (_, i) => energy(left!, right!, i * HOP, z));
  const powers = steps.slice(3).map((e, i) => (e + steps[i]! + steps[i + 1]! + steps[i + 2]!) / (4 * HOP));
  const lufs = (p: number): number => -0.691 + 10 * Math.log10(Math.max(p, 1e-12));
  const mean = (list: readonly number[]): number => list.reduce((a, v) => a + v, 0) / (list.length || 1);
  const heard = powers.filter((p) => lufs(p) > -70), gate = mean(heard) / 10;
  return { integrated: lufs(mean(heard.filter((p) => p > gate))), max: lufs(Math.max(...powers)) };
}

/** Samples in one transform. */
const SIZE = 4096;
const HANN = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / SIZE));

/** The Fourier transform of `size` complex numbers, a power of 2, in place. Two halvings at a time: half the passes over the numbers. */
export function fourier(size: number): (re: Float64Array, im: Float64Array) => void {
  const swaps: number[] = [];
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; (j & bit) !== 0; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) swaps.push(i, j);
  }
  const pairs = Int32Array.from(swaps), odd = (Math.log2(size) & 1) === 1;
  // For each pass from quarters of `part`, the turns by k, 2k and 3k of its 4·part, one after another.
  const passes: { readonly part: number; readonly turns: Float64Array }[] = [];
  for (let part = odd ? 2 : 1; part < size; part *= 4) {
    const turns = new Float64Array(6 * part);
    for (let k = 0; k < part; k++) for (let m = 1; m <= 3; m++) {
      const angle = 2 * Math.PI * m * k / (4 * part);
      turns[6 * k + 2 * m - 2] = Math.cos(angle);
      turns[6 * k + 2 * m - 1] = -Math.sin(angle);
    }
    passes.push({ part, turns });
  }
  return (re, im) => {
    for (let n = 0; n < pairs.length; n += 2) {
      const i = pairs[n]!, j = pairs[n + 1]!, r = re[i]!, m = im[i]!;
      re[i] = re[j]!;
      im[i] = im[j]!;
      re[j] = r;
      im[j] = m;
    }
    if (odd) for (let a = 0; a < size; a += 2) {
      const r = re[a + 1]!, m = im[a + 1]!;
      re[a + 1] = re[a]! - r;
      im[a + 1] = im[a]! - m;
      re[a]! += r;
      im[a]! += m;
    }
    for (const { part, turns } of passes) quarters(re, im, size, part, turns);
  };
}
/** Joins each four neighbouring transforms of `part` numbers into one; the two in the middle lie in the other order. */
function quarters(re: Float64Array, im: Float64Array, size: number, part: number, turns: Float64Array): void {
  for (let from = 0; from < size; from += 4 * part) for (let k = 0, t = 0; k < part; k++, t += 6) {
    const a = from + k, b = a + part, c = b + part, d = c + part;
    const r1 = re[b]!, m1 = im[b]!, r2 = re[c]!, m2 = im[c]!, r3 = re[d]!, m3 = im[d]!;
    const u1 = turns[t]!, v1 = turns[t + 1]!, u2 = turns[t + 2]!, v2 = turns[t + 3]!, u3 = turns[t + 4]!, v3 = turns[t + 5]!;
    const br = r1 * u2 - m1 * v2, bm = r1 * v2 + m1 * u2;
    const cr = r2 * u1 - m2 * v1, cm = r2 * v1 + m2 * u1;
    const dr = r3 * u3 - m3 * v3, dm = r3 * v3 + m3 * u3;
    const ar = re[a]!, am = im[a]!, r = ar + br, m = am + bm, p = ar - br, q = am - bm;
    const sr = cr + dr, sm = cm + dm, tr = cr - dr, tm = cm - dm;
    re[a] = r + sr;
    im[a] = m + sm;
    re[b] = p + tm;
    im[b] = q - tr;
    re[c] = r - sr;
    im[c] = m - sm;
    re[d] = p - tm;
    im[d] = q + tr;
  }
}
const transform = fourier(SIZE);

/** `x` from `at` on, under the window; silence past its ends. */
function windowed(x: Float32Array, at: number, out: Float64Array): void {
  const from = Math.max(0, -at), to = Math.min(SIZE, x.length - at);
  out.fill(0, 0, from);
  for (let i = from; i < to; i++) out[i] = x[at + i]! * HANN[i]!;
  out.fill(0, Math.max(0, to));
}

/**
 * The level in each of `THIRDS`, dB, as the mean of the channels' power. A sound under 2 s is taken with silence round it,
 * so that each of its samples weighs the same wherever it lies; its level then falls with its length, its shape does not.
 */
export function thirds(x: readonly Float32Array[], rate: number): number[] {
  const [left, right] = x.map((c) => toRate(c, rate, PLAYED)), n = left!.length, short = n < 2 * PLAYED;
  const hop = short ? SIZE / 4 : SIZE / 2, first = short ? hop - SIZE : 0, end = short ? n : n - SIZE + 1;
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE), power = new Float64Array(SIZE / 2);
  let frames = 0;
  for (let at = first; at < end; at += hop, frames++) {
    // Two real signals in one transform: the powers of bins k and SIZE − k add up to twice the two signals' at k.
    windowed(left!, at, re);
    if (right === undefined) im.fill(0); else windowed(right, at, im);
    transform(re, im);
    for (let k = 1; k < SIZE / 2; k++) power[k]! += re[k]! ** 2 + im[k]! ** 2 + re[SIZE - k]! ** 2 + im[SIZE - k]! ** 2;
  }
  // 0.375: the mean of the window's square. So the bins add up to the mean square of the samples.
  const scale = 1 / (Math.max(1, frames) * SIZE * SIZE * 0.375 * x.length), hz = PLAYED / SIZE;
  return THIRDS.map((f) => {
    const from = f * 2 ** (-1 / 6), to = f * 2 ** (1 / 6);
    let p = 0;
    // A bin on the edge gives the part of it that lies inside.
    for (let k = Math.round(from / hz); k <= Math.round(to / hz); k++) {
      p += power[k]! * Math.max(0, Math.min((k + 0.5) * hz, to) - Math.max((k - 0.5) * hz, from)) / hz;
    }
    return 10 * Math.log10(Math.max(p * scale, 1e-20));
  });
}

/** NaN when it holds one. */
function largest(x: Float32Array): number {
  let m = 0;
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i]!);
    if (!(a <= m)) m = a;
    if (a !== a) return a;
  }
  return m;
}

/** The largest sample of all channels, dBFS. */
export function peakDb(x: readonly Float32Array[]): number {
  return 20 * Math.log10(Math.max(...x.map(largest)));
}

/** No sound goes over this, dBFS. */
const PEAK = -7;
/** The most a constant offset and a silent end may be, of 1. */
const STILL = 1e-3;

/**
 * What no sound may have, by name, on one channel: 'not finite', alone; 'peak' over −7 dBFS; 'offset', a mean over 1e-3;
 * 'ends', a single sound's first or last sample over 1e-3; 'seam', a lap whose step from last to first is larger than
 * every step inside.
 */
export function faults(x: Float32Array, { loop }: { loop: boolean }): string[] {
  if (!x.every(Number.isFinite)) return ['not finite'];
  const list: string[] = [], first = x[0] ?? 0, last = x[x.length - 1] ?? 0;
  if (peakDb([x]) > PEAK) list.push('peak');
  if (Math.abs(x.reduce((a, v) => a + v, 0) / x.length) > STILL) list.push('offset');
  if (!loop) {
    if (Math.max(Math.abs(first), Math.abs(last)) > STILL) list.push('ends');
    return list;
  }
  let step = 0;
  for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i]! - x[i - 1]!));
  if (Math.abs(first - last) > step) list.push('seam');
  return list;
}
