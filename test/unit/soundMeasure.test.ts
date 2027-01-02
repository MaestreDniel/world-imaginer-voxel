/** The sounds' measures and the tool that levels them (SP8c1 spec §4.2, §8.2). */
import { expect, test, vi } from 'vitest';
import type { SoundKey } from '../../src/audio/keys';
import { createRand } from '../../src/audio/rand';
import { DRAWS } from '../../src/audio/synth/draws';
import { RECIPES, type Recipe } from '../../src/audio/synth/index';
import { kitAt } from '../../src/audio/synth/kit';
import type { MadeSound } from '../../src/audio/types';
import { faults, loudness, peakDb, THIRDS, thirds, toRate } from '../harness/soundMeasure';
import { gainTo, run } from '../harness/soundToolRun';

const sine = (hz: number, rate: number, seconds: number, a = 0.1): Float32Array =>
  Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => a * Math.sin(2 * Math.PI * hz * i / rate));
/** `x` with this much silence before and after it. */
const within = (x: Float32Array, before: number, after: number): Float32Array => {
  const y = new Float32Array(before + x.length + after);
  y.set(x, before);
  return y;
};

test('loudness: a 997 Hz sine at −20 dBFS is at −20 LUFS; one channel counts as both speakers', () => {
  const x = sine(997, 48000, 5);
  for (const channels of [[x], [x, x]]) {
    const { integrated, max } = loudness(channels, 48000);
    expect(Math.abs(integrated + 20)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(max + 20)).toBeLessThanOrEqual(0.1);
  }
  // One side alone: half the power.
  expect(loudness([x, new Float32Array(x.length)], 48000).integrated).toBeCloseTo(loudness([x], 48000).integrated - 3.01, 2);
  // The straight line between samples takes 0.2 dB at a twelfth of the rate.
  expect(Math.abs(loudness([sine(997, 12000, 5)], 12000).integrated + 20)).toBeLessThanOrEqual(0.2);
});

/** dB at `hz` of a filter at 48 kHz, from its coefficients. */
const response = (b: readonly number[], a: readonly number[], hz: number): number => {
  const size = (c: readonly number[]): number => {
    const w = 2 * Math.PI * hz / 48000;
    return Math.hypot(c.reduce((s, v, i) => s + v * Math.cos(i * w), 0), c.reduce((s, v, i) => s + v * Math.sin(i * w), 0));
  };
  return 20 * Math.log10(size(b) / size(a));
};

test('loudness: weighted as BS.1770 says, by its two filters', () => {
  const weight = (hz: number): number => response([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], hz)
    + response([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], hz);
  for (const hz of [60, 100, 400, 2000, 4000, 10000]) {
    expect(loudness([sine(hz, 48000, 2)], 48000).integrated, `${hz} Hz`).toBeCloseTo(-20.691 + weight(hz), 1);
  }
});

test('loudness: the integrated level leaves silence out; the loudest 0.4 s is the loudest 0.4 s', () => {
  const x = sine(997, 48000, 2), alone = loudness([x], 48000);
  // 17 stretches of 0.4 s lie in the sine; of the six across its ends, two hold a fourth of it, two a half, two three fourths.
  expect(loudness([within(x, 96000, 96000)], 48000).integrated).toBeCloseTo(alone.integrated + 10 * Math.log10(20 / 23), 1);
  const loud = within(sine(997, 48000, 1, 0.2), 48000, 48000).map((v, i) => v + 0.02 * Math.sin(i / 8));
  expect(loudness([loud], 48000).max).toBeCloseTo(-14, 0);
  expect(loudness([loud], 48000).integrated).toBeLessThan(loudness([loud], 48000).max - 0.5);
});

test('loudness: a 0.1 s burst has the same max with silence round it', () => {
  const burst = sine(997, 48000, 0.1), alone = loudness([burst], 48000).max;
  // A fourth of the 0.4 s.
  expect(alone).toBeCloseTo(-26, 1);
  for (const [a, b] of [[48000, 48000], [30011, 52345], [0, 96000]] as const) {
    expect(loudness([within(burst, a, b)], 48000).max, `${a}`).toBeCloseTo(alone, 1);
  }
});

