/**
 * T's features (SP8b1 spec §6): the ores (`O1`) and the surface lava lakes (`A6`), both read on stage T's columns of the
 * default profile, on quick and full only (fast registers skipped tests). The contexts take their options by argument, so
 * neither reading follows the run's ambient ones.
 *
 * **`O1`** (`.out/O1.json`), over seven windows of 8 × 8 columns for each of six seeds, pooled, with ores and lava lakes:
 * - `present`: of the 4 × 4-column blocks where the bands of an ore's rows hold `ROCK_MIN` voxels a column of stone,
 *   deepslate or ores (rock before the veins), the share with at least one voxel of it; the lowest of the seven ores.
 * - `iron`: iron voxels a column, both rows; the lowest seed's mean.
 * - `diamondBelow16`: the share of diamond under y 16. `outOfBand`: ore voxels more than `BAND_MARGIN` blocks outside
 *   every band of their ore.
 * - `pattern`, with no terrain: the vein centres of `PATTERN_SIDE`² chunks for three seeds and each row, drawn as
 *   `oresColumn` draws them and those under y −63 dropped; the χ² (15 degrees of freedom) of their x, z and y mod 16, y
 *   against the band's triangle cut at −63. The lowest p. The voxels themselves are not independent; the centres are.
 * - `visible`: the ore voxels with dry air on one of their six sides, a mean over the windows' inner 6 × 6 columns whose
 *   highest block lies at y ≥ 63.
 *
 * **`A6`** (`.out/A6.json`), over chunks in rings round the origin, seeds 42, 1 and 7 in turn, until those whose centre
 * lies in one of `LAVA_LAKE_CHANCE`'s biomes make `EXPECTED_MIN` expected lakes at `LAKES_PER_KM2`. The biomes come from
 * the point sampler, with no T. T runs twice, with the lakes and without, on the candidates only: the chunks whose draw is
 * under the chance of the biome at one of the lake's eight centres. The voxels that differ are the lake.
 * - `perKm2`: chunks with a lake over the listed area.
 * - `misplaced`: lava voxels of the lakes with a side or a floor that is neither lava nor an opaque full block, with
 *   anything but lava or dry air above, with water on one of six sides, or at a position of another surface biome.
 */
import { expect, test } from 'vitest';
import { hash2, hash3 } from '../../src/core/hash';
import { LAVA_LAKE_CHANCE, ORE_AMOUNTS, ORE_NAMES, ORE_ROWS } from '../../src/core/params/featureTables';
import { Xoshiro128 } from '../../src/core/rng';
import { seedFromInput } from '../../src/core/seed';
import { biomeId, type SurfaceBiome } from '../../src/gen/biomes/registry';
import { zoomQuart } from '../../src/gen/biomes/zoom';
import { newPointRecord, samplePoint } from '../../src/gen/column/columnPoint';
import { findSpawn } from '../../src/gen/column/spawn';
import type { GenContext } from '../../src/gen/context';
import { DEEPSLATE_ORES, orePlan, STONE_ORES } from '../../src/gen/features/ores';
import { lavaLakeCentres, lavaLakeDraw } from '../../src/gen/fluids/lavaLakes';
import { fillColumnT } from '../../src/metrics/region';
import { FLUID_LAVA, FLUID_WATER, fluidType } from '../../src/world/blocks/fluid';
import { AIR, DEEPSLATE, FULL_FACES, PASS, STONE } from '../../src/world/blocks/index';
import { PASS_OPAQUE } from '../../src/world/blocks/kinds';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import { ctxFor } from '../harness/gen';
import { currentTier, metricTest } from '../harness/metric';
import { chiSquareP } from '../harness/stats';

const VOXELS = 98304;
const MiB = 1 << 20;
const never = (): boolean => false;
const newStore = (): VoxelStore => createStore({ shared: false, maxBlockBytes: 64 * MiB, maxByteBytes: 64 * MiB });

/** A column's proto, voxel index `((y + 64)·16 + lz)·16 + lx`, and its surface biomes. */
interface Column { readonly state: Uint16Array; readonly fluid: Uint8Array; readonly cave: Uint8Array; readonly biomes: Uint8Array }
const newColumn = (): Column =>
  ({ state: new Uint16Array(VOXELS), fluid: new Uint8Array(VOXELS), cave: new Uint8Array(VOXELS), biomes: new Uint8Array(256) });

