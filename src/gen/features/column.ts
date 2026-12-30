/**
 * T's feature steps after the surface pass (SP8b1 spec §3): the springs, then the ores and the lava lakes where the
 * context's options have them. `FeatureColumn` is what they read and write of a column: T's own scratches, or the surface
 * probe's, which both call `featureColumn`. Follows the gen determinism rules.
 */
import { LAVA_SOURCE, WATER_SOURCE } from '../../world/blocks/fluid';
import type { CaveColumnPass } from '../biomes/cavePicker';
import type { ColumnSample } from '../column/columnStage';
import type { GenContext } from '../context';
import { lavaLakeColumn } from '../fluids/lavaLakes';
import { springProbesOf, springsColumn, type SpringList } from '../fluids/springs';
import { hotMask, orePlanOf, oresColumn } from './ores';

const SPRINGS_COLUMN = springsColumn;
const SPRING_PROBES = springProbesOf;
const ORES_COLUMN = oresColumn;
const ORE_PLAN = orePlanOf;
const HOT_MASK = hotMask;
const LAVA_LAKE_COLUMN = lavaLakeColumn;
const WATER_SOURCE_ = WATER_SOURCE;
const LAVA_SOURCE_ = LAVA_SOURCE;

/** Voxel index `((y + 64)·16 + lz)·16 + lx` (98,304 entries), position index `lz·16 + lx` (256). */
export interface FeatureColumn {
  readonly sample: ColumnSample;
  readonly pass: CaveColumnPass;
  /** 1 at a solid voxel. */
  readonly solid: Uint8Array;
  /** The final state of each solid voxel; other entries stale. */
  readonly state: Uint16Array;
  /** The cave bytes, `kind | biome << 4` at tagged voxels and 0 elsewhere. */
  readonly tags: Uint8Array;
  /** The fluid byte per voxel, 0 for none. */
  readonly fluid: Uint8Array;
  /** Per position: the highest solid y. */
  readonly top: Int32Array;
  /** Per position: the highest fluid voxel's y. */
  readonly topFluid: Int32Array;
  /** Per position: the surface biome. */
  readonly biomes: Uint8Array;
  /** Per position: the surface scan's `T`, before any height term. */
  readonly temperature: Float64Array;
}

/** `hotMask` of the column at hand. */
const HOT = new Uint8Array(256);

/**
 * Writes the accepted springs of `list` into the column (SP7a §3.1): each spring voxel becomes non-solid with a source
 * (`WATER_SOURCE`, `LAVA_SOURCE` for the lava kind, 2) and cave byte 0; its state and `top` are left as they are.
 */
function writeSprings(list: SpringList, c: FeatureColumn): void {
  for (let k = 0; k < list.n; k++) {
    const j = list.pos[k]!;
    c.solid[j] = 0;
    c.fluid[j] = list.kind[k] === 2 ? LAVA_SOURCE_ : WATER_SOURCE_;
    c.tags[j] = 0;
  }
}

/**
 * Runs the feature steps on column (c.sample.cx, c.sample.cz) as the surface pass left it: the springs, whose accepted
 * list stays in `springs`, then the ores if `ctx.options.ores`, then the lava lake if `ctx.options.lavaLakes` (its rim
 * goes over any ore). Where `marks` is given (98,304 entries, cleared by the caller), an ore's voxel gets its row index + 1
 * and a lake's lava, rim and bed `MARK_LAVA_LAKE`.
 */
export function featureColumn(ctx: GenContext, c: FeatureColumn, springs: SpringList, marks: Uint8Array | null): void {
  const { sample } = c;
  SPRINGS_COLUMN(ctx, sample, c.pass, c.solid, c.state, c.tags, c.fluid, c.top, SPRING_PROBES(ctx), springs);
  writeSprings(springs, c);
  if (ctx.options.ores) ORES_COLUMN(ORE_PLAN(ctx), sample.cx, sample.cz, c.solid, c.state, HOT_MASK(c.biomes, HOT), marks);
  if (ctx.options.lavaLakes) LAVA_LAKE_COLUMN(ctx, c, marks);
}
