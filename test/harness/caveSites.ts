import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deserialize, serialize } from 'node:v8';
import { Worker } from 'node:worker_threads';
import { resolveProfile, type ProfileId } from '../../src/core/params/profiles';
import type { Params } from '../../src/core/params/schema';
import { seedFromInput } from '../../src/core/seed';
import { columnPoint, newPointRecord, samplePoint } from '../../src/gen/column/columnPoint';
import { createGenContext } from '../../src/gen/context';
import { ringCandidates } from '../../src/metrics/sp3eGoldens';
import { biomeTileMasks, caveGridOf } from './caveMetrics';
import type { CaveRegionMsg, CaveRegionReply, CaveRegionResult } from './caveRegionWorker';
import { KINDS, mergePathScans, PATH_CASES, SOURCES, type PathScan } from './carverPathScan';
import type { PathsMsg, PathsReply } from './carverPathWorker';
import type { ZoneRowsMsg, ZoneRowsReply } from './caveZoneWorker';
import { ZONE_CELLS, ZONE_DEPTHS, ZONE_ORIGIN, ZONE_STEP, type ZoneGrid, type ZoneGridOptions } from './caveZones';
import { SLICES_DIR } from './columnSlices';
import { ask, buildNodeTaskWorker } from './nodeWorker';
import { genRegion } from './region';

/**
 * The caves metric's regions per tier and group (SP6a spec §10.1; SP6b spec §13 L4), moved out of
 * `test/metrics/caves.metric.ts` so a unit test reads the lists without importing a metric file (which would register
 * its metric tests). The regions, every one 'T'-deep through the harness:
 * - fast: 2 regions 16 × 16 of seed '42', profile default;
 * - quick: per seed '42' and '1', 2 regions 32 × 32 of the default profile and 1 of large_biomes; and one 32 × 32 region
 *   of seed '42' on each of archipelago (a coast and sea floor), amplified (summits and deep columns) and
 *   floating_islands (the island cap), found by the scan below and fixed here;
 * - full: the quick set over seeds '42', '1', '2', '3': per seed 2 default regions, 1 of large_biomes and one per preset,
 *   the preset regions of seeds '1', '2' and '3' found by the same scan when the tier runs.
 * The groups (`METRICS_CAVE_GROUPS`, one per CI job): `default` the default and large_biomes regions, `presets` the
 * preset regions, `biomes` (SP6b spec §12.2-§12.3, §13; the `caves-biomes` job, Task 27; rulings P2, P28) `cave_heavy`'s
 * two 32 × 32 regions at (−16, −16) and (16, −16) (the default group's origins) per seed ('42' on quick, '42', '1', '2'
 * and '3' on full, none on fast) and then the biome region (every tier); absent, every group of the tier (ruling P2).
 *
 * The preset regions' scan (seed '42' run once: `PRESET_REGIONS` holds what it found, and `caveSites` re-checks that
 * each still satisfies its predicate): candidate R(a, b) is the 32 × 32 chunks centred on block (128a, 128b), chunk
 * origin (8a − 16, 8b − 16), in the rings of `sp3eGoldens.ts`' window search (r = 0, 1, …; within a ring a then b
 * ascending); its 256 lattice points are the block centres (x0 + 32i + 16, z0 + 32j + 16), i, j in 0 … 15, read through
 * `columnPoint` on the preset's context; the first candidate whose predicate holds is the preset's region (at seed '42'):
 * - archipelago: 64 … 192 of the points have offset0 < 63 (a coast and its sea floor): R(1, −2), 68 points at sea;
 * - amplified: the largest offset0 ≥ 200 (summits) and ≥ 64 points with offset0 ≥ 180 (deep columns of rock):
 *   R(−5, −1), 65 points ≥ 180, the largest 209;
 * - floating_islands: ≥ 64 points with islandMask ≥ 0.9 (islands overhead, under the cap): R(−2, −1), 81 points.
 *
 * The biome region (SP6b spec §12.2; ruling P33): a 32 × 32-chunk region of the default profile at seed '42' that holds
 * all three cave biomes, so B3's borders sample each biome | plain pair (the abyss's above all, which the default
 * regions lack). The scan, over the preset scan's candidates R(a, b) in the same ring order (chunk origin
 * (8a − 16, 8b − 16)), takes the first candidate that passes two checks, the second run only when the first passes:
 * - climate only (as §1.6's; no T): `samplePoint` on a 64-block grid, the 64 block centres (x0 + 64i + 32,
 *   z0 + 64j + 32), i, j in 0 … 7, read with the master's raw boxes (the live `caves.biomes` defaults, no border noise,
 *   no jitter): lush where H ≥ lush.hMin, dripstone where C ≥ dripstone.cMin, abyss where E ≤ abyss.eMax,
 *   C > abyss.cMin and surfaceEst − abyss.depthMin · depthScale > −47 (§1.6's room for abyss air above the rock floor);
 *   each box must hold at least `BIOME_SCAN_MIN_POINTS` (8, an eighth) of the points. With one point each the first
 *   candidate holding the T window below is R(−11, 11) (lush 1, dripstone 52, abyss 37), whose generated cave air
 *   holds 30 lush | plain border faces, short of §12.2's 2,000 on the fast tier, where the biome region is the biomes
 *   group alone (ruling P28);
 * - T (ruling P33): some 8 × 8-chunk tile of the candidate, in `sp6a.region.T.caves`' order (rows of tiles from low z
 *   to high z, each from low x to high x), holds stored cave-biome nibbles 1, 2 and 3 (`biomeTileMasks`), so
 *   `sp6b.region.T.biomes`' window (Task 31) exists by construction.
 * Run once at Task 27's head (`GENERATOR_VERSION` 9, after Task 25's levers): R(−12, 12), chunk origin (−112, 80), climate
 * lush 11, dripstone 47, abyss 39, its tile (1, 2) holding the three; the candidates before it whose climate held and
 * whose tiles did not, `BIOME_SCAN_SKIPPED`: R(−7, 10) and R(−7, 11). `BIOME_REGION` holds it; `caveSites` re-checks
 * the climate predicate, the metric re-checks the T window over the measured region, and the unit test re-runs the scan.
 * A retune of the boxes (Task 30) re-runs it and moves the literal and its pins if it moved.
 *
 * The regions' measurement (SP6b spec §13 L6, ruling P6; `measureCaveRegions`): per region in worker threads
 * (`caveRegionWorker.ts`), each region generated (or read from its cached dump) by `genRegion` on this thread; the
 * metric pools the results. Here rather than in the metric file, so a unit test drives it with 1 and 4 workers.
 */
