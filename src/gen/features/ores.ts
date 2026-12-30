/**
 * Ore veins (SP8b1 spec §4.1, §4.2): a vein is a pure function of the seed, its row and its source chunk, so a column is
 * decided without its neighbours.
 * - The veins of row r in source chunk (sx, sz): `Xoshiro128(hash2(deriveSeed(seed, 'ores.' + name), sx, sz))`, always
 *   nine draws a vein: x, z, two for the height (a triangle over the row's band), three for the axis, the elongation, the
 *   size.
 * - The number of tries is `floor(tries · amount + u)`, u a hash of the row and the source chunk, so a share of a try is
 *   a chance per chunk. Ruby's hot tries come last in its row, are drawn everywhere, and place only where the caller's
 *   mask marks the position of the voxel.
 * - A vein is an ellipsoid along its axis, its edge roughened by a hash of the voxel's world position (y from −64).
 * - Column K applies the veins of its 3 × 3 source chunks in the order row, sz, sx, try, bounding box first. The first
 *   vein to reach a voxel keeps it. Only solid stone and deepslate are replaced, and the rock replaced picks the variant.
 * Follows the gen determinism rules; allocates one generator a row and source chunk, nothing a voxel.
 */
import { deriveSeed, hash2, hash3, type Seed64 } from '../../core/hash';
import { HOT_BIOMES, ORE_AMOUNTS, ORE_NAMES, ORE_ROWS, type OreAmounts } from '../../core/params/featureTables';
import { Xoshiro128 } from '../../core/rng';
import { DEEPSLATE, REGISTRY, STONE } from '../../world/blocks/index';
import { biomeId } from '../biomes/registry';
import type { GenContext } from '../context';

const DERIVE = deriveSeed;
const HASH2 = hash2;
const HASH3 = hash3;
const Rng = Xoshiro128;
const ROWS = ORE_ROWS;
const NAMES = ORE_NAMES;
const AMOUNTS = ORE_AMOUNTS;
const HOT_NAMES = HOT_BIOMES;
const BLOCKS = REGISTRY;
const ID = biomeId;
const STONE_ = STONE;
const DEEPSLATE_ = DEEPSLATE;

/** 2^−32: a u32 hash times this lies in [0, 1). */
const INV_U32 = 1 / 4294967296;
/** A voxel is in a vein when q ≤ ROUGH_LO + ROUGH_SPAN · hash, q = 1 on the smooth ellipsoid. */
const ROUGH_LO = 0.7;
const ROUGH_SPAN = 0.6;
/** The farthest a voxel in a vein can lie from its centre, in long half-axes. */
const REACH = Math.sqrt(ROUGH_LO + ROUGH_SPAN);

/** The ores' state ids in stone, in `ORE_NAMES` order. */
export const STONE_ORES: readonly number[] = NAMES.map((name) => BLOCKS.parseStateKey(`${name}_ore`));
/** The same in deepslate. */
export const DEEPSLATE_ORES: readonly number[] = NAMES.map((name) => BLOCKS.parseStateKey(`deepslate_${name}_ore`));
const IN_STONE = STONE_ORES;
const IN_DEEPSLATE = DEEPSLATE_ORES;

/** One row, ready to draw. */
interface PlanRow {
  readonly seed: number;
  /** Mean tries a chunk, the amount in them; `hot`: the further tries that only place under hot land. */
  readonly tries: number;
  readonly hot: number;
  /** The radius of a ball of the row's mean size. */
  readonly radius: number;
  readonly lo: number;
  readonly span: number;
  readonly stoneOre: number;
  readonly deepslateOre: number;
}

/** What `oresColumn` needs of a seed and its amounts. */
export interface OrePlan {
  readonly rows: readonly PlanRow[];
  readonly edgeSeed: number;
  readonly shareSeed: number;
}

/** Cube root by Newton's steps (+, ·, ÷ only: the same on every engine). */
function cbrt(v: number): number {
  let x = v > 1 ? v : 1;
  for (let i = 0; i < 60; i++) x = (2 * x + v / (x * x)) / 3;
  return x;
}

/** The cube root of an elongation, 1.2 to 2.6: three Newton steps from a line. */
function cbrtElongation(v: number): number {
  let x = 0.78 + 0.232 * v;
  x = (2 * x + v / (x * x)) / 3;
  x = (2 * x + v / (x * x)) / 3;
  return (2 * x + v / (x * x)) / 3;
}

/** The veins of a world: `ORE_ROWS` with `amounts`' tries. */
export function orePlan(seed: Seed64, amounts: OreAmounts): OrePlan {
  const { amount, tries } = amounts;
  return {
    edgeSeed: DERIVE(seed, 'ores.edge'),
    shareSeed: DERIVE(seed, 'ores.share'),
    rows: ROWS.map((row) => {
      const ore = NAMES.indexOf(row.ore);
      return {
        seed: DERIVE(seed, `ores.${row.name}`),
        tries: tries[row.name] * amount,
        hot: row.name === 'ruby' ? tries.ruby_hot * amount : 0,
        radius: cbrt((row.size * 3) / (4 * 3.141592653589793)),
        lo: row.lo, span: row.hi - row.lo,
        stoneOre: IN_STONE[ore]!, deepslateOre: IN_DEEPSLATE[ore]!,
      };
    }),
  };
}

