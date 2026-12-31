/**
 * Springs (SP7a spec §3, D1-D4, D21): a source voxel T places in a solid voxel of its proto, after the surface pass and
 * before the seed sections (D17), so springs reach D's settle as proto sources (master :921).
 * - The tries (§3.1): per chunk (cx, cz) and kind k, `Xoshiro128(hash2(deriveSeed(seed, 'springs.' + k), cx, cz))`
 *   draws `springs.k.tries` tries in a fixed order, five values each (`springTries`): x, z (0 … 15 in the chunk), the
 *   direction (N, E, S, W in face order: −z, +x, +z, −x), u and u2 (u2 read by the island kind only), so a rejection
 *   never shifts a later try.
 * - The common rule (§3.1): a try is accepted when its spring voxel is solid, its state in the kind's valid set, not
 *   tagged and not a spring already; the voxels above and below it and its two lateral and its back neighbours are
 *   solid; the outlet (the neighbour in its direction) and the `minFall` voxels below the outlet are non-solid with no
 *   fluid. Every read inside the column is from T's arrays as they stand before any spring is written; every read
 *   outside it from the point probes (`SpringProbes`: `terrainSolidAt`, `fluidAt`, `caveTagAt`, `caveBiomeAt` on a
 *   DensityContext of this module's own, never T's), equal to bulk (DT2) and blind to springs too, so a try is decided
 *   the same whichever column reads it and no border ring is excluded (D21). A voxel outside the world window (at its
 *   last column's edge) is neither solid nor open, so a try that reads one is rejected and never probes there.
 * - Water (§3.2, D1): yLo = ⌈`offset` at the outlet⌉ + `minFall` (`readFieldHalo`), yHi = `top` − 2 (with
 *   `islands.enabled`, `groundTop` − 2: the top of the highest solid run whose bottom lies below 181, SP3e's rule, so
 *   island faces are left to their own kind); y = yLo + ⌊u·(yHi − yLo + 1)⌋, rejected when yHi < yLo (no
 *   y floor: Task 19's Spec correction, ruling R17); the valid set every `CARVABLE` terrain state but sand, red_sand
 *   and gravel. A try the common rule accepts is still rejected when its fall is predicted to end truncated (Task 28d,
 *   §11's last lever, taken by Task 31r with `springs.water.tries` 18, rulings R25: `predictTruncated`, the lone run of
 *   the would-be source over the point probes, cut at 12 blocks). Generated water has no such cut since SP7f; the
 *   prediction stays as it was, as the rule that keeps the waterfalls as frequent (SP7f spec §6.4).
 * - Island edges (§3.3, D3), only with `islands.enabled`: the island runs of the try's position (its solid runs whose
 *   bottom ≥ `ISLAND_RUN_MIN_BOTTOM`, 181, SP3e's runs, bottom to top, from T's arrays); the run k = ⌊u·runs⌋ and
 *   y = bottom + 1 + ⌊u2·(top − bottom − 1)⌋ in it, rejected when the position holds no island run or the run is under
 *   3 high; outlet and fall as the common rule with `ISLAND_SPRING_MIN_FALL` (8, a constant: Task 20's Spec correction,
 *   ruling R18); the valid set water's.
 * - Lava in the abyss (§3.4, D4): yLo = −55 + `minFall` (the floor's gullies, SP6b), yHi = min(`top` − 2,
 *   ⌊Y0(x, z) − `caves.biomes.depthScale`·`caves.biomes.abyss.depthMin`⌋), the abyss's top at the try's position from
 *   the column's cave-biome pass (its Y0, the picker's own input); y = yLo + ⌊u·(yHi − yLo + 1)⌋, rejected when
 *   yHi < yLo; the outlet must also be tagged cave air whose nibble is the abyss (3); the valid set deepslate and the
 *   five abyss rocks (abyss_stone, abyss_shale, cracked_abyss_stone, abyss_stone_veined, abyss_ash).
 * The kinds run in a fixed order (water, island, lava; the list's kind byte 0, 1, 2); a voxel already accepted is not
 * accepted twice.
 * - The run (SP7f spec §6.4), the last test of a try of every kind: its lone run (`springRun`, the settle over the point
 *   probes with nothing else as seed) stays inside the column's 3 × 3 less one block, so the reveal's offsets and the
 *   mesher's 3 × 3 hold every voxel of it, and with the runs of the column's springs accepted so far, whatever their
 *   kind, gives no column of the 3 × 3 more than `SPRING_COLUMN_VOXELS` voxels; a refused try leaves the next ones as they
 *   were.
 * Follows the gen determinism rules.
 */
