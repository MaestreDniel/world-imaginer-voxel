/**
 * What T's feature steps (springs, ores, lava lakes; SP8b1 spec §3) read and write of a column: T's own scratches after
 * the surface pass, or the surface probe's.
 */
import type { CaveColumnPass } from '../biomes/cavePicker';
import type { ColumnSample } from '../column/columnStage';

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
