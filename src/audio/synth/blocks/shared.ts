/**
 * What the blocks' and the fluids' recipes are made with (SP8c1 spec §4.2): blows, ringing bodies, breaths, crumbs and
 * bubbles, on one channel at 48 kHz. Ported from the three originals in their order of draws. Times are in seconds, blows'
 * lengths in ms, levels in dB.
 */
import { detCos, detExp, detSin } from '../../../core/detMath';
import { BLOCK_ACTS, BLOCK_KEY, variantsOf, type BlockAct, type SoundKey, type SoundSet } from '../../keys';
import type { Rand } from '../../types';
import type { Recipe } from '../index';
import { db, kitAt, type Kit } from '../kit';

const ACTS = BLOCK_ACTS;
const KEY = BLOCK_KEY;
const SIN = detSin;
const COS = detCos;
const EXP = detExp;
const DB = db;
const KIT = kitAt;
const VARIANTS = variantsOf;

const TAU = 6.283185307179586;

/** A level, a factor, at each second. */
export type Curve = (t: number) => number;
/** A blow: when, how many ms, how strong (1). Long is dull, short is bright. */
export type Blow = readonly [at: number, ms: number, a?: number];
/** A mode of a body: Hz, level, seconds to fall 60 dB. */
export type Mode = readonly [f: number, a: number, t60: number];
type Range = readonly [number, number];

/** A sound of a block before `finish`. `p`: its pitch, a factor. */
export type Act = (k: Kit, r: Rand, p: number) => Float32Array;

/** Layers with their levels, 0 dB. */
export function sum(n: number, list: readonly (readonly [x: Float32Array, level?: number])[]): Float32Array {
  const y = new Float32Array(n);
  for (const [x, level = 0] of list) {
    const g = DB(level), m = Math.min(n, x.length);
    for (let i = 0; i < m; i++) y[i] += x[i] * g;
  }
  return y;
}

/** Up from `a` to `m`, down to `b`. */
export const hump = (a: number, m: number, b: number): Curve => (t) =>
  (t < a || t > b ? 0 : t < m ? SIN((t - a) / (m - a) * Math.PI / 2) : COS((t - m) / (b - m) * Math.PI / 2));

/** Up in `up` seconds from `at`, then down 60 dB in `t60`. */
export const hit = (at: number, up: number, t60: number): Curve => (t) =>
  (t < at ? 0 : Math.min(1, (t - at) / up) * EXP(-6.9 * Math.max(0, t - at - up) / t60));

/** A curve, one value a sample. */
export function env(k: Kit, n: number, f: Curve): Float32Array {
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) y[i] = f(i / k.rate);
  return y;
}

/** `x` under a curve. */
export const breath = (k: Kit, x: Float32Array, f: Curve): Float32Array => k.gain(x, env(k, x.length, f));

/** `x` from `at` on, as long as it was. */
export function late(k: Kit, x: Float32Array, at: number): Float32Array {
  const y = new Float32Array(x.length), s = k.secs(at);
  y.set(x.subarray(0, x.length - s), s);
  return y;
}

/** A sine whose Hz are `f`'s. */
function sine(k: Kit, f: Float32Array): Float32Array {
  const y = new Float32Array(f.length);
  let turns = 0;
  for (let i = 0; i < y.length; i++) {
    y[i] = SIN(TAU * turns);
    turns += f[i] / k.rate;
    if (turns >= 1) turns -= 1;
  }
  return y;
}

/** A low blow: a tone that falls from `f0` to `f1` Hz. */
export function thump(k: Kit, n: number, o: { readonly f0: number; readonly f1: number; readonly t60: number; readonly at?: number }): Float32Array {
  const f = env(k, n, (t) => o.f1 + (o.f0 - o.f1) * EXP(-t / 0.018));
  return late(k, k.gain(sine(k, f), k.decay(n, { attack: 0.004, t60: o.t60 })), o.at ?? 0);
}

/** A short burst of noise round `fc` Hz. */
export function burst(k: Kit, n: number, r: Rand, o: {
  readonly fc: number; readonly t60: number; readonly q?: number; readonly attack?: number; readonly at?: number;
}): Float32Array {
  const x = k.gain(k.bp(k.white(n, r), o.fc, o.q ?? 0.6), k.decay(n, { attack: o.attack ?? 0.002, t60: o.t60 }));
  return late(k, k.gain(x, 5), o.at ?? 0);
}

/** Soft hammers: each a smooth pulse whose samples add up to its strength. */
export function taps(k: Kit, n: number, list: readonly Blow[]): Float32Array {
  const x = new Float32Array(n);
  for (const [at, ms, a = 1] of list) {
    const m = Math.max(3, k.secs(ms / 1000)), s = k.secs(at);
    for (let i = 0; i < m && s + i < n; i++) x[s + i] += a / m * (1 - COS(TAU * (i + 0.5) / m));
  }
  return x;
}

/** Blows with some grit in them: over each pulse, noise four times as long that dies away. */
export function rough(k: Kit, n: number, r: Rand, list: readonly Blow[]): Float32Array {
  const x = taps(k, n, list.map(([at, ms, a = 1]) => [at, ms, a * 0.6]));
  for (const [at, ms, a = 1] of list) {
    const m = k.secs(ms * 4 / 1000), s = k.secs(at), g = a * 1.5 / Math.sqrt(m) * 0.25;
    for (let i = 0; i < m && s + i < n; i++) x[s + i] += g * (r() * 2 - 1) * (1 - i / m) * (1 - i / m);
  }
  return x;
}

/**
 * A body struck by `x`: its modes moved by one ratio `p`, and each by up to `loose` of itself, as another place is struck.
 * `level`: between which factors the level of each mode falls.
 */