import { CAVE_BIOME, ISLAND_RUN_MIN_BOTTOM, ISLAND_SPRING_MIN_FALL, MIN_Y, SPRING_COLUMN_VOXELS } from '../../core/constants';
import { inWindow } from '../../core/coords';
import { deriveSeed, hash2, type Seed64 } from '../../core/hash';
import { Xoshiro128 } from '../../core/rng';
import { cappedWaterOffers, WATER_DENSITY_DIST } from '../../world/blocks/cappedOffers';
import { FLUID_WATER, fluidType, LAVA_SOURCE, NO_FLUID, WATER_SOURCE } from '../../world/blocks/fluid';
import { FLUID_VALUE_DRY, FLUID_VALUE_SOURCE } from '../../world/blocks/fluidRules';
import { AIR, CARVABLE, DEEPSLATE, FLUID_MODE, GRAVEL, RED_SAND, REGISTRY, SAND, STONE } from '../../world/blocks/index';
import { caveBiomeAt, type CaveColumnPass } from '../biomes/cavePicker';
import { caveTagAt } from '../caves/tags';
import { readFieldHalo, type ColumnSample } from '../column/columnStage';
import type { GenContext } from '../context';
import { createDensityContext } from '../density/context';
import { aquiferOf, barrierAt, fluidAt } from './aquifer';
import { createSettleScratch, createSettleWindowReader, settleWindow, type SettleFar, type SettleSink, type SettleSource } from './settle';
import { terrainSolidAt } from './solidAt';

const Y0 = MIN_Y;
const ISLAND_BOTTOM = ISLAND_RUN_MIN_BOTTOM;
const ISLAND_MIN_FALL = ISLAND_SPRING_MIN_FALL;
const CARVE_OK = CARVABLE;
const SAND_ = SAND;
const RED_SAND_ = RED_SAND;
const GRAVEL_ = GRAVEL;
const DEEPSLATE_ = DEEPSLATE;
const REG = REGISTRY;
const CB = CAVE_BIOME;
const ABYSS = CB.abyss;
/** The lava springs' valid set (§3.4): deepslate and the five abyss rocks, by state id. */
const LAVA_ROCK = new Uint8Array(REG.STATE_TYPE.length);
for (const s of [DEEPSLATE_, ...['abyss_stone', 'abyss_shale', 'cracked_abyss_stone', 'abyss_stone_veined', 'abyss_ash'].map((k) => REG.parseStateKey(k))]) LAVA_ROCK[s] = 1;
/** The lava range's floor before `minFall` (§3.4): y −55, the lowest voxel of the rock floor's gullies (SP6b). */
const LAVA_FLOOR = -55;
const IN_WINDOW = inWindow;
const DERIVE = deriveSeed;
const HASH2 = hash2;
const Rng = Xoshiro128;
const HALO = readFieldHalo;
const TAG_AT = caveTagAt;
const BIOME_AT = caveBiomeAt;
const SOLID_AT = terrainSolidAt;
const FLUID_AT = fluidAt;
const BARRIER_AT = barrierAt;
const AQUIFER_OF = aquiferOf;
const CREATE_DC = createDensityContext;
const NEW_READER = createSettleWindowReader;
const DENSITY_OFFERS = cappedWaterOffers;
const DENSITY_DIST = WATER_DENSITY_DIST;
const VALUE_DRY = FLUID_VALUE_DRY;
const VALUE_SOURCE = FLUID_VALUE_SOURCE;
const WATER = FLUID_WATER;
const typeOf = fluidType;
const DRY = NO_FLUID;
const MODES = FLUID_MODE;
const AIR_ = AIR;
const STONE_ = STONE;
const SOURCE = WATER_SOURCE;
const LAVA_SOURCE_ = LAVA_SOURCE;
const COLUMN_VOXELS = SPRING_COLUMN_VOXELS;
const CREATE_SCRATCH = createSettleScratch;
const SETTLE = settleWindow;

/** A spring kind; its byte in a `SpringList` is its index in the fixed order water, island, lava. */
export type SpringKind = 'water' | 'island' | 'lava';

/** The values `springTries` draws per try: x, z, the direction, u, u2. */
const PER_TRY = 5;
/** The directions in face order (N −z, E +x, S +z, W −x): x and z steps. */
const DX = new Int8Array([0, 1, 0, -1]);
const DZ = new Int8Array([-1, 0, 1, 0]);
/** The most tries a column takes over every kind (the leaves' maxima: water 32, island 32, lava 64). */
const MAX_TRIES = 128;

/**
 * The tries of chunk (cx, cz) for kind `kind` (§3.1): `Xoshiro128(hash2(deriveSeed(seed, 'springs.' + kind), cx, cz))`,
 * then per try exactly five draws in this order into `out[5t …]`: x = `nextInt(16)`, z = `nextInt(16)`, the direction
 * `nextInt(4)` (N, E, S, W in face order), u = `nextFloat()`, u2 = `nextFloat()`. Throws a RangeError when `out` holds
 * fewer than 5·`tries` values or `tries` is not an integer ≥ 0.
 */
