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

/**
 * Loudness by ITU-R BS.1770, in LUFS: the gated mean, and the loudest 0.4 s, which is a single sound's. One channel counts
 * as both speakers. A sound under 0.8 s is taken with 0.4 s of silence at each end. Silence is at about −121.
 */
export function loudness(x: readonly Float32Array[], rate: number): { integrated: number; max: number } {
  const channels = x.map((c) => toRate(c, rate, PLAYED)), n = channels[0]!.length;
  const width = 0.4 * PLAYED, hop = 0.1 * PLAYED, pad = n < 2 * width ? width : 0, whole = n + 2 * pad;
  const sum = new Float64Array(whole + 1);
  for (const c of channels.length === 1 ? [channels[0]!, channels[0]!] : channels) {
    let a1 = 0, a2 = 0, b1 = 0, b2 = 0, total = 0;
    for (let i = 0; i < whole; i++) {
      // The head's shelf, then the high-pass, at 48 kHz.
      const s = (c[i - pad] ?? 0) + HUSH + 1.69065929318241 * a1 - 0.73248077421585 * a2;
      const u = 1.53512485958697 * s - 2.69169618940638 * a1 + 1.19839281085285 * a2;
      a2 = a1;
      a1 = s;
      const w = u + 1.99004745483398 * b1 - 0.99007225036621 * b2, y = w - 2 * b1 + b2;
      b2 = b1;
      b1 = w;
      total += y * y;
      sum[i + 1]! += total;
    }
  }
  const powers: number[] = [];
  for (let i = 0; i + width <= whole; i += hop) powers.push((sum[i + width]! - sum[i]!) / width);
  const lufs = (p: number): number => -0.691 + 10 * Math.log10(Math.max(p, 1e-12));
  const mean = (list: readonly number[]): number => list.reduce((a, v) => a + v, 0) / (list.length || 1);
  const heard = powers.filter((p) => lufs(p) > -70), gate = mean(heard) / 10;
  return { integrated: lufs(mean(heard.filter((p) => p > gate))), max: lufs(Math.max(...powers)) };
}

/** Samples in one transform. */
const SIZE = 4096;
const HANN = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / SIZE));

/** The Fourier transform of `size` complex numbers, a power of 2, in place. */
export function fourier(size: number): (re: Float64Array, im: Float64Array) => void {
  const turnRe = Float64Array.from({ length: size / 2 }, (_, k) => Math.cos(2 * Math.PI * k / size));
  const turnIm = Float64Array.from({ length: size / 2 }, (_, k) => -Math.sin(2 * Math.PI * k / size));
  return (re, im) => {
    for (let i = 1, j = 0; i < size; i++) {
      let bit = size >> 1;
      for (; (j & bit) !== 0; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        const r = re[i]!, m = im[i]!;
        re[i] = re[j]!;
        im[i] = im[j]!;
        re[j] = r;
        im[j] = m;
      }
    }
    for (let half = 1; half < size; half <<= 1) {
      const step = size / (2 * half);
      for (let i = 0; i < size; i += 2 * half) for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half, c = turnRe[k * step]!, d = turnIm[k * step]!;
        const r = re[b]! * c - im[b]! * d, m = re[b]! * d + im[b]! * c;
        re[b] = re[a]! - r;
        im[b] = im[a]! - m;
        re[a]! += r;
        im[a]! += m;
      }
    }
  };
}
const transform = fourier(SIZE);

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
    for (let i = 0; i < SIZE; i++) {
      re[i] = (left![at + i] ?? 0) * HANN[i]!;
      im[i] = (right?.[at + i] ?? 0) * HANN[i]!;
    }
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

const largest = (x: Float32Array): number => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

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
