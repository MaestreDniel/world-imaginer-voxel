/**
 * The small sounds and the layers of noise that the places are made of (SP8c1 spec §4.2), ported from the trial in its
 * order of draws and operations. `bubble`, `pat` and `drop` are single sounds, with silence at both ends. The others are
 * laps of `n` samples at 0.1 rms (`saw` as its wave leaves it). Frequencies in Hz, `dur` in seconds, `rate` a second.
 */
import { detExp, detPow, detSin } from '../../core/detMath';
import type { Rand, Span } from '../types';
import { db, type Kit } from './kit';

const DB = db;
const EXP = detExp;
const POW = detPow;
const SIN = detSin;

const TAU = 6.283185307179586;
const LOOP = { loop: true } as const;

const even = (k: Kit, x: Float32Array): Float32Array => k.gain(x, 0.2 / k.peak(x));
/** The first `m` samples of `w`, rising and falling once; then silence. */
function burst(w: Float32Array, m: number): Float32Array {
  const y = new Float32Array(w.length);
  for (let i = 0; i < m && i < y.length; i++) {
    const s = SIN(Math.PI * i / m);
    y[i] = w[i] * s * s;
  }
  return y;
}

// ---- small sounds

/** What each of a bubble's five modes is worth. */
const BUBBLE_FALL = [1, 0.72, 0.5184, 0.3732, 0.2687] as const;

/** `ring`: seconds to fall 60 dB; `push`: how long it is struck; `breath`: its noise; `seconds`: its length. */
export function bubble(k: Kit, r: Rand, f: number, { ring = 0.09, top = 1400, push = [0.006, 0.016], breath = 0.35, seconds = ring * 1.6 + 0.05 }: {
  readonly ring?: number; readonly top?: number; readonly push?: Span; readonly breath?: number; readonly seconds?: number;
} = {}): Float32Array {
  const n = k.secs(seconds), m = k.secs(r.range(push[0], push[1]));
  const w = k.lp(k.white(n, r), top * 1.5), hit = burst(w, m);
  const ratios = [1, r.range(1.31, 1.52), r.range(1.78, 2.2), r.range(2.5, 3.1), r.range(3.4, 4.3)];
  const body = even(k, k.modal(hit, ratios.map((ratio, i) => ({
    f: f * ratio, a: r.range(0.5, 1) * BUBBLE_FALL[i], t60: ring * r.range(0.7, 1.1) / (1 + 0.55 * i),
  }))));
  const wet = k.bp(w, f * r.range(1.6, 2.4), 0.8), fall = EXP(-5 / (ring * 0.7 * k.rate));
  for (let i = 0, e = 1; i < n; i++) { wet[i] *= Math.min(1, i / m) * e; e *= fall; }
  const noise = even(k, wet);
  for (let i = 0; i < n; i++) body[i] += breath * noise[i];
  const low = k.lp(k.hp(k.hp(body, f * 0.8), f * 0.6), top, { q: 0.55 });
  return even(k, k.fade(k.onePole(low, top * 2), { in: 0.004, out: 0.03 }));
}

/** A drop on a leaf. */
export function pat(k: Kit, r: Rand, f = 700): Float32Array {
  const n = k.secs(0.09), m = k.secs(r.range(0.003, 0.006)), hit = burst(k.lp(k.white(n, r), 2600), m);
  const modes = [[1, 1, 0.03], [r.range(1.5, 1.8), 0.7, 0.022], [r.range(2.3, 2.9), 0.45, 0.014]];
  const body = even(k, k.modal(hit, modes.map(([ratio, a, t]) => ({ f: f * ratio, a, t60: t * r.range(0.8, 1.4) }))));
  const leaf = even(k, k.puff(r, { dur: r.range(0.03, 0.06), fc: f * r.range(2, 3), q: 0.7 }));
  for (let i = 0; i < n && i < leaf.length; i++) body[i] += 0.6 * leaf[i];
  return even(k, k.fade(k.onePole(k.hp(k.hp(body, f * 0.75), f * 0.6), 2400), { in: 0.004, out: 0.02 }));
}

