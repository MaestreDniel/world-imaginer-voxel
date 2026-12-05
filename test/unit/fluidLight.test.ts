import { describe, expect, test } from 'vitest';
import { createLightScratch, lightRegion, type LightScratch } from '../../src/light/initial';
import {
  FLUID_FINITE, FLUID_LAVA, FLUID_NONE, FLUID_WATER, fluidFalling, fluidLevel, fluidType, fluidUnsettled, hasFluid, NO_FLUID, packFluid,
  LAVA_SOURCE, WATER_SOURCE,
} from '../../src/world/blocks/fluid';
import { AIR, GLASS, LADDER, STONE } from '../../src/world/blocks/index';
import { blockLight, effEmit, effOpacity, fallBlocked, MAX_LIGHT, packLight, skyLight } from '../../src/world/blocks/light';
import { LIGHT_LO, LIGHT_W, lightIndex } from '../../src/world/store/padded';

describe('fluid byte (SP3a spec §2.1)', () => {
  test('bits 0-2 level, bit 3 falling, bits 4-5 type, bit 6 unsettled, bit 7 finite (SP7c spec §2.2)', () => {
    expect([FLUID_NONE, FLUID_WATER, FLUID_LAVA]).toEqual([0, 1, 2]);
    expect(NO_FLUID).toBe(0);
    expect(packFluid(FLUID_NONE, 0)).toBe(0);
    expect(packFluid(FLUID_NONE, 7)).toBe(0b0000_0111);
    expect(packFluid(FLUID_NONE, 0, true)).toBe(0b0000_1000);
    expect(packFluid(FLUID_WATER, 0)).toBe(0b0001_0000);
    expect(packFluid(FLUID_LAVA, 0)).toBe(0b0010_0000);
    expect(packFluid(FLUID_NONE, 0, false, true)).toBe(0b0100_0000);
    expect(packFluid(FLUID_LAVA, 5, true, true)).toBe(0b0110_1101);
    expect(WATER_SOURCE).toBe(packFluid(FLUID_WATER, 0));
    expect(WATER_SOURCE).toBe(16);
    expect(LAVA_SOURCE).toBe(packFluid(FLUID_LAVA, 0));
    expect(LAVA_SOURCE).toBe(32);
  });

  test('pack and unpack round-trip over every byte with bit 7 clear', () => {
    for (let b = 0; b < 128; b++) {
      expect(packFluid(fluidType(b), fluidLevel(b), fluidFalling(b), fluidUnsettled(b))).toBe(b);
    }
  });

  test('fields read back; bit 7 is ignored by the readers and never set by packFluid without its flag', () => {
    for (const type of [0, 1, 2, 3]) {
      for (let level = 0; level < 8; level++) {
        for (const falling of [false, true]) {
          for (const unsettled of [false, true]) {
            const b = packFluid(type, level, falling, unsettled);
            expect(b & 0x80).toBe(0);
            for (const x of [b, b | 0x80]) {
              expect(fluidType(x)).toBe(type);
              expect(fluidLevel(x)).toBe(level);
              expect(fluidFalling(x)).toBe(falling);
              expect(fluidUnsettled(x)).toBe(unsettled);
              expect(hasFluid(x)).toBe(type !== 0);
            }
          }
        }
      }
    }
  });

  test('out-of-range fields are masked to their width', () => {
    expect(packFluid(FLUID_WATER, 9)).toBe(packFluid(FLUID_WATER, 1));
    expect(packFluid(5, 0)).toBe(packFluid(1, 0));
  });
});

