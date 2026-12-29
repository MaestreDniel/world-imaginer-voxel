import { describe, expect, test } from 'vitest';
import { climateColor, CLIMATE_POINTS, tintRatio } from '../../src/textures/climateColors';

describe('colours by climate (SP8a design §2.2)', () => {
  test('eight points, the meadow first, each exact', () => {
    expect(CLIMATE_POINTS).toHaveLength(8);
    expect(CLIMATE_POINTS[0]).toMatchObject({ t: 0, h: -0.4, grass: [95, 159, 53], foliage: [74, 126, 42] });
    for (const p of CLIMATE_POINTS) {
      expect(climateColor('grass', p.t, p.h), p.name).toEqual([...p.grass]);
      expect(climateColor('foliage', p.t, p.h), p.name).toEqual([...p.foliage]);
    }
  });
  test('between points: inverse distance, power 3', () => {
    const [t, h] = [0.3, 0.1];
    const w = CLIMATE_POINTS.map((p) => Math.hypot(t - p.t, h - p.h) ** -3);
    const sum = w.reduce((a, b) => a + b, 0);
    climateColor('grass', t, h).forEach((v, c) =>
      expect(v).toBeCloseTo(CLIMATE_POINTS.reduce((a, p, i) => a + p.grass[c]! * w[i]!, 0) / sum, 9));
  });
  test('the ratio is linear, and 1 in the meadow', () => {
    expect(tintRatio('grass', 0, -0.4)).toEqual([1, 1, 1]);
    expect(tintRatio('foliage', 0, -0.4)).toEqual([1, 1, 1]);
    expect(tintRatio('grass', 0.4, -0.4)[0]).toBeCloseTo(3.07, 2);   // savanna: 160 over 95, in linear light
  });
});
