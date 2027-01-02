/** The recipes' random draws and their kit: noise, filters, slow movement, small sounds, limiters (SP8c1 spec §4.2, §8.1). */
import { describe, expect, test } from 'vitest';
import { createRand } from '../../src/audio/rand';
import { db, kitAt, type Kit } from '../../src/audio/synth/kit';
import type { Rand } from '../../src/audio/types';
import { fnv1a32 } from '../../src/core/hash';
import { Xoshiro128 } from '../../src/core/rng';

const TAU = 2 * Math.PI;
const toDb = (v: number): number => 20 * Math.log10(v);
const finite = (x: Float32Array): boolean => x.every(Number.isFinite);
const absMax = (x: Float32Array): number => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
/** The step from a lap's last sample to its first, and the largest of the others. */
const seamStep = (x: Float32Array): number => Math.abs(x[0]! - x[x.length - 1]!);
function largestStep(x: Float32Array): number {
  let m = 0;
  for (let i = 1; i < x.length; i++) m = Math.max(m, Math.abs(x[i]! - x[i - 1]!));
  return m;
}
/** The lap begun `by` samples later. */
const turned = (x: Float32Array, by: number): Float32Array => x.map((_, i) => x[(i + by) % x.length]!);
const largestGap = (a: Float32Array, b: Float32Array): number => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i]!)), 0);
/** A filter's gain in dB at `hz`, from its answer to one click. */
function gainAt(k: Kit, filter: (x: Float32Array) => Float32Array, hz: number): number {
  const click = new Float32Array(k.rate / 4);
  click[0] = 1;
  const y = filter(click);
  let re = 0, im = 0;
  y.forEach((v, i) => { re += v * Math.cos(TAU * hz * i / k.rate); im += v * Math.sin(TAU * hz * i / k.rate); });
  return toDb(Math.hypot(re, im));
}

describe('createRand', () => {
  test('the draws are the core generator\'s', () => {
    const r = createRand(7), x = new Xoshiro128(7), f = r.fork('a').fork('b'), y = new Xoshiro128(fnv1a32('7/a/b'));
    for (let i = 0; i < 8; i++) { expect(r()).toBe(x.nextFloat()); expect(f()).toBe(y.nextFloat()); }
  });
  test('the same seed, the same bytes; fork by name, whatever was drawn before', () => {
    const a = createRand(7), b = createRand(7);
    b(); b();
    expect(a.fork('x')()).toBe(b.fork('x')());
    expect(a.fork('x')()).not.toBe(a.fork('y')());
    expect(a.fork('x').fork('z')()).not.toBe(a.fork('y').fork('z')());
    expect(kitAt(8000).pink(4000, createRand(7))).toEqual(kitAt(8000).pink(4000, createRand(7)));
    expect(kitAt(8000).pink(4000, createRand(7))).not.toEqual(kitAt(8000).pink(4000, createRand(8)));
  });
  test('int takes both ends; log stays in its range', () => {
    const r = createRand(3), seen = new Set<number>(), logs: number[] = [];
    for (let i = 0; i < 4000; i++) { seen.add(r.int(2, 5)); logs.push(r.log(100, 1600)); }
    expect([...seen].sort()).toEqual([2, 3, 4, 5]);
    expect(Math.min(...logs)).toBeGreaterThanOrEqual(100);
    expect(Math.max(...logs)).toBeLessThanOrEqual(1600);
    expect(logs.filter((v) => v < 400).length / logs.length).toBeCloseTo(0.5, 1); // the middle of the range in octaves
  });
  test('range, chance and pick', () => {
    const r = createRand(5), list = ['a', 'b', 'c'] as const, seen = new Set<string>();
    let yes = 0;
    for (let i = 0; i < 4000; i++) {
      const v = r.range(-2, 3);
      expect(v >= -2 && v < 3).toBe(true);
      if (r.chance(0.25)) yes++;
      seen.add(r.pick(list));
    }
    expect(yes / 4000).toBeCloseTo(0.25, 1);
    expect(seen).toEqual(new Set(list));
  });
});