export type CaveTier = 'fast' | 'quick' | 'full';

/** A group of the caves metric's regions (`METRICS_CAVE_GROUPS`); null: every group. */
export type CaveGroup = 'default' | 'presets' | 'biomes';

/** A region of the tier: its group, a seed, a profile and R's rectangle. */
export interface Site {
  readonly label: string;
  readonly group: CaveGroup;
  readonly seed: string;
  readonly profile: ProfileId;
  readonly cx0: number;
  readonly cz0: number;
  readonly size: number;
}

export type PresetId = 'archipelago' | 'amplified' | 'floating_islands';

/** The preset regions' scan candidates R(a, b) as found at seed '42' (see the header). */
export const PRESET_REGIONS: ReadonlyArray<readonly [PresetId, a: number, b: number]> = [
  ['archipelago', 1, -2],
  ['amplified', -5, -1],
  ['floating_islands', -2, -1],
];

/** The scan's predicate on R(a, b) of `preset` at world seed `seed` (see the header). */
export function presetRegionHolds(preset: PresetId, seed: string, a: number, b: number): boolean {
  const ctx = createGenContext(seedFromInput(seed), resolveProfile(preset));
  const x0 = 128 * a - 256;
  const z0 = 128 * b - 256;
  let sea = 0;
  let deep = 0;
  let highest = -Infinity;
  let islands = 0;
  for (let j = 0; j < 16; j++) {
    for (let i = 0; i < 16; i++) {
      const p = columnPoint(ctx, x0 + 32 * i + 16, z0 + 32 * j + 16);
      if (p.offset0 < 63) sea++;
      if (p.offset0 >= 180) deep++;
      highest = Math.max(highest, p.offset0);
      if (p.islandMask >= 0.9) islands++;
    }
  }
  if (preset === 'archipelago') return sea >= 64 && sea <= 192;
  if (preset === 'amplified') return highest >= 200 && deep >= 64;
  return islands >= 64;
}

/** The scan (see the header): the first candidate R(a, b), rings 0 … 64, whose predicate holds at `seed`. */
export function findPresetRegion(preset: PresetId, seed: string): readonly [a: number, b: number] {
  for (let r = 0; r <= 64; r++) {
    for (const [a, b] of ringCandidates(r)) if (presetRegionHolds(preset, seed, a, b)) return [a, b];
  }
  throw new Error(`caves.metric: no ${preset} region at seed '${seed}' within ring 64`);
}

/** A preset's region at `seed`: the fixed one at seed '42', which must still hold its predicate, else the scan's. */
function presetRegion(preset: PresetId, seed: string): readonly [a: number, b: number] {
  if (seed !== '42') return findPresetRegion(preset, seed);
  const [, a, b] = PRESET_REGIONS.find(([p]) => p === preset)!;
  if (!presetRegionHolds(preset, seed, a, b)) throw new Error(`${preset}'s region R(${a}, ${b}) no longer holds its scan's predicate`);
  return [a, b];
}

