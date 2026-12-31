/**
 * Lava lakes (SP8b1 spec §4.7): T's last feature step, at most one small lake of lava sources a chunk, on hot and rocky
 * land, wholly inside its chunk (lava in 1 … 14 of both axes, so its walls are in the column too).
 * - The draws: `Xoshiro128(hash2(deriveSeed(seed, 'lavaLakes'), cx, cz))` gives the chunk's draw, the size, then ten
 *   draws for each of eight outlines (`drawOutline`): the centre, and three overlapping discs. An outline counts when the
 *   chunk's draw is under `lavaLakes.amount` times the `LAVA_LAKE_CHANCE` of the biome at its own centre; one that does
 *   not still takes its draws, so the centres are a function of the seed and the chunk (`lavaLakeCentres`).
 * - A cell of an outline stays when its top is the level most of the outline's tops share, its own biome is one of the
 *   five, T_eff there is at or above the snow line, the voxel below and the four beside it are solid, and it lies in a
 *   full 3 × 3 of such cells (no ribbons along a terrace). The largest piece counts; the outline with most cells wins.
 * - No lake under 16 cells, at a level of y −62 or under, or with fluid within 2 cells in the lake's own chunk, from 4
 *   below the level to 2 above (the next chunk's cannot touch the lava, whose sides are solid in cells 0 and 15). Every
 *   one of these checks comes before the first write: a refused chunk keeps its bytes.
 * - The lava takes the ground's own top layers, 1 to 3 deep by the distance to the edge, less over hollow rock, so it
 *   opens no air and every side and floor is solid. Rim and bed become stone with some cobblestone, over any ore.
 * - The cave byte of the lava is 0, as a spring's is, so it stays an endless source.
 * Follows the gen determinism rules; allocates the generator only.
 */
import { MIN_Y } from '../../core/constants';
import { detCos, detSin } from '../../core/detMath';
import { deriveSeed, hash2, type Seed64 } from '../../core/hash';
import { LAVA_LAKE_CHANCE, MARK_LAVA_LAKE } from '../../core/params/featureTables';
import { Xoshiro128 } from '../../core/rng';
import { LAVA_SOURCE } from '../../world/blocks/fluid';
import { COBBLESTONE, STONE } from '../../world/blocks/index';
import { biomeId, type SurfaceBiome } from '../biomes/registry';
import type { GenContext } from '../context';
import type { FeatureColumn } from '../features/column';
import { tEff } from '../surface/scan';

const Y0 = MIN_Y;
const COS = detCos;
const SIN = detSin;
const DERIVE = deriveSeed;
const HASH2 = hash2;
const RNG = Xoshiro128;
type Rng = InstanceType<typeof RNG>;
const CHANCES = LAVA_LAKE_CHANCE;
const LAVA = LAVA_SOURCE;
const STONE_ = STONE;
const COBBLESTONE_ = COBBLESTONE;
const MARK = MARK_LAVA_LAKE;
const T_EFF = tEff;
const ID = biomeId;

/** By surface biome id: a lake's chance per chunk at `lavaLakes.amount` 1, 0 where there is none. */
const CHANCE = new Float64Array(256);
for (const [name, chance] of Object.entries(CHANCES)) CHANCE[ID(name as SurfaceBiome)] = chance;
let greatest = 0;
for (const chance of CHANCE) greatest = Math.max(greatest, chance);
const GREATEST = greatest;

const OUTLINES = 8;
/** The fewest cells of a lake, and the deepest it gets. */
const MIN_CELLS = 16;
const MAX_DEPTH = 3;
/** The lowest level a lake may have, as a y index: y −61, so the deepest bed lies over the bedrock. */
const MIN_LEVEL = 3;

/** The three discs of an outline: x, z, radius each. The first one's centre is the outline's. */
const DISCS = new Float64Array(9);
/** Per position: a cell of the outline at hand; of the best one so far; in a full 3 × 3. */
const IN = new Uint8Array(256);
const BEST = new Uint8Array(256);
const KEEP = new Uint8Array(256);
/** Per position: the lava's depth, 0 outside the lake. */
const DEPTH = new Uint8Array(256);
const PIECE = new Int16Array(256);
const STACK = new Int32Array(256);
/** Per y index: the tops of the outline there. */
const COUNT = new Int32Array(384);
const SIDES = [1, -1, 16, -16] as const;

const lakeRng = (seed: Seed64, cx: number, cz: number): Rng => new RNG(HASH2(DERIVE(seed, 'lavaLakes'), cx, cz));

/** The size of a chunk's lakes, its generator's second draw. */
const drawSize = (rng: Rng): number => 3 + 3.5 * rng.nextFloat();