describe('bit 7 changes nothing (SP7c spec §2.2): light', () => {
  type At = (x: number, y: number, z: number) => number;
  /** The light region's blocks and fluid from `blockAt`/`fluidAt`, its `lightBlocking` by `fallBlocked` (lightInitial's fill). */
  function fill(s: LightScratch, blockAt: At, fluidAt: At): void {
    const r = s.region;
    for (let z = LIGHT_LO; z < LIGHT_LO + LIGHT_W; z++) {
      for (let x = LIGHT_LO; x < LIGHT_LO + LIGHT_W; x++) {
        let lb = -64;
        let above = AIR;
        for (let y = 319; y >= -64; y--) {
          const i = lightIndex(x, y, z);
          const b = blockAt(x, y, z);
          const f = fluidAt(x, y, z);
          r.blocks[i] = b;
          r.fluid[i] = f;
          if (lb === -64 && fallBlocked(b, f, above)) lb = y + 1;
          above = b;
        }
        r.lightBlocking[(z - LIGHT_LO) * LIGHT_W + (x - LIGHT_LO)] = lb;
      }
    }
  }

  test('effOpacity, effEmit and fallBlocked read the same on b and b | 128, for every b in 0 … 127', () => {
    for (const state of [AIR, STONE, GLASS, LADDER]) {
      for (let b = 0; b < 128; b++) {
        const f = b | FLUID_FINITE;
        expect([effOpacity(state, f), effEmit(state, f)], `state ${state}, byte ${b}`).toEqual([effOpacity(state, b), effEmit(state, b)]);
        for (const above of [AIR, STONE]) expect(fallBlocked(state, f, above), `state ${state}, byte ${b}`).toBe(fallBlocked(state, b, above));
      }
    }
  });

  test('a mixed water fixture lit, then relit with every water byte | 128: light arrays identical', () => {
    // Stone up to y 40 with a stone roof over x, z 0 … 12 at y 50 (a flooded pocket under it); water over x, z −10 … 20
    // at y 41 … 44: sources below, the top layer's levels 0 … 7 by position, a waterlogged ladder at (3, 41, 3), a falling
    // column at (8, 41 … 49, 8) under the roof; a lava source at (−12, 41, −12) for the block BFS.
    const blockAt: At = (x, y, z) => (y <= 40 || (y === 50 && x >= 0 && x <= 12 && z >= 0 && z <= 12) ? STONE
      : x === 3 && y === 41 && z === 3 ? LADDER : AIR);
    const water: At = (x, y, z) => {
      if (x === -12 && y === 41 && z === -12) return LAVA_SOURCE;
      if (x === 8 && z === 8 && y >= 41 && y <= 49) return packFluid(FLUID_WATER, 0, true);
      if (x < -10 || x > 20 || z < -10 || z > 20 || y < 41 || y > 44) return NO_FLUID;
      return y < 44 ? WATER_SOURCE : packFluid(FLUID_WATER, (x + 2 * z) & 7, false, ((x ^ z) & 3) === 0);
    };
    const finite: At = (x, y, z) => {
      const b = water(x, y, z);
      return fluidType(b) === FLUID_WATER ? b | FLUID_FINITE : b;
    };
    const s = createLightScratch();
    fill(s, blockAt, water);
    const lightBlocking = s.region.lightBlocking.slice();
    lightRegion(s);
    const light = s.region.light.slice();
    expect(light.some((l) => (l & 15) > 0), 'the lava lit the block BFS').toBe(true);
    fill(s, blockAt, finite);
    expect(s.region.fluid[lightIndex(0, 44, 0)]! & FLUID_FINITE).toBe(FLUID_FINITE);
    expect(s.region.lightBlocking).toEqual(lightBlocking);
    lightRegion(s);
    expect(s.region.light).toEqual(light);
  });
});

describe('light byte (SP3a spec §2.1)', () => {
  test('sky << 4 | block, round trip over every byte', () => {
    expect(MAX_LIGHT).toBe(15);
    expect(packLight(15, 0)).toBe(0xf0);
    expect(packLight(0, 15)).toBe(0x0f);
    expect(packLight(3, 12)).toBe(0x3c);
    for (let b = 0; b < 256; b++) {
      expect(packLight(skyLight(b), blockLight(b))).toBe(b);
      expect(skyLight(b)).toBe(b >> 4);
      expect(blockLight(b)).toBe(b & 15);
    }
    expect(packLight(16, 17)).toBe(packLight(0, 1));
  });
});
