/**
 * What the recipes are made with: noise, filters, slow movement, small sounds and limiters, on one channel (SP8c1 spec
 * §4.2). Ported from the trial's fast kit in its order of draws and operations. Two things make it fast: a filter on a
 * lap warms up for 0.25 s and no more, and a moving cutoff is read each 16 samples.
 *
 * Times are in seconds, places in samples, levels in dB, and a lap is a sound that closes on itself. What takes an `o`
 * to write on (`place`, `put`) gives it back; the rest give new samples.
 */
import { detCos, detExp, detLog, detPow, detSin, detTan, detTanh } from '../../core/detMath';
import type { Rand, Rate } from '../types';

const SIN = detSin;
const COS = detCos;
const EXP = detExp;
const LOG = detLog;
const POW = detPow;
const TAN = detTan;
const TANH = detTanh;

const TAU = 6.283185307179586;
/** ln 0.001: what has fallen 60 dB. */
const LN_60_DB = -6.908;
/** A moving cutoff is read each 16 samples. */
const STEP_MASK = 15;
/** No filter and no mode goes over this part of the rate. */
const TOP = 0.45;
const WARM_S = 0.25;
const SILENCE = 1e-12;

/** A number, or one a sample. */
type Moving = number | Float32Array;
interface Lap { readonly loop?: boolean }
interface Limit { readonly ceiling: number; readonly ms?: number; readonly loop?: boolean }

/** A factor from dB. */
export const db = (d: number): number => EXP(d * 0.11512925464970229);

export interface Kit {
  readonly rate: Rate;
  /** Samples in `s` seconds. */
  secs(s: number): number;
  rms(x: Float32Array): number;
  peak(x: Float32Array): number;
  gain(x: Float32Array, g: Moving): Float32Array;
  /** `to`: 0.1. */
  toRms(x: Float32Array, to?: number): Float32Array;
  /** Its peak at 1. */
  unit(x: Float32Array): Float32Array;
  /** The three noises are at 0.1 rms; pink and brown close on themselves. */
  white(n: number, r: Rand): Float32Array;
  pink(n: number, r: Rand): Float32Array;
  brown(n: number, r: Rand): Float32Array;
  /** 6 dB an octave; `type`: 'lp'. */
  onePole(x: Float32Array, hz: Moving, o?: Lap & { readonly type?: 'lp' | 'hp' }): Float32Array;
  /** 12 dB an octave; `q`: 0.707. */
  lp(x: Float32Array, hz: Moving, o?: Lap & { readonly q?: number }): Float32Array;
  hp(x: Float32Array, hz: Moving, o?: Lap & { readonly q?: number }): Float32Array;
  /** Its centre passes whole. */
  bp(x: Float32Array, hz: Moving, q: number, o?: Lap): Float32Array;
  /** Ringing modes, struck by `x`; `a`: 1. One over 0.45 of the rate is left out. */
  modal(x: Float32Array, modes: readonly { readonly f: number; readonly a?: number; readonly t60: number }[]): Float32Array;
  /** 0 to 1, round at both ends. */
  smooth(u: number): number;
  /** `attack`: 0.002, `t60`: 0.3. */
  decay(n: number, o?: { readonly attack?: number; readonly t60?: number }): Float32Array;
  /** Through the points [second, value], rounded. */
  points(n: number, list: readonly (readonly [number, number])[]): Float32Array;
  /** `in`: 0.001, `out`: 0.008. */
  fade(x: Float32Array, o?: { readonly in?: number; readonly out?: number }): Float32Array;
  /**
   * Slow movement from `lo` (0) to `hi` (1) on a lap, between `from` (0.05) and `to` (0.4) Hz. `pow` (1) bends it; `log`:
   * even in octaves.
   */
  drift(n: number, r: Rand, o?: {
    readonly from?: number; readonly to?: number; readonly lo?: number; readonly hi?: number; readonly pow?: number; readonly log?: boolean;
  }): Float32Array;
  /** The first `m` values of `c`, a lap, drawn straight over `n` samples. */
  draw(c: ArrayLike<number>, m: number, n: number): Float32Array;
  /** A gain for `gain`: dB from a curve, each 8 samples. */
  dbs(c: Float32Array, f: (v: number) => number): Float32Array;
  /** Adds `x` to the lap `o` from `at`, going round. `level`: 0 dB. */
  place(o: Float32Array, x: Float32Array, at?: number, level?: number): Float32Array;
  /** Adds `x` to `o` from `at`, cut at its ends. */
  put(o: Float32Array, x: Float32Array, at?: number, level?: number): Float32Array;
  /**
   * Random places in `n` samples, `rate` (5) a second and at least `minGap` (0) apart; where `amount` is less than 1, as
   * many fewer.
   */
  moments(n: number, r: Rand, o?: { readonly rate?: number; readonly minGap?: number; readonly amount?: Float32Array }): number[];
  /** A lap of small sounds picked from `bank`; `level`: [−12, 0] dB. */
  sow(n: number, r: Rand, bank: readonly Float32Array[], o: {
    readonly rate: number; readonly amount?: Float32Array; readonly level?: readonly [number, number];
  }): Float32Array;
  /** A breath of noise; `dur`: 0.03, `fc`: 2,000, `q`: 1. */
  puff(r: Rand, o?: { readonly dur?: number; readonly fc?: Moving; readonly q?: number }): Float32Array;
  /** Each with its gain, 1. The first gives the length. */
  add(...xs: readonly (readonly [x: Float32Array, g?: number])[]): Float32Array;
  many<T>(k: number, f: (i: number) => T): T[];
  /** `drive`: 1. */
  saturate(x: Float32Array, drive?: number): Float32Array;
  /** Far air on a lap: three all-pass lines, so the colour stays. `ms`: 31, 47, 71; `g`: 0.6. */
  smear(x: Float32Array, ms?: readonly number[], g?: number): Float32Array;
  /** Turns down what would pass `ceiling` (dBFS), smoothly and from before it; `ms` (5) of look-ahead. */
  limit(x: Float32Array, o: Limit): Float32Array;
  /** Both channels turned down together; `ms`: 4. */
  limitPair(x: readonly [Float32Array, Float32Array], o: Limit): [Float32Array, Float32Array];
}

