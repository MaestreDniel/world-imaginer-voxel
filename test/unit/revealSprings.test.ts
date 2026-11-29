/**
 * The spring predicate by shape (SP7b spec §3.4, D18; `src/gen/fluids/reveal.ts`): `springOutlet` on hand-built
 * `SettleSource`s over plain maps (stone or deepslate everywhere, then each case's voxels): the three kinds T places
 * (a mountain face, an island edge, an abyss lava spring) match with their outlet's side; a tagged lava voxel, two
 * adjacent springs, a source whose outlet holds water and a flowing byte do not; an untagged notch of water with three
 * solid sides and a dry open side matches (the false-hit shape the scan measures, `F4.springFalseHits`), with two open
 * sides it does not. `findSprings` keeps exactly the springs of a seed list, ascending. `springMatches` (the harness's
 * comparison with T's springs) on real columns of seed '42'.
 */
import { describe, expect, test } from 'vitest';
import { CAVE_BIOME, CAVE_KIND, MIN_Y } from '../../src/core/constants';
import { resolveProfile } from '../../src/core/params/profiles';
import { seedFromInput } from '../../src/core/seed';
import { findSprings, springOutlet } from '../../src/gen/fluids/reveal';
import type { SettleSource } from '../../src/gen/fluids/settle';
import { LAVA_CHUNKS, WATER_CHUNKS } from '../../src/metrics/sp7aGoldens';
import { FLUID_WATER, LAVA_SOURCE, NO_FLUID, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, DEEPSLATE, STONE } from '../../src/world/blocks/index';
import { genRegion } from '../harness/region';
import { springMatches } from '../harness/water';

/** The hand-built window: world x, z 0 … 47, every y. */
const X0 = 0;
const X1 = 48;
const W = X1 - X0;
/** An abyss outlet's cave byte: tagged air (cheese) of the abyss nibble. */
const ABYSS_AIR = (CAVE_BIOME.abyss << 4) | CAVE_KIND.cheese;
const N = 0;
const E = 1;
const S = 2;
const Wst = 3;

/** A voxel the case sets: its block, proto fluid byte and cave byte. */
interface Cell { block: number; fluid: number; cave: number }

/** A hand-built window: `base(x, y, z)` everywhere (no fluid, cave byte 0), then the set cells. */
class Hand {
  readonly cells = new Map<string, Cell>();
  readonly base: (x: number, y: number, z: number) => number;
  constructor(base: (x: number, y: number, z: number) => number = () => STONE) { this.base = base; }
  set(x: number, y: number, z: number, block: number, fluid = NO_FLUID, cave = 0): this {
    this.cells.set(`${x},${y},${z}`, { block, fluid, cave });
    return this;
  }
  /** Dry air of cave byte `cave` from y0 to y1 (inclusive) at (x, z). */
  air(x: number, z: number, y0: number, y1: number, cave = 0): this {
    for (let y = y0; y <= y1; y++) this.set(x, y, z, AIR, NO_FLUID, cave);
    return this;
  }
  get src(): SettleSource {
    const at = (x: number, y: number, z: number): Cell | undefined => {
      if (x < X0 || x >= X1 || z < X0 || z >= X1) throw new Error(`read outside the window at (${x}, ${y}, ${z})`);
      return this.cells.get(`${x},${y},${z}`);
    };
    return {
      x0: X0, z0: X0, x1: X1, z1: X1,
      block: (x, y, z) => at(x, y, z)?.block ?? this.base(x, y, z),
      fluid: (x, y, z) => at(x, y, z)?.fluid ?? NO_FLUID,
      cave: (x, y, z) => at(x, y, z)?.cave ?? 0,
    };
  }
}

/** The settle's packed key of world voxel (x, y, z) in the hand-built window. */
const keyOf = (x: number, y: number, z: number): number => ((y - MIN_Y) * W + (z - X0)) * W + (x - X0);

/** A water spring in a stone face at (8, 100, 8), its outlet east into air over a 10-deep drop. */
const mountain = (h: Hand): Hand => h.set(8, 100, 8, AIR, WATER_SOURCE).air(9, 8, 90, 100);
/** An island-edge spring at (20, 200, 20): the island is stone for z ≤ 20, void (air) beyond, its outlet south. */
const islandBase = (x: number, y: number, z: number): number => (z > 20 && x >= 16 && x < 24 ? AIR : STONE);
/** An abyss lava spring in deepslate at (30, −40, 30), its outlet west into abyss air over a 6-deep drop. */
const lava = (h: Hand, cave = 0): Hand => h.set(30, -40, 30, AIR, LAVA_SOURCE, cave).air(29, 30, -46, -40, ABYSS_AIR);

