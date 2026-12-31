/**
 * DT1's settle windows (SP7a spec §13.4, D30; Task 17), pinned as literals with their scans (rulings P18, P28):
 * candidate S(a, b) is `windowScans.ts`' `settleWindowAt` (the 10 × 10 region at chunk origin (6a − 2, 6b − 2), whose
 * 6 × 6 interior is at (6a, 6b)), seed '42', profile default, generated up to 'D', each holding its feature over the
 * interior (`settleFeatures`, `settleWindowHolds`). Kept apart from the metric files so that `regionSettle.metric.ts`,
 * `light.metric.ts` and later readers (streaming, the bench, R1's sites, the golden) import it without registering a
 * metric file's tests. A re-scan (`scanSettleWindow`, from a throwaway test) edits this file only, the metrics re-check
 * each window's feature ("each SETTLE_WINDOWS entry still holds its feature", `regionSettle.metric.ts`).
 * The scans at Task 17 (`GENERATOR_VERSION` 10, before the springs):
 * - `coast`: S(−10, −10) at ring 10, the first candidate past the coast's prefilter (none within ring 9): 1,534 sea
 *   and 5,552 land positions, 1,520 settled voxels, 73 spills from the sea's walls and 554 settle-made voxels in caves
 *   (a flooded cave's border).
 * - `contact`: S(1, 0) at ring 1: 6 lava voxels beside water (1,149 settled voxels).
 * - `streamOverPool`: S(0, 0) at ring 0: 25 settle-made falling voxels under a settle-made stream, beside a settle-made
 *   pool (285 settled voxels).
 * Task 19's re-scan of `coast` (the water springs; the coast now holds a water spring too, `scanSettleWindow` with the
 * springs prefilter `interiorSprings`, taking S(1, 0) and S(0, 0) as taken): S(19, −30) at ring 30, the 273rd coast
 * candidate and the first whose interior's springs step accepts a spring: 1,285 sea and 7,033 land positions, 589
 * settled voxels, 27 spills, 482 settle-made voxels in caves, 38 falls over a settle-made stream, 1 water spring.
 * `contact` and `streamOverPool` keep their windows (each still holds its feature).
 * Task 21 (the lava springs; rulings P42): `contact` must also hold flowing lava (`SettleFeatures.flowingLava`); S(1, 0)
 * holds 4 flowing lava voxels beside its 6 contacts, so no window moves.
 * SP8b1 (its spec §6) freezes the sea of the first coast, which stays as the cold one, held to ice, and adds a warm coast
 * whose water stays open: `scanSettleWindow` with `warm`, the other three taken, `GENERATOR_VERSION` 11, without SP8b1's steps:
 * S(−19, −8) at ring 19, the second coast candidate with no cold point and a water spring: 2,598 sea and 6,327 land
 * positions, 365 settled voxels, 1 spill (the least it may hold), 229 settle-made voxels in caves, 34 falls over a
 * settle-made stream, 2 water springs, 48 water/lava contacts and 97 flowing lava voxels. With them: 403 settled,
 * 1 spill, 241 in caves, 57 contact rocks, 80 flowing lava voxels, no ice. The contact window then holds rock and no water
 * that touches lava (`settleWindowHolds`).
 */
import type { SettleFeature } from './windowScans';

/** A settle window: the feature it holds and its candidate S(a, b). */
export interface SettleWindow {
  readonly feature: SettleFeature;
  readonly a: number;
  readonly b: number;
}

/** DT1's settle windows (header): one per feature in `SETTLE_FEATURES` order, the first coast cold, then the warm coast. */
export const SETTLE_WINDOWS: readonly SettleWindow[] = [
  { feature: 'coast', a: 19, b: -30 },
  { feature: 'contact', a: 1, b: 0 },
  { feature: 'streamOverPool', a: 0, b: 0 },
  { feature: 'coast', a: -19, b: -8 },
];

/**
 * DT1's last window (SP7f spec §8.2): S(−2, −2) of the large_biomes profile, seed '42', whose interior column (−11, −9)
 * gets another settle when the voxels outside its 5 × 5 read as rock (§6.3's edge rule). Not one of `SETTLE_WINDOWS`,
 * whose readers index them and take the default profile.
 */
export const EDGE_SETTLE_WINDOW = { profile: 'large_biomes', a: -2, b: -2, column: [-11, -9] } as const;