export function springTries(seed: Seed64, kind: SpringKind, cx: number, cz: number, tries: number, out: Float64Array): void {
  if (!Number.isInteger(tries) || tries < 0 || out.length < PER_TRY * tries) {
    throw new RangeError(`springTries: ${tries} tries need ${PER_TRY * tries} values, out holds ${out.length}`);
  }
  const r = new Rng(HASH2(DERIVE(seed, `springs.${kind}`), cx, cz));
  for (let t = 0; t < tries; t++) {
    const o = PER_TRY * t;
    out[o] = r.nextInt(16);
    out[o + 1] = r.nextInt(16);
    out[o + 2] = r.nextInt(4);
    out[o + 3] = r.nextFloat();
    out[o + 4] = r.nextFloat();
  }
}

/**
 * The point functions a try reads outside its column (D21), at world voxels: T's solidity (`terrainSolidAt`), the proto
 * fluid byte T writes where no spring is (`fluidAt`), the stored cave tag's kind (`caveTagAt`, 0 where `barrierAt`
 * makes the voxel rock) and the stored cave-biome nibble (`caveBiomeAt` at a tagged voxel, 0 elsewhere).
 */
export interface SpringProbes {
  solid(x: number, y: number, z: number): boolean;
  fluid(x: number, y: number, z: number): number;
  tag(x: number, y: number, z: number): number;
  nibble(x: number, y: number, z: number): number;
}

const PROBES = new WeakMap<GenContext, SpringProbes>();

/**
 * The spring probes of a GenContext, memoised per context: the point functions bound to a DensityContext of this
 * module's own (`createDensityContext(ctx)`), so T's own context is never switched to a neighbour column mid-job, and
 * to `aquiferOf(ctx)`.
 */
export function springProbesOf(ctx: GenContext): SpringProbes {
  let p = PROBES.get(ctx);
  if (p === undefined) {
    const dc = CREATE_DC(ctx);
    const aq = AQUIFER_OF(ctx);
    const tag = (x: number, y: number, z: number): number => {
      const t = TAG_AT(dc, x, y, z);
      return t !== 0 && BARRIER_AT(aq, dc, x, y, z) ? 0 : t;
    };
    p = {
      solid: (x, y, z) => SOLID_AT(aq, dc, x, y, z),
      fluid: (x, y, z) => FLUID_AT(aq, dc, x, y, z),
      tag,
      nibble: (x, y, z) => (tag(x, y, z) !== 0 ? BIOME_AT(dc, x, y, z) : 0),
    };
    PROBES.set(ctx, p);
  }
  return p;
}

/**
 * What lies outside a settle window of `ctx`'s world (SP7f spec §6.3): T's solidity and proto fluid from `springProbesOf`,
 * so blind to springs and to lava lakes. A spring always has rock above it, so it is never the drop under a searched voxel;
 * it could be the second source that makes a new one, and then the settle misses water, never adds any. A lake's lava reads
 * as the rock it replaced, which is what water reads in lava anyway; lava is passable to lava, so only surface lava at the
 * window's edge could run another way beside a lake, and none has been found (SP8b1 spec §4.7). Closed, never probed, at
 * y ≤ −64 and outside the world window.
 */
export function settleFarOf(ctx: GenContext): SettleFar {
  const p = springProbesOf(ctx);
  return {
    solid: (x, y, z) => y <= Y0 || !IN_WINDOW(x, z) || p.solid(x, y, z),
    fluid: (x, y, z) => (y <= Y0 || !IN_WINDOW(x, z) ? DRY : p.fluid(x, y, z)),
  };
}

/**
 * A column's accepted springs, in decision order: `pos[i]` the voxel's column index `((y + 64)·16 + lz)·16 + lx` (T's
 * array index), `kind[i]` its kind byte (0 water, 1 island, 2 lava), `dir[i]` its outlet's direction (0 … 3, N, E, S, W).
 */
export interface SpringList { n: number; readonly pos: Int32Array; readonly kind: Uint8Array; readonly dir: Uint8Array }

/** An empty spring list with room for every try of a column (128: the leaves' maxima). */
export function newSpringList(): SpringList {
  return { n: 0, pos: new Int32Array(MAX_TRIES), kind: new Uint8Array(MAX_TRIES), dir: new Uint8Array(MAX_TRIES) };
}

const TRIES = new Float64Array(PER_TRY * MAX_TRIES);
/** The voxels the column's accepted springs give each column of its 3 × 3 (`springRun`'s counts). */
const PER_COLUMN = new Int32Array(9);

