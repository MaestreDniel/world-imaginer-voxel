import { toUniform } from '../../src/core/noise/cdf';
import { noiseFor } from '../../src/gen/context';
import { pickBiome } from '../../src/gen/biomes/picker';
import { biomeId } from '../../src/gen/biomes/registry';
import { newClimate, sampleClimate } from '../../src/gen/column/climate';
import { columnPoint } from '../../src/gen/column/columnPoint';
import { newRiver, sampleRivers } from '../../src/gen/column/rivers';
import { newShape, sampleShape } from '../../src/gen/column/shape';
import { findSpawn } from '../../src/gen/column/spawn';
import { biomeSharesInto, biomeSharesLength, summarizeBiomeShares } from '../../src/metrics/biomeShares';
import { Moments, samplePoints } from '../../src/metrics/noiseStats';
import { ctxFor } from '../harness/gen';
import { metricTest } from '../harness/metric';

type Tier = 'fast' | 'quick' | 'full';
const TIER = (process.env.METRICS_TIER ?? 'fast') as Tier;
const pick = <T>(fast: T, quick: T, full: T): T => (TIER === 'full' ? full : TIER === 'quick' ? quick : fast);

const TAIGA_OR_WINDSWEPT = new Set([biomeId('windswept_hills'), biomeId('taiga'), biomeId('snowy_taiga')]);
const COAST_BIOMES = new Set([biomeId('beach'), biomeId('snowy_beach'), biomeId('stony_shore')]);

metricTest('B1', ['minShare', 'minRareShare', 'largestLand', 'oceanFamilyMin', 'oceanFamilyMax', 'ties', 'outside'], () => {
  const seeds = pick(2, 4, 8);
  const n = pick(40000, 100000, 250000);
  const sum = new Float64Array(biomeSharesLength());
  for (let s = 1; s <= seeds; s++) biomeSharesInto(ctxFor(String(s)), samplePoints(`B1.${s}`, n), 0, n, sum);
  const r = summarizeBiomeShares(sum);
  return {
    minShare: r.minShare, minRareShare: r.minRareShare, largestLand: r.largestLand,
    oceanFamilyMin: r.oceanFamily, oceanFamilyMax: r.oceanFamily, ties: r.ties, outside: r.outside,
  };
});

/** B4: one point in this many is read whole wherever it lies, and its biome, C and T compared. */
const B4_WHOLE_EVERY = 16;

/**
 * A point's biome, C and T come from its climate, shape and rivers, as `columnPoint` picks them (and B1's
 * `biomeSharesInto`); its lakes, three quarters of `columnPoint`'s time at random points, decide only the water level,
 * which B4 reads in the coast band alone. So `columnPoint` runs there and at one point in `B4_WHOLE_EVERY` (SP8b1 spec §8).
 */
metricTest('B4', ['hotColdSpruceWindswept', 'coastBandBeach'], () => {
  const n = pick(60000, 200000, 500000);
  let spruce = 0;
  let spruceBad = 0;
  let coast = 0;
  let coastBeach = 0;
  const climate = newClimate();
  const shape = newShape();
  const river = newRiver();
  const coords = new Float64Array(6);
  for (let s = 1; s <= 2; s++) {
    const ctx = ctxFor(String(s));
    const pts = samplePoints(`B4.${s}`, n);
    for (let i = 0; i < n; i++) {
      const x = pts.x[i]!;
      const z = pts.z[i]!;
      const c = sampleClimate(ctx, x, z, climate);
      const s0 = sampleShape(ctx, c, coords, shape);
      const biome = pickBiome(ctx, c.C, c.E, c.PV, c.T, c.H, c.W, s0.offset0, sampleRivers(ctx, c, s0, river).wet);
      if (TAIGA_OR_WINDSWEPT.has(biome)) {
        spruce++;
        const hot = c.T > 0.6;
        const coldWindswept = biome === biomeId('windswept_hills') && c.T < -0.6;
        if (hot || coldWindswept) spruceBad++;
      }
      const band = c.C >= -0.22 && c.C <= -0.1;
      if (!band && i % B4_WHOLE_EVERY !== 0) continue;
      const whole = columnPoint(ctx, x, z);
      if (whole.biome !== biome || whole.C !== c.C || whole.T !== c.T) {
        throw new Error(`B4: seed ${s}, point ${i} (${x}, ${z}): columnPoint reads biome ${whole.biome}, C ${whole.C}, T ${whole.T}, not ${biome}, ${c.C}, ${c.T}`);
      }
      if (band && whole.surfaceWaterLevel === -Infinity) {
        coast++;
        if (COAST_BIOMES.has(biome)) coastBeach++;
      }
    }
  }
  return { hotColdSpruceWindswept: spruceBad / spruce, coastBandBeach: coastBeach / coast };
});

metricTest('N4', ['originSdRatio', 'spawnTopShare', 'spawnDistinct', 'spawnOnLand'], () => {
  const seeds = 64;
  const fields = ['C', 'E', 'W', 'T', 'H', 'R'] as const;
  const origin = fields.map(() => new Moments());
  const global = fields.map(() => new Moments());
  const spawnCounts = new Map<number, number>();
  let onLand = 0;
  for (let s = 1; s <= seeds; s++) {
    const ctx = ctxFor(String(s));
    fields.forEach((f, k) => {
      const nz = noiseFor(ctx, `climate.${f}`);
      origin[k]!.add(toUniform(nz.z2(0, 0)));
      for (let i = 0; i < pick(64, 256, 1024); i++) global[k]!.add(toUniform(nz.z2(i * 7919 - 400000, i * -6271 + 300000)));
    });
    const sp = findSpawn(ctx);
    spawnCounts.set(sp.biome, (spawnCounts.get(sp.biome) ?? 0) + 1);
    const p = columnPoint(ctx, sp.x, sp.z);
    if (p.surfaceWaterLevel === -Infinity && !sp.fallback) onLand++;
  }
  const originSdRatio = Math.min(...fields.map((_, k) => origin[k]!.sd / global[k]!.sd));
  return { originSdRatio, spawnTopShare: Math.max(...spawnCounts.values()) / seeds, spawnDistinct: spawnCounts.size, spawnOnLand: onLand / seeds };
});
