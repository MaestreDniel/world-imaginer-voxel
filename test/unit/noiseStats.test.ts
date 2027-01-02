import { describe, expect, test } from 'vitest';
import { completeNoiseDef } from '../../src/core/noise/types';
import {
  histogram, ksUniform, lastOctaveWavelength, meanAbsPairDiff, meanAbsShiftDiff, Moments, pearson, Rose, roseBin, samplePoints, valuesAt, zeroRate,
} from '../../src/metrics/noiseStats';
import { centre, pearsonBatch } from '../harness/pearsonBatch';

test('samplePoints: deterministic, x and z in the colKey window, y in the world height', () => {
  const a = samplePoints('N1', 1000);
  const b = samplePoints('N1', 1000);
  expect(Array.from(a.x)).toEqual(Array.from(b.x));
  for (let i = 0; i < 1000; i++) {
    expect(a.x[i]! >= -524288 && a.x[i]! < 524288).toBe(true);
    expect(a.z[i]! >= -524288 && a.z[i]! < 524288).toBe(true);
    expect(a.y[i]! >= -64 && a.y[i]! < 320).toBe(true);
  }
  expect(samplePoints('N2', 10).x[0]).not.toBe(a.x[0]);
});

test('Moments', () => {
  const m = new Moments();
  for (const v of [1, 2, 3, 4]) m.add(v);
  expect([m.n, m.mean, m.min, m.max]).toEqual([4, 2.5, 1, 4]);
  expect(m.sd).toBeCloseTo(Math.sqrt(5 / 3), 12);
});

test('ksUniform', () => {
  const grid = Float64Array.from({ length: 1000 }, (_, i) => -1 + (2 * (i + 0.5)) / 1000);
  expect(ksUniform(grid)).toBeCloseTo(0.0005, 10);
  const skew = Float64Array.from({ length: 1000 }, (_, i) => -1 + (i + 0.5) / 1000);
  expect(ksUniform(skew)).toBeCloseTo(0.5, 3);
});

test('histogram clamps into the end bins', () => {
  expect(Array.from(histogram([-2, -1, -0.5, 0, 0.5, 1, 2], -1, 1, 4))).toEqual([2, 1, 1, 3]);
});

test('rose bins are centred on axes and diagonals', () => {
  expect(roseBin(1, 0)).toBe(8);
  expect(roseBin(-1, 0)).toBe(0);
  expect(roseBin(1, 1)).toBe(10);
  expect(roseBin(0, 1)).toBe(12);
  expect(roseBin(0, -1)).toBe(4);
  const r = new Rose();
  for (let k = 0; k < 16; k++) { const t = (k * Math.PI) / 8; r.add(Math.cos(t), Math.sin(t)); r.add(Math.cos(t), Math.sin(t)); }
  r.add(1, 0);
  expect(r.ratio()).toBe(1.5);
  expect(new Rose().ratio()).toBe(Infinity);
});

test('pearson', () => {
  expect(pearson([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 12);
  expect(pearson([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1, 12);
});

describe('pearsonBatch (N2, SP7d Task 27d): each vector centred once, the pairs pearson\'s own bits', () => {
  /** Vectors of `n` values each: noise-like ones at several scales and offsets, a constant one (r is NaN). */
  const vectors = (n: number): Float64Array[] => {
    const pts = samplePoints('test.pearsonBatch', n);
    const v = (f: (i: number) => number): Float64Array => Float64Array.from({ length: n }, (_, i) => f(i));
    return [
      v((i) => pts.x[i]!), v((i) => pts.z[i]! / 3e5), v((i) => 1e-7 * pts.y[i]!), v((i) => Math.sin(pts.x[i]!)), v((i) => Math.cos(pts.z[i]!) + 1e6),
      v((i) => pts.x[i]! + 0.1 * pts.z[i]!), v((i) => -pts.x[i]!), v(() => 0.1), v((i) => Math.sin(pts.y[i]! / 7) ** 3),
    ];
  };

  test.each([1, 2, 3, 4, 5, 7, 1001, 1022, 4096])('equal to pearson (Object.is) over all pairs, vectors of %i values', (n) => {
    const raw = vectors(n);
    const c = raw.map(centre);
    for (let i = 0; i < raw.length; i++) {
      // 9, 8, … 1, 0 others: every remainder of the groups of four.
      for (let from = 0; from <= raw.length; from++) {
        const r = pearsonBatch(c[i]!, c.slice(from));
        expect(r).toHaveLength(raw.length - from);
        for (let j = from; j < raw.length; j++) {
          const want = pearson(raw[i]!, raw[j]!);
          expect(Object.is(r[j - from], want), `n ${n}, pair (${i}, ${j}), others from ${from}: ${r[j - from]} against ${want}`).toBe(true);
        }
      }
    }
  });

  test('centre leaves its vector alone; vectors of two lengths are refused', () => {
    const v = Float64Array.of(1, 2, 6);
    const c = centre(v);
    expect(Array.from(v)).toEqual([1, 2, 6]);
    expect(Array.from(c.centred)).toEqual([-2, -1, 3]);
    expect(c.squares).toBe(14);
    expect(() => pearsonBatch(c, [c, centre([1, 2])])).toThrow(/2 values, not 3/);
  });
});

test('lastOctaveWavelength divides by the lacunarity per octave', () => {
  expect(lastOctaveWavelength(completeNoiseDef({ wavelength: 2400, octaves: 6 }))).toBe(75);
  expect(lastOctaveWavelength(completeNoiseDef({ wavelength: 64, octaves: 1 }))).toBe(64);
});

describe('aperiodicity and zero rate helpers', () => {
  const pts = samplePoints('test.helpers', 5000);
  const other = samplePoints('test.helpers.b', 5000);
  const periodic = (x: number) => Math.sin((2 * Math.PI * x) / 100);
  test('a periodic field has zero shift difference at its period', () => {
    const f = (x: number) => periodic(x);
    expect(meanAbsShiftDiff(f, pts, [100, 0, 0], false)).toBeLessThan(1e-9);
    expect(meanAbsPairDiff(f, pts, other, false)).toBeGreaterThan(0.5);
  });
  test('the means over a field read once equal those that read it again', () => {
    const f = (x: number, y: number, z: number) => Math.sin(x / 90) * Math.cos(z / 70) + Math.sin(y / 30);
    for (const corners of [false, true]) {
      const fa = valuesAt(f, pts, corners);
      expect(fa[7]).toBe(corners ? f(4 * Math.floor(pts.x[7]! / 4), 8 * Math.floor(pts.y[7]! / 8), 4 * Math.floor(pts.z[7]! / 4)) : f(pts.x[7]!, pts.y[7]!, pts.z[7]!));
      expect(meanAbsPairDiff(f, pts, other, corners, fa)).toBe(meanAbsPairDiff(f, pts, other, corners));
      expect(meanAbsShiftDiff(f, pts, [256, 0, 512], corners, fa)).toBe(meanAbsShiftDiff(f, pts, [256, 0, 512], corners));
    }
  });
  test('corner snapping and integer points', () => {
    expect(zeroRate((x) => x - Math.floor(x), pts, false)).toBe(1);
    expect(zeroRate((x, y, z) => (x % 4) + (y % 8) + (z % 4), pts, true)).toBe(1);
    expect(zeroRate(() => 0.5, pts, false)).toBe(0);
  });
});