test('loudness, peakDb and thirds of silence: −Infinity or under −100, never NaN', () => {
  for (const n of [0, 480, 96000]) {
    const x = [new Float32Array(n)], { integrated, max } = loudness(x, 48000);
    for (const v of [integrated, max, peakDb(x), ...thirds(x, 48000)]) expect(v, `${n}`).toBeLessThan(-100);
  }
});

test('peakDb: the largest sample of all channels, either sign', () => {
  expect(peakDb([Float32Array.of(0, 0.25, 0), Float32Array.of(0.1, -0.5, 0)])).toBeCloseTo(-6.02, 2);
});

test('THIRDS: 63 to 5,000 Hz, a third of an octave apart', () => {
  expect(THIRDS).toHaveLength(20);
  expect([THIRDS[0], THIRDS[12], THIRDS[19]]).toEqual([63, 1000, 5000]);
  for (let i = 1; i < 20; i++) expect(Math.abs(Math.log2(THIRDS[i]! / THIRDS[i - 1]!) - 1 / 3)).toBeLessThan(0.03);
});

test('thirds: white noise rises 1 dB a third', () => {
  const t = thirds([kitAt(48000).white(4_800_000, createRand(1))], 48000);
  // From the middle of the spectrum, which has the most samples.
  const from = t[12]!;
  t.forEach((v, i) => expect(Math.abs(v - from - (i - 12)), `${THIRDS[i]} Hz`).toBeLessThanOrEqual(0.5));
});

test('thirds: a 1,000 Hz sine is loudest at 1,000, whole or 0.05 s long, at any rate, on either side', () => {
  const loudest = (x: readonly Float32Array[], rate: number): number => {
    const t = thirds(x, rate);
    return THIRDS[t.indexOf(Math.max(...t))]!;
  };
  for (const rate of [8000, 12000, 16000, 24000, 48000]) {
    expect(loudest([sine(1000, rate, 3)], rate), `${rate}`).toBe(1000);
    expect(loudest([sine(1000, rate, 0.05)], rate), `${rate}, short`).toBe(1000);
  }
  const x = sine(1000, 48000, 3), none = new Float32Array(x.length);
  expect(loudest([none, x], 48000)).toBe(1000);
  // Its level: that of the sine, as the mean of the channels.
  expect(thirds([x], 48000)[12]).toBeCloseTo(-23.01, 1);
  expect(thirds([x, x], 48000)[12]).toBeCloseTo(-23.01, 1);
  expect(thirds([x, none], 48000)[12]).toBeCloseTo(-26.02, 1);
});

test('thirds of a short sound: the same wherever it lies in its samples', () => {
  const x = kitAt(48000).fade(kitAt(48000).white(4000, createRand(2))), one = thirds([x], 48000);
  const other = thirds([within(x, 1300, 0)], 48000), by = other.map((v, i) => v - one[i]!);
  // The level falls with the longer stretch, the shape stays.
  expect(Math.max(...by) - Math.min(...by)).toBeLessThan(0.5);
});

test('toRate: 24,000 to 48,000 keeps every second sample, with a straight line between', () => {
  const x = sine(997, 24000, 0.1), y = toRate(x, 24000, 48000);
  expect(y).toHaveLength(2 * x.length);
  for (let i = 0; i < x.length; i++) expect(y[2 * i]).toBe(x[i]);
  for (let i = 0; i + 1 < x.length; i++) expect(y[2 * i + 1]).toBeCloseTo((x[i]! + x[i + 1]!) / 2, 7);
  expect(y[y.length - 1]).toBe(x[x.length - 1]);
  expect(toRate(x, 24000, 24000)).toEqual(x);
  expect(toRate(x, 24000, 16000)).toHaveLength(1600);
});

/** A lap: a sine of 12 whole waves. */
const LAP = sine(120, 12000, 0.1, 0.3);
/** It rises from silence and falls back: no fault, as a single sound and as a lap. */
const CLEAN = LAP.map((v, i) => v * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (LAP.length - 1))));
const planted = (f: (x: Float32Array) => void): Float32Array => {
  const x = CLEAN.slice();
  f(x);
  return x;
};