/** Draws an outline into `DISCS`: ten draws, always. */
function drawOutline(rng: Rng, size: number): void {
  const mx = 4 + 8 * rng.nextFloat(), mz = 4 + 8 * rng.nextFloat();
  for (let k = 0; k < 9; k += 3) {
    const a = 6.2832 * rng.nextFloat();
    const r = k === 0 ? 0 : 1.5 + 2 * rng.nextFloat();
    const x = mx + r * COS(a), z = mz + r * SIN(a);
    DISCS[k] = x;
    DISCS[k + 1] = z;
    // A disc stays inside 1 … 15, so the chunk's border never cuts a lake straight.
    DISCS[k + 2] = Math.max(0, Math.min(size * (0.7 + 0.3 * rng.nextFloat()), x - 0.8, z - 0.8, 15.2 - x, 15.2 - z));
  }
}

/** The chunk's draw in [0, 1): a lake is possible where it is under the biome's chance. */
export function lavaLakeDraw(seed: Seed64, cx: number, cz: number): number {
  return lakeRng(seed, cx, cz).nextFloat();
}

/** The centres of the chunk's eight outlines in local blocks, x and z in turn, into `out` (16 entries); returns it. */
export function lavaLakeCentres(seed: Seed64, cx: number, cz: number, out: Float64Array): Float64Array {
  const rng = lakeRng(seed, cx, cz);
  rng.nextFloat();
  const size = drawSize(rng);
  for (let k = 0; k < OUTLINES; k++) {
    drawOutline(rng, size);
    out[2 * k] = DISCS[0]!;
    out[2 * k + 1] = DISCS[1]!;
  }
  return out;
}

/** Whether the voxels under and beside voxel j are solid; j's position must lie in 1 … 14. */
function sealed(solid: Uint8Array, j: number): boolean {
  return solid[j - 256] !== 0 && solid[j + 1] !== 0 && solid[j - 1] !== 0 && solid[j + 16] !== 0 && solid[j - 16] !== 0;
}

/** Marks the cells of the outline in `DISCS` in `IN`; returns their level as a y index. */
function findCells(ctx: GenContext, c: FeatureColumn): number {
  const { solid, top, biomes, temperature } = c;
  const { snowline, lapse, lapseBase } = ctx.params.surface;
  IN.fill(0);
  COUNT.fill(0);
  for (let z = 1; z < 15; z++) {
    for (let x = 1; x < 15; x++) {
      const p = z * 16 + x;
      for (let k = 0; k < 9; k += 3) {
        const dx = x + 0.5 - DISCS[k]!, dz = z + 0.5 - DISCS[k + 1]!;
        if (dx * dx + dz * dz < DISCS[k + 2]! * DISCS[k + 2]!) IN[p] = 1;
      }
      if (IN[p] === 1) COUNT[top[p]! - Y0]!++;
    }
  }
  let level = 0;
  for (let i = 1; i < 384; i++) if (COUNT[i]! > COUNT[level]!) level = i;
  if (level < MIN_LEVEL) {
    IN.fill(0);
    return level;
  }
  for (let p = 0; p < 256; p++) {
    if (IN[p] === 1 && (top[p] !== level + Y0 || CHANCE[biomes[p]!] === 0
      || !(T_EFF(temperature[p]!, level + Y0, lapse, lapseBase) >= snowline) || !sealed(solid, 256 * level + p))) IN[p] = 0;
  }
  KEEP.fill(0);
  for (let z = 2; z < 14; z++) {
    for (let x = 2; x < 14; x++) {
      const p = z * 16 + x;
      let n = 0;
      for (let dz = -16; dz <= 16; dz += 16) for (let dx = -1; dx <= 1; dx++) n += IN[p + dz + dx]!;
      if (n === 9) for (let dz = -16; dz <= 16; dz += 16) for (let dx = -1; dx <= 1; dx++) KEEP[p + dz + dx] = 1;
    }
  }
  IN.set(KEEP);
  return level;
}

/** Copies the largest piece of `IN` to `BEST` when it has more than `most` cells; returns the greater number. */
function keepLargest(most: number): number {
  PIECE.fill(0);
  let best = 0, bestCells = 0, id = 0;
  for (let p = 0; p < 256; p++) {
    if (IN[p] === 0 || PIECE[p] !== 0) continue;
    id++;
    let cells = 0, t = 0;
    STACK[t++] = p;
    PIECE[p] = id;
    while (t > 0) {
      const q = STACK[--t]!;
      cells++;
      for (let k = 0; k < 4; k++) {
        const s = q + SIDES[k]!;
        if (IN[s] === 1 && PIECE[s] === 0) {
          PIECE[s] = id;
          STACK[t++] = s;
        }
      }
    }
    if (cells > bestCells) {
      bestCells = cells;
      best = id;
    }
  }
  if (bestCells <= most) return most;
  for (let p = 0; p < 256; p++) BEST[p] = PIECE[p] === best ? 1 : 0;
  return bestCells;
}

