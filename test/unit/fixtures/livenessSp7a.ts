/**
 * The pins and helpers SP7a's liveness tests share (`livenessSp7a.test.ts`, `livenessSp7aWater.test.ts`,
 * `livenessSp7aIsland.test.ts`, `livenessSp7aLava.test.ts`; split by leaf group in SP7b Task 8's lever 8c, its spec §2,
 * so CI's unit shards run them in parallel, SP6b Task 58's pattern): each leaf group's U2 verdicts, which the full-tier
 * audit in `livenessSp7a.test.ts` reads too, and the re-derivations of what a witness column holds.
 */
import { expect } from 'vitest';
import { DEFAULTS } from '../../../src/core/params/defaults';
import { perturbations } from '../../../src/metrics/liveness';
import { newSpringList } from '../../../src/gen/fluids/springs';
import { terrainSpringsDebug } from '../../../src/gen/pipeline/terrainStage';
import { fillColumnT } from '../../../src/metrics/region';
import { cavePickerOf, fillCaveColumnPass, newCaveColumnPass } from '../../../src/gen/biomes/cavePicker';
import { buildColumnSample, newColumnSample } from '../../../src/gen/column/columnStage';
import { aquiferInputs, inAbyssMargin } from '../../../src/gen/fluids/aquifer';
import { createStore } from '../../../src/world/store/store';
import type { GenContext } from '../../../src/gen/context';
import { AQUIFER_LEAVES, CTX, ISLAND_SPRING_LEAVES, LAVA_SPRING_LEAVES, SPRING_LEAVES, leaf } from './liveness';

/**
 * The cave air of column (cx, cz) at seed 42, re-derived from a fresh T column: the lowest y holding cave air, the column
 * sample's lattice offsets and, with `margin` set, the tagged voxels outside the abyss in the abyss margin's band between
 * `aquifer.abyssMargin`'s steps (in the margin at the widest m and not at the narrowest; 0 without `margin`).
 */
export function caveAirFacts(cx: number, cz: number, margin: boolean): { lowest: number; band: number; offsets: number[] } {
  const store = createStore({ shared: false, maxBlockBytes: 1 << 20, maxByteBytes: 1 << 20 });
  expect(fillColumnT(store, CTX, cx, cz, () => false)).toBe(true);
  const v = store.proto(cx, cz)!;
  const sample = buildColumnSample(CTX, cx, cz, newColumnSample());
  const offsets = Array.from(sample.f.offset);
  let wide = null, narrow = null, pick = null, pass = null;
  if (margin) {
    const steps = perturbations(leaf('aquifer.abyssMargin'), DEFAULTS.aquifer.abyssMargin) as number[];
    wide = aquiferInputs(CTX, { ...DEFAULTS.aquifer, abyssMargin: Math.max(DEFAULTS.aquifer.abyssMargin, ...steps) }, DEFAULTS.aquifer.noises);
    narrow = aquiferInputs(CTX, { ...DEFAULTS.aquifer, abyssMargin: Math.min(DEFAULTS.aquifer.abyssMargin, ...steps) }, DEFAULTS.aquifer.noises);
    pick = cavePickerOf(CTX);
    pass = fillCaveColumnPass(pick, sample, newCaveColumnPass());
  }
  let lowest = Infinity, band = 0;
  for (let y = -63; y <= 319; y++) for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
    const b = v.cave(lx, y, lz);
    if ((b & 15) === 0) continue;
    lowest = Math.min(lowest, y);
    const x = 16 * cx + lx, z = 16 * cz + lz;
    if (pass !== null && b >> 4 !== 3 && inAbyssMargin(wide!, pick!, pass, x, y, z) && !inAbyssMargin(narrow!, pick!, pass, x, y, z)) band++;
  }
  return { lowest, band, offsets };
}

const SPRINGS = newSpringList();
/** How many springs of kind `kind` (0 water, 1 island, 2 lava) the springs step of column (cx, cz) accepts under `ctx`. */
export function springsAccepted(ctx: GenContext, cx: number, cz: number, kind: 0 | 1 | 2): number {
  terrainSpringsDebug(ctx, cx, cz, SPRINGS);
  return Array.from(SPRINGS.kind.subarray(0, SPRINGS.n)).filter((k) => k === kind).length;
}