test('faults: none, and each planted alone gives its own name alone', () => {
  for (const loop of [false, true]) {
    expect(faults(CLEAN, { loop })).toEqual([]);
    for (const v of [Number.NaN, Infinity, -Infinity]) expect(faults(planted((x) => { x[600] = v; }), { loop })).toEqual(['not finite']);
    // −7 dBFS is 0.4467. The offset of one sample in 1,200 is under 1e-3.
    expect(faults(planted((x) => { x[600] = -0.45; }), { loop })).toEqual(['peak']);
    expect(faults(planted((x) => { x[600] = 0.446; }), { loop })).toEqual([]);
    // On a lap an offset leaves the seam whole; on a shot the ends stay silent.
    expect(faults(planted((x) => { for (let i = loop ? 0 : 1; i < x.length - (loop ? 0 : 1); i++) x[i]! -= 0.002; }), { loop })).toEqual(['offset']);
    expect(faults(planted((x) => { for (let i = 1; i < x.length - 1; i++) x[i]! += 0.0005; }), { loop })).toEqual([]);
  }
  for (const at of [0, CLEAN.length - 1]) {
    expect(faults(planted((x) => { x[at] = 0.0011; }), { loop: false })).toEqual(['ends']);
    expect(faults(planted((x) => { x[at] = 0.0009; }), { loop: false })).toEqual([]);
  }
});

test('faults: a lap may end where it likes, but not step further to its start than inside', () => {
  // A lap that starts at the sine's top.
  const turned = LAP.map((_, i) => LAP[(i + 25) % LAP.length]!);
  expect(faults(turned, { loop: true })).toEqual([]);
  expect(faults(turned, { loop: false })).toEqual(['ends']);
  // A quarter of a wave is missing: every step inside is small, the one round the seam is not.
  expect(faults(sine(120, 12000, 0.1 - 1 / 480, 0.3), { loop: true })).toContain('seam');
  const open = LAP.map((v, i) => v + 0.05 * (i / LAP.length - 0.5));
  expect(faults(open, { loop: true })).toEqual(['seam']);
});

const shot = (x: Float32Array, rate: MadeSound['rate'] = 48000): MadeSound => ({ rate, channels: [x] });

test('gainTo: the gain that brings a sound to its level, at two decimals', () => {
  const quiet = shot(sine(997, 48000, 1, 0.01));
  const { gainDb, db } = gainTo('block.stone.step', 4, quiet, { by: 'max', db: -26 });
  expect(gainDb).toBeCloseTo(14, 1);
  expect(Math.round(gainDb * 100) / 100).toBe(gainDb);
  expect(Math.abs(db + 26)).toBeLessThanOrEqual(0.05);
  expect(gainTo('ambient.forest.crown', 1, quiet, { by: 'integrated', db: -26 }).gainDb).toBeCloseTo(14, 1);
  expect(gainTo('ambient.volcano.ember', 8, quiet, { by: 'peak', db: -7.5 }).gainDb).toBeCloseTo(32.5, 1);
});

test('gainTo: where the limiter takes some of it back, it goes round again; what it cannot reach, it says', () => {
  const k = kitAt(48000), x = k.gain(k.white(24000, createRand(3)), k.decay(24000, { t60: 0.25 }));
  const plain = gainTo('ambient.forest.crown', 1, shot(x), { by: 'max', db: -18 });
  const held = gainTo('block.stone.break', 2, shot(x), { by: 'max', db: -18 });
  expect(held.gainDb).toBeGreaterThan(plain.gainDb + 0.2);
  expect(Math.abs(held.db + 18)).toBeLessThanOrEqual(0.05);
  expect(gainTo('block.stone.break', 2, shot(x), { by: 'max', db: 0 }).db).toBeLessThan(-1);
  // Nothing to bring anywhere.
  for (const by of ['max', 'peak'] as const) {
    const none = gainTo('block.stone.break', 2, shot(new Float32Array(4800)), { by, db: -23 });
    expect(Number.isFinite(none.gainDb)).toBe(true);
    expect(none.db).toBeLessThan(-100);
  }
});