/** The default regions' seeds per tier. */
const defaultSeeds = (tier: CaveTier): readonly string[] => (tier === 'full' ? ['42', '1', '2', '3'] : tier === 'quick' ? ['42', '1'] : ['42']);
/** The seeds of the preset regions: '42' (fixed) on quick, and the full tier's other seeds (scanned); none on fast. */
const presetSeeds = (tier: CaveTier): readonly string[] => (tier === 'full' ? ['42', '1', '2', '3'] : tier === 'quick' ? ['42'] : []);

/** The default group's 32 × 32 regions of `seed`: two of the default profile, one of large_biomes. */
const defaultSitesOf = (seed: string): Site[] => [
  { label: `seed '${seed}' default (-16, -16)`, group: 'default', seed, profile: 'default', cx0: -16, cz0: -16, size: 32 },
  { label: `seed '${seed}' default (16, -16)`, group: 'default', seed, profile: 'default', cx0: 16, cz0: -16, size: 32 },
  { label: `seed '${seed}' large_biomes (-16, -16)`, group: 'default', seed, profile: 'large_biomes', cx0: -16, cz0: -16, size: 32 },
];

/** The preset regions of `seed`, in `PRESET_REGIONS`' order. */
const presetSitesOf = (seed: string): Site[] => PRESET_REGIONS.map(([preset]) => {
  const [a, b] = presetRegion(preset, seed);
  return { label: `seed '${seed}' ${preset} R(${a}, ${b})`, group: 'presets', seed, profile: preset, cx0: 8 * a - 16, cz0: 8 * b - 16, size: 32 };
});

/** The tier's default regions (the default and large_biomes profiles), where the default parts (C1-C6) run. */
function defaultSites(tier: CaveTier): Site[] {
  if (tier === 'fast') {
    return [
      { label: "seed '42' default (-8, -8)", group: 'default', seed: '42', profile: 'default', cx0: -8, cz0: -8, size: 16 },
      { label: "seed '42' default (8, -8)", group: 'default', seed: '42', profile: 'default', cx0: 8, cz0: -8, size: 16 },
    ];
  }
  return defaultSeeds(tier).flatMap(defaultSitesOf);
}

/** The tier's preset regions, seed by seed in `PRESET_REGIONS`' order. */
function presetSites(tier: CaveTier): Site[] {
  return presetSeeds(tier).flatMap(presetSitesOf);
}

// ---------------------------------------------------------------- the biomes group (SP6b spec §12.2-§12.3; Task 27)

/** The biome region's chunk origin (32 × 32 chunks, seed '42', default profile; the header's scan, ruling P33). */
export const BIOME_REGION: readonly [cx0: number, cz0: number] = [-112, 80];
/** The scan's candidates before `BIOME_REGION` whose climate check held and whose tiles held no T window (chunk origins). */
export const BIOME_SCAN_SKIPPED: ReadonlyArray<readonly [cx0: number, cz0: number]> = [[-72, 64], [-72, 72]];
/** The biome region's side, in chunks. */
export const BIOME_REGION_SIZE = 32;
/** The scan's T tiles' side, in chunks (`sp6a.region.T.caves`' window). */
export const BIOME_TILE = 8;
/** The scan's climate grid step, in blocks. */
export const BIOME_SCAN_STEP = 64;
/** The fewest of the climate grid's 64 points each raw box must hold (an eighth; see the header). */
export const BIOME_SCAN_MIN_POINTS = 8;
/** The abyss's room in the climate check: surfaceEst − abyss.depthMin · depthScale above this y (§1.6). */
export const BIOME_SCAN_ROOM_Y = -47;
/** The stored nibbles a T tile must hold: lush, dripstone and abyss (bits 1, 2 and 3 of `biomeTileMasks`' masks). */
export const BIOME_TILE_ALL = 0b1110;

/** The climate check's counts: the grid points inside each raw box. */
export interface BiomeClimateCounts {
  readonly lush: number;
  readonly dripstone: number;
  readonly abyss: number;
}

/** The climate check's counts over the 32 × 32-chunk region at chunk origin (cx0, cz0), default profile, `seed`. */
export function biomeRegionClimate(seed: string, cx0: number, cz0: number): BiomeClimateCounts {
  const params = resolveProfile('default');
  const ctx = createGenContext(seedFromInput(seed), params);
  const b = params.caves.biomes;
  const rec = newPointRecord();
  const n = (16 * BIOME_REGION_SIZE) / BIOME_SCAN_STEP;
  let lush = 0;
  let dripstone = 0;
  let abyss = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const p = samplePoint(ctx, 16 * cx0 + BIOME_SCAN_STEP * i + BIOME_SCAN_STEP / 2, 16 * cz0 + BIOME_SCAN_STEP * j + BIOME_SCAN_STEP / 2, false, rec);
      if (p.H >= b.lush.hMin) lush++;
      if (p.C >= b.dripstone.cMin) dripstone++;
      if (p.E <= b.abyss.eMax && p.C > b.abyss.cMin && p.surfaceEst - b.abyss.depthMin * b.depthScale > BIOME_SCAN_ROOM_Y) abyss++;
    }
  }
  return { lush, dripstone, abyss };
}