const kits = new Map<Rate, Kit>();

/** The kit of a rate, made once. */
export function kitAt(rate: Rate): Kit {
  let k = kits.get(rate);
  if (k === undefined) kits.set(rate, k = makeKit(rate));
  return k;
}

function makeKit(rate: Rate): Kit {
  const secs = (s: number): number => Math.round(s * rate);
  /** Where a filter begins: on a lap, a little before the first sample. */
  const warm = (n: number, loop: boolean): number => (loop ? -Math.min(n, secs(WARM_S)) : 0);

  function rms(x: Float32Array): number {
    let e = 0;
    for (let i = 0; i < x.length; i++) e += x[i] * x[i];
    return Math.sqrt(e / x.length) || SILENCE;
  }
  function peak(x: Float32Array): number {
    let m = 0;
    for (let i = 0; i < x.length; i++) {
      const a = Math.abs(x[i]);
      if (a > m) m = a;
    }
    return m || SILENCE;
  }
  function gain(x: Float32Array, g: Moving): Float32Array {
    const y = new Float32Array(x.length);
    if (typeof g === 'number') for (let i = 0; i < y.length; i++) y[i] = x[i] * g;
    else for (let i = 0; i < y.length; i++) y[i] = x[i] * g[i];
    return y;
  }
  const toRms = (x: Float32Array, to = 0.1): Float32Array => gain(x, to / rms(x));
  const unit = (x: Float32Array): Float32Array => gain(x, 1 / peak(x));

  function white(n: number, r: Rand): Float32Array {
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = r() * 2 - 1;
    return toRms(x);
  }
  function pink(n: number, r: Rand): Float32Array {
    const w = white(n, r), y = new Float32Array(n);
    let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0;
    for (let i = -Math.min(n, 8192); i < n; i++) {
      const v = w[i < 0 ? i + n : i];
      a = 0.99886 * a + v * 0.0555179;
      b = 0.99332 * b + v * 0.0750759;
      c = 0.969 * c + v * 0.153852;
      d = 0.8665 * d + v * 0.3104856;
      e = 0.55 * e + v * 0.5329522;
      f = -0.7616 * f - v * 0.016898;
      if (i >= 0) y[i] = a + b + c + d + e + f + g + v * 0.5362;
      g = v * 0.115926;
    }
    return toRms(y);
  }
  const brown = (n: number, r: Rand): Float32Array => toRms(onePole(white(n, r), 30, { loop: true }));

  function onePole(x: Float32Array, hz: Moving, { type = 'lp', loop = false }: Lap & { readonly type?: 'lp' | 'hp' } = {}): Float32Array {
    const n = x.length, y = new Float32Array(n), low = type === 'lp';
    let s = 0, k = typeof hz === 'number' ? 1 - EXP(-TAU * hz / rate) : 0;
    for (let i = warm(n, loop); i < n; i++) {
      const j = i < 0 ? i + n : i;
      if (typeof hz !== 'number' && (i & STEP_MASK) === 0) k = 1 - EXP(-TAU * hz[j] / rate);
      s += k * (x[j] - s);
      if (i >= 0) y[i] = low ? s : x[j] - s;
    }
    return y;
  }
  function svf(x: Float32Array, type: 'lp' | 'hp' | 'bp', hz: Moving, q: number, loop: boolean): Float32Array {
    const n = x.length, y = new Float32Array(n), k = 1 / q;
    let z1 = 0, z2 = 0, a1 = 0, a2 = 0, a3 = 0;
    const tune = (f: number): void => {
      const g = TAN(Math.PI * Math.min(Math.max(f, 5), rate * TOP) / rate);
      a1 = 1 / (1 + g * (g + k));
      a2 = g * a1;
      a3 = g * a2;
    };
    if (typeof hz === 'number') tune(hz);
    for (let i = warm(n, loop); i < n; i++) {
      const j = i < 0 ? i + n : i;
      if (typeof hz !== 'number' && (i & STEP_MASK) === 0) tune(hz[j]);
      const v0 = x[j], v3 = v0 - z2, v1 = a1 * z1 + a2 * v3, v2 = z2 + a2 * z1 + a3 * v3;
      z1 = 2 * v1 - z1;
      z2 = 2 * v2 - z2;
      if (i >= 0) y[i] = type === 'lp' ? v2 : type === 'bp' ? k * v1 : v0 - k * v1 - v2;
    }
    return y;
  }
  const lp: Kit['lp'] = (x, hz, { q = 0.707, loop = false } = {}) => svf(x, 'lp', hz, q, loop);
  const hp: Kit['hp'] = (x, hz, { q = 0.707, loop = false } = {}) => svf(x, 'hp', hz, q, loop);
  const bp: Kit['bp'] = (x, hz, q, { loop = false } = {}) => svf(x, 'bp', hz, q, loop);

  const modal: Kit['modal'] = (x, modes) => {
    const n = x.length, y = new Float32Array(n);
    for (const { f, a = 1, t60 } of modes) {
      if (f > rate * TOP) continue;
      const r = EXP(LN_60_DB / (t60 * rate)), w = TAU * f / rate, b1 = 2 * r * COS(w), b2 = r * r, g = a * SIN(w);
      let y1 = 0, y2 = 0;
      for (let i = 0; i < n; i++) {
        const v = x[i] + b1 * y1 - b2 * y2;
        y2 = y1;
        y1 = v;
        y[i] += g * v;
      }
    }
    return y;
  };

  const smooth = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : 0.5 - 0.5 * COS(Math.PI * u));
  const decay: Kit['decay'] = (n, { attack = 0.002, t60 = 0.3 } = {}) => {
    const y = new Float32Array(n), m = Math.min(n, Math.ceil(attack * rate));
    for (let i = 0; i < m; i++) y[i] = smooth(i / rate / attack);
    const k = EXP(LN_60_DB / (t60 * rate));
    let v = EXP(LN_60_DB * (m / rate - attack) / t60);
    for (let i = m; i < n; i++) { y[i] = v; v *= k; }
    return y;
  };
  const points: Kit['points'] = (n, list) => {
    const y = new Float32Array(n);
    let k = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      while (k < list.length - 1 && t >= list[k + 1][0]) k++;
      if (t < list[0][0] || k === list.length - 1) { y[i] = list[k][1]; continue; }
      const [a, b] = list[k], [c, d] = list[k + 1];
      y[i] = b + (d - b) * smooth((t - a) / (c - a));
    }
    return y;
  };
  const fade: Kit['fade'] = (x, { in: a = 0.001, out: b = 0.008 } = {}) => {
    const n = x.length, y = x.slice(), m = Math.min(n, Math.ceil(a * rate)), w = Math.min(n, Math.ceil(b * rate));
    for (let i = 0; i < m; i++) y[i] *= smooth((i + 0.5) / (a * rate));
    for (let i = 0; i < w; i++) y[n - 1 - i] *= smooth((i + 0.5) / (b * rate));
    return y;
  };

  /** At most 16 waves that fit the lap, made 200 times a second. */
  const drift: Kit['drift'] = (n, r, { from = 0.05, to = 0.4, lo = 0, hi = 1, pow = 1, log = false } = {}) => {
    const lap = n / rate, k0 = Math.max(1, Math.round(from * lap)), k1 = Math.max(k0 + 1, Math.round(to * lap));
    let waves: number[] = [];
    for (let k = k0; k <= k1; k++) waves.push(k);
    if (waves.length > 16) waves = [...new Set(many(16, () => Math.round(r.log(k0, k1))))];
    const m = Math.max(64, Math.ceil(lap * 200)), c = new Float64Array(m);
    for (const k of waves) {
      const f = r(), a = 1 / Math.sqrt(k);
      for (let i = 0; i < m; i++) c[i] += a * SIN(TAU * (k * i / m + f));
    }
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < m; i++) {
      if (c[i] < min) min = c[i];
      if (c[i] > max) max = c[i];
    }
    for (let i = 0; i < m; i++) {
      const u = POW((c[i] - min) / (max - min), pow);
      c[i] = log ? lo * POW(hi / lo, u) : lo + (hi - lo) * u;
    }
    return draw(c, m, n);
  };
  const draw: Kit['draw'] = (c, m, n) => {
    const y = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = i * m / n, k = Math.floor(p), u = p - k;
      y[i] = c[k] + u * (c[(k + 1) % m] - c[k]);
    }
    return y;
  };
  const dbs: Kit['dbs'] = (c, f) => {
    const y = new Float32Array(c.length);
    let g = 0;
    for (let i = 0; i < y.length; i++) {
      if ((i & 7) === 0) g = db(f(c[i]));
      y[i] = g;
    }
    return y;
  };

  const place: Kit['place'] = (o, x, at = 0, level = 0) => {
    const g = db(level), n = o.length;
    let j = ((at % n) + n) % n;
    for (let i = 0; i < x.length; i++) {
      o[j] += x[i] * g;
      if (++j === n) j = 0;
    }
    return o;
  };
  const put: Kit['put'] = (o, x, at = 0, level = 0) => {
    const g = db(level), n = Math.min(o.length - at, x.length);
    for (let i = Math.max(0, -at); i < n; i++) o[at + i] += x[i] * g;
    return o;
  };
  const moments: Kit['moments'] = (n, r, { rate: perSecond = 5, minGap = 0, amount } = {}) => {
    const list: number[] = [], mean = Math.max(1 / perSecond - minGap, 1e-4);
    for (let t = r() * mean; ;) {
      const i = Math.floor(t * rate);
      if (i >= n) return list;
      if (amount === undefined || r() < amount[i]) list.push(i);
      t += minGap - LOG(1 - r()) * mean;
    }
  };
  const sow: Kit['sow'] = (n, r, bank, { rate: perSecond, amount, level = [-12, 0] }) => {
    const o = new Float32Array(n);
    for (const t of moments(n, r, { rate: perSecond, amount })) place(o, r.pick(bank), t, r.range(level[0], level[1]));
    return o;
  };
  const puff: Kit['puff'] = (r, { dur = 0.03, fc = 2000, q = 1 } = {}) => {
    const n = Math.max(8, secs(dur)), y = bp(white(n, r), fc, q);
    for (let i = 0; i < n; i++) y[i] *= smooth(i / n * 4) * smooth((n - i) / n * 1.35);
    return y;
  };
  const add: Kit['add'] = (...xs) => {
    const y = new Float32Array(xs[0][0].length);
    for (const [x, g = 1] of xs) for (let i = 0; i < y.length; i++) y[i] += x[i] * g;
    return y;
  };
  const many = <T>(k: number, f: (i: number) => T): T[] => Array.from({ length: k }, (_, i) => f(i));
  const saturate: Kit['saturate'] = (x, drive = 1) => {
    const k = 1 / TANH(drive), y = new Float32Array(x.length);
    for (let i = 0; i < y.length; i++) y[i] = TANH(x[i] * drive) * k;
    return y;
  };
  const smear: Kit['smear'] = (x, ms = [31, 47, 71], g = 0.6) => {
    const n = x.length;
    let y = x;
    for (const m of ms) {
      const d = secs(m / 1000), line = new Float32Array(d), o = new Float32Array(n);
      let p = 0;
      for (let i = -Math.min(n, secs(1)); i < n; i++) {
        const v = y[i < 0 ? i + n : i], z = line[p], w = v + g * z;
        line[p] = w;
        if (++p === d) p = 0;
        if (i >= 0) o[i] = z - g * w;
      }
      y = o;
    }
    return y;
  };

  /**
   * The gain that keeps `loud`, the largest of the channels, under `ceiling`: the least one needed within `ms` of each
   * sample, then its mean over as much: 1 where nothing within twice `ms` is over.
   */
  function turnDown(loud: Float32Array, { ceiling, ms, loop = false }: Limit & { readonly ms: number }): Float64Array {
    const n = loud.length, w = secs(ms / 1000), c = db(ceiling), m = n + 4 * w, span = 2 * w + 1;
    const need = new Float64Array(m).fill(1), line = new Int32Array(m), sum = new Float64Array(n + span), g = new Float64Array(n);
    for (let i = 0; i < m; i++) {
      const at = i - 2 * w, j = loop ? ((at % n) + n) % n : at;
      if (j >= 0 && j < n && loud[j] > c) need[i] = c / loud[j];
    }
    let head = 0, tail = 0; // `line` from head to tail: the places that may yet be the least, rising
    for (let i = 0; i < m; i++) {
      while (tail > head && need[line[tail - 1]] >= need[i]) tail--;
      line[tail++] = i;
      if (line[head] <= i - span) head++;
      if (i >= 2 * w) sum[i - 2 * w + 1] = sum[i - 2 * w] + need[line[head]];
    }
    for (let i = 0; i < n; i++) g[i] = (sum[i + span] - sum[i]) / span;
    return g;
  }
  const limit: Kit['limit'] = (x, { ceiling, ms = 5, loop }) => {
    const g = turnDown(x.map(Math.abs), { ceiling, ms, loop });
    return x.map((v, i) => v * g[i]);
  };
  const limitPair: Kit['limitPair'] = ([a, b], { ceiling, ms = 4, loop }) => {
    const g = turnDown(a.map((v, i) => Math.max(Math.abs(v), Math.abs(b[i]))), { ceiling, ms, loop });
    return [a.map((v, i) => v * g[i]), b.map((v, i) => v * g[i])];
  };

  return Object.freeze({
    rate, secs, rms, peak, gain, toRms, unit, white, pink, brown, onePole, lp, hp, bp, modal, smooth, decay, points, fade, drift,
    draw, dbs, place, put, moments, sow, puff, add, many, saturate, smear, limit, limitPair,
  });
}