/** A drop's modes: ratio, strength, ring. */
const DROP_MODES = [[0.63, 0.5, 1.2], [1, 1, 1], [1.33, 0.75, 0.8], [1.81, 0.5, 0.6], [2.52, 0.3, 0.4]] as const;

/** Sounds put one after another into `s` seconds. */
function inTurn(k: Kit, s: number, list: readonly (readonly [at: number, x: Float32Array, level: number])[]): Float32Array {
  const y = new Float32Array(k.secs(s));
  for (const [at, x, level] of list) k.put(y, x, k.secs(at), level);
  return y;
}
/** One contact of water with stone, without its splashes. */
function contact(k: Kit, r: Rand, f: number, ring: number): Float32Array {
  const x = new Float32Array(k.secs(0.3)), t60 = r.range(0.018, 0.03), m = k.secs(0.05);
  x.set(k.gain(k.white(m, r), k.decay(m, { attack: 0.002, t60 })));
  const body = k.modal(x, DROP_MODES.map(([ratio, a, t]) => ({ f: f * ratio * r.range(0.95, 1.05), a: a * r.range(0.6, 1.2), t60: ring * t })));
  return inTurn(k, 0.32, [
    [0.002, k.saturate(k.unit(body), 2), 0],
    [0, k.unit(k.puff(r, { dur: r.range(0.018, 0.032), fc: f * 1.5, q: 0.6 })), -7],
  ]);
}
/** A drop in a cave, and its splashes after it; `far`: the low-pass of its distance. */
export function drop(k: Kit, r: Rand, f: number, { t60 = 0.1, far = 2400, splashes = 2 }: {
  readonly t60?: number; readonly far?: number; readonly splashes?: number;
} = {}): Float32Array {
  const list: [number, Float32Array, number][] = [[0, contact(k, r, f, t60), 0]];
  for (let i = 0, t = 0; i < splashes; i++) {
    t += r.range(0.045, 0.11);
    list.push([t, contact(k, r, f * r.range(1.15, 1.8), t60 * 0.6), r.range(-17, -10)]);
  }
  return k.fade(k.onePole(k.hp(inTurn(k, 0.55, list), 330), far), { in: 0.001, out: 0.1 });
}

// ---- laps

/** Moving air: a band of pink noise whose centre goes slowly between the two of `f`; nothing under `cut`. */
export function air(k: Kit, n: number, r: Rand, { f, q, top, cut }: {
  readonly f: Span; readonly q: number; readonly top: number; readonly cut: number;
}): Float32Array {
  const centre = k.drift(n, r.fork('c'), { from: 0.09, to: 0.4, lo: f[0], hi: f[1] });
  const band = k.bp(k.pink(n, r), centre, q, LOOP);
  return k.toRms(k.hp(k.onePole(k.onePole(band, top, LOOP), top * 1.6, LOOP), cut, LOOP));
}

/** Leaves: puffs from a bank of 40, and the hiss `under` them (dB). */
export function leaves(k: Kit, n: number, r: Rand, { f, dur, rate, q = 0.8, under = -6, top }: {
  readonly f: Span; readonly dur: Span; readonly rate: number; readonly q?: number; readonly under?: number; readonly top: number;
}): Float32Array {
  const bank = k.many(40, () => k.puff(r, { dur: r.range(dur[0], dur[1]), fc: r.log(f[0] * 0.85, f[1] * 1.18), q }));
  const puffs = k.toRms(k.sow(n, r.fork('g'), bank, { rate, level: [-8, 0] }));
  const veil = k.toRms(k.hp(k.lp(k.pink(n, r.fork('h')), f[1], LOOP), f[0] * 0.8, LOOP));
  return k.toRms(k.onePole(k.add([puffs], [veil, DB(under)]), top, LOOP));
}