/** Whether the climate check holds: each box holds at least `BIOME_SCAN_MIN_POINTS` points. */
export const biomeClimateHolds = (c: BiomeClimateCounts): boolean =>
  c.lush >= BIOME_SCAN_MIN_POINTS && c.dripstone >= BIOME_SCAN_MIN_POINTS && c.abyss >= BIOME_SCAN_MIN_POINTS;

/** The 16 T tiles of the region at chunk origin (cx0, cz0), each tile's chunk origin, in `sp6a.region.T.caves`' order. */
export function biomeTiles(cx0: number, cz0: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const n = BIOME_REGION_SIZE / BIOME_TILE;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.push([cx0 + BIOME_TILE * i, cz0 + BIOME_TILE * j]);
  return out;
}

/** The index of the first tile mask (`biomeTileMasks`' order) holding nibbles 1, 2 and 3; −1 when none does. */
export const firstBiomeTile = (masks: readonly number[]): number => masks.findIndex((m) => (m & BIOME_TILE_ALL) === BIOME_TILE_ALL);

/**
 * The stored-nibble mask (`biomeTileMasks`) of the 8 × 8-chunk tile at chunk origin (cx0, cz0), seed `seed`, default
 * profile, generated up to T (`genRegion`, 4 threads, no region cache).
 */
export async function tileBiomeMask(seed: string, cx0: number, cz0: number, workerDir: string): Promise<number> {
  const { view } = await genRegion({
    seed, params: resolveProfile('default'), cx0, cz0, w: BIOME_TILE, h: BIOME_TILE, upTo: 'T', order: 'spiral', threads: 4,
    cache: false, workerDir,
  });
  return biomeTileMasks(caveGridOf(view), BIOME_TILE)[0]!;
}

/** What the biome region's scan found: the region, the candidates skipped by the T check, and the tile that held. */
export interface BiomeScan {
  readonly region: readonly [cx0: number, cz0: number];
  readonly skipped: Array<readonly [cx0: number, cz0: number]>;
  readonly tile: readonly [cx0: number, cz0: number];
}

/**
 * The biome region's scan (see the header) at `seed`: the first candidate, rings 0 … 64, passing the climate check and
 * then the T check, which asks `tileMask` for each tile's stored-nibble mask (each tile once: neighbouring candidates
 * share tiles). Throws when no candidate passes.
 */
export async function findBiomeRegion(seed: string, tileMask: (cx0: number, cz0: number) => Promise<number>): Promise<BiomeScan> {
  const masks = new Map<string, number>();
  const skipped: Array<readonly [number, number]> = [];
  for (let r = 0; r <= 64; r++) {
    for (const [a, b] of ringCandidates(r)) {
      const cx0 = 8 * a - 16;
      const cz0 = 8 * b - 16;
      if (!biomeClimateHolds(biomeRegionClimate(seed, cx0, cz0))) continue;
      for (const [tx, tz] of biomeTiles(cx0, cz0)) {
        const key = `${tx},${tz}`;
        let m = masks.get(key);
        if (m === undefined) {
          m = await tileMask(tx, tz);
          masks.set(key, m);
        }
        if ((m & BIOME_TILE_ALL) === BIOME_TILE_ALL) return { region: [cx0, cz0], skipped, tile: [tx, tz] };
      }
      skipped.push([cx0, cz0]);
    }
  }
  throw new Error(`caves.metric: no biome region at seed '${seed}' within ring 64`);
}

/** The biome region's site: `BIOME_REGION`, which must still hold the scan's climate predicate. */
function biomeRegionSite(): Site {
  const [cx0, cz0] = BIOME_REGION;
  const c = biomeRegionClimate('42', cx0, cz0);
  if (!biomeClimateHolds(c)) {
    throw new Error(`the biome region (${cx0}, ${cz0}) no longer holds its scan's climate predicate (lush ${c.lush}, dripstone ${c.dripstone}, abyss ${c.abyss})`);
  }
  return { label: `seed '42' default biome region (${cx0}, ${cz0})`, group: 'biomes', seed: '42', profile: 'default', cx0, cz0, size: BIOME_REGION_SIZE };
}

/** The seeds of `cave_heavy`'s regions: '42' on quick, the full tier's four, none on fast (ruling P28). */
const caveHeavySeeds = (tier: CaveTier): readonly string[] => (tier === 'full' ? ['42', '1', '2', '3'] : tier === 'quick' ? ['42'] : []);

