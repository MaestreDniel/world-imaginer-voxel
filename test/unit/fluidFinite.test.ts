/**
 * The finite flag and the volume accessors (SP7c spec §2.1-§2.2, D15, D16): bit 7 of the fluid byte marks water the sim
 * or a user edit writes as finite; a finite voxel holding n eighths (1 … 8) stores level 8 − n; every accessor and the
 * surface height read the same on a byte with and without bit 7.
 */
import { describe, expect, test } from 'vitest';
import {
  FLUID_FINITE, FLUID_WATER, fluidFalling, fluidFinite, fluidFlagOk, fluidLevel, fluidType, fluidUnsettled, hasFluid, NO_FLUID,
  packFluid, volumeOf, WATER_SOURCE, withVolume,
} from '../../src/world/blocks/fluid';
import { surfaceHeight } from '../../src/world/blocks/fluidRules';

describe('the finite flag (SP7c spec §2.2, D16)', () => {
  test('FLUID_FINITE is bit 7; packFluid sets it only when asked', () => {
    expect(FLUID_FINITE).toBe(128);
    expect(packFluid(1, 3, false, false, true)).toBe(0x93);
    expect(packFluid(1, 3, false, false)).toBe(0x13);
    expect(fluidFinite(0x93)).toBe(true);
    expect(fluidFinite(WATER_SOURCE)).toBe(false);
  });

  test('every accessor and the surface height read the same on b and b | 128, for every b in 0 … 127', () => {
    for (let b = 0; b < 128; b++) {
      const f = b | FLUID_FINITE;
      expect([fluidType(f), fluidLevel(f), hasFluid(f), fluidFalling(f), fluidUnsettled(f)], `byte ${b}`)
        .toEqual([fluidType(b), fluidLevel(b), hasFluid(b), fluidFalling(b), fluidUnsettled(b)]);
      expect(fluidFinite(b), `byte ${b}`).toBe(false);
      expect(fluidFinite(f), `byte ${f}`).toBe(true);
      for (const s of [false, true]) {
        for (const o of [false, true]) expect(surfaceHeight(f, s, o), `byte ${b}, sameAbove ${s}, occluder ${o}`).toBe(surfaceHeight(b, s, o));
      }
    }
  });
});

describe('the validators\' bit-7 rule (SP7c spec §2.2, D37)', () => {
  test('fluidFlagOk accepts bit 7 on water and refuses it on lava (SP7c D37)', () => {
    expect(fluidFlagOk(0x93)).toBe(true);
    expect(fluidFlagOk(0x13)).toBe(true);
    expect(fluidFlagOk(0)).toBe(true);
    expect(fluidFlagOk(0xA0)).toBe(false);
    expect(fluidFlagOk(0x80)).toBe(false);
  });
});

describe('volume in eighths (SP7c spec §2.1, D15)', () => {
  test('volumeOf: 8 − level on a fluid byte, 0 without fluid; bit 7 changes nothing', () => {
    expect(volumeOf(WATER_SOURCE)).toBe(8);
    expect(volumeOf(packFluid(1, 7))).toBe(1);
    expect(volumeOf(NO_FLUID)).toBe(0);
    expect(volumeOf(WATER_SOURCE | FLUID_FINITE)).toBe(8);
    for (let level = 0; level < 8; level++) expect(volumeOf(packFluid(FLUID_WATER, level, true, false, true))).toBe(8 - level);
  });

  test('withVolume: level 8 − n, every other bit kept', () => {
    expect(withVolume(WATER_SOURCE | FLUID_FINITE, 3)).toBe(0x95);
    const b = packFluid(FLUID_WATER, 4, true, false, true);
    const full = withVolume(b, 8);
    const thin = withVolume(b, 1);
    expect([fluidLevel(full), fluidLevel(thin)]).toEqual([0, 7]);
    for (const v of [full, thin]) expect([fluidType(v), fluidFalling(v), fluidFinite(v), fluidUnsettled(v)]).toEqual([FLUID_WATER, true, true, false]);
    for (let n = 1; n <= 8; n++) {
      expect(volumeOf(withVolume(b, n))).toBe(n);
      expect(withVolume(b, n) & ~7).toBe(b & ~7);
    }
  });
});
