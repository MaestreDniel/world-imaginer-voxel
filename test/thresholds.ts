import type { MetricId, SubProjectId } from '../src/core/ids';

export type MetricsTier = 'fast' | 'quick' | 'full';

export interface ThresholdPart {
  min?: number;
  max?: number;
  /** The tiers with a maximum of their own, in place of `max` (absent: `max` on every tier). */
  maxOn?: Readonly<Partial<Record<MetricsTier, number>>>;
  /** First sub-project that gates this part (per-part, master §10 Definition of done). */
  activeFrom: SubProjectId;
  /**
   * The metrics tiers that gate this part (absent: every tier). On the other tiers its value is measured and recorded
   * as an ungated diagnostic (SP3b spec §8.2: T3 gates on the full tier only).
   */
  tiers?: readonly MetricsTier[];
}

/** One entry per metric id; part keys are stable slugs, one per threshold cell of the §6.4 row. */
export type ThresholdTable = Partial<Record<MetricId, Record<string, ThresholdPart>>>;

/** How many voxels one caves group on one tier may hold with fluid they should not (C7's `extraVoxels` reads those above it). */
export interface ExtraPin { readonly extra: number }
/** With it, the counts that C7's `seamColumns`, `seamVoxels` and `seamFronts` are read over. */
export interface SeamPin extends ExtraPin { readonly columns: number; readonly voxels: number; readonly fronts: number }
type ByGroup<T> = Readonly<Partial<Record<'default' | 'presets' | 'biomes', T>>>;
/** Fast gates no seam part, so it holds the extra voxels alone. */
export interface SeamPins { readonly fast?: ByGroup<ExtraPin>; readonly quick?: ByGroup<SeamPin>; readonly full?: ByGroup<SeamPin> }

/**
 * The pins of C7's seam parts (SP7f spec §8.2; Task 18), per tier and caves group: the columns that differ from the settle
 * of the whole region, the voxels missing or weaker, and the cut fronts, each the final build's reading × 1.15 and at
 * least one above it (`seams.ts`' `seamPinOf`). Read (default, presets, biomes), quick:
 * 14 / 951 / 8, 7 / 447 / 5, 20 / 2,099 / 10; full: 19 / 1,574 / 13, 45 / 5,481 / 44, 38 / 3,833 / 21.
 * They fix the gated sample and estimate no other seed. Two profiles at one origin can hold the same places, so the
 * counts are not independent: seed 4's default group reads 31 columns, 20 distinct places (and `extraVoxels` 0).
 * SP8b1 (the user, 2026-12-31; its spec §6): the presets' fronts on quick 6 → 7, the reading with contact rock itself; the
 * other groups read within their pins with it (quick 9 / 7 / 10, full 12 / 46 / 22).
 * `extra` (the user, 2026-12-31, "Vamos con a": one bound per tier; SP8b1 spec §6): the voxels with fluid they should
 * not hold that contact rock leaves, each group's own reading. The worst group of each tier is the user's figure: fast
 * 152, quick 189, full 326. Full is higher because it is a sum over nine regions; the worst single region is still 152.
 * The presets group does not run on fast and has no pin there (`seams.ts`' `extraOverPin`). A reading above its pin is
 * a regression and goes back to the user. Under the lock as the rows are: raising or removing one is a LOOSEN, and so
 * is adding an `extra`.
 */
export const SEAM_PINS: SeamPins = {
  fast: { default: { extra: 0 }, biomes: { extra: 152 } },
  quick: {
    default: { columns: 16, voxels: 1093, fronts: 9, extra: 99 }, presets: { columns: 8, voxels: 514, fronts: 7, extra: 40 }, biomes: { columns: 23, voxels: 2413, fronts: 11, extra: 189 },
  },
  full: {
    default: { columns: 21, voxels: 1810, fronts: 14, extra: 138 }, presets: { columns: 51, voxels: 6303, fronts: 50, extra: 41 }, biomes: { columns: 43, voxels: 4407, fronts: 24, extra: 326 },
  },
};

/** SP8b1's tiers (its spec §6): quick and full. */
const Q: readonly MetricsTier[] = ['quick', 'full'];