/** `cave_heavy`'s two regions of `seed`. */
const caveHeavySitesOf = (seed: string): Site[] => [
  { label: `seed '${seed}' cave_heavy (-16, -16)`, group: 'biomes', seed, profile: 'cave_heavy', cx0: -16, cz0: -16, size: 32 },
  { label: `seed '${seed}' cave_heavy (16, -16)`, group: 'biomes', seed, profile: 'cave_heavy', cx0: 16, cz0: -16, size: 32 },
];

/** The tier's biomes group: `cave_heavy`'s two regions per seed, then the biome region (see the header). */
function biomeSites(tier: CaveTier): Site[] {
  return [...caveHeavySeeds(tier).flatMap(caveHeavySitesOf), biomeRegionSite()];
}

/** The full tier's regions of one more seed (SP7f spec §8.4: the seams on a wider sample), the biome region left out. */
export const seamSitesOf = (seed: string): Site[] => [...defaultSitesOf(seed), ...presetSitesOf(seed), ...caveHeavySitesOf(seed)];

/**
 * The regions of `tier` in `groups` (null: every group of the tier, the default regions, the preset regions, then the
 * biomes group).
 */
export function caveSites(tier: CaveTier, groups: CaveGroup | null): Site[] {
  return [
    ...(groups === null || groups === 'default' ? defaultSites(tier) : []),
    ...(groups === null || groups === 'presets' ? presetSites(tier) : []),
    ...(groups === null || groups === 'biomes' ? biomeSites(tier) : []),
  ];
}

/** `METRICS_CAVE_GROUPS` read: absent, every group (null); else one group's name, an unknown one throws (ruling P2). */
export function caveGroupOf(raw: string | undefined): CaveGroup | null {
  if (raw === undefined) return null;
  if (raw === 'default' || raw === 'presets' || raw === 'biomes') return raw;
  throw new Error(`METRICS_CAVE_GROUPS '${raw}' (default, presets or biomes)`);
}

/**
 * Whether a run of `groups` on `tier` gates `A2.permanenceLava` (SP7e spec §15, §16.1): on full every group's, on quick
 * the biomes group's alone (its job has the room), on fast none.
 */
export function permanenceLavaGated(tier: CaveTier, groups: readonly CaveGroup[]): boolean {
  return tier === 'full' || (tier === 'quick' && groups.includes('biomes'));
}

/**
 * The default group's regions in parts (SP7d Task 11c, rulings R20; its spec §7.1, lever C): CI measures the default
 * group's six quick regions in two existing metrics-quick jobs and decides its gates in `metrics-merge`, as the column
 * slices do (`columnSlices.ts`). `METRICS_CAVE_PART`, read once with `METRICS_CAVE_GROUPS=default`:
 * - absent: the whole run (every region, every gate), as before;
 * - `k/n` (0 ≤ k < n, n ≥ 2): a part run. It measures only part k of `cavePartSites(sites)` (n = the number of
 *   `CAVE_PART_SHARES`; SP7d Task 11d, rulings R24: uneven, 4 / 2 on quick), writes their results
 *   (`writeCavePart`) and gates nothing: its tests are skipped;
 * - `merge/n`: the merge run. It reads the n parts' results (`readCaveParts`) in the regions' order and runs every test of
 *   the whole run on them; it generates and measures nothing.
 * A part's record is the `CaveRegionResult` list the worker threads posted, written with `node:v8`'s serializer, the
 * structured clone `postMessage` uses, so the merge run reads exactly what the whole run's thread received.
 */
export type CavePart = { readonly kind: 'part'; readonly k: number; readonly n: number } | { readonly kind: 'merge'; readonly n: number };

/** `METRICS_CAVE_PART` read: absent, the whole run (null); `k/n` a part; `merge/n` the merge run; anything else throws. */
export function cavePartOf(raw: string | undefined): CavePart | null {
  if (raw === undefined) return null;
  const m = /^(\d+|merge)\/(\d+)$/.exec(raw);
  const n = m === null ? NaN : Number(m[2]);
  if (m !== null && Number.isSafeInteger(n) && n >= 2) {
    if (m[1] === 'merge') return { kind: 'merge', n };
    const k = Number(m[1]);
    if (k < n) return { kind: 'part', k, n };
  }
  throw new Error(`METRICS_CAVE_PART '${raw}' (k/n with 0 ≤ k < n and n ≥ 2, or merge/n)`);
}

/**
 * The quick default regions' measured cost in seconds, by label: each region's pass in its worker (`CaveRegionResult`'s
 * `ms` summed: the settle, the grid's counts and poses, the A counts, F4 and the permanence pass), the mean of two local
 * quick runs of the default group at 640a2ae's code (SP7d Task 11c: the whole group, 4 worker threads, and the two parts
 * of an even split, 3 each; cached regions, `--maxWorkers=2`). `cavePartSites` orders the regions by it: with
 * `CAVE_PART_SHARES` part 0 holds the four costliest (209.9 s), part 1 the two cheapest (95.9 s).
 */