/** Whether `state` lies in the water springs' valid set (§3.2): `CARVABLE`, but not sand, red_sand or gravel. */
const waterRock = (state: number): boolean => CARVE_OK[state] !== 0 && state !== SAND_ && state !== RED_SAND_ && state !== GRAVEL_;
/** Whether `state` lies in the lava springs' valid set (§3.4): deepslate and the five abyss rocks. */
const lavaRock = (state: number): boolean => LAVA_ROCK[state] === 1;

/**
 * The top of position p's highest solid run whose bottom lies below `ISLAND_RUN_MIN_BOTTOM` (Y0 when none; SP3e's
 * rule, SP7a §1.7's `groundTop`): the highest solid voxel at y ≤ 180, followed upward through its run.
 */
function groundTop(solid: Uint8Array, p: number): number {
  let i = 256 * (ISLAND_BOTTOM - 1 - Y0) + p;
  while (i >= 256 && solid[i] === 0) i -= 256;
  if (i < 256) return Y0;
  while (i + 256 < 98304 && solid[i + 256] !== 0) i += 256;
  return (i >> 8) + Y0;
}

/** The most island runs a position holds: one per two voxels of y 181 … 319. */
const MAX_RUNS = 70;
/** `islandRuns`' output: the runs' bottom and top y, bottom to top. */
const RUN_BOTTOM = new Int16Array(MAX_RUNS);
const RUN_TOP = new Int16Array(MAX_RUNS);

/**
 * The island runs of position p (SP3e's runs: maximal solid runs whose bottom voxel is at y ≥ `ISLAND_RUN_MIN_BOTTOM`)
 * into `RUN_BOTTOM` and `RUN_TOP`, bottom to top; returns their number. A run through y 180 is not one.
 */
function islandRuns(solid: Uint8Array, p: number): number {
  let i = 256 * (ISLAND_BOTTOM - 1 - Y0) + p;
  let inRun = solid[i] !== 0;
  let bottom = inRun ? Y0 : 0;
  let n = 0;
  for (let y = ISLAND_BOTTOM; y <= 319; y++) {
    i += 256;
    const s = solid[i] !== 0;
    if (s && !inRun) { inRun = true; bottom = y; }
    else if (!s && inRun) {
      inRun = false;
      if (bottom >= ISLAND_BOTTOM) { RUN_BOTTOM[n] = bottom; RUN_TOP[n++] = y - 1; }
    }
  }
  if (inRun && bottom >= ISLAND_BOTTOM) { RUN_BOTTOM[n] = bottom; RUN_TOP[n++] = 319; }
  return n;
}

/** The column `springsColumn` decides (its arrays, origin and probes), read by the helpers below; cleared after. */
const COL = {
  solid: null as Uint8Array | null,
  state: null as Uint16Array | null,
  tags: null as Uint8Array | null,
  fluid: null as Uint8Array | null,
  probes: null as SpringProbes | null,
  out: null as SpringList | null,
  x0: 0,
  z0: 0,
};

/**
 * Whether column-relative voxel (lx, y, lz) is solid: T's arrays inside the column (y −64 is bedrock), the probe outside;
 * false outside the world window (no voxel there, so a try reading one is rejected; Task 21).
 */
function solidAt(lx: number, y: number, lz: number): boolean {
  if (lx >= 0 && lx < 16 && lz >= 0 && lz < 16) return y === Y0 || COL.solid![(((y - Y0) << 4) | lz) << 4 | lx] !== 0;
  const x = COL.x0 + lx, z = COL.z0 + lz;
  return IN_WINDOW(x, z) && COL.probes!.solid(x, y, z);
}

/**
 * Whether column-relative voxel (lx, y, lz) is non-solid with no fluid: T's arrays inside the column, the probes outside;
 * false outside the world window.
 */
function openAt(lx: number, y: number, lz: number): boolean {
  if (y <= Y0) return false;
  if (lx >= 0 && lx < 16 && lz >= 0 && lz < 16) {
    const j = (((y - Y0) << 4) | lz) << 4 | lx;
    return COL.solid![j] === 0 && COL.fluid![j] === 0;
  }
  const x = COL.x0 + lx, z = COL.z0 + lz;
  return IN_WINDOW(x, z) && !COL.probes!.solid(x, y, z) && COL.probes!.fluid(x, y, z) === 0;
}

/**
 * Task 28d's prediction window: the voxels within this many blocks (horizontally) of the would-be source, its 12 blocks
 * (`WATER_DENSITY_DIST`) plus the search's 4 plus one, so every voxel within 16 of the outlet.
 */
const PREDICT_R = 17;
const PREDICT_W = 2 * PREDICT_R + 1;
/**
 * The state of a read of a would-be source's lone run (`predictTruncated`, `springRun`): the probes, the source and its
 * byte, the window's width and its reads (memoised per call).
 */