const PLANS = new WeakMap<GenContext, OrePlan>();

/** A context's plan, kept by context. */
export function orePlanOf(ctx: GenContext): OrePlan {
  let plan = PLANS.get(ctx);
  if (plan === undefined) {
    plan = orePlan(ctx.seed, AMOUNTS);
    PLANS.set(ctx, plan);
  }
  return plan;
}

const HOT_IDS: readonly number[] = HOT_NAMES.map((name) => ID(name));

/** 1 at each position whose surface biome is one of `HOT_BIOMES`, 0 elsewhere, into `out` (256 entries); returns it. */
export function hotMask(biomes: Uint8Array, out: Uint8Array): Uint8Array {
  for (let p = 0; p < 256; p++) out[p] = HOT_IDS.includes(biomes[p]!) ? 1 : 0;
  return out;
}

/**
 * Lays the veins that reach column (cx, cz) into `state` (98,304 entries, index `((y + 64)·16 + lz)·16 + lx`): a voxel of
 * stone or deepslate whose `solid` is not 0 becomes its row's ore in that rock. `hot` is `hotMask`'s. Where `marks` is
 * given, a voxel that changed gets its row index + 1. y −64 is bedrock and is left alone.
 */
export function oresColumn(
  plan: OrePlan, cx: number, cz: number, solid: Uint8Array, state: Uint16Array, hot: Uint8Array, marks: Uint8Array | null,
): void {
  const { rows, edgeSeed, shareSeed } = plan;
  const x0 = 16 * cx, z0 = 16 * cz;
  for (let k = 0; k < rows.length; k++) {
    const row = rows[k]!;
    for (let sz = -1; sz <= 1; sz++) {
      for (let sx = -1; sx <= 1; sx++) {
        const base = Math.floor(row.tries + HASH3(shareSeed, k, cx + sx, cz + sz) * INV_U32);
        const further = row.hot === 0 ? 0 : Math.floor(row.hot + HASH3(shareSeed, rows.length, cx + sx, cz + sz) * INV_U32);
        const rng = new Rng(HASH2(row.seed, cx + sx, cz + sz));
        for (let t = 0; t < base + further; t++) {
          // The nine draws, whether or not the vein reaches K. Positions are relative to K's corner and to y −64.
          const px = 16 * sx + 16 * rng.nextFloat();
          const pz = 16 * sz + 16 * rng.nextFloat();
          const h1 = rng.nextFloat(), h2 = rng.nextFloat();
          let ax = 2 * rng.nextFloat() - 1, ay = 2 * rng.nextFloat() - 1, az = 2 * rng.nextFloat() - 1;
          const elongation = 1.2 + 1.4 * rng.nextFloat();
          const size = 0.85 + 0.3 * rng.nextFloat();
          // Half-axes a along the axis and r across it, a = r · elongation, 4/3·π·a·r² the vein's volume.
          const r = (row.radius * size) / cbrtElongation(elongation);
          const a = r * elongation;
          const m = a * REACH;
          // The bounding box; a voxel's centre is at + 0.5.
          if (px + m < 0.5 || px - m > 15.5 || pz + m < 0.5 || pz - m > 15.5) continue;
          const py = row.lo + row.span * (0.5 * (h1 + h2)) + 64;
          const y0 = Math.max(1, Math.ceil(py - m - 0.5)), y1 = Math.min(383, Math.floor(py + m - 0.5));
          if (y1 < y0) continue;
          const lx0 = Math.max(0, Math.ceil(px - m - 0.5)), lx1 = Math.min(15, Math.floor(px + m - 0.5));
          const lz0 = Math.max(0, Math.ceil(pz - m - 0.5)), lz1 = Math.min(15, Math.floor(pz + m - 0.5));
          let len = ax * ax + ay * ay + az * az;
          if (len < 1e-4) { ax = 1; ay = 0; az = 0; len = 1; }
          const inv = 1 / Math.sqrt(len);
          ax *= inv;
          ay *= inv;
          az *= inv;
          const ia = 1 / (a * a), ir = 1 / (r * r);
          for (let y = y0; y <= y1; y++) {
            const dy = y + 0.5 - py;
            for (let lz = lz0; lz <= lz1; lz++) {
              const dz = lz + 0.5 - pz;
              for (let lx = lx0; lx <= lx1; lx++) {
                const j = (y << 8) | (lz << 4) | lx;
                const rock = state[j]!;
                if ((rock !== STONE_ && rock !== DEEPSLATE_) || solid[j] === 0) continue;
                const dx = lx + 0.5 - px;
                const u = dx * ax + dy * ay + dz * az;
                const q = u * u * ia + (dx * dx + dy * dy + dz * dz - u * u) * ir;
                if (q > ROUGH_LO + ROUGH_SPAN) continue;
                if (q > ROUGH_LO && q > ROUGH_LO + ROUGH_SPAN * (HASH3(edgeSeed, x0 + lx, y, z0 + lz) * INV_U32)) continue;
                if (t >= base && hot[j & 255] !== 1) continue;
                state[j] = rock === STONE_ ? row.stoneOre : row.deepslateOre;
                if (marks !== null) marks[j] = k + 1;
              }
            }
          }
        }
      }
    }
  }
}
