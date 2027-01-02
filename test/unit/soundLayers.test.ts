/** The small sounds and noise layers that the places are made of (SP8c1 spec §4.2). */
import { describe, expect, test } from 'vitest';
import { createRand } from '../../src/audio/rand';
import { kitAt, type Kit } from '../../src/audio/synth/kit';
import { air, blades, bubble, crickets, drop, hiss, leaves, narrow, pat, saw } from '../../src/audio/synth/layers';
import type { Rand } from '../../src/audio/types';

const TAU = 2 * Math.PI;
const K = kitAt(16000);
const LAP = 3 * K.rate;

type Make = (k: Kit, r: Rand) => Float32Array;

/** Each with the arguments of one place. */
const LAPS: readonly (readonly [name: string, make: Make])[] = [
  ['air', (k, r) => air(k, LAP, r, { f: [330, 430], q: 0.55, top: 1500, cut: 170 })], // desert
  ['leaves', (k, r) => leaves(k, LAP, r, { f: [600, 1500], dur: [0.035, 0.1], rate: 110, under: -6, top: 2200 })], // jungle
  ['saw', (k, r) => saw(k, LAP, r, { f: 3404, q: 7, rate: 50, sharp: 2.2 })], // savanna
  ['hiss', (k, r) => hiss(k, LAP, r, { f: [800, 2300], speed: [3, 12], grain: 0.45 })], // forest
  ['blades', (k, r) => blades(k, LAP, r, { f: [900, 2900], dur: [0.03, 0.08], rate: 150, q: 1 })], // forest
  ['narrow', (k, r) => narrow(k, LAP, r, 430, 20)], // mountain
  ['crickets', (k, r) => crickets(k, LAP, r, [[3650, 0.62, 3, 0], [3480, 0.88, 4, -4], [3780, 0.79, 3, -7]])], // forest by night
];
const SHOTS: readonly (readonly [name: string, make: Make])[] = [
  ['bubble', (k, r) => bubble(k, r, 220, { ring: 0.13, top: 1000, push: [0.014, 0.034], breath: 0.5 })], // swamp
  ['pat', (k, r) => pat(k, r, 800)], // jungle
  ['drop', (k, r) => drop(k, r, 760, { far: 1500, splashes: 1 })], // lush cave
];

const absMax = (x: Float32Array): number => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
/** Not `toEqual`: over a lap that takes more than a minute to fail. */
const same = (x: Float32Array, y: Float32Array): boolean => x.length === y.length && x.every((v, i) => v === y[i]);
/** The step from a lap's last sample to its first, and the largest of the others. */
const seamStep = (x: Float32Array): number => Math.abs(x[0]! - x[x.length - 1]!);
function largestStep(x: Float32Array): number {
  let m = 0;
  for (let i = 1; i < x.length; i++) m = Math.max(m, Math.abs(x[i]! - x[i - 1]!));
  return m;
}
/** The energy between two frequencies, by waves that fit the lap, 1 Hz apart. */
function energy(x: Float32Array, from: number, to: number): number {
  let sum = 0;
  for (let hz = from; hz <= to; hz++) {
    let re = 0, im = 0;
    for (let i = 0; i < x.length; i++) {
      const a = TAU * hz * i / K.rate;
      re += x[i]! * Math.cos(a);
      im += x[i]! * Math.sin(a);
    }
    sum += re * re + im * im;
  }
  return sum;
}

// Seed 8: there, `air` and `narrow` without their loops break the bound; at seed 7 they do not.
test.each(LAPS)('%s closes on itself', (_, make) => {
  const x = make(K, createRand(8));
  expect(x.length).toBe(LAP);
  expect(x.every(Number.isFinite)).toBe(true);
  expect(absMax(x)).toBeGreaterThan(0.05);
  expect(seamStep(x)).toBeLessThanOrEqual(largestStep(x));
});

test.each(SHOTS)('%s starts and ends in silence', (_, make) => {
  const x = make(K, createRand(7));
  expect(x.every(Number.isFinite)).toBe(true);
  expect(Math.abs(x[0]!)).toBeLessThan(0.001);
  expect(Math.abs(x[x.length - 1]!)).toBeLessThan(0.001);
  expect(absMax(x)).toBeGreaterThan(0.05);
});

describe('the same seed, the same samples; another seed, others', () => {
  test.each([...LAPS, ...SHOTS])('%s', (_, make) => {
    const x = make(K, createRand(7));
    expect(same(make(K, createRand(7)), x)).toBe(true);
    expect(same(make(K, createRand(8)), x)).toBe(false);
  });
});

// 20 dB: pink noise under the low-pass is louder at 400 Hz than at 3 kHz wherever the band lies, but by less.
test('air lies round its band', () => {
  const x = LAPS[0]![1](K, createRand(7));
  expect(energy(x, 390, 410)).toBeGreaterThan(100 * energy(x, 2990, 3010));
});