const PRED = { probes: null as SpringProbes | null, sx: 0, sy: 0, sz: 0, source: SOURCE as number, width: PREDICT_W, reads: new Map<number, number>() };

/** That window (its bounds set per call) over `predictRead`, read through the settle's window reader. */
const PRED_SRC: { x0: number; z0: number; x1: number; z1: number } & Omit<SettleSource, 'x0' | 'z0' | 'x1' | 'z1'> = {
  x0: 0, z0: 0, x1: 0, z1: 0,
  block: (x, y, z) => ((predictRead(x, y, z) & 1) !== 0 ? STONE_ : AIR_),
  fluid: (x, y, z) => (predictRead(x, y, z) >> 1) & 255,
  cave: (x, y, z) => predictRead(x, y, z) >> 9,
};

/**
 * Window voxel (x, y, z) as a lone run reads it, packed: bit 0 solid, bits 1-8 the proto fluid byte, bits 9-16 the
 * cave byte (kind | nibble << 4); the would-be source air holding its source byte, a voxel outside the world window (or
 * the bedrock row) solid, every other voxel from the point probes (blind to springs, so the decision is the same from
 * any column, D21).
 */
function predictRead(x: number, y: number, z: number): number {
  const k = ((y - Y0) * PRED.width + (z - PRED_SRC.z0)) * PRED.width + (x - PRED_SRC.x0);
  let v = PRED.reads.get(k);
  if (v === undefined) {
    const p = PRED.probes!;
    if (x === PRED.sx && y === PRED.sy && z === PRED.sz) v = PRED.source << 1;
    else if (y <= Y0 || !IN_WINDOW(x, z) || p.solid(x, y, z)) v = 1;
    else {
      const t = p.tag(x, y, z);
      v = (p.fluid(x, y, z) << 1) | ((t !== 0 ? t | (p.nibble(x, y, z) << 4) : 0) << 9);
    }
    PRED.reads.set(k, v);
  }
  return v;
}

const PRED_READER = NEW_READER();

/** The distance of a code no derivation gave. */
const DIST_NONE = 255;
/**
 * The prediction's run: per voxel reached, by entry, its window key, one least distance per value code (entry e's at
 * e·`VALUE_DRY`) and whether it waits in `queue`; the entries by key.
 */
const RUN = {
  entries: new Map<number, number>(),
  keys: [] as number[],
  dist: [] as number[],
  queued: [] as boolean[],
  queue: [] as number[],
};
/** `cappedWaterOffers`' output: at most 9 tuples of 5 ints. */
const PRED_OFFERS = new Int32Array(45);

/** The run's entry of window key `k`, made dry when new (a source at distance 0 on proto water, which no offer beats). */
function runEntry(k: number, x: number, y: number, z: number): number {
  let e = RUN.entries.get(k);
  if (e === undefined) {
    e = RUN.keys.length;
    RUN.entries.set(k, e);
    RUN.keys.push(k);
    RUN.queued.push(false);
    for (let c = 0; c < VALUE_DRY; c++) RUN.dist.push(DIST_NONE);
    if (typeOf(PRED_READER.protoFluid(x, y, z)) === WATER) RUN.dist[e * VALUE_DRY + VALUE_SOURCE] = 0;
  }
  return e;
}

/**
 * The fixed point of `cappedWaterOffers` from the entries queued: a popped voxel offers once per code whose distance is
 * below every lower code's, and an offer is accepted when its distance is below the target's least over the codes ≤ its
 * own. True when some voxel's lowest code, at its least distance, is cut with somewhere to spread (the return's 16).
 */