describe('springOutlet: the spring predicate by shape (SP7b spec §3.4, D18)', () => {
  test('a mountain-face spring (stone around, outlet east into air over a 10-deep drop) → 1 (E)', () => {
    expect(springOutlet(mountain(new Hand()).src, 8, 100, 8)).toBe(E);
  });

  test('an island-edge spring (outlet over void) → its side (S)', () => {
    const h = new Hand(islandBase).set(20, 200, 20, AIR, WATER_SOURCE);
    expect(springOutlet(h.src, 20, 200, 20)).toBe(S);
  });

  test('an abyss lava spring (deepslate, cave byte 0, outlet into abyss air of nibble 3) → its side (W)', () => {
    const h = lava(new Hand(() => DEEPSLATE));
    expect(h.src.cave(29, -40, 30) >> 4).toBe(CAVE_BIOME.abyss);
    expect(springOutlet(h.src, 30, -40, 30)).toBe(Wst);
  });

  test('a tagged lava voxel (aquifer lava, cave byte ≠ 0) of the same shape → −1', () => {
    expect(springOutlet(lava(new Hand(() => DEEPSLATE), CAVE_KIND.cheese).src, 30, -40, 30)).toBe(-1);
  });

  test('two adjacent springs side by side ("two-faced") → −1 for both (four sides not three solid)', () => {
    const h = mountain(new Hand()).set(8, 100, 9, AIR, WATER_SOURCE).air(9, 9, 90, 100);
    expect(springOutlet(h.src, 8, 100, 8)).toBe(-1);
    expect(springOutlet(h.src, 8, 100, 9)).toBe(-1);
  });

  test('a one-voxel notch of untagged water: two open sides → −1; three solid sides and an open dry side → a hit (the false-hit shape)', () => {
    // Stone above and below the notch at (40, 63, 40); east and west open, dry.
    const h = new Hand().set(40, 63, 40, AIR, WATER_SOURCE).set(41, 63, 40, AIR).set(39, 63, 40, AIR);
    expect(springOutlet(h.src, 40, 63, 40)).toBe(-1);
    h.set(39, 63, 40, STONE);
    expect(springOutlet(h.src, 40, 63, 40)).toBe(E);
    // Open to the sky above: not a spring.
    h.set(40, 64, 40, AIR);
    expect(springOutlet(h.src, 40, 63, 40)).toBe(-1);
  });

  test('a source whose outlet holds water → −1', () => {
    const h = mountain(new Hand()).set(9, 100, 8, AIR, packFluid(FLUID_WATER, 1));
    expect(springOutlet(h.src, 8, 100, 8)).toBe(-1);
  });

  test('a flowing byte (level 1) in the notch → −1', () => {
    const h = mountain(new Hand()).set(8, 100, 8, AIR, packFluid(FLUID_WATER, 1));
    expect(springOutlet(h.src, 8, 100, 8)).toBe(-1);
  });
});

describe('findSprings (SP7b spec §3.4)', () => {
  test('a seed list holding the springs above and ordinary seeds → exactly the springs, ascending', () => {
    // One window holding a mountain spring, an island-edge spring, an abyss lava spring and the notch hit, plus the
    // non-springs: a tagged lava voxel, an adjacent pair, a flowing byte and a voxel of standing water.
    const h = new Hand((x, y, z) => (y < 0 ? DEEPSLATE : islandBase(x, y, z)));
    mountain(h).set(20, 200, 20, AIR, WATER_SOURCE);
    lava(h);
    h.set(40, 63, 40, AIR, WATER_SOURCE).set(41, 63, 40, AIR);
    h.set(30, -40, 10, AIR, LAVA_SOURCE, CAVE_KIND.cheese).air(29, 10, -46, -40, ABYSS_AIR);
    h.set(4, 120, 4, AIR, WATER_SOURCE).air(5, 4, 110, 120).set(4, 120, 5, AIR, WATER_SOURCE).air(5, 5, 110, 120);
    h.set(12, 150, 12, AIR, packFluid(FLUID_WATER, 1)).air(13, 12, 140, 150);
    h.set(44, 10, 4, AIR, WATER_SOURCE).set(44, 11, 4, AIR, WATER_SOURCE);
    const springs = [keyOf(8, 100, 8), keyOf(20, 200, 20), keyOf(30, -40, 30), keyOf(40, 63, 40)];
    const others = [keyOf(30, -40, 10), keyOf(4, 120, 4), keyOf(4, 120, 5), keyOf(12, 150, 12), keyOf(44, 10, 4), keyOf(44, 11, 4)];
    const seeds = Int32Array.from([others[0]!, springs[3]!, others[1]!, springs[0]!, others[2]!, others[3]!, springs[2]!, others[4]!, springs[1]!, others[5]!]);
    const out = new Int32Array(8);
    const n = findSprings(h.src, seeds, seeds.length, out);
    expect(Array.from(out.subarray(0, n))).toEqual([...springs].sort((a, b) => a - b));
  });
});

describe('springMatches (the scan\'s comparison with T\'s springs, SP7b spec §3.4)', () => {
  test('on real columns of seed \'42\' (a water spring chunk, a lava spring chunk) the predicate finds exactly T\'s springs', async () => {
    const params = resolveProfile('default');
    const seed = seedFromInput('42');
    for (const [cx, cz] of [WATER_CHUNKS[0]!, LAVA_CHUNKS[0]!]) {
      // The chunk with its ring (so every face of its springs lies in the view); the chunk alone as the interior.
      const { view } = await genRegion({ seed: '42', params, cx0: cx - 1, cz0: cz - 1, w: 3, h: 3, upTo: 'T', order: 'spiral', threads: 1 });
      const m = springMatches(view, seed, params, { x0: 16 * cx, z0: 16 * cz, x1: 16 * cx + 16, z1: 16 * cz + 16 });
      expect(m.tSprings, `chunk (${cx}, ${cz})`).toBeGreaterThan(0);
      expect(m, `chunk (${cx}, ${cz})`).toEqual({ hits: m.tSprings - m.adjacent, tSprings: m.tSprings, misses: 0, falseHits: 0, adjacent: m.adjacent });
    }
  }, 60_000);
});
