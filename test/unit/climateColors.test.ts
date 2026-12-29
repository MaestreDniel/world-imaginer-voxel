import { describe, expect, test } from 'vitest';
import { climateByte } from '../../src/core/climateByte';
import { climateColor, climateMaps, CLIMATE_POINTS, tintRatio } from '../../src/textures/climateColors';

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

describe('the colour maps (SP8a design §4.5)', () => {
  test('the maps: 256 × 256 × 2, every climate point exact at its own texel', () => {
    const m = climateMaps();
    expect(m.length).toBe(524_288);
    const at = (layer: number, t: number, h: number) => { const i = 4 * ((layer * 256 + climateByte(h)) * 256 + climateByte(t)); return [...m.subarray(i, i + 4)]; };
    for (const p of CLIMATE_POINTS) {
      expect(at(0, p.t, p.h), p.name).toEqual([...p.grass, 255]);
      expect(at(1, p.t, p.h), p.name).toEqual([...p.foliage, 255]);
    }
    expect(at(0, 0, -0.4)).toEqual([95, 159, 53, 255]);
    expect(at(1, 0, -0.4)).toEqual([74, 126, 42, 255]);
  });
  test('the map changes smoothly: neighbouring texels at most 4 apart on every channel', () => {
    const m = climateMaps();
    let most = 0;
    for (let layer = 0; layer < 2; layer++) for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const i = 4 * ((layer * 256 + y) * 256 + x);
      for (let c = 0; c < 4; c++) {
        if (x > 0) most = Math.max(most, Math.abs(m[i + c]! - m[i + c - 4]!));
        if (y > 0) most = Math.max(most, Math.abs(m[i + c]! - m[i + c - 1024]!));
      }
    }
    expect(most).toBeLessThanOrEqual(4);
  });
});