/** Locked by test/thresholds.lock.json — change only with `npm run test:accept-thresholds` and a spec amendment. */
export const THRESHOLDS: ThresholdTable = {
  N1: { ksD: { max: 0.015, activeFrom: 'SP1' }, sdErr: { max: 0.02, activeFrom: 'SP1' } },
  N2: { value: { max: 0.02, activeFrom: 'SP1' } },
  N3: { value: { min: 0.9, activeFrom: 'SP1' } },
  N5: { horizontal: { max: 1.15, activeFrom: 'SP1' }, vertical: { max: 1.15, activeFrom: 'SP1' } },
  N6: { value: { max: 0.001, activeFrom: 'SP1' } },
  B1: {
    minShare: { min: 0.003, activeFrom: 'SP2a' }, minRareShare: { min: 0.001, activeFrom: 'SP2a' }, largestLand: { max: 0.16, activeFrom: 'SP2a' },
    oceanFamilyMin: { min: 0.25, activeFrom: 'SP2a' }, oceanFamilyMax: { max: 0.45, activeFrom: 'SP2a' }, ties: { max: 0, activeFrom: 'SP2a' }, outside: { max: 0.02, activeFrom: 'SP2a' },
    // SP3e spec §5.4 (D15): archipelago's own parts (`.out/B1.presets.json`); its minShare floor is the user's per-profile
    // 0.25 % (point 4: measured 0.27 % quick, limited by frozen_river), the other floors as the default's.
    oceanFamilyArchipelago: { min: 0.55, max: 0.8, activeFrom: 'SP3e' }, minShareArchipelago: { min: 0.0025, activeFrom: 'SP3e' },
    minRareShareArchipelago: { min: 0.001, activeFrom: 'SP3e' }, largestLandArchipelago: { max: 0.16, activeFrom: 'SP3e' },
    tiesArchipelago: { max: 0, activeFrom: 'SP3e' }, outsideArchipelago: { max: 0.02, activeFrom: 'SP3e' },
    presetInputsDiffer: { max: 0, activeFrom: 'SP3e' },
  },
  B4: {
    hotColdSpruceWindswept: { max: 0.01, activeFrom: 'SP2a' }, coastBandBeach: { min: 0.7, activeFrom: 'SP2a' },
    snowInDesert: { max: 0, activeFrom: 'SP3c' }, coastBandBeachVoxel: { min: 0.7, activeFrom: 'SP3c' }, landTopsBelowSea: { max: 0.01, activeFrom: 'SP3c' },
    // SP7f spec §8.2 (approval II; Task 18): `landTopsBelowSea` leaves out the hollows SP7f's fill wets, its bound kept; they
    // get this part, so the lagoons cannot grow unnoticed: the worst reading of the three tiers (quick's 0.01994; fast
    // 0.01962, full 0.01943) × 1.15, rounded up.
    filledHollowShare: { max: 0.023, activeFrom: 'SP7f' },
  },
  N4: { originSdRatio: { min: 0.8, activeFrom: 'SP2a' }, spawnTopShare: { max: 0.3, activeFrom: 'SP2a' }, spawnDistinct: { min: 8, activeFrom: 'SP2a' }, spawnOnLand: { min: 1, activeFrom: 'SP2a' } },
  T6: { minGain: { min: 8.5, activeFrom: 'SP2a' }, maxGain: { max: 11.5, activeFrom: 'SP2a' } },
  T7: { value: { min: 0.9, max: 1.1, activeFrom: 'SP2a' }, borderMismatch: { max: 0, activeFrom: 'SP2a' } },
  T8: { E: { min: 10, activeFrom: 'SP2a' }, PV: { min: 10, activeFrom: 'SP2a' } },
  T1lowland: { value: { max: 0.4, activeFrom: 'SP2a' } },
  B2: {
    medianLength: { min: 300, activeFrom: 'SP2a' }, landShareMin: { min: 0.02, activeFrom: 'SP2a' }, landShareMax: { max: 0.07, activeFrom: 'SP2a' },
    mouths: { min: 0.5, activeFrom: 'SP2a' }, gorgesPer100km2: { min: 1, activeFrom: 'SP2a' }, dryRiverBiome: { max: 0, activeFrom: 'SP2a' },
    riverChannelWater: { min: 0.85, activeFrom: 'SP3c' },
  },
  B5: { perKm2Min: { min: 0.2, activeFrom: 'SP2a' }, perKm2Max: { max: 2, activeFrom: 'SP2a' }, highShare: { min: 0.3, activeFrom: 'SP2a' } },
  // SP6b spec §12.1-§12.2 (D26; Task 30): the cave-biome shares per 8 × 8 km window of the default profile's T1 scatter
  // (`terrain.metric.ts`, `.out/B3.shares.json`; master :1505's 0.5 %, and the window's 50,000 cave-air voxels); the
  // border parts per job and the worst job's (`caves.metric.ts`, `.out/B3.borders.json`: the default, presets and
  // biomes jobs, as its `B3_BORDERS_GATED` names) and the abyss rock's boundary (`.out/B3.abyssRock.json`: the biomes
  // job; the default job records it, its regions holding no abyss rock on a wall), at the spec's proposed bounds; the
  // zone part (`.out/B3.zones.json`: the biomes job, the picker alone), the user's choice (ruling U4): the periodicity
  // form `zonePeriodicDip` at ≥ 0.9, `zoneAperiodicity`, `zoneClarkEvansMin`/`Max` and `zoneSizeSpread` recorded.
  B3: {
    lushMin: { min: 0.005, activeFrom: 'SP6b' }, dripstoneMin: { min: 0.005, activeFrom: 'SP6b' }, abyssMin: { min: 0.005, activeFrom: 'SP6b' },
    windowAir: { min: 50000, activeFrom: 'SP6b' },
    borderLattice: { min: 0.9, max: 1.1, activeFrom: 'SP6b' }, straightBorder: { max: 0.1, activeFrom: 'SP6b' }, flatBorder: { max: 0.05, activeFrom: 'SP6b' },
    abyssRockStraight: { max: 0.1, activeFrom: 'SP6b' },
    zonePeriodicDip: { min: 0.9, activeFrom: 'SP6b' },
  },
  // SP7b Task 8 (spec §2; the user's LOOSEN, rulings R15, "Quitar la copia fast", 2026-11-29): `u2()` takes no tier, so
  // fast's U2 was quick's computation again (fast `rest`'s whole job, 337 s on a slow runner); on quick and full only,
  // and `params.metric.ts` registers it skipped on fast. SP7c spec §1 (lever 1): `params.metric.ts` runs U2 by leaf
  // range (`METRICS_U2_PART`; since SP7e Task 6 0/3 in `region-params`, 1/3 in `caves-presets-params`, 2/3 in
  // `terrain-surface-large-slice-0`); the gate is min 1, so each part's verdict implies the whole's.
  U2: { value: { min: 1, activeFrom: 'SP2b', tiers: ['quick', 'full'] } },
  // SP4a spec §9.1 (D25): the light part, the upTo 'L' region hash over threads and orders (`light.metric.ts`).
  // SP6a spec §10.3: the carver path cache's parts, the region hash at an LRU of 1, of 1,024 and warm from another
  // region, and a column generated alone (`isolatedColumn`), each against the cold region (`region.metric.ts`).
  // SP7a spec §13.4 (D30; Task 17): D's settled fluid against the slow settle reference over the settle windows (since
  // SP7f, approval III, over each column's own 5 × 5, with a fourth window for its edge rule), and a column decorated
  // alone against the window (`regionSettle.metric.ts`, `.out/DT1.settle.json`).
  // SP7c spec §12.1, §10 (Task 41): `simDiffs`, the sim's DiffStore and pending ticks after a scripted edit list and 400
  // ticks, over orders, threads, warmth and a save and reload at tick 200, runs whose hash differs from the first's
  // (`dt1Sim.metric.ts`, out of `region.metric.ts` since Task 41b; `.out/DT1.sim.json`).
  // SP7e spec §15 (Task 45): `simLavaDiffs`, the same over a second region, with lava, rock made in the run, films that dry
  // and a save and reload at tick 109, in three runs, on quick and full (`dt1Lava.metric.ts`, `.out/DT1.simLava.json`).
  DT1: {
    mismatches: { max: 0, activeFrom: 'SP3a' }, lightMismatches: { max: 0, activeFrom: 'SP4a' },
    carverCache: { max: 0, activeFrom: 'SP6a' }, isolated: { max: 0, activeFrom: 'SP6a' },
    settleReference: { max: 0, activeFrom: 'SP7a' }, settleIsolated: { max: 0, activeFrom: 'SP7a' },
    simDiffs: { max: 0, activeFrom: 'SP7c' },
    simLavaDiffs: { max: 0, activeFrom: 'SP7e', tiers: ['quick', 'full'] },
    // SP8b1 spec §6: D's final blocks and fluid over orders, threads and columns alone.
    blocks: { max: 0, activeFrom: 'SP8b1' },
  },
  T1: {
    band: { max: 0.25, activeFrom: 'SP3b' }, span: { min: 60, activeFrom: 'SP3b' },
    above120: { min: 0.06, activeFrom: 'SP3b' }, above200: { min: 0.005, activeFrom: 'SP3b' },
  },
  T2: { overhangs: { min: 0.015, activeFrom: 'SP3b' }, overhangsPeaks: { min: 0.1, activeFrom: 'SP3b' } },
  T3: { value: { max: 1.5, activeFrom: 'SP3b', tiers: ['full'] } },
  T4: { floorSd: { min: 3, activeFrom: 'SP3b' }, exposedBedrock: { max: 0, activeFrom: 'SP3b' }, deepFloor: { max: 0, activeFrom: 'SP3b' } },
  T5: { median: { max: 1, activeFrom: 'SP3b' }, p90: { max: 2, activeFrom: 'SP3b' }, p99: { max: 6, activeFrom: 'SP3b' } },
  DT2: {
    probeBulk: { max: 0, activeFrom: 'SP3b' }, compiledReference: { max: 0, activeFrom: 'SP3b' },
    surfaceProbeBulk: { max: 0, activeFrom: 'SP3c' }, surfaceReference: { max: 0, activeFrom: 'SP3c' },
    editedDensityReference: { max: 0, activeFrom: 'SP3d' }, editedSurfaceReference: { max: 0, activeFrom: 'SP3d' },
    // SP3e spec §5.2: the presets' exactness parts (`.out/DT2.presets.json`).
    presetProbeBulk: { max: 0, activeFrom: 'SP3e' }, presetCompiledReference: { max: 0, activeFrom: 'SP3e' },
    presetSurfaceProbeBulk: { max: 0, activeFrom: 'SP3e' }, presetSurfaceReference: { max: 0, activeFrom: 'SP3e' },
    presetNonFinite: { max: 0, activeFrom: 'SP3e' }, presetHeightmaps: { max: 0, activeFrom: 'SP3e' },
    presetNoFeatureColumn: { max: 0, activeFrom: 'SP3e' },
    // SP6a spec §10.3, D22: the stored cave tag against `caveTagAt`, on the default tree and on edited trees.
    tagProbe: { max: 0, activeFrom: 'SP6a' },
    // SP6b spec §2.3, §12.5 (D26; Task 18): the stored cave biome and caveBiomeQ against `caveBiomeAt`.
    caveBiomeProbe: { max: 0, activeFrom: 'SP6b' },
    // SP7a spec §13.4 (D19; Task 14): the stored proto fluid against `fluidAt` at the checked non-solid voxels.
    aquiferProbe: { max: 0, activeFrom: 'SP7a' },
  },
  // SP6a spec §10.1 (D26): the caves' tuning parts (`caves.metric.ts`), gated from Task 38 at §10.1's bounds but as
  // ruling R21 sets them (the user's, 2026-11-08; the SP6a spec's Threshold log): C6.latticeBias max 1.25 (the
  // master's 1.1 pending; from SP6b Task 19 each y residue is read over its W9 lattice-neutral local mean, ruling U1,
  // the user's: a measurement correction, the bound unchanged and kept at Task 20 with σ_b (W9 1.116 fast, 1.111 quick), SP6a's reading recorded as
  // C6.latticeBiasAsDefined beside C6.floorFaceLattice, neither gated, the SP6b spec §12.3); this spec's missed proposals as regression guards at the measured worst × 1.15 (max) or
  // × 0.85 (min): C7.verticalStep, flatWallShare, waterWall, C8.aperiodicity, typeMixVariation (C8.largeShare is
  // recorded, not gated). The parts that read 32 × 32 regions or depend on the region's size, on quick and full only
  // (ruling P32, R21 (e)): C5.largest, C8.aperiodicity, C8.sizeSpread, C9.entrancesMax.
  // SP6b spec §12.3 (Task 27): `cave_heavy`'s void share over its regions in the `caves-biomes` job (quick and full;
  // `.out/C1.caveHeavy.json`), both parts the one share against the master's 10-22 % (:1508, :2009), recorded in SP6b and
  // gated from SP12 (the fixture's pattern, `test/unit/metric.test.ts:9`).
  C1: {
    voidShareMin: { min: 0.05, activeFrom: 'SP6a' }, voidShareMax: { max: 0.15, activeFrom: 'SP6a' },
    caveHeavyMin: { min: 0.10, activeFrom: 'SP12' }, caveHeavyMax: { max: 0.22, activeFrom: 'SP12' },
  },
  C2: { skyComponents: { min: 20, activeFrom: 'SP6a' }, skyShare: { min: 0.2, activeFrom: 'SP6a' } },
  C3: {
    cheeseShare: { min: 0.2, activeFrom: 'SP6a' }, spaghettiShare: { min: 0.1, activeFrom: 'SP6a' }, noodleShare: { min: 0.005, activeFrom: 'SP6a' },
    carverShare: { min: 0.1, activeFrom: 'SP6a' }, entranceShare: { min: 0.02, activeFrom: 'SP6a' }, pillars: { min: 0.9, activeFrom: 'SP6a' },
    ravines: { min: 10, activeFrom: 'SP6a' }, ravinesSky: { min: 3, activeFrom: 'SP6a' }, maxShare: { max: 0.7, activeFrom: 'SP6a' },
  },
  C4: { bands: { min: 0.02, activeFrom: 'SP6a' }, floorPeak: { max: 0.1, activeFrom: 'SP6a' } },
  C5: {
    largest: { max: 0.6, activeFrom: 'SP6a', tiers: ['quick', 'full'] }, landCarved: { min: 0.6, activeFrom: 'SP6a' },
    thinnest: { min: 4, activeFrom: 'SP6a' }, thinnestByKind: { min: 1.5, activeFrom: 'SP6a' },
  },
  C6: { latticeBias: { max: 1.25, activeFrom: 'SP6a' } },
  // SP6a spec §10.1 (D26): C7's construction parts (`caves.metric.ts`), which hold by construction, gated from SP6a's
  // commit; `islandCapAir` on the quick and full tiers (fast has no floating_islands region and records NaN). Its
  // tuning parts (`.out/C7.tuning.json`) from Task 38, as above.
  C7: {
    carverReference: { max: 0, activeFrom: 'SP6a' }, reachOverflow: { max: 0, activeFrom: 'SP6a' }, endTaper: { max: 0, activeFrom: 'SP6a' },
    islandCapAir: { max: 0, activeFrom: 'SP6a', tiers: ['quick', 'full'] },
    borderPlaneRatio: { min: 0.9, max: 1.1, activeFrom: 'SP6a' }, verticalStep: { max: 8.1, activeFrom: 'SP6a' },
    flatWallShare: { max: 0.037, activeFrom: 'SP6a' }, switchWall: { max: 2, activeFrom: 'SP6a' },
    // SP7a spec §13.2 (the user, rulings R24 item 1; a LOOSEN): `waterWall` recorded, not gated, in SP7a
    // (`.out/C7.tuning.json`, `C7.waterWallAny` beside it), its definition and bound SP7f's since SP7d spec approval I
    // ("Sí, a SP7f (Recomendado)"). SP7f spec §8.2 (Task 18): the streams that stop beside cave air they should enter, on
    // the whole region's settle whatever bit 6 says; 3.3 → 0.
    waterWall: { max: 0, activeFrom: 'SP7f' },
    // SP7f spec §8.2 (Task 18; `.out/C7.seam.json`): D's output against the settle of the whole region. `extraVoxels`, the
    // water or lava that should not be there, every tier: the voxels above the group's and tier's pin (`SEAM_PINS`' `extra`,
    // the user's, 2026-12-31; SP8b1 spec §6); the seams, each count over its pin, on
    // quick and full.
    extraVoxels: { max: 0, activeFrom: 'SP7f' }, seamColumns: { max: 1, activeFrom: 'SP7f', tiers: ['quick', 'full'] },
    seamVoxels: { max: 1, activeFrom: 'SP7f', tiers: ['quick', 'full'] }, seamFronts: { max: 1, activeFrom: 'SP7f', tiers: ['quick', 'full'] },
    // SP6b spec §12.3 (D6, D26; Task 20): the flat floor faces on the bedrock plane (y −63) over all flat faces, per group
    // and the worst group's (`.out/C7.bottomPlane.json`); 15.7-34.5 % before the rock floor, which holds it by construction.
    bottomPlane: { max: 0.01, activeFrom: 'SP6b' },
    // SP6b spec §12.3 (D6, D26; Task 21): the cave-air voxels face-adjacent to a bedrock voxel, per group and the worst
    // group's (`.out/C7.bedrockExposed.json`); gated in the commit after the floor's, which read it 0 on every group.
    bedrockExposed: { max: 0, activeFrom: 'SP6b' },
    // SP6b spec §12.3 (D6, D26; Task 30): the floor not a plane at another height (`bottomFloorSpread`: the median
    // 10th-90th percentile range of the large components' floor-face y), per group and the worst group's
    // (`.out/C7.bottom.json`). `bottomFlatRatio` (the bottom's flat-floor share over the share above it): its proposed
    // 1.5 missed on fast (2.34) and full (1.78), so the user's bound (ruling U5) is a regression guard at the full
    // worst × 1.15, on quick and full (fast's two 16 × 16 regions read it high by their size, as C5.largest), re-judged in SP12.
    bottomFloorSpread: { min: 6, activeFrom: 'SP6b' },
    bottomFlatRatio: { max: 2.05, activeFrom: 'SP6b', tiers: ['quick', 'full'] },
  },
  C8: {
    aperiodicity: { min: 0.63, activeFrom: 'SP6a', tiers: ['quick', 'full'] }, typeMixVariation: { min: 0.021, activeFrom: 'SP6a' },
    sizeSpread: { min: 1.5, activeFrom: 'SP6a', tiers: ['quick', 'full'] },
  },
  // C9's openings and `entrancesMax`'s components are those onto untagged air holding no fluid from SP7a (rulings R24
  // item 7, a population Spec correction, the bounds unchanged): D24's caves opened through the sea bed are not
  // entrances.
  C9: {
    nearestEntrance: { max: 192, activeFrom: 'SP6a' }, entrancesMax: { max: 150, activeFrom: 'SP6a', tiers: ['quick', 'full'] },
    holedSurface: { max: 0.02, activeFrom: 'SP6a' }, thinRoof: { max: 0.05, activeFrom: 'SP6a' },
  },
  // SP7a spec §13.1 (D30; Task 31, the tuning): A1-A4 at master :1528-1531's bounds over the caves regions' interiors
  // after the global settle reference (`caves.metric.ts`), per group, the worst group's (Spec correction 11), every tier.
  A1: { dryShare: { min: 0.4, activeFrom: 'SP7a' } },
  // SP7c spec §2.3, §12.1 (Task 23; Spec correction 10): `permanenceMismatch` as four parts, the runtime classes of the
  // caves regions' interior water against the harness reference (`harness/permanenceRef.ts`), one per class: springs,
  // untagged water at sea or lake corners, at river corners, and tagged (cave) water, each max 0 (`.out/A2.permanence.json`);
  // the flow classes, `connectSearchAtBound` and `farSeaCaveShare` recorded (`.out/A2.permanence.recorded.<group>.json`).
  // SP7d spec §9.2 (Task 15): `farSeaCaveShare` gated 0 on quick and full (0 by construction under R-A′; an empty
  // population reads 0); `connectSearchAtBound` reads the components made permanent by the bound.
  // SP7f spec §8.2 (Task 18): `flowClass`, the generated flows the permanent sources feed that the runtime reads as finite
  // (`.out/A2.flowClass.json`), every tier.
  // SP7e spec §15 (Task 33): `permanenceLava`, the interiors' lava voxels, standing and flowing, whose runtime class is not
  // the reference's or is missing (`.out/A2.permanenceLava.json`): on quick in the biomes group's job alone, on full in
  // every group's (`permanenceLavaGated`, `harness/caveSites.ts`).
  A2: {
    unsupported: { max: 0.001, activeFrom: 'SP7a' }, unsettled: { max: 0.001, activeFrom: 'SP7a' },
    permanenceSpring: { max: 0, activeFrom: 'SP7c' }, permanenceSea: { max: 0, activeFrom: 'SP7c' },
    permanenceRiver: { max: 0, activeFrom: 'SP7c' }, permanenceTagged: { max: 0, activeFrom: 'SP7c' },
    farSeaCaveShare: { max: 0, activeFrom: 'SP7d', tiers: ['quick', 'full'] },
    flowClass: { max: 0, activeFrom: 'SP7f' },
    permanenceLava: { max: 0, activeFrom: 'SP7e', tiers: ['quick', 'full'] },
    // SP8b1 spec §6: the lava voxels that touch water in D's output.
    contacts: { max: 0, activeFrom: 'SP8b1', tiers: Q },
  },
  // A3: the tagged proto lava above y −10 (`.out/A3.json`), 0 by construction (springs are untagged; rulings P19), gated
  // from Task 22; the other three from the tuning (`.out/A3.tuning.json`; `lavaBelow54` at y < `aquifer.lavaLevel`,
  // rulings R23 item 5).
  A3: {
    aquiferLavaAbove10: { max: 0, activeFrom: 'SP7a' },
    lavaBelow54: { min: 0.5, activeFrom: 'SP7a' }, lavaSupported: { min: 0.99, activeFrom: 'SP7a' }, lavaSkyRegions: { min: 0.25, activeFrom: 'SP7a' },
  },
  A4: { aquiferBodies: { min: 1, activeFrom: 'SP7a' } },
  // SP7a spec §13.1 (Task 24): the aquifer's water voxels of the abyss nibble (proto water there; since rulings R23 the
  // settle may carry water into the abyss, recorded as `waterIntoAbyss`) over the caves regions' interiors, every group
  // (`caves.metric.ts`, `.out/A5.json`), 0 by construction (§1.6's own-nibble test), gated from its commit. From the
  // tuning (Task 31), on quick and full: `waterfalls` on its steep-land sample (`waterfalls.metric.ts`, rulings R20;
  // Point 2's 25-100; the sample is the same on every tier, read on quick and full only, spec §14), `islandFalls` (the
  // presets group's floating_islands region) and `springsTruncated` (the presets group's amplified region; its bound
  // the worst reading over the tiers it gates after Task 28's levers, a loosening of the proposed 5 % the user approved,
  // rulings R23 item 1, accepted by the user, R24 item 3; tightened to 0 by the user, rulings R26 item 2, Task 34r, after
  // Task 31r read 0 on quick and full). The user's round-2 decisions (rulings R24, Task 31c):
  // `lavaFalls` at the user's ≥ 0.6 (item 4) in the groups that hold its sample (presets and biomes), every tier;
  // `borderRatio` at 0.8-1.25 only in a group holding ≥ 50 springs (item 5, a sample-size rule, the bound unchanged):
  // the presets group on full (78 springs), so full only; the other groups and tiers record it.
  // SP7f spec §8.2 (Task 18): `springsTruncated` reads the springs of the three kinds whose lone run leaves the 3 × 3 round
  // their column, over those springs (was bit 6, which a run no longer sets); its bound unchanged.
  A5: {
    abyssWater: { max: 0, activeFrom: 'SP7a' },
    waterfalls: { min: 25, max: 100, activeFrom: 'SP7a', tiers: ['quick', 'full'] },
    islandFalls: { min: 2, activeFrom: 'SP7a', tiers: ['quick', 'full'] },
    springsTruncated: { max: 0, activeFrom: 'SP7a', tiers: ['quick', 'full'] },
    lavaFalls: { min: 0.6, activeFrom: 'SP7a' },
    borderRatio: { min: 0.8, max: 1.25, activeFrom: 'SP7a', tiers: ['full'] },
  },
  // SP8b1 spec §6: the surface lava lakes: `misplaced`, the lake lava unsealed, touching water or
  // off the five biomes; `perKm2`, the lakes per km² of those biomes.
  A6: { misplaced: { max: 0, activeFrom: 'SP8b1', tiers: Q }, perKm2: { min: 14, max: 28, activeFrom: 'SP8b1', tiers: Q } },
  // SP4a spec §9.1 (D26): `grassSky0`, the master's grass at sky 0, recorded from SP4a (`light.metric.ts`), gated by SP6a.
  S1: {
    buried: { max: 0, activeFrom: 'SP3c' }, grassNoSky: { max: 0, activeFrom: 'SP3c' }, ymod16: { min: 0.001, activeFrom: 'SP3c' },
    grassSky0: { max: 0.001, activeFrom: 'SP6a' },
  },
  S2: { deepslateBelow0: { min: 0.95, activeFrom: 'SP3c' }, deepslateAbove8: { max: 0.01, activeFrom: 'SP3c' }, bedrockFloor: { min: 1, activeFrom: 'SP3c' } },
  S3: {
    snowAboveLine: { min: 0.9, activeFrom: 'SP3c' }, snowNoSky: { max: 0, activeFrom: 'SP3c' },
    // SP8b1 spec §6: the ice parts. `iceBiomeWet` is the user's of 2026-12-31: over the
    // positions of the frozen biomes that T tops with source water (read 1.000); the share over the whole biome (`iceBiome`,
    // 0.877: the rest are dry snow banks of the frozen river) is recorded.
    iceNoSky: { max: 0, activeFrom: 'SP8b1', tiers: Q }, iceShare: { min: 0.95, activeFrom: 'SP8b1', tiers: Q },
    iceBiomeWet: { min: 0.9, activeFrom: 'SP8b1', tiers: Q },
  },
  // SP8b1 spec §6: the ores.
  O1: {
    present: { min: 0.95, activeFrom: 'SP8b1', tiers: Q }, iron: { min: 30, activeFrom: 'SP8b1', tiers: Q },
    outOfBand: { max: 0, activeFrom: 'SP8b1', tiers: Q }, diamondBelow16: { min: 1, activeFrom: 'SP8b1', tiers: Q },
    pattern: { min: 0.001, activeFrom: 'SP8b1', tiers: Q }, visible: { min: 5, max: 10, activeFrom: 'SP8b1', tiers: Q },
  },
  // SP4a spec §9.1 (D26): the mesher's rows (`render.metric.ts`). R2 is retuned to SP3b's density terrain (0.85 / 0.55,
  // the user's decision of 2026-10-22; the master's 0.6 / 0.35 came from 09's flat terrain); R4 is gated from
  // SP8b1 and R5 from SP7b's checkpoint (both below).
  R1: {
    hiddenEmitted: { max: 0, activeFrom: 'SP4a' }, visibleMissing: { max: 0, activeFrom: 'SP4a' },
    // SP6a spec §10.4: the X-ray faces missing + extra against a brute force over hollow voxels and the film.
    xray: { max: 0, activeFrom: 'SP6a' },
    // SP6b spec §12.5, §7.1 (Task 32): each X-ray face's biome bits against the cave biome at its hollow voxel (the
    // film's 0).
    xrayBiome: { max: 0, activeFrom: 'SP6b' },
    // SP7a spec §10.1, §13.3 (Task 40, D13): each X-ray face's fluid bits against the fluid type at its hollow voxel (the
    // film's 0), 0 by construction.
    xrayFluid: { max: 0, activeFrom: 'SP7a' },
  },
  R2: { quadsPerFaceAo: { max: 0.85, activeFrom: 'SP4a' }, quadsPerFaceNoAo: { max: 0.55, activeFrom: 'SP4a' } },
  // SP6b spec §12.4 (D22; Task 39): cave culling's walk against the raycast reference (`caves.metric.ts`' biomes group,
  // `.out/R3.json`), every tier, holding by §8.2's construction: the seen sections the settled walk does not draw over
  // the poses, and the seen sections the draw rule hides frame by frame over the five pose paths. SP6b §12.5 (D25's
  // culling checkpoint, Task 40; master :1538): the culled share of the non-empty sections in range, pooled over the
  // underground poses, every tier.
  R3: { wronglyCulled: { max: 0, activeFrom: 'SP6b' }, popIn: { max: 0, activeFrom: 'SP6b' }, culledUnderground: { min: 0.5, activeFrom: 'SP6b' } },
  // SP8b1 spec §6 (the user, 2026-12-31): `p95Quads` has a bound of its own on quick, its reading. The amplified window
  // alone (its own p95 6,601) takes it over 4,000: its 64 columns are 24 % of quick's and 10 % of full's.
  R4: { medianQuads: { max: 2000, activeFrom: 'SP8b1' }, p95Quads: { max: 4000, maxOn: { quick: 4229 }, activeFrom: 'SP8b1' } },
  // SP7a spec §13.3 (the plan's Spec correction 1): ungated in SP7a, parked at 'SP7c' by SP7b's first commit. SP7b spec
  // §9.1 (D25): the R5 checkpoint (Task 25) gates it from SP7b on quick and full by the user's Point 2 (a), "Ok a todo":
  // the larger of quick's and full's readings after L1 and L2 rounded up to the next 0.05 (quick 0.2643, full 0.2880 →
  // 0.30); fast's 0.4516 is recorded. The 0.1 aim and the renderer lever go to SP11 (SP7b spec §17). SP8b1 spec §6 (the user,
  // 2026-12-31): 0.30 → 0.31. Ice covers the flat water, the kind that merges best, so what is left takes more quads a
  // face: full reads 0.3048 with SP8b1's steps on, 0.2972 off.
  R5: { waterQuadsPerFace: { max: 0.31, activeFrom: 'SP7b', tiers: ['quick', 'full'] } },
  // SP4b spec §8.1-§8.2 (D24): the atomic reveal while streaming, from the scripted flight in Node over both section
  // renderers (`stream.metric.ts`), every tier. SP4c spec §8.1-§8.2 (D21): the Apply part, from the scripted edits, undo
  // and teleport in Node over both renderers (`apply.metric.ts`, `.out/R7.apply.json`), every tier.
  R7: {
    partialColumnFrames: { max: 0, activeFrom: 'SP4b' },
    applyPartialColumnFrames: { max: 0, activeFrom: 'SP4c' }, mixedEpochFrames: { max: 0, activeFrom: 'SP4c' },
  },
  // SP4a spec §9.1: the light against the global reference BFS, and enclosed air with sky light (`light.metric.ts`).
  L1: { mismatches: { max: 0, activeFrom: 'SP4a' } },
  L2: { enclosedLit: { max: 0, activeFrom: 'SP4a' } },
  // SP5a spec §6.1 (D26): the incremental relight against a fresh `lightRegion` and `referenceLight` after random edits
  // (`edit.metric.ts`). SP5c spec §10.1 (D27): the paste part, random pastes up to the maximum, a move and their undo on
  // their own shared region (`clipboard.metric.ts`, `.out/L3.paste.json`), every tier; D28's lever 4 adds the batched
  // relight's own part, every column whose padded view a batch changed in its `dirty` (`pasteDirtyMissing`).
  L3: {
    mismatches: { max: 0, activeFrom: 'SP5a' },
    pasteValueMismatches: { max: 0, activeFrom: 'SP5c' }, pasteLightMismatches: { max: 0, activeFrom: 'SP5c' }, pasteLimboOver: { max: 0, activeFrom: 'SP5c' },
    pasteDirtyMissing: { max: 0, activeFrom: 'SP5c' },
  },
  // SP7a spec §13.1 (Task 24): master §6.4's F1-F3 rows (the runtime sim's) with their bounds, recorded as inactive in SP7a
  // and gated from SP7c, whose sim they measure (the SP7b split): F1 the ticks for one source to converge to the radius-7
  // diamond and the tick logs of two runs that differ; F2's worst-case flood, its updates over the cap in a tick, the diff
  // bytes per changed voxel, a section's remesh rate and the tick p95; F3 (D18) a loaded region with the sim running 2000
  // ticks and no edits, its ticks run, DiffStore entries and unsettled voxels changed, and the ticks an edit beside an
  // unsettled front schedules outside that front's connected fluid. SP7c's first commit parks the ten parts at 'SP7e' (the
  // SP7c spec's approval III, "Sí, apruébalas las cuatro") and each returns to 'SP7c' with its metric; F1 gains
  // `volumeDrift`, `returnMismatch` and `restTicks` (approval I), added parked. F2's `diffBytesPerVoxel` 5 → 5.25 (the
  // user's LOOSEN of 2026-12-08, the SP7c spec's rulings R32, D35): the whole column records, a sparse entry being exactly
  // 5 B, so headers and sections may add at most 5 % (both F2 floods read 5.045). Back at 'SP7c' with their metrics
  // (approval III): F1's five and F3's four at switch-on S1, F2's four at S2 (`fluidSim.metric.ts`; F2's tests in
  // `fluidSimF2.metric.ts` since SP7d's Task 21c); F2's `updatesOverCap`, `diffBytesPerVoxel` and `remeshHz` on quick and
  // full only (the spec §12.1's tier cell "quick": the caves regions' flood; fast registers a skipped test), `tickP95Ms`
  // on every tier (the committed `sim.tick` record).
  // SP7f spec §8.2 (Task 18): F1 gains `restState`, the water at rest on real terrain (`.out/F1.restState.json`), on quick
  // and full: fast keeps the three small fixtures.
  // SP7e spec §7.3 (Task 20): F1 gains `dryRest`, the resting water of 1/8 or 2/8 that could dry and did not, when no timer
  // is left or 620 ticks per starting eighth and the ticks to rest have passed, summed over the drying basins
  // (`lavaSim.metric.ts`, `.out/F1.dryRest.json`), on quick and full; full adds the wide lake's rim.
  // SP7e spec §15 (Task 44): F1 with lava, on quick and full (`lavaSim.metric.ts`, `.out/F1.lava.json`): the logs, the
  // volume, the return and the ticks to rest over `LAVA_FIXTURES`; the endless lava at rest round a contact of the real
  // terrain, cut, pasted and broken (`lavaRestState`); and the lava at rest that could still react (`contactsLeft`).
  F1: {
    convergeTicks: { max: 40, activeFrom: 'SP7c' }, tickLogDiffs: { max: 0, activeFrom: 'SP7c' },
    volumeDrift: { max: 0, activeFrom: 'SP7c' }, returnMismatch: { max: 0, activeFrom: 'SP7c' }, restTicks: { max: 20000, activeFrom: 'SP7c' },
    restState: { max: 0, activeFrom: 'SP7f', tiers: ['quick', 'full'] },
    dryRest: { max: 0, activeFrom: 'SP7e', tiers: ['quick', 'full'] },
    lavaTickLogDiffs: { max: 0, activeFrom: 'SP7e', tiers: ['quick', 'full'] }, lavaVolumeDrift: { max: 0, activeFrom: 'SP7e', tiers: ['quick', 'full'] },
    lavaReturnMismatch: { max: 0, activeFrom: 'SP7e', tiers: ['quick', 'full'] }, lavaRestTicks: { max: 20_000, activeFrom: 'SP7e', tiers: ['quick', 'full'] },
    lavaRestState: { max: 0, activeFrom: 'SP7e', tiers: ['quick', 'full'] }, contactsLeft: { max: 0, activeFrom: 'SP7e', tiers: ['quick', 'full'] },
  },
  // SP7d approval II ("Sí, la más pesada (Recomendado)"; Task 21): F2 re-posed on SP7d's worst flood, the heavier by updates to rest of a 32,768-voxel water paste released into a ≥ 100k-voxel dry cave net and a big permanent body breached into one; quick: the heaviest whose quick `rest` job fits 5:20 on an EPYC 7763 draw (the user's choice 2026-12-17, 'Más ligera solo en CI'; Task 21b); F2's tests in `fluidSimF2.metric.ts` (Task 21c); bounds unchanged.
  F2: {
    updatesOverCap: { max: 0, activeFrom: 'SP7c', tiers: ['quick', 'full'] }, diffBytesPerVoxel: { max: 5.25, activeFrom: 'SP7c', tiers: ['quick', 'full'] },
    remeshHz: { max: 10, activeFrom: 'SP7c', tiers: ['quick', 'full'] }, tickP95Ms: { max: 4, activeFrom: 'SP7c' },
  },
  // SP7d spec §10.1 (Task 20): F3 gains `spillRederive`, recorded on quick (`.out/F3.spillRederive.json`), not gated: a big lake's spills run to rest after every water voxel is scheduled, and after one edit inside the lake.
  // SP7e spec §15 (Task 44): F3 with lava, on quick and full (`lavaSim.metric.ts`, `.out/F3.lava.json`): the ticks with an
  // update and the entries written while nobody touches the generated lava, a dry paste or an older save's thin water and
  // lava, and the voxels scheduled outside two lava fronts.
  F3: {
    idleTicks: { max: 0, activeFrom: 'SP7c' }, idleDiffEntries: { max: 0, activeFrom: 'SP7c' }, idleUnsettledChanged: { max: 0, activeFrom: 'SP7c' },
    ticksOutsideFront: { max: 0, activeFrom: 'SP7c' },
    lavaIdleTicks: { max: 0, activeFrom: 'SP7e', tiers: ['quick', 'full'] }, lavaIdleDiffEntries: { max: 0, activeFrom: 'SP7e', tiers: ['quick', 'full'] },
    lavaTicksOutsideFront: { max: 0, activeFrom: 'SP7e', tiers: ['quick', 'full'] },
  },
  // SP7b spec §13.1 (D23; Task 13): F4, the natural reveal, its caves parts (`caves.metric.ts`, `.out/F4.caves.json`) over
  // the caves regions' interiors, D's reveal tables against the replay reference (`refs.ts`' `referenceReveal`): the
  // spring-flow voxels whose hop, spring column or listing differs and the columns whose links differ, the listed voxels
  // whose origin is not a spring, those whose settled byte differs from the slow reference over the column's own 5 × 5
  // (SP7f approval III; the region's settle before), a column's table alone against the region's, the spring predicate's
  // misses and false hits against T's springs, the truncated tables; each 0 but the two that contact rock moved (below),
  // gated from its commit (new parts). Its render parts (SP7b spec §13.1, §4.2, D9, D30; Task 15; `render.metric.ts`,
  // `.out/F4.render.json`) on R1's spring window meshed revealing: `endFaces`, R1's two counts of the revealing mesh in
  // its final state (shows on, caps off) against the brute force, D30's kept cutout faces aside; `capOverlap`, coplanar
  // overlapping fluid quads that can be visible at one moment; each 0, gated from Task 15's commit (new parts).
  F4: {
    // SP8b1 spec §6 (the user, 2026-12-31): 0 → 18 and 0 → 14, what contact rock leaves where D's 5 × 5 cannot see the
    // region's rock: in the biome region alone, on every tier. `caves.metric.ts`' `contactSeamsMax` keeps every
    // other group at 0.
    arrivalMismatch: { max: 18, activeFrom: 'SP7b' }, standingAnimated: { max: 14, activeFrom: 'SP7b' }, finalBytes: { max: 0, activeFrom: 'SP7b' },
    isolated: { max: 0, activeFrom: 'SP7b' }, springMisses: { max: 0, activeFrom: 'SP7b' }, springFalseHits: { max: 0, activeFrom: 'SP7b' },
    truncatedColumns: { max: 0, activeFrom: 'SP7b' }, endFaces: { max: 0, activeFrom: 'SP7b' }, capOverlap: { max: 0, activeFrom: 'SP7b' },
  },
  // SP5b spec §6.1 (D28): the codec, `.wiworld`, reload, aborted-flush, older-generator and backup, and per-world parts
  // (`persist.metric.ts`; E6 and E7 in `persistCopies.metric.ts` since SP7f), every tier. SP5c spec §10.1 (D27): E3's
  // paste part, pastes, a move and a cut undone and redone, across a reload, the clipboard across a reload and into
  // another world, and a leave right after a maximum paste (`clipboard.metric.ts`, `.out/E3.paste.json`), every tier.
  E1: { roundTripFailures: { max: 0, activeFrom: 'SP5b' }, canonicalFailures: { max: 0, activeFrom: 'SP5b' }, rejectFailures: { max: 0, activeFrom: 'SP5b' } },
  E2: { roundTripMismatches: { max: 0, activeFrom: 'SP5b' }, regionHashMismatches: { max: 0, activeFrom: 'SP5b' } },
  E3: {
    reloadHashMismatches: { max: 0, activeFrom: 'SP5b' }, reloadStateMismatches: { max: 0, activeFrom: 'SP5b' },
    pasteUndoMismatches: { max: 0, activeFrom: 'SP5c' }, pasteRedoMismatches: { max: 0, activeFrom: 'SP5c' },
    clipboardReloadMismatches: { max: 0, activeFrom: 'SP5c' }, pasteLeaveMismatches: { max: 0, activeFrom: 'SP5c' },
  },
  E4: {
    abortedFlushInconsistent: { max: 0, activeFrom: 'SP5b' }, crashedFlushInconsistent: { max: 0, activeFrom: 'SP5b' },
    lostAfterRetry: { max: 0, activeFrom: 'SP5b' },
  },
  // SP5a spec §6.1 (D26): E5's session part, the edits back at their latest value and light after an unload, a race and a
  // regenerated neighbour (`editSession.metric.ts`, `.out/E5.session.json`). SP5b spec §6.1: the flush part, the session torn
  // down within a flush window and reopened from the KV (`persist.metric.ts`, `.out/E5.flush.json`). SP5c spec §10.1
  // (D27): the paste part, maximum pastes back at their values and light after a teleport of 640 columns, one with its
  // reply pending through it (`clipboard.metric.ts`, `.out/E5.paste.json`).
  E5: {
    sessionStale: { max: 0, activeFrom: 'SP5a' }, sessionLightMismatches: { max: 0, activeFrom: 'SP5a' },
    flushStale: { max: 0, activeFrom: 'SP5b' }, flushLightMismatches: { max: 0, activeFrom: 'SP5b' },
    pasteStale: { max: 0, activeFrom: 'SP5c' },
  },
  E6: { olderGeneratorWrong: { max: 0, activeFrom: 'SP5b' }, backupMissing: { max: 0, activeFrom: 'SP5b' }, backupSpurious: { max: 0, activeFrom: 'SP5b' } },
  E7: {
    crossWorldLeaks: { max: 0, activeFrom: 'SP5b' }, deleteLeftovers: { max: 0, activeFrom: 'SP5b' },
    perWorldStateWrong: { max: 0, activeFrom: 'SP5b' }, remapMismatches: { max: 0, activeFrom: 'SP5b' },
  },
  // SP4a spec §9.1, §9.5 (D24): G1's three Medium cells on the static world, from the Chrome flight on the Iris Xe
  // (`g1.metric.ts`, `flight-iris-chrome.json`, re-measured on SP6b's code with cave culling into `assets/sp6b/`, SP6b
  // spec D31). SP4b spec §8.2, §8.4 (D23): the six Medium streaming cells, from the committed Iris Xe Chrome bench files
  // (`G1.streaming`, re-read from `assets/sp6b/`). SP4c spec §8.2, §8.4 (D22): the three Medium live cells over the
  // bench's Apply, undo and teleport legs, from `assets/sp6b/bench-iris-chrome.json`'s `live` block (`G1.live`). SP5b
  // spec §6.2 (D28): entering a saved world against the same world opened unsaved, the median of the kept pairs'
  // ratios, from `assets/sp6b/enter-iris-chrome.json` (`G1.enter`). SP6a spec §10.6 (D29): walking through caves, the
  // bench's cave leg L13, from the same bench file's `caves` block (`G1.caves`), and the X-ray at RD 12, its X-ray leg
  // L14, from its `xray` block's RD 12 segment (`G1.xray`; the RD 16 segment recorded). SP6b spec §8.5, §12.6 (D31): L13
  // with cave culling gains the walk's and the filter's main-thread time, its mean and its largest frame
  // (`cullMainMeanMs`, master :1683; `cullMainMaxMs`), and L14 a biome-mode segment (`xray.biome`: `xrayBiomeP95`,
  // `xrayBiomeOver33`, `xrayColorToggleMaxMs`, the longest of the three frames from each C). SP7a spec §13.6 (D36): every
  // cell re-read from `assets/sp7a/` (the generated water, L13 on dry cave air), and the water segment LW at a coast pose
  // (`G1.water`): Fancy's GPU p50 over Fast's (`waterFancyGpuMs`, master :1706), Fancy's frame p95, the longest frame
  // of a tier toggle and the frame p95 under water. SP7b spec §13.4 (D24): every cell re-read from `assets/sp7b/` (SP7b's
  // code on Ubuntu 26.04.1 under native Wayland), and the reveal leg LR (`G1.reveal`) at G1's bounds: its frame p95, its
  // frames over 33 ms, its frame main-thread p95 and its GPU memory peak. SP7c spec §12.3: the flood leg L15 at LR's
  // bounds (its frame p95, its frames over 33 ms, its frame main-thread p95), the sim's own tick p95 at P1's 4 ms (over
  // the whole flood's busy ticks, held ones counted: the user's reading (c) of 2026-12-10, Task 44c) and the
  // scripted clicks' edit → visible p95 at G2's 50 ms (M:1259), held during the flood (`G1.flood`); added parked at 'SP7e'
  // by Task 43 (a plan device), switched on at 'SP7c' by Task 44 with every cell re-read from `assets/sp7c/` (SP7c's code).
  // SP7f Task 23g: `mediumFill4wMs` 6,000 → 7,000 (the user's decision of 2026-12-22, the SP7f spec's Threshold log).
  G1: {
    mediumStaticP95: { max: 16.7, activeFrom: 'SP4a' }, mediumStaticDrawCalls: { max: 100, activeFrom: 'SP4a' }, mediumStaticMainP95: { max: 6, activeFrom: 'SP4a' },
    mediumStreamP95: { max: 16.7, activeFrom: 'SP4b' },
    mediumStreamOver33: { max: 0, activeFrom: 'SP4b' },
    mediumStreamDrawCalls: { max: 100, activeFrom: 'SP4b' },
    mediumStreamMainP95: { max: 6, activeFrom: 'SP4b' },
    mediumFill4wMs: { max: 7000, activeFrom: 'SP4b' },
    mediumGpuMB: { max: 150, activeFrom: 'SP4b' },
    mediumLiveP95: { max: 16.7, activeFrom: 'SP4c' },
    mediumLiveOver33: { max: 0, activeFrom: 'SP4c' },
    mediumLiveGpuMB: { max: 150, activeFrom: 'SP4c' },
    enterRatio: { max: 1.10, activeFrom: 'SP5b' },
    caveP95: { max: 16.7, activeFrom: 'SP6a' },
    caveOver33: { max: 0, activeFrom: 'SP6a' },
    caveMainP95: { max: 6, activeFrom: 'SP6a' },
    xrayP95: { max: 16.7, activeFrom: 'SP6a' },
    xrayOver33: { max: 0, activeFrom: 'SP6a' },
    xrayMainP95: { max: 6, activeFrom: 'SP6a' },
    xrayGpuMB: { max: 150, activeFrom: 'SP6a' },
    xrayDrawCalls: { max: 100, activeFrom: 'SP6a' },
    xrayToggleMaxMs: { max: 33, activeFrom: 'SP6a' },
    cullMainMeanMs: { max: 1.0, activeFrom: 'SP6b' },
    cullMainMaxMs: { max: 1.5, activeFrom: 'SP6b' },
    xrayBiomeP95: { max: 16.7, activeFrom: 'SP6b' },
    xrayBiomeOver33: { max: 0, activeFrom: 'SP6b' },
    xrayColorToggleMaxMs: { max: 33, activeFrom: 'SP6b' },
    waterFancyGpuMs: { max: 1.2, activeFrom: 'SP7a' },
    waterFancyP95: { max: 16.7, activeFrom: 'SP7a' },
    waterTierToggleMaxMs: { max: 33, activeFrom: 'SP7a' },
    underwaterP95: { max: 16.7, activeFrom: 'SP7a' },
    revealP95: { max: 16.7, activeFrom: 'SP7b' },
    revealOver33: { max: 0, activeFrom: 'SP7b' },
    revealMainP95: { max: 6, activeFrom: 'SP7b' },
    revealGpuMB: { max: 150, activeFrom: 'SP7b' },
    floodP95: { max: 16.7, activeFrom: 'SP7c' },
    floodOver33: { max: 0, activeFrom: 'SP7c' },
    floodMainP95: { max: 6, activeFrom: 'SP7c' },
    floodTickP95: { max: 4, activeFrom: 'SP7c' },
    floodEditVisibleP95: { max: 50, activeFrom: 'SP7c' },
  },
  // SP5a spec §6.2 (D26): G2's edit part, the post → the frame the edited column's new mesh is shown, over the bench's
  // edit leg L10, from `assets/sp6b/bench-iris-chrome.json`'s `edit` block (`g1.metric.ts`, `G2.edit`). SP5b spec §6.2
  // (D28): the flush parts, what autosave adds over the bench's save leg L11, from the same file's `persist` block
  // (`G2.flush`); the spec's `flushMainP95Ms` max 0.3 is recorded, not gated (the user's check decided it under D28).
  // SP5c spec §10.4 (D28): the paste parts over the bench's paste leg L12, pasting, moving and cutting a large build,
  // the maximum pastes and the ghost swept, from the same file's `paste` block (`G2.paste`). G2's Apply part stays
  // SP10's. SP7a spec §13.6 (D36): every part re-read from `assets/sp7a/bench-iris-chrome.json`; SP7b spec §13.4:
  // from `assets/sp7b/bench-iris-chrome.json`.
  G2: {
    editVisibleP95: { max: 50, activeFrom: 'SP5a' },
    over33Added: { max: 1, activeFrom: 'SP5b' },
    p95AddedMs: { max: 4.17, activeFrom: 'SP5b' },
    editVisibleAddedMs: { max: 8.33, activeFrom: 'SP5b' },
    flushEditVisibleP95: { max: 50, activeFrom: 'SP5b' },
    replyDuringFlushP95Ms: { max: 5, activeFrom: 'SP5b' },
    pasteOver33: { max: 0, activeFrom: 'SP5c' },
    sweepOver33: { max: 0, activeFrom: 'SP5c' },
    pasteP95AddedMs: { max: 4.17, activeFrom: 'SP5c' },
    housePasteVisibleP95: { max: 500, activeFrom: 'SP5c' },
    maxPasteVisibleMax: { max: 2000, activeFrom: 'SP5c' },
    ghostSliceMaxMs: { max: 4, activeFrom: 'SP5c' },
  },
  // SP3e spec §5.3 (D16): the master's diagnostics on the drafts, recorded on every tier from SP3e (`.out/Z1-Z3.json`),
  // gated on the quick and full tiers once SP12 starts.
  Z1: {
    overhangs: { min: 0.08, activeFrom: 'SP12', tiers: ['quick', 'full'] }, p99Top: { min: 250, activeFrom: 'SP12', tiers: ['quick', 'full'] },
  },
  Z2: {
    oceanShare: { min: 0.6, max: 0.75, activeFrom: 'SP12', tiers: ['quick', 'full'] },
    islandsPer100km2: { min: 20, activeFrom: 'SP12', tiers: ['quick', 'full'] },
  },
  Z3: {
    islandColumns: { min: 0.03, activeFrom: 'SP12', tiers: ['quick', 'full'] }, grassTops: { min: 0.9, activeFrom: 'SP12', tiers: ['quick', 'full'] },
  },
  M1: { states: { max: 4096, activeFrom: 'SP3a' }, roundTripFailures: { max: 0, activeFrom: 'SP3a' }, lockChanges: { max: 0, activeFrom: 'SP3a' } },
  U4: {
    registryIssues: { max: 0, activeFrom: 'SP1' },
    migrationFailures: { max: 0, activeFrom: 'SP1' },
    shapeLockViolations: { max: 0, activeFrom: 'SP1' },
    readmeStale: { max: 0, activeFrom: 'SP1' },
  },
  // SP8c1 spec §8.3: the sounds, on every tier. AU1's `faults` are the sounds with a NaN or a peak over 0.99; AU2's cap is
  // Medium's 24 voices, over effects and loose sounds (the waterfalls', lava's and clusters' scene is SP8c2's); AU4 is the
  // sound under the feet (the music's gaps are SP8c3's).
  AU1: { mismatches: { max: 0, activeFrom: 'SP8c1' }, faults: { max: 0, activeFrom: 'SP8c1' } },
  AU2: { value: { max: 24, activeFrom: 'SP8c1' } },
  AU3: { value: { min: 0.95, activeFrom: 'SP8c1' } },
  AU4: { value: { min: 1, activeFrom: 'SP8c1' } },
};