export const CAVE_REGION_COST: Readonly<Record<string, number>> = Object.freeze({
  "seed '42' default (-16, -16)": 50.7,
  "seed '42' default (16, -16)": 55.4,
  "seed '42' large_biomes (-16, -16)": 50.5,
  "seed '1' default (-16, -16)": 53.2,
  "seed '1' default (16, -16)": 50.6,
  "seed '1' large_biomes (-16, -16)": 45.4,
});

/**
 * The parts' shares of the default group's regions (SP7d Task 11d, rulings R24): two parts, part 0 twice part 1's
 * regions, so the quick tier's six regions go 4 / 2. Part 0 runs alone in the `caves` job (three regions read 1:50-2:26
 * there in Task 11c's cold runs: room), part 1 rides `surface-large-slice-1`, where three regions beside the surface
 * slice read 5:47 on an EPYC 7763 (the two files share the runner's 4 CPUs), so it takes the two cheapest.
 */
export const CAVE_PART_SHARES: readonly number[] = Object.freeze([2, 1]);

/**
 * `sites` in `shares.length` parts by `shares` and `cost` (seconds by label; a region the table does not know costs the
 * mean of those it does, 1 when it knows none). Part p holds ⌊L·shares[p] / Σshares⌋ of the L regions, the regions left
 * over one each to the parts with the largest remainders (ties to the lower part); the regions go costliest first (ties
 * in `sites`' order), part 0 taking the first of them, part 1 the next, and so on; each part keeps `sites`' order.
 * Deterministic; the parts cover every region exactly once. Throws for no parts, a share that is not a positive number,
 * more parts than regions, or a part left with no region.
 */
export function cavePartSites(
  sites: readonly Site[], shares: readonly number[] = CAVE_PART_SHARES, cost: Readonly<Record<string, number>> = CAVE_REGION_COST,
): Site[][] {
  const n = shares.length;
  if (n === 0) throw new RangeError('cavePartSites: no parts');
  if (!shares.every((w) => Number.isFinite(w) && w > 0)) throw new RangeError(`cavePartSites: shares ${shares.join(', ')} (positive numbers)`);
  if (n > sites.length) throw new RangeError(`cavePartSites: ${n} parts for ${sites.length} regions`);
  const total = shares.reduce((a, b) => a + b, 0);
  const exact = shares.map((w) => (sites.length * w) / total);
  const counts = exact.map(Math.floor);
  const byRemainder = exact.map((_, p) => p).sort((a, b) => exact[b]! - counts[b]! - (exact[a]! - counts[a]!) || a - b);
  for (let left = sites.length - counts.reduce((a, b) => a + b, 0), i = 0; left > 0; left--, i++) counts[byRemainder[i]!]! += 1;
  const empty = counts.indexOf(0);
  if (empty >= 0) throw new RangeError(`cavePartSites: part ${empty} of ${n} gets no region (shares ${shares.join(', ')} over ${sites.length} regions)`);
  const known = sites.filter((s) => Object.hasOwn(cost, s.label)).map((s) => cost[s.label]!);
  const fallback = known.length === 0 ? 1 : known.reduce((a, b) => a + b, 0) / known.length;
  const costOf = (s: Site): number => (Object.hasOwn(cost, s.label) ? cost[s.label]! : fallback);
  const order = sites.map((_, i) => i).sort((a, b) => costOf(sites[b]!) - costOf(sites[a]!) || a - b);
  const partOf = new Array<number>(sites.length);
  let p = 0;
  let taken = 0;
  for (const i of order) {
    if (taken === counts[p]) {
      p++;
      taken = 0;
    }
    partOf[i] = p;
    taken++;
  }
  return Array.from({ length: n }, (_, q) => sites.filter((_, i) => partOf[i] === q));
}

const partFile = (dir: string, name: string, k: number, n: number): string => join(dir, `${name}.${k}of${n}.v8`);

/**
 * Writes part `part`'s record of `name` (the file and its run, e.g. `caves-quick-default`): `meta` the run's constants
 * (the tier, the group, every region's label and the parts' labels), which the merge run checks, and each measured
 * region's label with its result. Returns the file written.
 */
export function writeCavePart(
  name: string, part: { readonly k: number; readonly n: number }, meta: unknown, labels: readonly string[], results: readonly CaveRegionResult[],
  dir = SLICES_DIR,
): string {
  if (labels.length !== results.length) throw new Error(`writeCavePart ${name}: ${labels.length} labels, ${results.length} results`);
  mkdirSync(dir, { recursive: true });
  const file = partFile(dir, name, part.k, part.n);
  writeFileSync(file, serialize({ k: part.k, n: part.n, meta: JSON.stringify(meta), labels, results }));
  return file;
}