export function body(
  k: Kit, x: Float32Array, r: Rand, p: number, modes: readonly Mode[], o: { readonly loose?: number; readonly level: Range },
): Float32Array {
  const loose = o.loose ?? 0.03;
  return k.modal(x, modes.map(([f, a, t60]) => ({ f: f * p * r.range(1 - loose, 1 + loose), a: a * r.range(o.level[0], o.level[1]), t60 })));
}

/** `count` puffs of noise. `when`: 0…1 to seconds; `amp`: the level of one at a second, 1. */
export function crumbs(k: Kit, n: number, r: Rand, o: {
  readonly count: number; readonly when: Curve; readonly amp?: Curve; readonly dur: Range; readonly fc: Range; readonly q?: number;
}): Float32Array {
  const x = new Float32Array(n);
  for (let i = 0; i < o.count; i++) {
    const t = o.when(r()), a = (o.amp === undefined ? 1 : o.amp(t)) * DB(r.range(-14, 0));
    k.put(x, k.gain(k.puff(r, { dur: r.log(o.dur[0], o.dur[1]), fc: r.log(o.fc[0], o.fc[1]), q: o.q ?? 1.2 }), a * 6), k.secs(t));
  }
  return x;
}

/** `count` bubbles: short sines that rise by 1.1 to 1.5. `when` and `amp` as in `crumbs`. */
export function bubbles(k: Kit, n: number, r: Rand, o: {
  readonly count: number; readonly when: Curve; readonly amp: Curve; readonly f: Range; readonly t60: Range;
}): Float32Array {
  const y = new Float32Array(n);
  for (let i = 0; i < o.count; i++) {
    const t = o.when(r()), t60 = r.log(o.t60[0], o.t60[1]), m = k.secs(t60 * 1.2), f0 = r.log(o.f[0], o.f[1]), up = r.range(1.1, 1.5);
    const x = k.gain(sine(k, k.points(m, [[0, f0], [t60, f0 * up]])), k.decay(m, { attack: 0.004, t60 }));
    k.put(y, k.gain(k.fade(x), o.amp(t) * DB(r.range(-10, 0))), k.secs(t));
  }
  return y;
}

/** An uneven level, one value a sample, as moving water is. */
export function churn(k: Kit, n: number, r: Rand): Float32Array {
  return k.lp(k.white(n, r), 22).map((v) => 0.45 + Math.min(1.3, Math.abs(v) * 95));
}

/** How a sound of a block ends. */
export interface End {
  /** The high-pass, Hz. */
  readonly hp: number;
  /** The fade out, seconds. */
  readonly out: number;
  /**
   * dBFS, for blows so far over the rest that `makeSound`'s limiter would press them by some 20 dB. They are pressed here
   * instead: first, so that the high-pass takes away the offset this leaves, and so that the cut counts from what is heard.
   */
  readonly ceiling?: number;
}

/**
 * The ceiling, if there is one, and the high-pass; then the cut, where its 5 ms have fallen 50 dB under the loudest for good;
 * then the fades, the one out after that place, so that it takes nothing that is heard.
 */
export function finish(k: Kit, x: Float32Array, { hp, out, ceiling }: End): Float32Array {
  const y = k.hp(ceiling === undefined ? x : k.limit(x, { ceiling }), hp), step = k.secs(0.005), power: number[] = [];
  for (let at = 0; at < y.length; at += step) {
    let e = 0;
    for (let i = at; i < Math.min(at + step, y.length); i++) e += y[i] * y[i];
    power.push(e);
  }
  const least = Math.max(...power) * 1e-5;
  let steps = power.length;
  while (steps > 1 && power[steps - 1] <= least) steps--;
  return k.fade(y.slice(0, steps * step + k.secs(out)), { in: 0.0008, out });
}

/** Of a step or a stroke, by variant. The other acts differ by their draws alone. */
const PITCH = [1, 0.95, 1.05, 0.98] as const;

/**
 * `x`, which a low-pass has closed already, at half its rate. Chrome plays that by a straight line between its samples, which
 * takes 2.5 dB at 8 kHz and 4 at 10; so each sample kept is first raised against its two neighbours by about as much as the
 * line will take, and what is heard is within 1 dB up to 10 kHz. Made at 24 kHz instead, it would be another sound: white noise
 * keeps its level in half the width, 3 dB up, and a low-pass closes far steeper near its top.
 */
export function halved(x: Float32Array): Float32Array {
  const y = new Float32Array(Math.ceil(x.length / 2));
  for (let i = 0; i < y.length; i++) y[i] = 1.6 * x[2 * i] - 0.3 * ((x[2 * i - 1] ?? 0) + (x[2 * i + 1] ?? 0));
  return y;
}

/** A key's row in `RECIPES`: `act` at 48 kHz, finished. `dull`: kept at 24 kHz, for what a low-pass of 2,400 Hz or less closes. */
export function row(key: SoundKey, act: Act, end: End, dull = false): readonly [SoundKey, { readonly variants: number; readonly make: Recipe }] {
  const moved = key.endsWith('.step') || key.endsWith('.stroke');
  return [key, {
    variants: VARIANTS(key),
    make: (r, variant) => {
      const k = KIT(48000), x = finish(k, act(k, r, moved ? PITCH[variant] : 1), end);
      return dull ? { rate: 24000, channels: [halved(x)] } : { rate: 48000, channels: [x] };
    },
  }];
}

/** A set's three rows. */
export const rows = (set: SoundSet, acts: Readonly<Record<BlockAct, Act>>, end: (act: BlockAct) => End, dull?: boolean): ReturnType<typeof row>[] =>
  ACTS.map((act) => row(KEY[set][act], acts[act], end(act), dull));