/** Runs T on (cx, cz) and copies its result into `out`; the store keeps nothing. */
function terrain(store: VoxelStore, ctx: GenContext, cx: number, cz: number, out: Column): Column {
  fillColumnT(store, ctx, cx, cz, never);
  const v = store.proto(cx, cz)!;
  const put = (to: Uint16Array | Uint8Array, sy: number, s: Uint16Array | Uint8Array | number): void => {
    if (typeof s === 'number') to.fill(s, 4096 * sy, 4096 * (sy + 1));
    else to.set(s, 4096 * sy);
  };
  for (let sy = 0; sy < 24; sy++) {
    put(out.state, sy, v.sectionBlocks(sy));
    put(out.fluid, sy, v.sectionFluid(sy));
    put(out.cave, sy, v.sectionCave(sy));
  }
  out.biomes.set(v.aux()!.surfaceBiome.subarray(0, 256));
  store.freeColumn(cx, cz);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------- O1

const O1_SEEDS = ['42', '1', '7', '3', '11', '19'] as const;
const WINDOWS = 7;
const SIDE = 8;
/** Rock voxels a column that an ore's bands must hold for a block to count in `present`. */
const ROCK_MIN = 500;
/** A vein's voxels reach this far out of its row's band at most. */
const BAND_MARGIN = 6;
const LAND_Y = 63;
const PATTERN_SEEDS = ['42', '1', '7'] as const;
const PATTERN_SIDE = 200;
const INV_U32 = 1 / 4294967296;

const ORES = ORE_NAMES.length;
/** What `O1` tells apart: dry air, rock that ores replace, anything else, and `ORE + k` for ore k. */
const DRY = 0, ROCK = 1, OTHER = 2, ORE = 3;
const ORE_OF = new Map([STONE_ORES, DEEPSLATE_ORES].flatMap((ids) => ids.map((id, k) => [id, k] as const)));

function classesOf(c: Column): Uint8Array {
  const out = new Uint8Array(VOXELS);
  for (let j = 0; j < VOXELS; j++) {
    const s = c.state[j]!;
    if (s === AIR) out[j] = c.fluid[j] === 0 ? DRY : OTHER;
    else if (s === STONE || s === DEEPSLATE) out[j] = ROCK;
    else {
      const k = ORE_OF.get(s);
      out[j] = k === undefined ? OTHER : ORE + k;
    }
  }
  return out;
}

/** The highest block's y (−65 when there is none). */
function topOf(c: Column): number {
  let j = VOXELS - 1;
  while (j >= 0 && c.state[j] === AIR) j--;
  return j < 0 ? -65 : (j >> 8) - 64;
}

/** The corners of a seed's windows: the first round the spawn, the others spread over 900 × 900 columns. */
function windowsOf(ctx: GenContext): Array<readonly [cx: number, cz: number]> {
  const spawn = findSpawn(ctx);
  const out: Array<readonly [number, number]> = [[(spawn.x >> 4) - 4, (spawn.z >> 4) - 4]];
  for (let k = 1; k < WINDOWS; k++) out.push([((k * 7919 + 131) % 900) - 450, ((k * 104729 + 57) % 900) - 450]);
  return out;
}

const bandsOf = (ore: number) => ORE_ROWS.filter((r) => r.ore === ORE_NAMES[ore]);
/** By ore and y index: whether y lies in a band of the ore; whether it lies within `BAND_MARGIN` blocks of one. */
const IN_BAND = ORE_NAMES.map((_, k) => Uint8Array.from({ length: 384 }, (_v, i) => (bandsOf(k).some((r) => i - 64 >= r.lo && i - 64 < r.hi) ? 1 : 0)));
const NEAR_BAND = ORE_NAMES.map((_, k) =>
  Uint8Array.from({ length: 384 }, (_v, i) => (bandsOf(k).some((r) => i - 64 >= r.lo - BAND_MARGIN && i - 64 <= r.hi + BAND_MARGIN) ? 1 : 0)));

interface OreCounts {
  /** By ore: the blocks with enough rock, those of them with the ore, and its voxels. */
  readonly blocks: Float64Array;
  readonly having: Float64Array;
  readonly voxels: Float64Array;
  diamondLow: number;
  outOfBand: number;
  land: number;
  visible: number;
}

/** Counts one window: `cells[z·SIDE + x]` its columns' classes, `tops` their highest blocks. */
function countWindow(cells: readonly Uint8Array[], tops: readonly number[], n: OreCounts): void {
  const DIAMOND = ORE_NAMES.indexOf('diamond');
  for (let b = 0; b < 4; b++) {
    const rock = new Float64Array(ORES), have = new Float64Array(ORES);
    for (let i = 0; i < 16; i++) {
      const c = cells[(4 * (b >> 1) + (i >> 2)) * SIDE + 4 * (b & 1) + (i & 3)]!;
      for (let yi = 0; yi < 384; yi++) {
        let host = 0;
        for (let j = 256 * yi; j < 256 * (yi + 1); j++) {
          const v = c[j]!;
          if (v === ROCK || v >= ORE) host++;
          if (v < ORE) continue;
          have[v - ORE]!++;
          if (NEAR_BAND[v - ORE]![yi] === 0) n.outOfBand++;
          if (v - ORE === DIAMOND && yi - 64 < 16) n.diamondLow++;
        }
        for (let k = 0; k < ORES; k++) if (IN_BAND[k]![yi] === 1) rock[k]! += host;
      }
    }
    for (let k = 0; k < ORES; k++) {
      n.voxels[k]! += have[k]!;
      if (rock[k]! / 16 < ROCK_MIN) continue;
      n.blocks[k]!++;
      if (have[k]! > 0) n.having[k]!++;
    }
  }
  for (let z = 1; z < SIDE - 1; z++) {
    for (let x = 1; x < SIDE - 1; x++) {
      const at = z * SIDE + x;
      if (tops[at]! < LAND_Y) continue;
      n.land++;
      const c = cells[at]!, west = cells[at - 1]!, east = cells[at + 1]!, north = cells[at - SIDE]!, south = cells[at + SIDE]!;
      for (let j = 0; j < VOXELS; j++) {
        if (c[j]! < ORE) continue;
        const lx = j & 15, lz = (j >> 4) & 15;
        if ((lx > 0 ? c[j - 1] : west[j + 15]) === DRY || (lx < 15 ? c[j + 1] : east[j - 15]) === DRY
          || (lz > 0 ? c[j - 16] : north[j + 240]) === DRY || (lz < 15 ? c[j + 16] : south[j - 240]) === DRY
          // Out of the world: nothing below the floor, dry air over the top.
          || (j >= 256 && c[j - 256] === DRY) || j + 256 >= VOXELS || c[j + 256] === DRY) n.visible++;
      }
    }
  }
}

/** χ² of 16 counts against `shares`, which add up to 1. */
function chi2Of(counts: Float64Array, shares: ArrayLike<number>): number {
  const total = counts.reduce((a, v) => a + v, 0);
  return counts.reduce((a, v, i) => a + (v - total * shares[i]!) ** 2 / (total * shares[i]!), 0);
}

const EVEN = new Float64Array(16).fill(1 / 16);

/** The shares of y mod 16 under the triangle over [lo, hi), cut at y −63. */
function yShares(lo: number, hi: number): Float64Array {
  const below = (y: number): number => {
    const u = (y - lo) / (hi - lo);
    return u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
  };
  const out = new Float64Array(16);
  for (let y = Math.max(lo, -63); y < hi; y++) out[y & 15]! += below(y + 1) - below(y);
  const total = out.reduce((a, v) => a + v, 0);
  return out.map((v) => v / total);
}

/** Per row of `ORE_ROWS`, the lowest p of its centres' x, z and y mod 16 over the three seeds. */
function centrePattern(): number[] {
  const low = ORE_ROWS.map(() => 1);
  for (const text of PATTERN_SEEDS) {
    const plan = orePlan(seedFromInput(text), ORE_AMOUNTS);
    plan.rows.forEach((row, k) => {
      const xs = new Float64Array(16), ys = new Float64Array(16), zs = new Float64Array(16);
      for (let cz = -PATTERN_SIDE / 2; cz < PATTERN_SIDE / 2; cz++) {
        for (let cx = -PATTERN_SIDE / 2; cx < PATTERN_SIDE / 2; cx++) {
          // The tries and the nine draws of `oresColumn`.
          const base = Math.floor(row.tries + hash3(plan.shareSeed, k, cx, cz) * INV_U32);
          const further = row.hot === 0 ? 0 : Math.floor(row.hot + hash3(plan.shareSeed, plan.rows.length, cx, cz) * INV_U32);
          const rng = new Xoshiro128(hash2(row.seed, cx, cz));
          for (let t = 0; t < base + further; t++) {
            const x = 16 * rng.nextFloat(), z = 16 * rng.nextFloat();
            const h1 = rng.nextFloat(), h2 = rng.nextFloat();
            for (let i = 0; i < 5; i++) rng.nextFloat();
            const y = row.lo + row.span * (0.5 * (h1 + h2));
            if (y < -63) continue;
            xs[Math.floor(x)]!++;
            zs[Math.floor(z)]!++;
            ys[Math.floor(y) & 15]!++;
          }
        }
      }
      const chi2s = [chi2Of(xs, EVEN), chi2Of(zs, EVEN), chi2Of(ys, yShares(row.lo, row.lo + row.span))];
      low[k] = Math.min(low[k]!, ...chi2s.map((c) => chiSquareP(c, 15)));
    });
  }
  return low;
}

function o1(): Record<string, number> {
  const t0 = performance.now();
  const store = newStore(), column = newColumn();
  const n: OreCounts = {
    blocks: new Float64Array(ORES), having: new Float64Array(ORES), voxels: new Float64Array(ORES),
    diamondLow: 0, outOfBand: 0, land: 0, visible: 0,
  };
  const IRON = ORE_NAMES.indexOf('iron');
  const iron: number[] = [];
  for (const seed of O1_SEEDS) {
    const ctx = ctxFor(seed, {}, { ores: true, lavaLakes: true });
    const before = n.voxels[IRON]!;
    for (const [cx0, cz0] of windowsOf(ctx)) {
      const cells: Uint8Array[] = [], tops: number[] = [];
      for (let k = 0; k < SIDE * SIDE; k++) {
        terrain(store, ctx, cx0 + (k % SIDE), cz0 + Math.floor(k / SIDE), column);
        cells.push(classesOf(column));
        tops.push(topOf(column));
      }
      countWindow(cells, tops, n);
    }
    iron.push((n.voxels[IRON]! - before) / (WINDOWS * SIDE * SIDE));
  }
  const present = ORE_NAMES.map((_, k) => n.having[k]! / n.blocks[k]!);
  const pattern = centrePattern();
  const columns = O1_SEEDS.length * WINDOWS * SIDE * SIDE;
  return {
    present: Math.min(...present), iron: Math.min(...iron), outOfBand: n.outOfBand,
    diamondBelow16: n.diamondLow / n.voxels[ORE_NAMES.indexOf('diamond')]!, pattern: Math.min(...pattern), visible: n.visible / n.land,
    ...Object.fromEntries(ORE_NAMES.flatMap((name, k) => [
      [`present.${name}`, present[k]!], [`blocks.${name}`, n.blocks[k]!], [`perColumn.${name}`, n.voxels[k]! / columns],
    ])),
    ...Object.fromEntries(O1_SEEDS.map((seed, i) => [`iron.${seed}`, iron[i]!])),
    ...Object.fromEntries(ORE_ROWS.map((row, k) => [`pattern.${row.name}`, pattern[k]!])),
    landColumns: n.land, columns, seconds: Math.round(performance.now() - t0) / 1000,
  };
}

// ---------------------------------------------------------------------------------------------------------------- A6

const A6_SEEDS = ['42', '1', '7'] as const;
const LAKES_PER_KM2 = 19.8;
const EXPECTED_MIN = 100;
const KM2_PER_CHUNK = 256 / 1e6;
/** By surface biome id: the chance of a lake, 0 where there is none. */
const CHANCE = new Float64Array(256);
for (const [name, chance] of Object.entries(LAVA_LAKE_CHANCE)) CHANCE[biomeId(name as SurfaceBiome)] = chance;
const GREATEST = Math.max(...CHANCE);

const POINT = newPointRecord();
const QUART: [number, number] = [0, 0];

/** The surface biome at a world position, as `readBiome` has it, from its one lattice point. */
function biomeAt(ctx: GenContext, x: number, z: number): number {
  zoomQuart(ctx, x, z, QUART);
  return samplePoint(ctx, 4 * QUART[0], 4 * QUART[1], false, POINT).biome;
}

/** The chunks at Chebyshev distance r from (0, 0). */
function ring(r: number): Array<readonly [cx: number, cz: number]> {
  if (r === 0) return [[0, 0]];
  const out: Array<readonly [number, number]> = [];
  for (let k = -r; k < r; k++) out.push([k, -r], [r, k], [-k, r], [-r, -k]);
  return out;
}

const CENTRES = new Float64Array(16);

/** Whether the chunk's draw is under the chance of the biome at one of its lake's centres. */
function isCandidate(ctx: GenContext, cx: number, cz: number): boolean {
  const draw = lavaLakeDraw(ctx.seed, cx, cz);
  if (draw >= GREATEST) return false;
  lavaLakeCentres(ctx.seed, cx, cz, CENTRES);
  for (let k = 0; k < 16; k += 2) {
    if (draw < CHANCE[biomeAt(ctx, 16 * cx + Math.floor(CENTRES[k]!), 16 * cz + Math.floor(CENTRES[k + 1]!))]!) return true;
  }
  return false;
}

interface LakeFaults { lava: number; misplaced: number; unsealed: number; covered: number; wet: number; offBiome: number }

/** Adds the lake's lava voxels and their faults to `n`: `on` the column with its lake, `off` without. True if they differ. */
function readLake(on: Column, off: Column, n: LakeFaults): boolean {
  const isLava = (j: number): boolean => fluidType(on.fluid[j]!) === FLUID_LAVA;
  /** Neither lava nor an opaque full block; a voxel outside the column or the world seals nothing. */
  const opens = (inside: boolean, j: number): boolean =>
    !inside || !(isLava(j) || (on.fluid[j] === 0 && PASS[on.state[j]!] === PASS_OPAQUE && FULL_FACES[on.state[j]!] === 63));
  const isWater = (inside: boolean, j: number): boolean => inside && fluidType(on.fluid[j]!) === FLUID_WATER;
  let differ = false;
  for (let j = 0; j < VOXELS; j++) {
    if (on.state[j] === off.state[j] && on.fluid[j] === off.fluid[j] && on.cave[j] === off.cave[j]) continue;
    differ = true;
    if (!isLava(j)) continue;
    const lx = j & 15, lz = (j >> 4) & 15;
    const beside = [[lx > 0, j - 1], [lx < 15, j + 1], [lz > 0, j - 16], [lz < 15, j + 16], [j >= 256, j - 256]] as const;
    const up = j + 256, hasUp = up < VOXELS;
    const unsealed = beside.some(([inside, i]) => opens(inside, i));
    const covered = hasUp && !isLava(up) && !(on.state[up] === AIR && on.fluid[up] === 0);
    const wet = isWater(hasUp, up) || beside.some(([inside, i]) => isWater(inside, i));
    const offBiome = CHANCE[on.biomes[j & 255]!] === 0;
    n.lava++;
    if (unsealed) n.unsealed++;
    if (covered) n.covered++;
    if (wet) n.wet++;
    if (offBiome) n.offBiome++;
    if (unsealed || covered || wet || offBiome) n.misplaced++;
  }
  return differ;
}

function a6(): Record<string, number> {
  const t0 = performance.now();
  const store = newStore(), on = newColumn(), off = newColumn();
  const worlds = A6_SEEDS.map((seed) => ({ laked: ctxFor(seed, {}, { lavaLakes: true }), bare: ctxFor(seed, {}, {}) }));
  const n: LakeFaults = { lava: 0, misplaced: 0, unsealed: 0, covered: 0, wet: 0, offBiome: 0 };
  let chunks = 0, listed = 0, candidates = 0, lakes = 0, rings = 0;
  const expected = (): number => listed * KM2_PER_CHUNK * LAKES_PER_KM2;
  for (let r = 0; expected() < EXPECTED_MIN; r++, rings++) {
    for (const { laked, bare } of worlds) {
      if (expected() >= EXPECTED_MIN) break;
      for (const [cx, cz] of ring(r)) {
        chunks++;
        if (CHANCE[biomeAt(laked, 16 * cx + 8, 16 * cz + 8)]! > 0) listed++;
        if (!isCandidate(laked, cx, cz)) continue;
        candidates++;
        if (readLake(terrain(store, laked, cx, cz, on), terrain(store, bare, cx, cz, off), n)) lakes++;
      }
    }
  }
  return {
    misplaced: n.misplaced, perKm2: lakes / (listed * KM2_PER_CHUNK),
    unsealed: n.unsealed, covered: n.covered, wet: n.wet, offBiome: n.offBiome, lavaVoxels: n.lava,
    lakes, candidates, chunks, listedChunks: listed, expectedLakes: expected(), rings,
    seconds: Math.round(performance.now() - t0) / 1000,
  };
}

const TIER = currentTier();
if (TIER === 'fast') {
  test.skip('O1 and A6: read on quick and full only (SP8b1 spec §6)', () => {});
} else {
  metricTest('O1', ['present', 'iron', 'outOfBand', 'diamondBelow16', 'pattern', 'visible'], () => {
    const values = o1();
    expect.soft(values.landColumns, 'land columns read for O1.visible').toBeGreaterThan(0);
    return values;
  });

  metricTest('A6', ['misplaced', 'perKm2'], () => {
    const values = a6();
    expect.soft(values.lavaVoxels, 'lake lava read for A6.misplaced').toBeGreaterThan(0);
    return values;
  });
}