/**
 * The n parts' records of `name`, as the results of `sites` in their order. Throws when a part's record is missing,
 * names another part, was written by a run with other constants than `meta`, or when the parts do not hold each of
 * `sites` exactly once.
 */
export function readCaveParts(name: string, n: number, meta: unknown, sites: readonly Site[], dir = SLICES_DIR): CaveRegionResult[] {
  const want = JSON.stringify(meta);
  const byLabel = new Map<string, CaveRegionResult>();
  for (let k = 0; k < n; k++) {
    const file = partFile(dir, name, k, n);
    if (!existsSync(file)) throw new Error(`readCaveParts ${name}: no record of part ${k}/${n} (${file})`);
    const r = deserialize(readFileSync(file)) as { k: number; n: number; meta: string; labels: string[]; results: CaveRegionResult[] };
    if (r.k !== k || r.n !== n) throw new Error(`readCaveParts ${name}: the record of part ${k}/${n} says it is part ${r.k}/${r.n}`);
    if (r.meta !== want) throw new Error(`readCaveParts ${name}: part ${k}/${n} was written by another run`);
    r.labels.forEach((label, i) => {
      if (byLabel.has(label)) throw new Error(`readCaveParts ${name}: ${label} in two parts`);
      byLabel.set(label, r.results[i]!);
    });
  }
  const extra = [...byLabel.keys()].filter((l) => !sites.some((s) => s.label === l));
  if (extra.length > 0) throw new Error(`readCaveParts ${name}: regions outside the run: ${extra.join(', ')}`);
  return sites.map((s) => {
    const r = byLabel.get(s.label);
    if (r === undefined) throw new Error(`readCaveParts ${name}: no part measured ${s.label}`);
    return r;
  });
}

/** What `measureCaveRegions` needs beside the regions. */
export interface CaveRegionsOptions {
  /** C7.switchWall's chunk stride (the metric's `SWITCH_STRIDE`). */
  readonly stride: number;
  /** `genRegion`'s 4-thread worker bundle directory, under test/.cache/ (one per tier and test file). */
  readonly regionWorkerDir: string;
  /** `caveRegionWorker.ts`' bundle directory, under test/.cache/ (one per tier and test file). */
  readonly workerDir: string;
  /** The worker threads (an integer ≥ 1; default 4, plan); never more than the regions. */
  readonly workers?: number;
  /** `genRegion`'s cache directory (default `test/.cache/regions/`). */
  readonly cacheDir?: string;
  /**
   * Whether a region runs the permanence pass (`measureCaveRegion`'s `permanence`; default every region, as the metric
   * needs; SP7c Task 29b: the unit test runs it on one region). Called once a region, as the region is posted to a
   * worker; `cavesMetric.test.ts` counts the calls to know which regions the workers have.
   */
  readonly permanence?: (site: Site) => boolean;
}

const caveWorkerScripts = new Map<string, Promise<string>>();

function caveRegionWorkerScript(dir: string): Promise<string> {
  let p = caveWorkerScripts.get(dir);
  if (p === undefined) {
    p = buildNodeTaskWorker(dir, { entry: 'test/harness/caveRegionWorker.ts' });
    caveWorkerScripts.set(dir, p);
  }
  return p;
}

/**
 * Every region of `sites` measured by `measureCaveRegion` in worker threads (SP6b spec §13 L6), the results in `sites`'
 * order. A worker that is idle takes the next region of the list: this thread generates it up to 'T' through the
 * region cache (`genRegion`, 4 threads, a shared store; one region at a time, in the list's order) and hands the
 * worker the store's handles, so at most one store per worker, and the one being generated, are alive. Throws on a
 * worker's error, after terminating every worker.
 */