test('run: an unknown command or option gives 2, `levels` of nothing 1', () => {
  const out = vi.spyOn(console, 'log').mockImplementation(() => undefined), err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    for (const argv of [[], ['level'], ['levels', '--keys', 'block.'], ['levels', 'block.']]) expect(run(argv), argv.join(' ')).toBe(2);
    expect(err).toHaveBeenCalledTimes(4);
    // An echo has no level of its own.
    for (const key of ['block.granite.', 'echo.']) expect(run(['levels', '--key', key]), key).toBe(1);
    expect(err).toHaveBeenCalledTimes(6);
    expect(out).not.toHaveBeenCalled();
  } finally {
    out.mockRestore();
    err.mockRestore();
  }
});

test('run: `levels` prints a line a variant, then the rows of GAINS', () => {
  const lines: string[] = [], out = vi.spyOn(console, 'log').mockImplementation((line: string) => { lines.push(line); });
  // Made-up rows, as the bank may hold few yet.
  const bank = RECIPES as Map<SoundKey, { variants: number; make: Recipe }>;
  try {
    bank.set('ambient.cave.planted', { variants: 1, make: () => shot(sine(997, 48000, 2, 0.05)) });
    bank.set('ambient.cave.drops', { variants: 2, make: (_, v) => shot(sine(997, 48000, 1, v === 0 ? 0.02 : 0.01)) });
    expect(run(['levels', '--key', 'ambient.cave.'])).toBe(0);
    expect(lines).toEqual([
      'ambient.cave.planted#0: -26.02 LUFS (integrated), target -26, gain 0.02',
      'ambient.cave.drops#0: -33.98 LUFS (max), target -30, gain 3.98',
      'ambient.cave.drops#1: -40.00 LUFS (max), target -30, gain 10.00',
      "\nGAINS:\n  'ambient.cave.planted': [0.02],\n  'ambient.cave.drops': [3.98, 10],",
    ]);
    bank.set('ambient.cave.silent', { variants: 1, make: () => shot(new Float32Array(4800)) });
    expect(run(['levels', '--key', 'ambient.cave.silent'])).toBe(1);
    expect(lines[4]).toMatch(/^ambient\.cave\.silent#0: .*: no nearer than /);
  } finally {
    for (const key of ['ambient.cave.planted', 'ambient.cave.drops', 'ambient.cave.silent'] as const) bank.delete(key);
    out.mockRestore();
  }
});

test('run: `levels` measures the draw that DRAWS names, as makeSound does', () => {
  const lines: string[] = [], out = vi.spyOn(console, 'log').mockImplementation((line: string) => { lines.push(line); });
  const key = 'ambient.cave.planted', bank = RECIPES as Map<SoundKey, { variants: number; make: Recipe }>;
  const draws = DRAWS as Partial<Record<SoundKey, readonly number[]>>;
  try {
    // The draw sets the level: what the sound has now and the gain add up to the target only if both are of one draw.
    bank.set(key, { variants: 1, make: (r) => shot(sine(997, 48000, 1, 0.01 + 0.1 * r())) });
    const gains = [0, 1, 2].map((draw) => {
      draws[key] = [draw];
      lines.length = 0;
      expect(run(['levels', '--key', key])).toBe(0);
      const [, now, gain] = /: (\S+) LUFS .* gain (\S+)$/.exec(lines[0]!)!;
      expect(Math.abs(Number(now) + Number(gain) + 26), `draw ${draw}`).toBeLessThanOrEqual(0.07);
      return gain;
    });
    expect(new Set(gains).size).toBe(3);
  } finally {
    bank.delete(key);
    delete draws[key];
    out.mockRestore();
  }
});

test('run: what a recipe throws is no wrong command line', () => {
  const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const key = 'ambient.cave.planted', bank = RECIPES as Map<SoundKey, { variants: number; make: Recipe }>;
  try {
    bank.set(key, { variants: 1, make: () => { throw new TypeError('planted'); } });
    expect(() => run(['levels', '--key', key])).toThrow('planted');
    expect(err).not.toHaveBeenCalled();
  } finally {
    bank.delete(key);
    err.mockRestore();
  }
});