test('db: a factor from dB', () => {
  expect(db(0)).toBe(1);
  expect(db(20)).toBeCloseTo(10, 6);
  expect(db(-6)).toBeCloseTo(10 ** -0.3, 8);
});

test('one kit a rate, frozen', () => {
  expect(kitAt(16000)).toBe(kitAt(16000));
  expect(kitAt(16000)).not.toBe(kitAt(8000));
  expect(Object.isFrozen(kitAt(16000))).toBe(true);
  expect(kitAt(12000).rate).toBe(12000);
  expect(kitAt(12000).secs(0.5)).toBe(6000);
});

describe.each([8000, 16000, 48000] as const)('at %i Hz', (rate) => {
  const k = kitAt(rate), n = 2 * rate, LAP = { loop: true } as const;

  const filters: Readonly<Record<string, (x: Float32Array) => Float32Array>> = {
    lp: (x) => k.lp(x, 400, LAP), hp: (x) => k.hp(x, 400, LAP), bp: (x) => k.bp(x, 400, 1.2, LAP), onePole: (x) => k.onePole(x, 400, LAP),
  };
  test.each(['lp', 'hp', 'bp', 'onePole'])('%s on a lap: the seam is no larger than the largest step inside', (name) => {
    const filter = filters[name]!, x = k.pink(n, createRand(7)), y = filter(x);
    expect(y).toHaveLength(n);
    expect(finite(y)).toBe(true);
    expect(seamStep(y)).toBeLessThanOrEqual(largestStep(y));
    expect(largestGap(filter(turned(x, 999)), turned(y, 999))).toBeLessThan(1e-5); // no start is heard, wherever the lap begins
  });
  test('white, pink, brown: 0.1 of level; brown and smear close', () => {
    for (const x of [k.white(n, createRand(1)), k.pink(n, createRand(1)), k.brown(n, createRand(1))]) expect(k.rms(x)).toBeCloseTo(0.1, 5);
    const b = k.brown(n, createRand(1)), s = k.smear(b);
    for (const x of [b, s]) expect(seamStep(x)).toBeLessThanOrEqual(largestStep(x));
    expect(toDb(k.rms(s) / k.rms(b))).toBeCloseTo(0, 0);
    expect(s).not.toEqual(b);
  });
  test('pink closes: the same draws begun later give the same lap begun later', () => {
    const r = createRand(1), draws = Array.from({ length: n }, () => r());
    const from = (i: number): Rand => Object.assign(() => draws[i++ % n]!, r);
    expect(largestGap(k.pink(n, from(999)), turned(k.pink(n, from(0)), 999))).toBeLessThan(1e-4);
  });

  test('lp 1,000 Hz: −3 dB ±0.3 at 1,000, under −22 at 4,000', () => {
    const lp = (x: Float32Array): Float32Array => k.lp(x, 1000);
    expect(Math.abs(gainAt(k, lp, 1000) + 3)).toBeLessThan(0.3);
    expect(Math.abs(gainAt(k, lp, 100))).toBeLessThan(0.1);
    expect(gainAt(k, lp, 4000)).toBeLessThan(-22);
  });
  test('hp is its mirror, bp passes its centre whole', () => {
    const hp = (x: Float32Array): Float32Array => k.hp(x, 1000), bp = (x: Float32Array): Float32Array => k.bp(x, 1000, 2);
    expect(Math.abs(gainAt(k, hp, 1000) + 3)).toBeLessThan(0.3);
    expect(gainAt(k, hp, 200)).toBeLessThan(-22);
    expect(Math.abs(gainAt(k, bp, 1000))).toBeLessThan(0.1);
    expect(gainAt(k, bp, 200)).toBeLessThan(-12);
    const low = k.onePole(k.white(n, createRand(2)), 300), x = k.white(n, createRand(2)), high = k.onePole(x, 300, { type: 'hp' });
    expect(largestGap(k.add([low], [high]), x)).toBeLessThan(1e-6);
  });

  test('a moving cutoff equal to a fixed one gives the same within 1e-6', () => {
    const x = k.pink(n, createRand(4)), f = new Float32Array(n).fill(700);
    for (const o of [{}, LAP]) {
      expect(largestGap(k.lp(x, f, o), k.lp(x, 700, o))).toBeLessThan(1e-6);
      expect(largestGap(k.hp(x, f, o), k.hp(x, 700, o))).toBeLessThan(1e-6);
      expect(largestGap(k.bp(x, f, 2, o), k.bp(x, 700, 2, o))).toBeLessThan(1e-6);
      expect(largestGap(k.onePole(x, f, o), k.onePole(x, 700, o))).toBeLessThan(1e-6);
    }
    expect(largestGap(k.lp(x, f.map((_, i) => (i < rate ? 700 : 200))), k.lp(x, 700))).toBeGreaterThan(1e-3);
  });
  test('a moving cutoff is read each 16 samples', () => {
    const x = k.pink(n, createRand(4)), f = new Float32Array(n).fill(700).fill(200, 1000); // 1,000 is 8 into its 16
    const pairs = [[k.lp(x, f), k.lp(x, 700)], [k.hp(x, f), k.hp(x, 700)], [k.bp(x, f, 2), k.bp(x, 700, 2)], [k.onePole(x, f), k.onePole(x, 700)]] as const;
    for (const [moving, fixed] of pairs) expect(moving.findIndex((v, i) => v !== fixed[i])).toBe(1008);
  });
  test('modal: a mode struck by one click peaks near its `a`, whatever its frequency', () => {
    const click = new Float32Array(rate / 10);
    click[0] = 1;
    for (const f of [200, 500, 1100]) expect(Math.abs(absMax(k.modal(click, [{ f, a: 0.8, t60: 1 }])) - 0.8)).toBeLessThan(0.02);
  });
  test('modal leaves out a mode over 0.45 of the rate; no NaN at 0.49', () => {
    const click = new Float32Array(rate / 10);
    click[0] = 1;
    const one = k.modal(click, [{ f: 500, a: 0.8, t60: 0.05 }]);
    expect(absMax(one)).toBeGreaterThan(0.1);
    expect(k.modal(click, [{ f: 500, a: 0.8, t60: 0.05 }, { f: 0.46 * rate, t60: 0.05 }])).toEqual(one);
    expect(absMax(k.modal(click, [{ f: 0.46 * rate, t60: 0.05 }]))).toBe(0);
    const x = k.pink(n, createRand(4)), f = 0.49 * rate;
    for (const y of [k.lp(x, f), k.hp(x, f), k.bp(x, f, 8), k.onePole(x, f), k.lp(x, new Float32Array(n).fill(f), LAP)]) {
      expect(finite(y)).toBe(true);
      expect(absMax(y)).toBeLessThan(10);
    }
  });

  test('drift stays in lo…hi and closes', () => {
    for (const o of [{}, { lo: 0.25, hi: 0.75, from: 0.5, to: 12 }, { lo: 200, hi: 1600, pow: 2, log: true }]) {
      const { lo = 0, hi = 1 } = o as { lo?: number; hi?: number }, y = k.drift(n, createRand(9), o);
      expect(y).toHaveLength(n);
      expect(y.reduce((m, v) => Math.min(m, v), Infinity)).toBeGreaterThanOrEqual(lo * (1 - 1e-6));
      expect(absMax(y)).toBeLessThanOrEqual(hi * (1 + 1e-6));
      expect(absMax(y)).toBeGreaterThan(hi * 0.97);
      expect(seamStep(y)).toBeLessThanOrEqual(largestStep(y) * (1 + 1e-6));
    }
  });
  test('place wraps, put cuts', () => {
    const x = Float32Array.of(1, 2, 3);
    expect([...k.place(new Float32Array(5), x, 3)]).toEqual([3, 0, 0, 1, 2]);
    expect([...k.place(new Float32Array(5), x, -1)]).toEqual([2, 3, 0, 0, 1]);
    expect([...k.place(new Float32Array(2), x, 0)]).toEqual([4, 2]);
    expect([...k.put(new Float32Array(5), x, 3)]).toEqual([0, 0, 0, 1, 2]);
    expect([...k.put(new Float32Array(5), x, -1)]).toEqual([2, 3, 0, 0, 0]);
    expect([...k.put(new Float32Array(2), x, 9)]).toEqual([0, 0]);
    expect(k.put(new Float32Array(3), x, 0, -6)[0]).toBeCloseTo(db(-6), 6);
    expect(k.place(new Float32Array(3), x, 0, -6)[0]).toBeCloseTo(db(-6), 6);
  });
  test('moments keep minGap', () => {
    const at = k.moments(60 * rate, createRand(6), { rate: 5, minGap: 0.1 });
    expect(at.length).toBeGreaterThan(240);
    expect(at.length).toBeLessThan(360);
    for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeGreaterThanOrEqual(0.1 * rate - 1); // whole samples
    const none = new Float32Array(60 * rate).fill(1, 0, 30 * rate);
    const half = k.moments(60 * rate, createRand(6), { rate: 5, minGap: 0.1, amount: none });
    expect(half.length).toBeGreaterThan(100);
    expect(half.at(-1)).toBeLessThan(30 * rate);
  });

  test('the curves: smooth, decay, points, fade, draw, dbs', () => {
    expect([k.smooth(-1), k.smooth(0), k.smooth(1), k.smooth(2)]).toEqual([0, 0, 1, 1]);
    expect(k.smooth(0.5)).toBeCloseTo(0.5, 8);
    const d = k.decay(rate, { attack: 0.01, t60: 0.2 });
    expect(d[0]).toBe(0);
    expect(absMax(d)).toBeCloseTo(1, 2);
    expect(toDb(d[k.secs(0.21)]!)).toBeCloseTo(-60, 0);
    const p = k.points(rate, [[0.1, 2], [0.3, 4], [0.5, 1]]);
    expect([p[0], p[k.secs(0.3)], p[rate - 1]]).toEqual([2, 4, 1]);
    expect(p[k.secs(0.2)]).toBeCloseTo(3, 5);
    const f = k.fade(new Float32Array(rate).fill(1), { in: 0.1, out: 0.2 });
    expect(f[0]).toBeLessThan(0.001);
    expect(f[rate - 1]).toBeLessThan(0.001);
    expect(f[k.secs(0.05)]).toBeCloseTo(0.5, 1);
    expect(f[k.secs(0.5)]).toBe(1);
    expect([...k.draw(Float64Array.of(0, 4), 2, 8)]).toEqual([0, 1, 2, 3, 4, 3, 2, 1]);
    const g = k.dbs(new Float32Array(20).fill(0.5), (v) => -12 * v);
    expect(g[0]).toBeCloseTo(db(-6), 6);
    expect(g[19]).toBe(g[0]);
  });
  test('the small sounds: puff, sow, add, many, saturate, unit', () => {
    const r = createRand(8), bank = k.many(4, (i) => k.puff(r.fork(`${i}`), { dur: 0.03, fc: 1500, q: 1 }));
    for (const p of bank) { expect(p).toHaveLength(k.secs(0.03)); expect(p[0]).toBeCloseTo(0, 12); expect(absMax(p)).toBeGreaterThan(0.01); }
    expect(bank[0]).not.toEqual(bank[1]);
    const o = k.sow(n, r, bank, { rate: 20 });
    expect(finite(o)).toBe(true);
    expect(absMax(o)).toBeGreaterThan(0.01);
    const a = Float32Array.of(1, -2), b = Float32Array.of(3, 1);
    expect([...k.add([a], [b, 2])]).toEqual([7, 0]);
    expect([...k.gain(a, b)]).toEqual([3, -2]);
    expect([...k.unit(a)]).toEqual([0.5, -1]);
    expect(k.peak(a)).toBe(2);
    expect(k.peak(new Float32Array(4))).toBe(1e-12);
    const s = k.saturate(Float32Array.of(-1, 0, 0.5, 1), 1.6);
    expect([s[0], s[1], s[3]]).toEqual([-1, 0, 1]);
    expect(s[2]).toBeGreaterThan(0.5);
  });

  test('sow: as many as `amount` lets, each at a level drawn from `level`', () => {
    const amount = new Float32Array(n).fill(1, 0, rate), o = k.sow(n, createRand(8), [Float32Array.of(1)], { rate: 20, amount, level: [-6, -6] });
    expect(absMax(o.subarray(rate))).toBe(0);
    expect(Math.min(...o.filter((v) => v !== 0))).toBeCloseTo(db(-6), 6); // two on one sample would add up
  });

  const spiky = (seed: number): Float32Array => {
    const r = createRand(seed), x = k.gain(k.pink(n, r), 0.5);
    for (const t of k.moments(n, r, { rate: 12 })) k.place(x, k.gain(k.puff(r), 6), t);
    k.place(x, k.gain(k.puff(r), 30), -k.secs(0.01)); // one over the seam
    return x;
  };
  const C = db(-12), OVER = 1 + 1e-6; // a 32-bit sample is rounded
  test('limit: no sample over the ceiling, a quiet signal untouched, a lap still closed', () => {
    const x = spiky(1);
    expect(absMax(x)).toBeGreaterThan(2 * C);
    for (const o of [{ ceiling: -12 }, { ceiling: -12, loop: true }, { ceiling: -12, ms: 1 }]) {
      const y = k.limit(x, o);
      expect(absMax(y)).toBeLessThanOrEqual(C * OVER);
      expect(absMax(y)).toBeGreaterThan(0.9 * C);
    }
    const quiet = k.gain(x, 0.9 * C / absMax(x));
    expect(largestGap(k.limit(quiet, { ceiling: -12 }), quiet)).toBe(0);
    expect(largestGap(k.limit(quiet, { ceiling: -12, loop: true }), quiet)).toBe(0);
    const y = k.limit(x, { ceiling: -12, loop: true });
    expect(seamStep(y)).toBeLessThanOrEqual(largestStep(y));
    expect(largestGap(k.limit(turned(x, 777), { ceiling: -12, loop: true }), turned(y, 777))).toBeLessThan(1e-6);
  });
  test('limit: it turns down before the peak, by the look-ahead and no more', () => {
    const x = new Float32Array(rate).fill(0.1), at = rate / 2, w = k.secs(0.005);
    x[at] = 1;
    const y = k.limit(x, { ceiling: -12 });
    expect(y[at - 2 * w - 1]).toBe(x[0]);
    expect(y[at + 2 * w + 1]).toBe(x[0]);
    expect(y[at - w]).toBeLessThan(0.07);
    expect(y[at]).toBeCloseTo(C, 6);
  });
  test('limitPair: the same gain on both channels', () => {
    const a = spiky(1), b = spiky(2), loud = Float32Array.from(a, (v, i) => Math.max(Math.abs(v), Math.abs(b[i]!)));
    for (const loop of [false, true]) {
      const [p, q] = k.limitPair([a, b], { ceiling: -12, ms: 5, loop }), one = k.limit(loud, { ceiling: -12, loop });
      expect(Math.max(absMax(p), absMax(q))).toBeLessThanOrEqual(C * OVER);
      const g = one.map((v, i) => (loud[i] === 0 ? 1 : v / loud[i]!)); // the gain of the louder of the two, at each sample
      expect(largestGap(p, k.gain(a, g))).toBeLessThan(1e-6);
      expect(largestGap(q, k.gain(b, g))).toBeLessThan(1e-6);
    }
    const own = k.limitPair([a, b], { ceiling: -12 });
    k.limitPair([a, b], { ceiling: -12, ms: 4 }).forEach((x, c) => expect([x.length, largestGap(x, own[c]!)]).toEqual([own[c]!.length, 0]));
    const quiet = k.gain(a, 0.01), [p, q] = k.limitPair([quiet, b], { ceiling: 40 });
    expect(Math.max(largestGap(p, quiet), largestGap(q, b))).toBe(0);
  });
});