function runIsCut(): boolean {
  const { keys, dist, queued, queue } = RUN;
  const out = PRED_OFFERS;
  for (let head = 0; head < queue.length; head++) {
    const e = queue[head]!;
    queued[e] = false;
    const k = keys[e]!;
    const x = PRED_SRC.x0 + (k % PREDICT_W);
    const z = PRED_SRC.z0 + (((k / PREDICT_W) | 0) % PREDICT_W);
    const y = Y0 + ((k / (PREDICT_W * PREDICT_W)) | 0);
    let best = DIST_NONE;
    for (let c = 0; c < VALUE_DRY; c++) {
      const d = dist[e * VALUE_DRY + c]!;
      if (d >= best) continue;
      best = d;
      const count = DENSITY_OFFERS(PRED_READER, x, y, z, c, d, out) & 15;
      for (let o = 0; o < count * 5; o += 5) {
        const tx = x + out[o]!, ty = y + out[o + 1]!, tz = z + out[o + 2]!;
        const t = runEntry(((ty - Y0) * PREDICT_W + (tz - PRED_SRC.z0)) * PREDICT_W + (tx - PRED_SRC.x0), tx, ty, tz);
        const v = out[o + 3]!;
        const at = t * VALUE_DRY;
        let least = DIST_NONE;
        for (let j = 0; j <= v; j++) if (dist[at + j]! < least) least = dist[at + j]!;
        if (out[o + 4]! >= least) continue;
        dist[at + v] = out[o + 4]!;
        if (queued[t]) continue;
        queued[t] = true;
        queue.push(t);
      }
    }
  }
  for (let e = 0; e < keys.length; e++) {
    let c = 0;
    while (dist[e * VALUE_DRY + c] === DIST_NONE) c++;
    const d = dist[e * VALUE_DRY + c]!;
    if (d < DENSITY_DIST) continue;
    const k = keys[e]!;
    const x = PRED_SRC.x0 + (k % PREDICT_W);
    const z = PRED_SRC.z0 + (((k / PREDICT_W) | 0) % PREDICT_W);
    if ((DENSITY_OFFERS(PRED_READER, x, Y0 + ((k / (PREDICT_W * PREDICT_W)) | 0), z, c, d, out) & 16) !== 0) return true;
  }
  return false;
}

/**
 * Whether a water spring whose outlet is world voxel (ox, oy, oz), its source one step back against direction `d`, is
 * predicted to run past 12 blocks (Task 28d, the plan's; §11's last lever): the rule with its distance limit
 * (`cappedWaterOffers`) over a window of the point probes `probes` within `PREDICT_R` of the would-be source
 * (`predictRead`), from that source alone; true when a voxel of its lone run reaches the limit with a passable target.
 * Such a run is no longer cut (SP7f spec §6.4): the verdict is a density rule, which keeps the waterfalls as frequent as
 * they were.
 */
export function predictTruncated(probes: SpringProbes, ox: number, oy: number, oz: number, d: number): boolean {
  const sx = ox - DX[d]!, sz = oz - DZ[d]!;
  PRED.probes = probes;
  PRED.sx = sx;
  PRED.sy = oy;
  PRED.sz = sz;
  PRED.source = SOURCE;
  PRED.width = PREDICT_W;
  PRED_SRC.x0 = sx - PREDICT_R;
  PRED_SRC.z0 = sz - PREDICT_R;
  PRED_SRC.x1 = sx + PREDICT_R + 1;
  PRED_SRC.z1 = sz + PREDICT_R + 1;
  PRED_READER.bind(PRED_SRC, MODES);
  try {
    const e = runEntry(((oy - Y0) * PREDICT_W + PREDICT_R) * PREDICT_W + PREDICT_R, sx, oy, sz);
    RUN.queued[e] = true;
    RUN.queue.push(e);
    return runIsCut();
  } finally {
    PRED.probes = null;
    PRED.reads.clear();
    RUN.entries.clear();
    RUN.keys.length = 0;
    RUN.dist.length = 0;
    RUN.queued.length = 0;
    RUN.queue.length = 0;
  }
}

/** `springRun`'s window past the 3 × 3 on each side: the search's 4 blocks, the step before it and one more. */
const RUN_PAD = 6;
const RUN_W = 48 + 2 * RUN_PAD;
const RUN_SEED = new Int32Array(1);
const RUN_BOX = new Int32Array(4);
const RUN_SCRATCH = CREATE_SCRATCH(1 << 12);
const NEVER = (): boolean => false;
/** The run being read: its spring's type, its voxels per column of the 3 × 3, and whether one lies outside the inner box. */
const LONE = { type: 0, perColumn: new Int32Array(9), left: false };
/** Receives the run's voxels: those of the spring's type (a contact with the other type's water or lava is not its flow). */
const LONE_SINK: SettleSink = {
  set(x, _y, z, byte) {
    if (typeOf(byte) !== LONE.type) return;
    const u = x - PRED_SRC.x0 - RUN_PAD, v = z - PRED_SRC.z0 - RUN_PAD;
    if (u < 1 || u >= 47 || v < 1 || v >= 47) LONE.left = true;
    else LONE.perColumn[(v >> 4) * 3 + (u >> 4)]++;
  },
};

/**
 * Whether a spring may stand at world voxel (sx, sy, sz), by its lone run (SP7f spec §6.4): the settle (`settleWindow`,
 * rock outside its window) of a source of byte `source` alone over the point probes `probes`, as `predictTruncated`'s
 * reads, on the 3 × 3 columns round the spring's plus `RUN_PAD` blocks. True when every voxel the run fills (the spring's
 * own is not one) lies in the 3 × 3 less one block on each side, whose border a column outside it would mesh, and no
 * column gets more than `SPRING_COLUMN_VOXELS` voxels with those `perColumn` already counts (9 counts, index
 * (dx + 1) + 3·(dz + 1) from the spring's column); the run is then added to `perColumn`, which false leaves untouched.
 */
