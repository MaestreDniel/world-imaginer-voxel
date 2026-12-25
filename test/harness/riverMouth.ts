/**
 * The river-mouth prescan (SP7b spec §10, D15): SP7a's seed-'42' caves regions hold no river mouth (river flags exist
 * only on land columns, `src/gen/column/rivers.ts`' `land`), so the `riverMouth` review link is found by a 2-D search of
 * the column field first. `riverMouthPrescan` reads `samplePoint` (no steep) on the lattice of `step`-block points
 * within `radius` blocks of the profile's spawn (`findSpawn`, itself on a 64-block lattice, so the lattice holds it):
 * a point is a mouth when it is riverWet, outside every lake (`lakeMask` 0) and one of its four `step`-neighbours reads
 * `offset0` < 63 (the sea floor a river meets: `rivers.ts` never wets a column with `offset0` below sea level). Only the
 * points within `radius + step` of the spawn are read: a mouth lies within `radius` and its neighbours one `step` from
 * it, so a point farther out is neither. The mouths are clustered 64 apart, nearest to spawn first: in (distance, z, x)
 * order each is kept when no kept mouth lies within 64 blocks of it. One region generated at a mouth and `waterExamples`
 * with the tightened predicate (`water.ts`) then give the pose; a tool run, not a CI test.
 */
import { SEA_LEVEL } from '../../src/core/constants';
import { resolveProfile, type ProfileId } from '../../src/core/params/profiles';
import { seedFromInput } from '../../src/core/seed';
import { newPointRecord, samplePoint } from '../../src/gen/column/columnPoint';
import { findSpawn } from '../../src/gen/column/spawn';
import { createGenContext } from '../../src/gen/context';

/** Kept mouths lie at least this far apart (blocks). */
export const RIVER_MOUTH_CLUSTER = 64;

/**
 * The river mouths of (seed, profile) within `radius` blocks of its spawn on the `step`-block lattice (see the header):
 * each at its lattice point, with `d` its distance from the spawn, nearest first.
 */
export function riverMouthPrescan(seed: string, profile: ProfileId, radius = 2048, step = 4): Array<{ x: number; z: number; d: number }> {
  const ctx = createGenContext(seedFromInput(seed), resolveProfile(profile));
  const spawn = findSpawn(ctx);
  // The lattice square around the spawn, one point of margin for the neighbours: index (j·n + i) for
  // (spawn.x + (i − r − 1)·step, spawn.z + (j − r − 1)·step).
  const r = Math.floor(radius / step);
  const n = 2 * r + 3;
  const low = new Uint8Array(n * n);
  const wet = new Uint8Array(n * n);
  const p = newPointRecord();
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const dx = (i - r - 1) * step;
      const dz = (j - r - 1) * step;
      if (Math.hypot(dx, dz) > radius + step) continue;
      samplePoint(ctx, spawn.x + dx, spawn.z + dz, false, p);
      low[j * n + i] = p.offset0 < SEA_LEVEL ? 1 : 0;
      wet[j * n + i] = p.riverWet && p.lakeMask === 0 ? 1 : 0;
    }
  }
  const found: Array<{ x: number; z: number; d: number }> = [];
  for (let j = 1; j < n - 1; j++) {
    for (let i = 1; i < n - 1; i++) {
      const k = j * n + i;
      if (wet[k] === 0 || low[k - 1]! + low[k + 1]! + low[k - n]! + low[k + n]! === 0) continue;
      const dx = (i - r - 1) * step;
      const dz = (j - r - 1) * step;
      const d = Math.hypot(dx, dz);
      if (d <= radius) found.push({ x: spawn.x + dx, z: spawn.z + dz, d });
    }
  }
  found.sort((a, b) => a.d - b.d || a.z - b.z || a.x - b.x);
  const kept: Array<{ x: number; z: number; d: number }> = [];
  for (const m of found) {
    if (kept.every((k) => Math.hypot(m.x - k.x, m.z - k.z) >= RIVER_MOUTH_CLUSTER)) kept.push(m);
  }
  return kept;
}
