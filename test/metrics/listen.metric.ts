import { expect, test } from 'vitest';
import { createHeard, HEARD, listen, WHERE, type WaterKinds } from '../../src/audio/model/listen';
import { CAVE_BIOME, caveBiomeOf } from '../../src/core/constants';
import { resolveProfile } from '../../src/core/params/profiles';
import { Xoshiro128 } from '../../src/core/rng';
import { seedFromInput } from '../../src/core/seed';
import { findSpawn } from '../../src/gen/column/spawn';
import { createGenContext } from '../../src/gen/context';
import { FLUID_WATER, fluidType } from '../../src/world/blocks/fluid';
import { AIR } from '../../src/world/blocks/index';
import { currentTier, metricTest } from '../harness/metric';
import { genRegion, type RegionView } from '../harness/region';

/**
 * AU3 (SP8c1 spec §8.3): the share of places where the listener (`listen`) says what an independent label says, at
 * `PLACES` random places in three windows of lit terrain, seed 42, the default profile; on quick and full alike, and not
 * on fast. This file reaches nothing in `src/sim/`, as `sound.metric.ts`, so `caveSites.ts` stays out of it.
 *
 * A place is a voxel of air or water in a window's middle 48 × 48 blocks, so that no ray leaves the window, from the
 * world's floor to `OVER` blocks over the natural ground. Each is heard afresh: one full answer, 7 calls. Recorded beside
 * the share: the places of each label, and the wrong answers by window.
 */
const SEED = '42';
const PLACES = 2000;
/** Low, or the easiest label, the open air, takes most of the places. */
const OVER = 12;
const SIDE = 6;
/** Calls of `listen` in a full answer. */
const CALLS = 7;
/** Places a label needs for its share to mean anything. */
const LABEL_MIN = 200;

/** The windows' first chunks, picked once with `GENERATOR_VERSION` 12: the last two among those of chunks (−112, 80) to (−81, 111). */
const WINDOWS = [
  { name: 'spawn', cx0: -3, cz0: -3 },
  { name: 'caves', cx0: -106, cz0: 88 },
  { name: 'abyss', cx0: -86, cz0: 92 },
] as const;

const LABELS = ['fluid', 'abyss', 'cave', 'open'] as const;
type Label = (typeof LABELS)[number];

/** What a place is, read without the listener; null at a cave's mouth, neither dark nor under the whole sky. */
function labelOf(v: RegionView, x: number, y: number, z: number): Label | null {
  if (fluidType(v.fluid(x, y, z)) === FLUID_WATER) return 'fluid';
  if (caveBiomeOf(v.tag(x, y, z)) === CAVE_BIOME.abyss) return 'abyss';
  const sky = v.light(x, y, z) >> 4;
  const ground = v.worldSurfaceWG(x, z);
  if (sky === 0 && y < ground) return 'cave';
  return sky === 15 && y >= ground ? 'open' : null;
}

/** What the listener says, in the labels' words. */
function heardAs(heard: Int32Array): Label | 'lava' | 'room' | 'none' {
  if (heard[HEARD.loaded] !== 1) return 'none';
  if (heard[HEARD.fluid] !== 0) return heard[HEARD.fluid] === FLUID_WATER ? 'fluid' : 'lava';
  const where = heard[HEARD.where];
  return where === WHERE.abyss ? 'abyss' : where === WHERE.cave ? 'cave' : where === WHERE.room ? 'room' : 'open';
}

if (currentTier() === 'fast') {
  test.skip('AU3: read on quick and full only (SP8c1 spec §8.3)', () => {});
} else {
  metricTest('AU3', ['value'], async () => {
    const params = resolveProfile('default');
    const spawn = findSpawn(createGenContext(seedFromInput(SEED), params));
    expect.soft([spawn.x >> 4, spawn.z >> 4], 'the first window lies round the spawn').toEqual([WINDOWS[0].cx0 + SIDE / 2, WINDOWS[0].cz0 + SIDE / 2]);
    const rng = new Xoshiro128(1);
    // The grid of biomes and waters is not AU3's: every biome counts as land.
    const water: WaterKinds = new Uint8Array(32);
    const places: Record<Label, number> = { fluid: 0, abyss: 0, cave: 0, open: 0 };
    const wrong: Record<string, number> = {};
    let right = 0;
    for (const [k, { name, cx0, cz0 }] of WINDOWS.entries()) {
      const { view } = await genRegion({ seed: SEED, params, cx0, cz0, w: SIDE, h: SIDE, upTo: 'L', order: 'spiral', threads: 1 });
      const inner = 16 * (SIDE - 3);
      for (let left = Math.floor((PLACES + k) / WINDOWS.length); left > 0;) {
        const x = 16 * cx0 + 24 + rng.nextInt(inner);
        const z = 16 * cz0 + 24 + rng.nextInt(inner);
        const y = rng.nextInt(view.worldSurfaceWG(x, z) + OVER + 64) - 64;
        if (view.block(x, y, z) !== AIR || (view.fluid(x, y, z) !== 0 && fluidType(view.fluid(x, y, z)) !== FLUID_WATER)) continue;
        const label = labelOf(view, x, y, z);
        if (label === null) continue;
        left--;
        places[label]++;
        const heard = createHeard();
        for (let n = 0; n < CALLS; n++) listen(view.store, water, x + 0.5, y + 0.5, z + 0.5, false, heard);
        const said = heardAs(heard);
        if (said === label) {
          right++;
          continue;
        }
        const error = `${name}: ${label} heard as ${said}`;
        wrong[error] = (wrong[error] ?? 0) + 1;
      }
    }
    for (const label of LABELS) expect.soft(places[label], `places labelled ${label}`).toBeGreaterThanOrEqual(LABEL_MIN);
    return { value: right / PLACES, ...places, ...wrong };
  });
}