export function springRun(probes: SpringProbes, sx: number, sy: number, sz: number, source: number, perColumn: Int32Array): boolean {
  const x0 = 16 * ((sx >> 4) - 1) - RUN_PAD, z0 = 16 * ((sz >> 4) - 1) - RUN_PAD;
  PRED.probes = probes;
  PRED.sx = sx;
  PRED.sy = sy;
  PRED.sz = sz;
  PRED.source = source;
  PRED.width = RUN_W;
  PRED_SRC.x0 = RUN_BOX[0] = x0;
  PRED_SRC.z0 = RUN_BOX[1] = z0;
  PRED_SRC.x1 = RUN_BOX[2] = x0 + RUN_W;
  PRED_SRC.z1 = RUN_BOX[3] = z0 + RUN_W;
  RUN_SEED[0] = ((sy - Y0) * RUN_W + (sz - z0)) * RUN_W + (sx - x0);
  LONE.type = typeOf(source);
  LONE.perColumn.fill(0);
  LONE.left = false;
  try {
    SETTLE(PRED_SRC, RUN_SEED, 1, RUN_BOX, LONE_SINK, RUN_SCRATCH, NEVER, MODES);
  } finally {
    PRED.probes = null;
    PRED.reads.clear();
  }
  if (LONE.left) return false;
  for (let k = 0; k < 9; k++) if (perColumn[k]! + LONE.perColumn[k]! > COLUMN_VOXELS) return false;
  for (let k = 0; k < 9; k++) perColumn[k]! += LONE.perColumn[k]!;
  return true;
}

/**
 * §3.1's common rule for a spring at column voxel (lx, y, lz) (inside the column) facing `d`, with `fall` open voxels
 * below the outlet and the valid set `valid`: the in-column reads first, then the outlet, its fall and the three other
 * neighbours (the only ones that may lie outside the column).
 */
function accepts(lx: number, y: number, lz: number, d: number, fall: number, valid: (st: number) => boolean): boolean {
  if (y <= Y0 || y >= 319 || y - fall <= Y0) return false;
  const solid = COL.solid!;
  const j = (((y - Y0) << 4) | lz) << 4 | lx;
  if (solid[j] === 0 || !valid(COL.state![j]!) || (COL.tags![j]! & 15) !== 0) return false;
  const out = COL.out!;
  for (let k = 0; k < out.n; k++) if (out.pos[k] === j) return false;
  if (solid[j + 256] === 0 || !solidAt(lx, y - 1, lz)) return false;
  const ox = lx + DX[d]!, oz = lz + DZ[d]!;
  if (!openAt(ox, y, oz)) return false;
  for (let k = 1; k <= fall; k++) if (!openAt(ox, y - k, oz)) return false;
  for (let e = 1; e < 4; e++) {
    const f = (d + e) & 3;
    if (!solidAt(lx + DX[f]!, y, lz + DZ[f]!)) return false;
  }
  return true;
}

/**
 * Whether column-relative voxel (lx, y, lz) is tagged cave air whose cave-biome nibble is the abyss (§3.4's outlet):
 * T's cave bytes inside the column (a barrier holds byte 0), the probes outside.
 */
function abyssAir(lx: number, y: number, lz: number): boolean {
  if (lx >= 0 && lx < 16 && lz >= 0 && lz < 16) {
    const t = COL.tags![(((y - Y0) << 4) | lz) << 4 | lx]!;
    return (t & 15) !== 0 && t >> 4 === ABYSS;
  }
  const x = COL.x0 + lx, z = COL.z0 + lz;
  return IN_WINDOW(x, z) && COL.probes!.tag(x, y, z) !== 0 && COL.probes!.nibble(x, y, z) === ABYSS;
}

/** Appends an accepted spring to `COL.out`. */
function accept(lx: number, y: number, lz: number, kind: number, d: number): void {
  const out = COL.out!;
  const k = out.n++;
  out.pos[k] = (((y - Y0) << 4) | lz) << 4 | lx;
  out.kind[k] = kind;
  out.dir[k] = d;
}

/**
 * The springs of s's column (§3.1-§3.4) into `out` (cleared first), from T's arrays before any spring: `solid` (1
 * solid), `state` (the surface pass's states at solid voxels), `tags` (the cave bytes), `fluid` (the aquifer's fluid
 * bytes) and `top` (per position `lz·16 + lx`, the highest solid y), each indexed as T's (98,304 entries, `top` 256);
 * `pass` is the column's cave-biome pass (its Y0 bounds the lava kind's range); `probes` reads the voxels
 * outside the column (`springProbesOf(ctx)` in T; the call is not reentrant, so a probe must not run T). The kinds'
 * tries run in the fixed order (water, island, lava), each decided by the common rule, then (water) the prediction, then
 * `springRun` on the counts the column's springs share; a voxel already accepted is not accepted twice. Writes nothing
 * into the arrays: T writes the accepted springs after the call.
 */
