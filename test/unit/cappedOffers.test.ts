/**
 * The water rule with its distance limit (SP7f plan, Task 7; `src/world/blocks/cappedOffers.ts`), which the springs'
 * density prediction keeps: its limit cases, and on random worlds its offers against `ruleOffers`' at every distance.
 */
import { describe, expect, test } from 'vitest';
import { CAVE_BIOME } from '../../src/core/constants';
import { Xoshiro128 } from '../../src/core/rng';
import { cappedWaterOffers, WATER_DENSITY_DIST } from '../../src/world/blocks/cappedOffers';
import { FLUID_WATER, LAVA_SOURCE, NO_FLUID, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { FLUID_VALUE_DRY, FLUID_VALUE_FALLING, FLUID_VALUE_SOURCE, OFFER_STRIDE, ruleOffers, type FluidRuleReader } from '../../src/world/blocks/fluidRules';

const ABYSS = CAVE_BIOME.abyss;
/** The settle's value of flowing level k. */
const flowing = (k: number): number => 1 + k;

/** Air over a stone plane (y < 0), with the sides of `walls` at y 0 solid and the abyss's nibble everywhere in `abyss`. */
function level(walls: readonly (readonly [number, number])[] = [], abyss = false): FluidRuleReader {
  return {
    passable: (x, y, z) => y >= 0 && !(y === 0 && walls.some(([wx, wz]) => wx === x && wz === z)),
    protoFluid: () => NO_FLUID,
    nibble: () => (abyss ? ABYSS : 0),
  };
}

/** The offers at (0, 0, 0) as `dx,dy,dz,value,dist` strings, sorted, and the returned count and limit flag. */
function offers(r: FluidRuleReader, value: number, dist: number, y = 0): { list: string[]; count: number; unsettled: boolean } {
  const out = new Int32Array(45);
  const ret = cappedWaterOffers(r, 0, y, 0, value, dist, out);
  const count = ret & 15;
  const list: string[] = [];
  for (let i = 0; i < count; i++) list.push(Array.from(out.subarray(i * 5, i * 5 + 5)).join(','));
  return { list: list.sort(), count, unsettled: (ret & 16) !== 0 };
}

describe('cappedWaterOffers: the limit (moved from fluidRules.test.ts)', () => {
  test('the limit is 12 blocks', () => {
    expect(WATER_DENSITY_DIST).toBe(12);
  });

  test('at the limit beside a passable voxel: no offer, +16; against a wall: no offer, no +16', () => {
    expect(offers(level(), flowing(3), WATER_DENSITY_DIST)).toEqual({ list: [], count: 0, unsettled: true });
    // One below the limit still spreads, at the limit's distance.
    expect(offers(level(), flowing(3), WATER_DENSITY_DIST - 1)).toEqual({
      list: [`-1,0,0,${flowing(4)},12`, `0,0,-1,${flowing(4)},12`, `0,0,1,${flowing(4)},12`, `1,0,0,${flowing(4)},12`], count: 4, unsettled: false,
    });
    const walled = level([[1, 0], [-1, 0], [0, 1], [0, -1]]);
    expect(offers(walled, flowing(3), WATER_DENSITY_DIST)).toEqual({ list: [], count: 0, unsettled: false });
  });

  test('abyss air is no exception: +16 at the limit beside it', () => {
    expect(offers(level([[-1, 0], [0, 1], [0, -1]], true), flowing(2), WATER_DENSITY_DIST)).toEqual({ list: [], count: 0, unsettled: true });
  });

  test('a fall keeps its distance, at the limit too', () => {
    const air: FluidRuleReader = { passable: () => true, protoFluid: () => NO_FLUID, nibble: () => 0 };
    for (const d of [3, WATER_DENSITY_DIST]) {
      expect(offers(air, FLUID_VALUE_FALLING, d, 5)).toEqual({ list: [`0,-1,0,${FLUID_VALUE_FALLING},${d}`], count: 1, unsettled: false });
    }
  });
});

/** The side of a random world, its centre at 5. */
const SIDE = 11;
/** The worlds compared. */
const WORLDS = 2000;

test('on 2,000 random 11³ worlds the offers are ruleOffers\' in its order, with the distance; at the limit the spread alone goes', () => {
  const rng = new Xoshiro128(7);
  const cells = new Int16Array(SIDE ** 3);
  const at = (x: number, y: number, z: number): number => (
    x < 0 || y < 0 || z < 0 || x >= SIDE || y >= SIDE || z >= SIDE ? -1 : cells[(y * SIDE + z) * SIDE + x]!);
  /** A cell holds −1 (rock) or its proto fluid byte. */
  const r: FluidRuleReader = {
    passable: (x, y, z) => at(x, y, z) >= 0,
    protoFluid: (x, y, z) => Math.max(0, at(x, y, z)),
    nibble: () => 0,
  };
  const bytes = [WATER_SOURCE, WATER_SOURCE, WATER_SOURCE, LAVA_SOURCE, packFluid(FLUID_WATER, 2), packFluid(FLUID_WATER, 0, true)];
  const plain = new Int32Array(9 * OFFER_STRIDE);
  const out = new Int32Array(45);
  const seen = { falls: 0, spreads: 0, sources: 0, cut: 0 };
  for (let w = 0; w < WORLDS; w++) {
    const rock = 20 + rng.nextInt(50);
    const wet = rng.nextInt(50);
    for (let i = 0; i < cells.length; i++) {
      cells[i] = rng.nextInt(100) < rock ? -1 : rng.nextInt(100) < wet ? bytes[rng.nextInt(bytes.length)]! : NO_FLUID;
    }
    const c = (SIDE - 1) / 2;
    // The centre is open; half the time a proto water source, so new sources are offered.
    const source = rng.nextInt(2) === 0;
    cells[(c * SIDE + c) * SIDE + c] = source ? WATER_SOURCE : NO_FLUID;
    const value = source ? FLUID_VALUE_SOURCE : 1 + rng.nextInt(FLUID_VALUE_DRY - 1);
    const n = ruleOffers(FLUID_WATER, r, c, c, c, value, plain);
    for (const dist of [0, WATER_DENSITY_DIST - 1, WATER_DENSITY_DIST]) {
      const want: number[][] = [];
      let cut = false;
      for (let o = 0; o < n * OFFER_STRIDE; o += OFFER_STRIDE) {
        const [dx, dy, dz, v] = plain.subarray(o, o + OFFER_STRIDE) as unknown as [number, number, number, number];
        const spread = dy === 0 && v !== FLUID_VALUE_SOURCE;
        if (dist === 0) seen[dy !== 0 ? 'falls' : spread ? 'spreads' : 'sources']++;
        if (spread && dist === WATER_DENSITY_DIST) cut = true;
        else want.push([dx, dy, dz, v, dy === 0 ? dist + 1 : dist]);
      }
      if (cut) seen.cut++;
      const ret = cappedWaterOffers(r, c, c, c, value, dist, out);
      const got = Array.from({ length: ret & 15 }, (_, i) => Array.from(out.subarray(5 * i, 5 * i + 5)));
      expect([w, dist, (ret & 16) !== 0, got]).toEqual([w, dist, cut, want]);
    }
  }
  for (const [kind, count] of Object.entries(seen)) expect(count, kind).toBeGreaterThan(100);
});