/** One insect: narrow noise sawn `rate` times a second by an uneven wave, a whole number of times a lap. */
export function saw(k: Kit, n: number, r: Rand, { f, q, rate, sharp }: {
  readonly f: number; readonly q: number; readonly rate: number; readonly sharp: number;
}): Float32Array {
  const x = k.bp(k.bp(k.white(n, r.fork('c')), f, q, LOOP), f, q, LOOP), level = 0.1 / k.rms(x);
  const speed = k.drift(n, r.fork('t'), { from: 0.1, to: 1.5, lo: rate * 0.92, hi: rate * 1.08 });
  let turns = 0;
  for (let i = 0; i < n; i++) turns += speed[i] / k.rate;
  const step = Math.round(turns) / turns / k.rate;
  let p = r(), open = 0, to = 0;
  for (let i = 0; i < n; i++) {
    if ((i & 7) === 0) to = 0.12 + 0.88 * POW(0.5 + 0.5 * SIN(TAU * p), sharp);
    open += (to - open) * 0.2;
    x[i] *= level * open;
    p += speed[i] * step;
    if (p > 1) p -= 1;
  }
  return x;
}

/** Wind in grass or sand: pink noise between the two of `f`, trembling by `grain` at `speed` Hz. */
export function hiss(k: Kit, n: number, r: Rand, { f, speed = [2, 9], grain = 0.35 }: {
  readonly f: Span; readonly speed?: Span; readonly grain?: number;
}): Float32Array {
  const high = k.onePole(k.hp(k.pink(n, r), f[0], { q: 0.5, loop: true }), f[0] * 0.7, { type: 'hp', loop: true });
  const band = k.onePole(k.lp(high, f[1], { q: 0.5, loop: true }), f[1] * 1.3, LOOP);
  return k.toRms(k.gain(band, k.drift(n, r.fork('fine'), { from: speed[0], to: speed[1], lo: 1 - grain, hi: 1 + grain })));
}

/** Blades or grains that touch: puffs from a bank of 40. */
export function blades(k: Kit, n: number, r: Rand, { f, dur, rate, q = 0.7 }: {
  readonly f: Span; readonly dur: Span; readonly rate: number; readonly q?: number;
}): Float32Array {
  const bank = k.many(40, () => k.puff(r, { dur: r.range(dur[0], dur[1]), fc: r.log(f[0], f[1]), q }));
  return k.toRms(k.sow(n, r.fork('g'), bank, { rate, level: [-9, 0] }));
}

/** A breath with a pitch. */
export function narrow(k: Kit, n: number, r: Rand, f: number, q: number): Float32Array {
  return k.toRms(k.bp(k.bp(k.pink(n, r), f, q, LOOP), f, q, LOOP));
}

/** Far crickets: each calls every `every` seconds, `pulses` at a time, at `level` dB; now and then it misses a call. */
export function crickets(k: Kit, n: number, r: Rand, list: readonly (readonly [f: number, every: number, pulses: number, level: number])[]): Float32Array {
  const x = new Float32Array(n), lap = n / k.rate;
  list.forEach(([f, every, pulses, level], at) => {
    const s = r.fork(String(at)), voice = k.toRms(k.bp(k.bp(k.white(k.secs(2), s), f, 16), f, 16));
    const calls = Math.max(1, Math.round(lap / every));
    for (let i = 0; i < calls; i++) {
      if (s.chance(0.06)) continue;
      const loud = level + s.range(-3, 0);
      for (let p = 0; p < pulses; p++) {
        const m = k.secs(0.019 * s.range(0.8, 1.2)), from = s.int(2000, voice.length - m - 1);
        const pulse = burst(voice.subarray(from, from + m), m);
        k.place(x, pulse, k.secs(i * lap / calls + s.range(-0.03, 0.03) + p * 0.037), loud + (p === 0 ? -4 : 0));
      }
    }
  });
  const y = k.lp(k.hp(x, 1500, LOOP), 4600, { q: 0.55, loop: true });
  return k.toRms(k.add([y, 0.8], [k.smear(y), 0.56]));
}