export async function measureCaveRegions(sites: readonly Site[], o: CaveRegionsOptions): Promise<CaveRegionResult[]> {
  const n = o.workers ?? 4;
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`measureCaveRegions: workers ${n} (an integer ≥ 1)`);
  const out: Array<CaveRegionResult | undefined> = sites.map(() => undefined);
  if (sites.length === 0) return [];
  const script = await caveRegionWorkerScript(o.workerDir);
  const workers = Array.from({ length: Math.min(n, sites.length) }, () => new Worker(script));
  let next = 0;
  let failed = false;
  // The regions are generated one after the other (each `genRegion` runs its own 4 threads).
  let generating: Promise<unknown> = Promise.resolve();
  const generate = (s: Site, params: CaveRegionMsg['params']) => {
    const p = generating.then(() => genRegion({
      seed: s.seed, params, cx0: s.cx0, cz0: s.cz0, w: s.size, h: s.size, upTo: 'T', order: 'spiral', threads: 4,
      cache: true, workerDir: o.regionWorkerDir, ...(o.cacheDir === undefined ? {} : { cacheDir: o.cacheDir }),
    }));
    generating = p.catch(() => undefined);
    return p;
  };
  const run = async (w: Worker): Promise<void> => {
    try {
      while (!failed && next < sites.length) {
        const k = next++;
        const site = sites[k]!;
        const params = resolveProfile(site.profile);
        const { view } = await generate(site, params);
        const msg: CaveRegionMsg = {
          type: 'region', handles: view.store.handles(), site, params, stride: o.stride,
          ...(o.permanence === undefined ? {} : { permanence: o.permanence(site) }),
        };
        const reply = await ask<CaveRegionReply>(w, msg);
        if (reply.type !== 'measured') throw new Error(`cave region worker, ${site.label}: ${reply.type === 'error' ? reply.message : String((reply as { type: unknown }).type)}`);
        if (reply.label !== site.label) throw new Error(`cave region worker: asked ${site.label}, answered ${reply.label}`);
        out[k] = reply.result;
      }
    } catch (e) {
      failed = true;
      throw e;
    }
  };
  try {
    await Promise.all(workers.map(run));
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
  }
  const missing = out.findIndex((r) => r === undefined);
  if (missing >= 0) throw new Error(`measureCaveRegions: ${sites[missing]!.label} not measured`);
  return out as CaveRegionResult[];
}

/** The threads of `caveZoneGridThreaded` and `scanCarverPathsThreaded`. */
const PURE_THREADS = 4;

/**
 * `jobs` through `script`'s worker (`buildNodeTaskWorker`), on `PURE_THREADS` threads: an idle one takes the next. The replies in the jobs' order, so they do not depend on who answered what. Throws on a worker's error,
 * after terminating every worker.
 */
async function askThreads<M, R extends { readonly type: string }>(script: string, jobs: readonly M[]): Promise<Array<Exclude<R, { type: 'error' }>>> {
  const workers = Array.from({ length: Math.min(PURE_THREADS, jobs.length) }, () => new Worker(script));
  const out: Array<Exclude<R, { type: 'error' }>> = [];
  let next = 0;
  try {
    await Promise.all(workers.map(async (w) => {
      while (next < jobs.length) {
        const k = next++;
        const r = await ask<R | { readonly type: 'error'; readonly message: string }>(w, jobs[k]);
        if (r.type === 'error') throw new Error(`job ${k} of ${script}: ${(r as { message: string }).message}`);
        out[k] = r as Exclude<R, { type: 'error' }>;
      }
    }));
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
  }
  return out;
}

/** `caveZoneGrid(seed, params, o)` with its rows read on worker threads, in 32 strips (`caveZoneWorker.ts`). */
export async function caveZoneGridThreaded(workerDir: string, seed: string, params: Params, o: ZoneGridOptions = {}): Promise<ZoneGrid> {
  const n = o.n ?? ZONE_CELLS;
  const depths = o.depths ?? ZONE_DEPTHS;
  const strips = Math.min(32, n);
  const jobs = Array.from({ length: strips }, (_, s): ZoneRowsMsg => (
    { type: 'rows', seed, params, options: o, j0: Math.floor((s * n) / strips), j1: Math.floor(((s + 1) * n) / strips) }));
  const biomes = depths.map(() => new Uint8Array(n * n));
  const script = await buildNodeTaskWorker(workerDir, { entry: 'test/harness/caveZoneWorker.ts' });
  for (const [s, r] of (await askThreads<ZoneRowsMsg, ZoneRowsReply>(script, jobs)).entries()) {
    for (const [k, b] of r.biomes.entries()) biomes[k]!.set(b, jobs[s]!.j0 * n);
  }
  return { n, step: o.step ?? ZONE_STEP, x0: o.x0 ?? ZONE_ORIGIN, z0: o.z0 ?? ZONE_ORIGIN, depths, biomes };
}

/** C7's carver paths, every case and kind over the first `n` sources, in slices of `slice` on worker threads (`carverPathWorker.ts`). */
export async function scanCarverPathsThreaded(workerDir: string, n = SOURCES, slice = 10_000): Promise<PathScan> {
  const jobs: PathsMsg[] = [];
  for (const c of PATH_CASES.keys()) {
    for (const kind of KINDS) {
      for (let i0 = 0; i0 < n; i0 += slice) jobs.push({ type: 'paths', c, kind, i0, i1: Math.min(n, i0 + slice) });
    }
  }
  const script = await buildNodeTaskWorker(workerDir, { entry: 'test/harness/carverPathWorker.ts' });
  return mergePathScans((await askThreads<PathsMsg, PathsReply>(script, jobs)).map((r) => r.scan));
}