/**
 * Each aquifer leaf's U2 verdict at seed 42 (the class columns, the cave columns among them and the intended cave class
 * first; else its bounded aquifer witness): the status leaves, `barrierBand`, `lavaLevel` and the floodedness, spread
 * and barrier noises on the cave columns, `partialInland` on the cliffSteep column, the lava noise on a land column;
 * the ocean thresholds, `surfaceBand`, the lava leaves and `abyssMargin` on their witness (the first columns of
 * `sp7a.liveness.aquifer` whose tagged air holds what the leaf acts on, `aquiferWants`, where a step changes the T
 * column; the margin's in its lateral band, where a step moves a barrier). `surfaceBand`'s witness moved from (21939,
 * −12751) to (−24882, 19024) with the lake roof (Task 15, D24: caves open under the sea and rivers).
 */
const CAVERNS = 'cave column (18487, -15384)';
const TUNNELS = 'cave column (-1986, -30779)';
export const VERDICT: Readonly<Record<(typeof AQUIFER_LEAVES)[number], string>> = {
  'aquifer.enabled': CAVERNS,
  'aquifer.surfaceBand': 'aquifer witness column (-24882, 19024)',
  'aquifer.thresholds.fullInland': TUNNELS,
  'aquifer.thresholds.fullOcean': 'aquifer witness column (-24882, 19024)',
  'aquifer.thresholds.partialInland': 'cliffSteep column (-24200, -4864)',
  'aquifer.thresholds.partialOcean': 'aquifer witness column (-24882, 19024)',
  'aquifer.lavaMaxLevel': 'aquifer witness column (-24882, 19024)',
  'aquifer.lavaThreshold': 'aquifer witness column (-7222, 14133)',
  'aquifer.lavaLevel': TUNNELS,
  'aquifer.barrierBand': CAVERNS,
  'aquifer.abyssMargin': 'aquifer witness column (23901, 1718)',
  'aquifer.noises.floodedness': CAVERNS,
  'aquifer.noises.spread': CAVERNS,
  'aquifer.noises.lava': 'land column (-25833, 16792)',
  'aquifer.noises.barrier': CAVERNS,
};

/**
 * Each water springs leaf's U2 verdict at seed 42: dead on the class columns (no class column's springs step accepts a
 * spring, and no step makes one), live on its bounded mountain witness (`springWitness`: the first examined column of
 * `sp7a.liveness.springs` whose springs step accepts a water spring at the defaults and whose T column a step changes).
 */
export const SPRING_VERDICT: Readonly<Record<(typeof SPRING_LEAVES)[number], string>> = {
  'springs.water.tries': 'mountain witness column (4339, -29505)',
  'springs.water.minFall': 'mountain witness column (32527, 2146)',
};

/**
 * The island springs leaf's U2 verdict at seed 42 (SP7a spec §3.3, §13.7; Task 20; the least fall is the constant
 * `ISLAND_SPRING_MIN_FALL`, not a leaf: Task 20's Spec correction, ruling R18): dead on the default base's class
 * columns (`islands.enabled` is off there, so no island try runs), live on its bounded island witness on the
 * floating_islands base (`islandSpringWitness`: the first examined column of `sp7a.liveness.islandSprings` whose
 * lattice holds an islandMask above 0, whose springs step on that base accepts an island spring and whose T column a
 * step changes; moved from (11988, −20453) by SP7f's `springRun`, Task 9).
 */
export const ISLAND_SPRING_VERDICT: Readonly<Record<(typeof ISLAND_SPRING_LEAVES)[number], string>> = {
  'springs.island.tries': 'island witness column (-21759, 6837)',
};

/**
 * The lava springs leaves' U2 verdicts at seed 42 (SP7a spec §3.4, §13.7; Task 21): dead on the class columns (no class
 * column reaches the abyss's walls with an accepted lava try), live on their bounded abyss witness
 * (`lavaSpringWitness`: the first examined column of `sp7a.liveness.lavaSprings` whose cave-biome pass gives the abyss on
 * its grid, whose springs step accepts a lava spring at the defaults and whose T column a step changes). `minFall` is
 * live by its range's floor (yLo = −55 + minFall moves every try's height), so it stays a leaf (ruling R18's test).
 */
export const LAVA_SPRING_VERDICT: Readonly<Record<(typeof LAVA_SPRING_LEAVES)[number], string>> = {
  'springs.lava.tries': 'abyss witness column (-6733, -6066)',
  'springs.lava.minFall': 'abyss witness column (-20648, -1215)',
};