export function springsColumn(
  ctx: GenContext, s: ColumnSample, pass: CaveColumnPass, solid: Uint8Array, state: Uint16Array, tags: Uint8Array,
  fluid: Uint8Array, top: Int32Array, probes: SpringProbes, out: SpringList,
): void {
  out.n = 0;
  PER_COLUMN.fill(0);
  const cx = s.cx, cz = s.cz;
  const x0 = 16 * cx, z0 = 16 * cz;
  COL.solid = solid;
  COL.state = state;
  COL.tags = tags;
  COL.fluid = fluid;
  COL.probes = probes;
  COL.out = out;
  COL.x0 = x0;
  COL.z0 = z0;
  try {
    const w = ctx.params.springs.water;
    const islands = ctx.params.islands.enabled;
    if (w.tries > 0) {
      springTries(ctx.seed, 'water', cx, cz, w.tries, TRIES);
      for (let t = 0; t < w.tries; t++) {
        const o = PER_TRY * t;
        const lx = TRIES[o]!, lz = TRIES[o + 1]!, d = TRIES[o + 2]!, u = TRIES[o + 3]!;
        const p = lz * 16 + lx;
        const yLo = Math.ceil(HALO(s, 'offset', x0 + lx + DX[d]!, z0 + lz + DZ[d]!)) + w.minFall;
        const yHi = (islands ? groundTop(solid, p) : top[p]!) - 2;
        if (yHi < yLo) continue;
        const y = yLo + Math.floor(u * (yHi - yLo + 1));
        if (!accepts(lx, y, lz, d, w.minFall, waterRock)) continue;
        if (predictTruncated(probes, x0 + lx + DX[d]!, y, z0 + lz + DZ[d]!, d)) continue;
        if (!springRun(probes, x0 + lx, y, z0 + lz, SOURCE, PER_COLUMN)) continue;
        accept(lx, y, lz, 0, d);
      }
    }
    const isl = ctx.params.springs.island;
    if (islands && isl.tries > 0) {
      springTries(ctx.seed, 'island', cx, cz, isl.tries, TRIES);
      for (let t = 0; t < isl.tries; t++) {
        const o = PER_TRY * t;
        const lx = TRIES[o]!, lz = TRIES[o + 1]!, d = TRIES[o + 2]!, u = TRIES[o + 3]!, u2 = TRIES[o + 4]!;
        const runs = islandRuns(solid, lz * 16 + lx);
        if (runs === 0) continue;
        const k = Math.floor(u * runs);
        const bottom = RUN_BOTTOM[k]!, runTop = RUN_TOP[k]!;
        if (runTop - bottom < 2) continue;
        const y = bottom + 1 + Math.floor(u2 * (runTop - bottom - 1));
        if (!accepts(lx, y, lz, d, ISLAND_MIN_FALL, waterRock)) continue;
        if (!springRun(probes, x0 + lx, y, z0 + lz, SOURCE, PER_COLUMN)) continue;
        accept(lx, y, lz, 1, d);
      }
    }
    const lava = ctx.params.springs.lava;
    if (lava.tries > 0) {
      const b = ctx.params.caves.biomes;
      const depth = b.depthScale * b.abyss.depthMin;
      const yLo = LAVA_FLOOR + lava.minFall;
      springTries(ctx.seed, 'lava', cx, cz, lava.tries, TRIES);
      for (let t = 0; t < lava.tries; t++) {
        const o = PER_TRY * t;
        const lx = TRIES[o]!, lz = TRIES[o + 1]!, d = TRIES[o + 2]!, u = TRIES[o + 3]!;
        const yHi = Math.min(top[lz * 16 + lx]! - 2, Math.floor(pass.y0[(lz + 4) * 24 + lx + 4]! - depth));
        if (yHi < yLo) continue;
        const y = yLo + Math.floor(u * (yHi - yLo + 1));
        if (!accepts(lx, y, lz, d, lava.minFall, lavaRock) || !abyssAir(lx + DX[d]!, y, lz + DZ[d]!)) continue;
        if (!springRun(probes, x0 + lx, y, z0 + lz, LAVA_SOURCE_, PER_COLUMN)) continue;
        accept(lx, y, lz, 2, d);
      }
    }
  } finally {
    COL.solid = null;
    COL.state = null;
    COL.tags = null;
    COL.fluid = null;
    COL.probes = null;
    COL.out = null;
  }
}