/** Whether the column holds fluid within 2 cells of `BEST`, from 4 below `level` to 2 above. */
function fluidNear(fluid: Uint8Array, level: number): boolean {
  const lo = Math.max(0, level - 4), hi = Math.min(383, level + 2);
  for (let p = 0; p < 256; p++) {
    if (BEST[p] === 0) continue;
    const x = p & 15, z = p >> 4;
    for (let v = Math.max(0, z - 2); v <= Math.min(15, z + 2); v++) {
      for (let u = Math.max(0, x - 2); u <= Math.min(15, x + 2); u++) {
        for (let y = lo; y <= hi; y++) if (fluid[256 * y + 16 * v + u] !== 0) return true;
      }
    }
  }
  return false;
}

/**
 * `DEPTH` for the cells of `BEST`: the distance to the edge up to 3, less where a deeper voxel is not sealed. The
 * neighbours' own lava needs no rule: it only takes voxels that were solid.
 */
function findDepths(solid: Uint8Array, level: number): void {
  DEPTH.set(BEST);
  for (let r = 1; r < MAX_DEPTH; r++) {
    for (let p = 0; p < 256; p++) {
      if (DEPTH[p] === r && DEPTH[p + 1]! >= r && DEPTH[p - 1]! >= r && DEPTH[p + 16]! >= r && DEPTH[p - 16]! >= r) DEPTH[p] = r + 1;
    }
  }
  for (let p = 0; p < 256; p++) {
    for (let d = 1; d < DEPTH[p]!; d++) {
      // The lava stays at y −62 or above.
      if (level - d < 2 || !sealed(solid, 256 * (level - d) + p)) DEPTH[p] = d;
    }
  }
}

/**
 * Lays column K's lake, if it has one, into `c`: solid 0, the lava's fluid, tag 0, the tops and the rock of rim and bed.
 * Where `marks` is given, lava, rim and bed get `MARK_LAVA_LAKE`. False, with every array as it was, when there is none.
 */
export function lavaLakeColumn(ctx: GenContext, c: FeatureColumn, marks: Uint8Array | null): boolean {
  const { solid, state, tags, fluid, top, topFluid, biomes } = c;
  const { cx, cz } = c.sample;
  const { amount } = ctx.params.lavaLakes;
  const rng = lakeRng(ctx.seed, cx, cz);
  const draw = rng.nextFloat();
  if (draw >= amount * GREATEST) return false;
  const size = drawSize(rng);
  let most = 0, level = 0;
  for (let k = 0; k < OUTLINES; k++) {
    drawOutline(rng, size);
    if (draw >= amount * CHANCE[biomes[Math.floor(DISCS[1]!) * 16 + Math.floor(DISCS[0]!)]!]!) continue;
    const l = findCells(ctx, c);
    const cells = keepLargest(most);
    if (cells > most) {
      most = cells;
      level = l;
    }
  }
  if (most < MIN_CELLS || fluidNear(fluid, level)) return false;
  findDepths(solid, level);

  // Every check is behind: from here on it writes.
  for (let p = 0; p < 256; p++) {
    const depth = DEPTH[p]!;
    if (depth === 0) continue;
    for (let d = 0; d < depth; d++) {
      const j = 256 * (level - d) + p;
      solid[j] = 0;
      fluid[j] = LAVA;
      tags[j] = 0;
      if (marks !== null) marks[j] = MARK;
    }
    top[p] = level + Y0 - depth;
    topFluid[p] = Math.max(topFluid[p]!, level + Y0);
    // The bed. A neighbour's lava never lies deeper than it: a cell beside one three deep is two deep at least.
    const bed = 256 * (level - depth) + p;
    state[bed] = STONE_;
    if (marks !== null) marks[bed] = MARK;
  }
  const seed = HASH2(DERIVE(ctx.seed, 'lavaLakes.rim'), cx, cz);
  for (let p = 0; p < 256; p++) {
    if (DEPTH[p] !== 0) continue;
    const x = p & 15, z = p >> 4;
    // The squared distance to the nearest cell, of those within 2 on each axis.
    let near = 9;
    for (let v = Math.max(0, z - 2); v <= Math.min(15, z + 2); v++) {
      for (let u = Math.max(0, x - 2); u <= Math.min(15, x + 2); u++) {
        if (DEPTH[v * 16 + u] !== 0) near = Math.min(near, (u - x) * (u - x) + (v - z) * (v - z));
      }
    }
    const h = HASH2(seed, x, z);
    if (near > 5 || (near > 2 && (h & 255) > (near === 4 ? 150 : 70))) continue;
    const rock = ((h >>> 8) & 255) < 60 ? COBBLESTONE_ : STONE_;
    // Beside the lava the whole wall, down to the deepest bed; farther out the layer at the level and the one over it,
    // which lie inside the ground where it is higher. Never the bedrock.
    const lo = near <= 2 ? Math.max(1, level - MAX_DEPTH) : level;
    for (let y = Math.min(383, level + 1); y >= lo; y--) {
      const j = 256 * y + p;
      if (solid[j] === 0) continue;
      state[j] = rock;
      if (marks !== null) marks[j] = MARK;
    }
  }
  return true;
}
