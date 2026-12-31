/**
 * The sim worker's edit pipeline (SP5a spec §2.1, §2.2, §2.6; D18-D20), pure over the attached store: `applyEdits`
 * runs one batch in sub-batches of `SUB_BATCH` edits (SP5c D21), each inside its own read section.
 * 1. **Validate all first** (§2.1): each voxel's column and its 3 × 3 Published (`'unloaded'`), its value still
 *    `expect` (`'changed'`; an earlier edit of the same voxel in the batch counts as written, found linear in the
 *    batch through a `Map` from the packed voxel position, SP5c D20; a click's `looseFluid` set compares the block
 *    state alone, SP7c §6.2; a tool's step's undo or redo by `toolAccepts`' table, SP7e §6.3), its column's proto
 *    retained (`'noProto'`), and the value it writes (`editedValue`, SP7c §6.2, §6.3: the loose rule, user water
 *    finite) not refused (`'changed'`), and no empty bucket's take aimed at permanent water or lava (`'permanent'`,
 *    SP7c §6.4, SP7e §7.7). Any refusal refuses the batch with nothing written. Then, over the whole batch, the cells
 *    that a click's break, a cut, a paste of air or a move empties and whose generated fluid comes back (`returnRules`,
 *    `fluidReturns`; SP7e §6.4) take their generated value, or the batch is refused (`'regenerating'`) where the class
 *    of the lava beside one is unknown.
 * 2. **Per edit** (§2.2): the column's `EditWriter` (`reopenPublished`); the voxel's section copied into scratch and
 *    the voxel set to `editedValue`'s value (`revert`: the generated value, a move's without its fluid), or to the water
 *    under generated ice that a click, a cut or a move takes away (`meltedValue`, SP8b1 spec §4.6);
 *    `replaceBlocks` (copy-on-write, so the proto's shared slot stays the proto's); `setDiffFlag` (D23);
 *    `patchHeightmaps` from the old heights; `relight` over the 3 × 3 (D19) through a sparse section cache that reads
 *    the sections in place and copies a section's light on its first write; each changed light section written back with
 *    `replaceLight`; the DiffStore entry (a value equal to the generated one removes it; D20; `entryFor`, which the tick
 *    commit shares, SP7c D16). The generated value is D's output before the diff overlay (SP7a D23, §9.3:
 *    `store.generated`, the proto's blocks with the settled fluid in the sections the generated-fluid layer holds), so
 *    an edit restoring a voxel to its settled value leaves no entry and a reload reproduces the runtime world.
 *    **By section** (SP5c spec §10.4, D28's lever 4): a sub-batch's edits are written one section at a time, in the
 *    order of each section's first edit (within a section, the batch's order): the section copied once with all its
 *    voxels set, one `replaceBlocks`, each written block column's heightmaps patched once, and one `relightMany` of
 *    the 3 × 3 seeded from every written voxel and light column. The light is a function of the blocks and every
 *    relight starts from light that matches the blocks before it, so the result is the per-edit one; each section's
 *    DiffStore entries are recorded after its write, in the batch's order (two edits of one voxel share a section, so
 *    every `prev`/`next` is the per-edit one). The compensating pass writes edit by edit (`writeOne`).
 *    **The shared writer** (SP7c §5.6, D22): these writes, the heightmaps, the relights, the dirty set and the writers
 *    published or rolled back are `createSectionWriter`'s, one per call; the tick commit writes through one of its own.
 *    `applyEdits` keeps validation, the sub-batches, the DiffStore entries, the drain, `limboMax` and the compensating
 *    pass.
 * 3. **Sub-batches** (SP5c spec §3.2, D21): step 2 runs `SUB_BATCH` (512) edits at a time; after each sub-batch
 *    `publish()` once per column it wrote, then, when edits remain, `exitRead` and `enterRead`, so the slots the
 *    sub-batch retired are reclaimed before the next (writers are reopened as needed). One result for the whole batch:
 *    one `dirty`, `relightMs` the relights' sum, `editMs` the whole call, `limboMax` the most entries in this thread's
 *    limbo at the end of any sub-batch (after its `publish` or its rollback, before its `exitRead`; the compensating
 *    pass's sub-batches included; 0 for a refusal before any write), `subBatchMaxMs` the longest sub-batch (the
 *    compensating pass's included). The drain needs read depth 0 (`reclaim.ts`: only the outermost `exitRead`
 *    drains), so `applyEdits` is never called inside a read section: the sim handler calls it at depth 0, and so does
 *    every test, metric and bench row that reads `limboMax` (called inside one, the batch is still applied whole and
 *    exact, but nothing is reclaimed until the caller's own `exitRead`).
 * 4. **The headroom check** (SP5c spec §3.2): a valid batch of more than `SUB_BATCH` edits, before any write, is refused
 *    `'full'` with nothing written (no version bumped, `dirty` empty) when the block pool's headroom (free slots plus
 *    the slots it can still grow by) is below `HEADROOM_BLOCK_SLOTS` or the byte pool's below `HEADROOM_BYTE_SLOTS`.
 *    A rollback frees nothing until the next drain, so without it a late `StoreFull` would most likely throw again in
 *    the compensating pass.
 * **A `StoreFull` in sub-batch k refuses the batch** (`'full'`), all or nothing. Sub-batch k is rolled back: every
 * writer it opened rolls back (no allocation), the heightmaps of each block column it edited are rescanned, and its
 * edits' DiffStore entries are restored from `prev` (loops limited to sub-batch k, so the published sub-batches' entries
 * stay until they are undone). A MESH in flight may have read the replaced slots meanwhile (§2.1 lets it run beside an
 * edit, "dropped by its versions"): the `blockVersion` of each column whose block write began and the `lightVersion` of
 * each column whose light write began are bumped after the restore. When k > 0, `exitRead` and `enterRead` drain the
 * rolled-back slots and a **compensating pass** undoes sub-batches k−1 … 0, each edit in reverse order: the value it
 * replaced (`prevValue`, kept from validation) written with the same write and relight, its DiffStore entry set from
 * `prev` directly (never the per-edit rule, so an entry equal to the generated value before the batch, possible after
 * an Apply, is restored, not removed), each sub-batch published (its versions bumped) and drained. The diff flag stays
 * set, as after any edit. Values, light, heightmaps and the DiffStore then equal the batch's start, and `dirty` holds
 * every column either pass touched, so they are remeshed. A throw inside the compensating pass rolls back its own
 * sub-batch and propagates (INTERNAL: the sim's failure, the last resort; the latched handler never flushes). Any
 * other throw after validation (a bug, a relight overflow, a `WriterStale`) runs the same recovery over its own
 * sub-batch and is then rethrown, so no sub-batch is left half-written with its kept codes unreleased (the earlier
 * sub-batches stay published).
 *
 * The dirty set (§2.6) is every column whose padded view holds a changed voxel: the edited column, its neighbours whose
 * one-voxel ring holds the edited voxel, and from the relight report each column with a changed section plus the
 * neighbours its border and corner bits face. The clock is injected (`now`): `sim/` reads no global clock.
 *
 * The entry changes (SP5b D20): `entryAdded` and `entryRemoved` name the edited columns whose `diffs.has` turned true
 * or false over the batch, so the main thread keeps its entry set without the whole set on every reply. The
 * DiffStore's own dirty-column set (SP5b §3.2) is marked by its `set` and `remove`, the restores included.
 *
 * **The gather-take** (SP7d spec §9.3, D5, D23): a batch of exactly one edit that is an empty bucket's take, accepted
 * by validation with the `currentClass` hook given, also takes from the connected finite fluid of the same type (water,
 * or lava: SP7e spec §7.6) around the aimed voxel (`gatherPlan`, read inside the read section): up to a full block in
 * all, from at most `GATHER_MAX_VOXELS` voxels. The gathered voxels are written after the edit through the same section
 * writer and sub-batch, their entries by the per-edit rule (`entryFor`), their columns in `dirty`, `entryAdded` and
 * `entryRemoved`, and the batch `hooks.written` gets holds them after the edit's own voxel, in take order; the result
 * returns them with their entries before and after (`gathered`, `gatheredPrev`, `gatheredNext`), which the page records
 * in the same history step, so undo is exact.
 *
 * SP5c (spec §3.3, D22): `readVolume` reads a box of at most `MAX_COPY_SIDE` a side for the `copy` message, in one read
 * section, a box outside the world answered `'outside'` with nothing read; `MAX_STEP_EDITS` is the batch's length cap
 * (both caps declared in the leaf `editLimits.ts`, SP7d D18, and re-exported here).
 */
import { colKey, colKeyCx, colKeyCz, WINDOW_HALF, yInWorld } from '../core/coords';
import { patchHeightmaps } from '../gen/pipeline/finalHeightmaps';
import {
  createRelightScratch, createRelightSeeds, EDGE_E, EDGE_N, EDGE_NE, EDGE_NW, EDGE_S, EDGE_SE, EDGE_SW, EDGE_W, relight, relightMany,
  type RelightAccess, type RelightReport, type RelightScratch, type RelightSeeds,
} from '../light/relight';
import { FLUID_FINITE, FLUID_LAVA, FLUID_NONE, FLUID_WATER, fluidType, hasFluid, NO_FLUID, packFluid, volumeOf } from '../world/blocks/fluid';
import { AIR, FLUID_MODE, ICE, STATE_TYPE } from '../world/blocks/index';
import { FLUID_MODE_BLOCK, FLUID_MODE_DISPLACE, FLUID_MODE_HOLD } from '../world/blocks/kinds';
import { REACTION_ROCK } from '../world/blocks/tags';
import type { ColumnDiff, ColumnView, EditWriter } from '../world/store/api';
import type { SlabPool } from '../world/store/pool';
import { StoreFull, type VoxelStore } from '../world/store/store';
import { NO_ENTRY, type DiffStore } from './diffStore';
import { MAX_COPY_SIDE } from './editLimits';
import { airSourceType, fluidReturns, RETURN_OWN, RETURN_TOUCH, springOwnVoxel, type GeneratedRead } from './fluidReturn';
import { CLASS_FINITE, CLASS_MISSING } from './permanence';
import { GATHER_MAX_VOXELS, GATHER_RADIUS } from './simLimits';
import { underIce } from './underIce';
import type { EditedVoxels } from './wake';

/**
 * One voxel edit (§2.1): world block coordinates (y −64 … 319), `value` the voxel's new `state << 8 | fluid` (ignored
 * by `revert`, which writes the generated value, with `still` without its fluid: SP7e spec §6.4, and with `still` over
 * generated ice the water under it where the ice is still there, else dry air: SP8b1 spec §4.6), `expect` the voxel's
 * value the main thread saw when it decided.
 * SP7c (spec §6.1-§6.4, D6, D8, D12): `looseFluid` marks a click's `set` (break, place, the buckets): validated on the
 * block state alone and written by the loose rule (`editedValue`); `still` marks a paste's, cut's or move's edit, which
 * writes the water or lava it sets as finite and wakes as any other (SP7e spec §6.1, §9.5), a `still` `revert` being a
 * move's source cell; `bucket: 'take'` marks the empty bucket's (always `looseFluid`), which the sim answers by the
 * voxel's class (`validate`: finite fluid taken, permanent fluid refused `'permanent'`). Undo and redo carry
 * none of them (exact values; exact validation, but for a tool's step).
 * SP7e (spec §6.3): `tool` marks an edit of the selection tool, or of its step's undo or redo, compared by `toolAccepts`'
 * table; `generatedExpect` one that expects the voxel's generated value, read by the sim, instead of `expect`
 * (`editAccepts`).
 */
export interface Edit {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly op: 'set' | 'revert';
  readonly value: number;
  readonly expect: number;
  readonly looseFluid?: boolean;
  readonly still?: boolean;
  readonly tool?: boolean;
  readonly generatedExpect?: boolean;
  readonly bucket?: 'take';
}

/**
 * The edits applied between two drains of the sim thread's limbo (SP5c spec §3.2, D21): 512 keeps a maximum paste's
 * limbo under 4,096 entries in the paste's y-ascending order (measured 2,198 solid, 2,536 lit; 1,024 left 4,205-4,441).
 */
export const SUB_BATCH = 512;

/** The batch's size caps live in a leaf (SP7d spec §4.2, D18), re-exported here for the sim's other users. */
export { MAX_STEP_EDITS, MAX_COPY_SIDE } from './editLimits';

/**
 * Why a batch was refused (§2.1): nothing of it was written. `'permanent'` (SP7c spec §6.4, D6; SP7e spec §7.7): the
 * empty bucket aimed at permanent water (the sea, a river, a sea-connected cave, a spring) or endless lava, which it
 * never takes. `'regenerating'` (SP7e spec §6.4): a voxel the batch empties was generated as standing lava, and the class
 * of the lava beside it is not known, as between an Apply and its resume; left dry, no tick could fill it again.
 */
export type EditRefusal = 'unloaded' | 'changed' | 'noProto' | 'full' | 'permanent' | 'regenerating';

/**
 * A batch's outcome (§2.1). `prev[k]` is edit k's DiffStore entry before it and `next[k]` the entry it left (`NO_ENTRY`
 * for none; a refused batch leaves both at the entries it found); `dirty` the colKeys to remesh (§2.6; empty on a
 * refusal before any write, the columns whose views held a rolled-back or compensated write on a late `'full'`),
 * `entryAdded` and `entryRemoved` the colKeys that gained their first entry or lost their last in the batch (both empty
 * on a refusal; SP5b D20). `limboMax` is the most entries in the calling thread's limbo at the end of any sub-batch,
 * before its `exitRead` (0 for a refusal before any write; on a late `'full'`, the rolled-back sub-batch and the
 * compensating pass's count too), and `subBatchMaxMs` the longest sub-batch on `now` (SP5c spec §3.2).
 * SP7d (spec §9.3, D23): `gathered` holds x, y, z of each voxel a take gathered (`gatherPlan`), in take order, and
 * `gatheredPrev[i]` and `gatheredNext[i]` voxel i's DiffStore entries before and after, as `prev` and `next`; all three
 * have length 0 on every batch that gathers nothing (a refused one included), with `gathered.length` 3 ×
 * `gatheredPrev.length` and at most `GATHER_MAX_VOXELS − 1` voxels.
 * SP7e (spec §7.7): `takenFluid` and `takenEighths` say what a batch of exactly one empty bucket's take gave the bucket:
 * accepted, the fluid type its voxel held and the eighths taken, the gathered ones included (1 … 8); refused
 * `'permanent'`, the voxel's fluid type and 8, though nothing was taken; `FLUID_NONE` and 0 on any other refusal and on
 * any other batch.
 * Every array is fresh (transferable).
 */
export interface EditResult {
  readonly prev: Uint32Array;
  readonly next: Uint32Array;
  readonly dirty: Float64Array;
  readonly entryAdded: Float64Array;
  readonly entryRemoved: Float64Array;
  readonly refused: EditRefusal | null;
  readonly relightMs: number;
  readonly editMs: number;
  readonly limboMax: number;
  readonly subBatchMaxMs: number;
  readonly gathered: Int32Array;
  readonly gatheredPrev: Uint32Array;
  readonly gatheredNext: Uint32Array;
  readonly takenFluid: number;
  readonly takenEighths: number;
}

/** The 3 × 3's sections: 9 columns (index dz·3 + dx) of 24 sections. */
const COLUMNS = 9;
const SECTIONS = 24;
const CACHED = COLUMNS * SECTIONS;
const VOXELS = 4096;
/** The relight's local grid (`relight.ts`): +1 per x, +48 per z, +48² per row. */
const W = 48;
const LAYER = W * W;
const ROW0 = 64;

/**
 * The relight's view of the 3 × 3 around one column (D19): each section's blocks, fluid and light read in place from
 * the store's slots (loaded on first use), and a section's light copied into a scratch buffer on its first write, so
 * the store is never written in place; `copied` lists the copied sections (column · 24 + sy) for the write-back.
 */
interface SectionCache extends RelightAccess {
  /** Points the cache at the 3 × 3 around (cx, cz) of `store`, forgetting every section read or copied before. */
  open(store: VoxelStore, cx: number, cz: number): void;
  /** The number of sections copied since `open`. */
  copiedCount(): number;
  /** The `n`-th copied section's index (column · 24 + sy). */
  copiedAt(n: number): number;
  /** The light copy of section index `k`. */
  copy(k: number): Uint8Array;
}

function createSectionCache(): SectionCache {
  let store: VoxelStore | null = null;
  let ccx = 0;
  let ccz = 0;
  const views: Array<ColumnView | null> = new Array<ColumnView | null>(COLUMNS).fill(null);
  const heights: Array<Int16Array | null> = new Array<Int16Array | null>(COLUMNS).fill(null);
  const loaded = new Uint8Array(CACHED);
  const blocks: Array<Uint16Array | null> = new Array<Uint16Array | null>(CACHED).fill(null);
  const fluids: Array<Uint8Array | null> = new Array<Uint8Array | null>(CACHED).fill(null);
  const lights: Array<Uint8Array | null> = new Array<Uint8Array | null>(CACHED).fill(null);
  /** A uniform channel's value (when its array is null). */
  const blockU = new Int32Array(CACHED);
  const fluidU = new Int32Array(CACHED);
  const lightU = new Int32Array(CACHED);
  const copied = new Uint8Array(CACHED);
  const copyBuf = new Uint8Array(CACHED * VOXELS);
  const copies = Array.from({ length: CACHED }, (_, k) => copyBuf.subarray(k * VOXELS, (k + 1) * VOXELS));
  const copiedList = new Int32Array(CACHED);
  let nCopied = 0;

  const view = (c: number): ColumnView => {
    const v = views[c] as ColumnView | null;
    if (v !== null) return v;
    const cx = ccx + (c % 3) - 1;
    const cz = ccz + ((c / 3) | 0) - 1;
    const f = store!.final(cx, cz);
    if (f === null) throw new Error(`edits: column (${cx}, ${cz}) of the 3 × 3 has no final set`);
    return (views[c] = f);
  };

  const load = (k: number): void => {
    const c = (k / SECTIONS) | 0;
    const sy = k - c * SECTIONS;
    const v = view(c);
    const b = v.sectionBlocks(sy);
    const f = v.sectionFluid(sy);
    const l = v.sectionLight(sy);
    if (typeof b === 'number') {
      blocks[k] = null;
      blockU[k] = b;
    } else blocks[k] = b;
    if (typeof f === 'number') {
      fluids[k] = null;
      fluidU[k] = f;
    } else fluids[k] = f;
    if (typeof l === 'number') {
      lights[k] = null;
      lightU[k] = l;
    } else lights[k] = l;
    loaded[k] = 1;
  };

  /** Section index of voxel `i`, and (through `vox`) its index in the section. */
  let vox = 0;
  const section = (i: number): number => {
    const row = (i / LAYER) | 0;
    const rem = i - row * LAYER;
    const z = (rem / W) | 0;
    const x = rem - z * W;
    vox = ((row & 15) << 8) | ((z & 15) << 4) | (x & 15);
    const k = ((z >> 4) * 3 + (x >> 4)) * SECTIONS + (row >> 4);
    if (loaded[k] === 0) load(k);
    return k;
  };

  return {
    open(s, cx, cz) {
      store = s;
      ccx = cx;
      ccz = cz;
      views.fill(null);
      heights.fill(null);
      loaded.fill(0);
      for (let n = 0; n < nCopied; n++) copied[copiedList[n]!] = 0;
      nCopied = 0;
    },
    block(i) {
      const k = section(i);
      const a = blocks[k] as Uint16Array | null;
      return a === null ? blockU[k]! : a[vox]!;
    },
    fluid(i) {
      const k = section(i);
      const a = fluids[k] as Uint8Array | null;
      return a === null ? fluidU[k]! : a[vox]!;
    },
    light(i) {
      const k = section(i);
      if (copied[k] !== 0) return copyBuf[k * VOXELS + vox]!;
      const a = lights[k] as Uint8Array | null;
      return a === null ? lightU[k]! : a[vox]!;
    },
    setLight(i, v) {
      const k = section(i);
      if (copied[k] === 0) {
        const a = lights[k] as Uint8Array | null;
        if (a === null) copies[k]!.fill(lightU[k]!);
        else copies[k]!.set(a);
        copied[k] = 1;
        copiedList[nCopied++] = k;
      }
      copyBuf[k * VOXELS + vox] = v;
    },
    lightBlocking(x, z) {
      const c = (z >> 4) * 3 + (x >> 4);
      let h = heights[c] as Int16Array | null;
      if (h === null) {
        const a = view(c).aux();
        if (a === null) throw new Error(`edits: column (${ccx + (c % 3) - 1}, ${ccz + ((c / 3) | 0) - 1}) has no aux A`);
        h = heights[c] = a.lightBlocking;
      }
      // The aux value is y + 1 (−64 … 320); the relight takes the row, 0 … 384 (ruling R8).
      return h[((z & 15) << 4) | (x & 15)]! + ROW0;
    },
    copiedCount: () => nCopied,
    copiedAt: (n) => copiedList[n]!,
    copy: (k) => copies[k]!,
  };
}

/**
 * The sim's reusable state: the relight scratch, one section's blocks and fluid, the 3 × 3 section cache, and a
 * section write's seeds with its per-voxel and per-block-column marks (D28's lever 4).
 */
export interface EditScratch {
  readonly relight: RelightScratch;
  readonly blocks: Uint16Array;
  readonly fluid: Uint8Array;
  readonly cache: SectionCache;
  readonly seeds: RelightSeeds;
  /** Per voxel of a section: 1 once it is a seed of the section write. */
  readonly seen: Uint8Array;
  /** Per block column of a column: the section write's `fromY` for `patchHeightmaps`, −1000 when not written. */
  readonly fromY: Int16Array;
  /** The block columns the section write touched (lz · 16 + lx). */
  readonly touched: Int32Array;
}

/** The relight's rings (≈ 9 MB), the section scratch and the 3 × 3 cache with its light copies (≈ 0.9 MB). */
export function createEditScratch(): EditScratch {
  return {
    relight: createRelightScratch(), blocks: new Uint16Array(VOXELS), fluid: new Uint8Array(VOXELS), cache: createSectionCache(),
    seeds: createRelightSeeds(), seen: new Uint8Array(VOXELS), fromY: new Int16Array(256).fill(-1000), touched: new Int32Array(256),
  };
}

/** Column (cx, cz) of the edited column's 3 × 3 is Published, through the store's view-free read. */
const published = (store: VoxelStore, cx: number, cz: number): boolean => store.publishedAt(cx << 4, cz << 4);

function checkEdit(e: Edit): void {
  if (!Number.isInteger(e.x) || !Number.isInteger(e.y) || !Number.isInteger(e.z) || e.y < -64 || e.y > 319) {
    throw new RangeError(`edits: voxel (${e.x}, ${e.y}, ${e.z}) outside the world`);
  }
  if (e.op !== 'set' && e.op !== 'revert') throw new RangeError(`edits: op ${String(e.op)}`);
}

/**
 * The generated value of world voxel (x, y, z) of the column `p` views, `p` the column's `store.generated` view (SP7a
 * D23, §9.3): the proto's block, and D's settled fluid where the generated-fluid layer holds the section, else the
 * proto's.
 */
export const generatedAt = (p: ColumnView, x: number, y: number, z: number): number => (p.block(x & 15, y, z & 15) << 8) | p.fluid(x & 15, y, z & 15);

/**
 * A voxel's DiffStore entry after a write of `value` over its generated value `generated` (SP5a D20; SP7c D16, §2.2):
 * none (`NO_ENTRY`) when `value` equals `generated`, or, where `generatedFinite` (the generated byte is fluid whose
 * class is finite, §2.3), differs from it by bit 7 (`FLUID_FINITE`) alone, so a lake voxel drained and refilled to
 * 8/8 leaves no entry; else `value`. Edits pass `generatedFinite` false (D20's rule as it stood); the tick commit
 * (`simAccess.ts`) passes the voxel's generated class.
 */
export function entryFor(value: number, generated: number, generatedFinite: boolean): number {
  return value === generated || (generatedFinite && (value ^ FLUID_FINITE) === generated) ? NO_ENTRY : value;
}

/** @internal Test-only counter (SP5c D20): the `Map`s `validate` built, one per batch of more than one edit. */
export const validateStats = { maps: 0 };

/**
 * Whether the undo or redo of a tool's step takes a voxel that the step left at `left` and that holds `now` (SP7e spec
 * §6.3): the same block state with any fluid; a `displace` state (a torch) washed away, now air with any fluid; or air or
 * a `displace` state, with or without fluid, now rock that a reaction makes (`REACTION_ROCK`). Anything else is a change
 * by hand. A stone put by hand where the step left air or fluid reads as that rock, and is taken (the spec's known limit).
 */
export function toolAccepts(left: number, now: number): boolean {
  const l = left >>> 8;
  const n = now >>> 8;
  if (l === n) return true;
  return FLUID_MODE[l] === FLUID_MODE_DISPLACE && (n === AIR || REACTION_ROCK[STATE_TYPE[n]!] === 1);
}

/**
 * Whether edit `e` finds what it expects where the voxel holds `current` (SP7e spec §6.3): it expects `generated`, the
 * voxel's generated value, with `generatedExpect`, else `expect`; a `tool` edit is compared by `toolAccepts`, a
 * `looseFluid` set on the block state alone, every other edit exactly. `generated` is read only with `generatedExpect`.
 */
export function editAccepts(e: Edit, current: number, generated: number): boolean {
  const left = e.generatedExpect === true ? generated : e.expect;
  if (e.tool === true) return toolAccepts(left, current);
  return e.op === 'set' && e.looseFluid === true ? current >>> 8 === left >>> 8 : current === left;
}

/**
 * The value edit `e` writes over the voxel's value `current` (the batch's value so far, else the store's), or −1 when
 * it is refused `'changed'` (SP7c spec §6.2, §6.3, §3.2; D8, D12, D16; Spec correction 1): first where `editAccepts` does
 * not take `current` (SP7e spec §6.3). `generated` is the voxel's generated value, read only by a `revert` and an edit
 * with `generatedExpect` (a caller may pass anything else for the others). A break's value is the one with no generated
 * fluid back: whether that returns is decided for the whole batch after it (`returnRules`, `fluidReturns`). Nor does it
 * know of the water under generated ice, which `validate` puts in its place (`meltedValue`).
 * - **`revert`:** the generated value; a `still` one (a move's source cell, SP7e spec §6.4) where that holds water or
 *   lava, its state with no fluid: `returnRules` and the ticks bring back what touches it.
 * - **A `set` without `looseFluid`** (undo, redo, paste, cut, move): `value`, except that a `still` set whose fluid is
 *   water or lava writes it finite with bit 6 clear (§6.3; SP7f §7.3; SP7e §9.5), unless its fluid byte's bits 0-5 equal
 *   `current`'s, which keeps `current`'s byte (the voxel keeps its class). Undo and redo write their history values as
 *   they are, bits 6 and 7 included.
 * - **A `looseFluid` set** (a click, D8): with s the new state and c `current`'s, which is `expect`'s, the loose rule
 *   (§6.2): a **break** (s air, c not) writes air holding `current`'s fluid when c's `FLUID_MODE` is `hold`, else none;
 *   a **place** (c air, s not) by s's `FLUID_MODE`: `block` clears the fluid, `hold` keeps `current`'s, `displace` is
 *   refused where `current` holds fluid and else holds none; a **bucket** (s equals c) writes `value`'s fluid finite,
 *   water and lava alike (SP7e §7.6), except that a fluid poured where `current` already holds the same leaves `current`
 *   as it is (a bucket never turns the sea or an endless pool finite); the empty bucket's take (`bucket: 'take'`, §6.4)
 *   writes c with no fluid, refused where `current` holds none (the fluid left since the click; its class is
 *   `validate`'s). Any other change of state is refused.
 */
export function editedValue(e: Edit, current: number, generated: number): number {
  if (!editAccepts(e, current, generated)) return -1;
  if (e.op === 'revert') return e.still === true && hasFluid(generated & 0xFF) ? (generated & ~0xFF) >>> 0 : generated;
  if (e.looseFluid !== true) {
    const t = fluidType(e.value & 0xFF);
    if (e.still !== true || (t !== FLUID_WATER && t !== FLUID_LAVA)) return e.value;
    return ((e.value & 0x3F) === (current & 0x3F) ? (e.value & ~0xFF) | (current & 0xFF) : (e.value & ~0x40) | FLUID_FINITE) >>> 0;
  }
  const c = current >>> 8;
  const s = e.value >>> 8;
  const fluid = current & 0xFF;
  if (e.bucket === 'take') return hasFluid(fluid) ? c << 8 : -1;
  if (s === c) {
    const f = e.value & 0xFF;
    if (!hasFluid(f)) return ((s << 8) | f) >>> 0;
    return fluidType(fluid) === fluidType(f) ? current : ((s << 8) | f | FLUID_FINITE) >>> 0;
  }
  if (s === AIR) return (AIR << 8) | (FLUID_MODE[c] === FLUID_MODE_HOLD ? fluid : NO_FLUID);
  if (c !== AIR) return -1;
  const mode = FLUID_MODE[s];
  if (mode === FLUID_MODE_BLOCK) return s << 8;
  if (mode === FLUID_MODE_HOLD) return ((s << 8) | fluid) >>> 0;
  return hasFluid(fluid) ? -1 : s << 8;
}

/**
 * Which rules may bring the generated fluid back into the voxel that the accepted edit `e` leaves at `written`
 * (`RETURN_*` bits, SP7e spec §6.4), 0 for none, where it leaves dry air and a source was generated: both for a click's
 * break. For a `still` edit (a cut, a paste of air, a move's source cell) both for lava, which no tick brings back, and
 * `RETURN_OWN` alone for water, as the ticks bring the sea back from an open side and only a spring would stay dry. A
 * click over air breaks no block (a bucket's), so it asks for none. Undo and redo carry neither mark and stay exact.
 * `generated` is the generated value as the simulation reads it: under ice, the water it froze (`simGenerated`).
 */
export function returnRules(e: Edit, written: number, generated: number): number {
  const type = airSourceType(generated);
  if (written !== ((AIR << 8) | NO_FLUID) || type === FLUID_NONE) return 0;
  if (e.still === true) return type === FLUID_LAVA ? RETURN_OWN | RETURN_TOUCH : RETURN_OWN;
  const breaks = e.op === 'set' && e.looseFluid === true && e.bucket === undefined && e.value >>> 8 === AIR && e.expect >>> 8 !== AIR;
  return breaks ? RETURN_OWN | RETURN_TOUCH : 0;
}

/**
 * What the accepted edit `e` leaves in a voxel generated as `generated`, given `editedValue`'s `w` for it over `current`
 * (SP8b1 spec §4.6): the water that generated ice froze, `under` (`underIce`), where a click's break, a `still` `set` or
 * a `still` `revert` (a move's source cell) takes the ice as generated. Once that ice is gone, such a `revert` leaves dry
 * air, as over water that never froze (SP7e spec §6.4): the water again would be made from nothing. Else `w`. Undo, redo
 * and a plain revert carry neither mark and stay exact.
 */
function meltedValue(e: Edit, w: number, current: number, generated: number, under: number): number {
  if (under === generated) return w;
  const dry = (AIR << 8) | NO_FLUID;
  if (e.op === 'revert') return e.still !== true ? w : current === generated ? under : dry;
  const empties = e.still === true || (e.looseFluid === true && e.bucket === undefined);
  return empties && current === generated && w === dry ? under : w;
}

/**
 * The voxel's packed position, `colKey · 98,304 + (y + 64) · 256 + lz · 16 + lx`: one number per voxel of the world,
 * below 2^53, as `colKey` < 2^32 and `(y + 64) · 256 + 255` ≤ 98,303.
 */
const packedPos = (x: number, y: number, z: number): number => colKey(x >> 4, z >> 4) * 98_304 + (y + 64) * 256 + (z & 15) * 16 + (x & 15);

/**
 * The batch's refusal, or null (§2.1): every edit's 3 × 3 Published, its value `expect` (the value an earlier edit of
 * the same voxel in the batch leaves, else the store's; compared by `editAccepts`: a `looseFluid` set on the block
 * state alone, SP7c §6.2, a `tool` edit by `toolAccepts`, SP7e §6.3), its column's proto retained (asked first where
 * the edit expects the generated value), and its written value (`editedValue`) not refused; an empty bucket's take
 * (`bucket: 'take'`, SP7c spec §6.4, D6) whose voxel holds water or lava whose class (`hooks.currentClass`) is not
 * finite refuses the batch `'permanent'` (`CLASS_MISSING` too: it never drains what might be endless; without the hook
 * a take removes any fluid, as before SP7c). Generated ice taken away leaves its water (`meltedValue`, SP8b1 §4.6). A
 * valid batch in which some edit asks for it (`returnRules`) then has the generated fluid that comes back put in
 * `written`, or is refused `'regenerating'` (`returnFluid`, SP7e §6.4). Linear in the batch (SP5c D20): a batch of more
 * than one edit keeps a `Map` from the voxel's packed position (`packedPos`) to the batch's value so far: the value each
 * edit writes. `prevValue[k]` receives the value edit k replaces (the batch's value so far, else the store's), which a
 * compensating pass writes back, and `written[k]` the value it writes; an edit refused `'permanent'` has its `prevValue`
 * too, which says what fluid the take met (SP7e §7.7).
 */
function validate(store: VoxelStore, edits: readonly Edit[], prevValue: Uint32Array, written: Uint32Array, hooks?: EditHooks): EditRefusal | null {
  const inBatch = edits.length > 1 ? new Map<number, number>() : null;
  if (inBatch !== null) validateStats.maps++;
  /** Each edit's `returnRules`, once some edit asks for one. */
  let rules: Uint8Array | null = null;
  const currentClass = hooks?.currentClass?.bind(hooks);
  for (let k = 0; k < edits.length; k++) {
    const e = edits[k]!;
    checkEdit(e);
    const cx = e.x >> 4;
    const cz = e.z >> 4;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (!published(store, cx + dx, cz + dz)) return 'unloaded';
    const p = store.generated(cx, cz);
    const key = packedPos(e.x, e.y, e.z);
    const current = inBatch?.get(key) ?? ((store.blockAt(e.x, e.y, e.z) << 8) | store.fluidAt(e.x, e.y, e.z));
    const loose = e.looseFluid === true && e.op === 'set';
    const own = e.generatedExpect === true;
    if (p === null) return own || editAccepts(e, current, 0) ? 'noProto' : 'changed';
    // The generated value is read only by a revert, an edit that expects it (`editedValue`), a loose break and a tool's
    // edit (`returnRules`).
    const generated = e.op === 'revert' || loose || own || e.still === true ? generatedAt(p, e.x, e.y, e.z) : 0;
    const edited = editedValue(e, current, generated);
    if (edited < 0) return 'changed';
    const under = simGenerated(store, generated, e.x, e.y, e.z);
    const w = meltedValue(e, edited, current, generated, under);
    prevValue[k] = current;
    if (e.bucket === 'take' && currentClass !== undefined && hasFluid(current & 0xFF)
      && currentClass(e.x, e.y, e.z) !== CLASS_FINITE) return 'permanent';
    written[k] = w;
    inBatch?.set(key, w);
    const asked = returnRules(e, w, under);
    if (asked !== 0) (rules ??= new Uint8Array(edits.length))[k] = asked;
  }
  return rules === null ? null : returnFluid(store, edits, written, rules, inBatch, hooks);
}

/** The generated value `generated` of voxel (x, y, z) as the simulation reads it (`underIce`): its proto is read under ice only. */
const simGenerated = (store: VoxelStore, generated: number, x: number, y: number, z: number): number =>
  (generated >>> 8 === ICE ? underIce(generated, store.proto(x >> 4, z >> 4)?.fluid(x & 15, y, z & 15) ?? -1) : generated);

/**
 * The store's generated world as the simulation reads it (`generatedAt`, the water under ice: `simGenerated`), each
 * column's view taken once; −1 (cave byte 0) where it has none.
 */
function generatedRead(store: VoxelStore): GeneratedRead {
  const views = new Map<number, ColumnView | null>();
  const viewOf = (x: number, z: number): ColumnView | null => {
    const key = colKey(x >> 4, z >> 4);
    let v = views.get(key);
    if (v === undefined) views.set(key, v = store.generated(x >> 4, z >> 4));
    return v;
  };
  return {
    value: (x, y, z) => {
      const p = yInWorld(y) ? viewOf(x, z) : null;
      return p === null ? -1 : simGenerated(store, generatedAt(p, x, y, z), x, y, z);
    },
    cave: (x, y, z) => viewOf(x, z)?.cave(x & 15, y, z & 15) ?? 0,
  };
}

/**
 * Puts the generated value in `written` for each voxel of the valid batch whose fluid comes back (`fluidReturns`, SP7e
 * spec §6.4). A voxel is asked for once, by its last edit, whose value is the one the batch leaves; `inBatch` holds the
 * batch's values by `packedPos` (null for a batch of one). Without the `standingClass` hook every class is unknown.
 * Answers the batch's refusal, `'regenerating'` as `fluidReturns` says, or null.
 */
function returnFluid(
  store: VoxelStore, edits: readonly Edit[], written: Uint32Array, rules: Uint8Array, inBatch: ReadonlyMap<number, number> | null, hooks?: EditHooks,
): EditRefusal | null {
  /** The edits that ask and are their voxel's last. */
  const ks: number[] = [];
  const seen = new Set<number>();
  for (let k = edits.length - 1; k >= 0; k--) {
    const { x, y, z } = edits[k]!;
    const key = packedPos(x, y, z);
    if (seen.has(key)) continue;
    seen.add(key);
    if (rules[k] !== 0) ks.push(k);
  }
  const g = generatedRead(store);
  const back = fluidReturns({
    n: ks.length,
    x: Int32Array.from(ks, (k) => edits[k]!.x),
    y: Int32Array.from(ks, (k) => edits[k]!.y),
    z: Int32Array.from(ks, (k) => edits[k]!.z),
    rules: Uint8Array.from(ks, (k) => rules[k]!),
  }, {
    value: (x, y, z) => {
      const own = inBatch?.get(packedPos(x, y, z));
      if (own !== undefined) return own;
      const block = store.blockAt(x, y, z);
      return block < 0 ? -1 : (block << 8) | store.fluidAt(x, y, z);
    },
    generated: g.value,
    ownSpring: (x, y, z) => springOwnVoxel(g, x, y, z),
    standingClass: (x, y, z) => hooks?.standingClass?.(x, y, z) ?? CLASS_MISSING,
  });
  if (back === 'regenerating') return back;
  for (let i = 0; i < ks.length; i++) {
    const e = edits[ks[i]!]!;
    if (back[i] === 1) written[ks[i]!] = g.value(e.x, e.y, e.z);
  }
  return null;
}

/**
 * What the gather-take reads (SP7d spec §9.3): a voxel's value (`state << 8 | fluid`), the class of the fluid it holds
 * now (`CLASS_FINITE`, `CLASS_PERMANENT` or `CLASS_MISSING`), and whether every column of (cx, cz)'s 3 × 3 is Published
 * (in `applyEdits`, also (cx, cz)'s generated view retained, so its entry can be computed).
 */
export interface GatherRead {
  value(x: number, y: number, z: number): number;
  currentClass(x: number, y: number, z: number): number;
  published3x3(cx: number, cz: number): boolean;
}

/**
 * A take's gather (SP7d spec §9.3): `pos` holds x, y, z per gathered voxel in take order, `before` and `written` each
 * one's value before and after the take, `eighths` the eighths taken in all, the aimed voxel's included (0 when nothing
 * is gathered).
 */
export interface GatherPlan {
  readonly pos: Int32Array;
  readonly before: Uint32Array;
  readonly written: Uint32Array;
  readonly eighths: number;
}

/** The walk's steps in take order among one voxel's neighbours (§9.3): +y, −x, +x, −z, +z, −y (x, y, z each). */
const GATHER_STEPS = [0, 1, 0, -1, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 1, 0, -1, 0] as const;
/** The side of the cube around the aimed voxel that holds the walk's radius-`GATHER_RADIUS` diamond. */
const GATHER_SIDE = 2 * GATHER_RADIUS + 1;

/**
 * The empty bucket's gather-take at (x, y, z) (SP7d spec §9.3, D5, D23): empty (`eighths` 0) unless the aimed voxel
 * holds water or lava of class `CLASS_FINITE` below 8/8 (n0 eighths). Otherwise a FIFO BFS from the aimed voxel, each
 * voxel's neighbours in the order +y, −x, +x, −z, +z, −y (so the take order is by BFS distance, then that order), steps
 * only into voxels within Manhattan distance `GATHER_RADIUS` of the aimed one whose column's 3 × 3 is Published and that
 * hold the aimed voxel's fluid (SP7e spec §7.6) of class `CLASS_FINITE` (never through the other fluid, permanent
 * fluid, a missing class or a column skipped as not Published). It takes whole volumes in take order until 8 − n0 more
 * eighths are taken, from at most `GATHER_MAX_VOXELS − 1` voxels: a whole one is written `state << 8` (its block state
 * kept, no fluid); the last may be partial, m held and k taken, written finite with m − k eighths, not falling, bit 6
 * clear (the sim fixes its falling bit). The aimed voxel itself is the edit's (`editedValue`), not listed.
 */
export function gatherPlan(read: GatherRead, x: number, y: number, z: number): GatherPlan {
  const f0 = read.value(x, y, z) & 0xFF;
  const n0 = volumeOf(f0);
  const type = fluidType(f0);
  if (n0 === 0 || n0 >= 8 || read.currentClass(x, y, z) !== CLASS_FINITE) {
    return { pos: new Int32Array(0), before: new Uint32Array(0), written: new Uint32Array(0), eighths: 0 };
  }
  const most = GATHER_MAX_VOXELS - 1;
  const pos: number[] = [];
  const before: number[] = [];
  const written: number[] = [];
  /** The cube's cells already met, `((dx + R) · S + dy + R) · S + dz + R`. */
  const seen = new Uint8Array(GATHER_SIDE ** 3);
  seen[((GATHER_RADIUS * GATHER_SIDE + GATHER_RADIUS) * GATHER_SIDE) + GATHER_RADIUS] = 1;
  /** The FIFO queue, x, y, z per voxel: the aimed one, then each gathered one as it is taken. */
  const queue: number[] = [x, y, z];
  let need = 8 - n0;
  for (let q = 0; q < queue.length && need > 0 && written.length < most; q += 3) {
    for (let d = 0; d < GATHER_STEPS.length && need > 0 && written.length < most; d += 3) {
      const nx = queue[q]! + GATHER_STEPS[d]!;
      const ny = queue[q + 1]! + GATHER_STEPS[d + 1]!;
      const nz = queue[q + 2]! + GATHER_STEPS[d + 2]!;
      if (Math.abs(nx - x) + Math.abs(ny - y) + Math.abs(nz - z) > GATHER_RADIUS || !yInWorld(ny)) continue;
      const cell = ((nx - x + GATHER_RADIUS) * GATHER_SIDE + ny - y + GATHER_RADIUS) * GATHER_SIDE + nz - z + GATHER_RADIUS;
      if (seen[cell] !== 0) continue;
      seen[cell] = 1;
      if (!read.published3x3(nx >> 4, nz >> 4)) continue;
      const v = read.value(nx, ny, nz);
      const f = v & 0xFF;
      if (fluidType(f) !== type || read.currentClass(nx, ny, nz) !== CLASS_FINITE) continue;
      const m = volumeOf(f);
      const k = Math.min(m, need);
      need -= k;
      const state = v >>> 8;
      pos.push(nx, ny, nz);
      before.push(v);
      written.push(k === m ? state << 8 : ((state << 8) | packFluid(type, 8 - (m - k), false, false, true)) >>> 0);
      queue.push(nx, ny, nz);
    }
  }
  return { pos: Int32Array.from(pos), before: Uint32Array.from(before), written: Uint32Array.from(written), eighths: 8 - need };
}

/** Adds column (cx, cz) to `set` and the neighbours that `edges` (`EDGE_*` bits) face. */
function addWithEdges(set: Set<number>, cx: number, cz: number, edges: number): void {
  set.add(colKey(cx, cz));
  if ((edges & EDGE_W) !== 0) set.add(colKey(cx - 1, cz));
  if ((edges & EDGE_E) !== 0) set.add(colKey(cx + 1, cz));
  if ((edges & EDGE_N) !== 0) set.add(colKey(cx, cz - 1));
  if ((edges & EDGE_S) !== 0) set.add(colKey(cx, cz + 1));
  if ((edges & EDGE_NW) !== 0) set.add(colKey(cx - 1, cz - 1));
  if ((edges & EDGE_NE) !== 0) set.add(colKey(cx + 1, cz - 1));
  if ((edges & EDGE_SW) !== 0) set.add(colKey(cx - 1, cz + 1));
  if ((edges & EDGE_SE) !== 0) set.add(colKey(cx + 1, cz + 1));
}

/** The `EDGE_*` bits of block column (lx, lz): the borders and corners of its column it lies on. */
function edgesOf(lx: number, lz: number): number {
  let e = lx === 0 ? EDGE_W : lx === 15 ? EDGE_E : 0;
  if (lz === 0) e |= EDGE_N | (lx === 0 ? EDGE_NW : lx === 15 ? EDGE_NE : 0);
  else if (lz === 15) e |= EDGE_S | (lx === 0 ? EDGE_SW : lx === 15 ? EDGE_SE : 0);
  return e;
}

/**
 * The block pool's headroom a batch of more than `SUB_BATCH` edits needs before any write (SP5c spec §3.2, D21): above
 * one sub-batch's measured worst case (a maximum paste of `paste.maxLit`'s content written y ascending, or its undo:
 * 512 block slots in limbo; SP5c Task 3, Node).
 */
export const HEADROOM_BLOCK_SLOTS = 4096;
/** The byte pool's headroom such a batch needs (the same worst case: 2,024 byte slots in limbo). */
export const HEADROOM_BYTE_SLOTS = 8192;

/** A pool's headroom (SP5c spec §3.2): its free slots plus the slots it can still grow by. */
export function headroom(pool: SlabPool): number {
  return pool.freeCount() + pool.maxSlots - pool.slotCount();
}

/**
 * The section writer (SP7c §5.6, D22): `applyEdits`' writes, shared with the tick commit. It holds the columns' edit
 * writers between publishes, the dirty set (§2.6) and the relights' time, and records no DiffStore entry (its caller
 * does). Called inside a read section; `publishAll` or `rollback` ends each run of writes.
 */
export interface SectionWriter {
  /**
   * Writes voxels `idx[0 … n)` (indices in section `sy` of column (cx, cz)) with `values[0 … n)` at once (SP5c D28's
   * lever 4): the section through scratch with every voxel set, one `replaceBlocks`, the diff flag, each written block
   * column's heightmaps from its old heights (from the highest voxel), and one `relightMany` of the 3 × 3 seeded from
   * every written voxel (its value before the section write) and every written light column (≤ 4,096 seeds, one
   * section), with its light write-back. The result equals writing them one at a time: the light is a function of the
   * blocks, and every relight starts from light that matches the blocks before it. A voxel listed twice keeps its
   * last value. The dirty set gains the columns before the write, so a rollback remeshes what a MESH may have read.
   */
  write(cx: number, cz: number, sy: number, idx: Int32Array, values: Uint32Array, n: number): void;
  /**
   * Writes `value` at world voxel (x, y, z) (§2.2): the section through scratch, `replaceBlocks`, the diff flag, the
   * heightmaps from the old heights and the single-seed relight of the 3 × 3 with its light write-back; the
   * compensating pass's path.
   */
  writeOne(x: number, y: number, z: number, value: number): void;
  /** Publishes, once each in opening order, and forgets the writers opened since the last `publishAll` or `rollback`. */
  publishAll(): void;
  /**
   * Undoes the writes since the last `publishAll` or `rollback`: their writers rolled back (no allocation), the
   * heightmaps of every block column handed to `write`/`writeOne` since rescanned whole (recorded before the write;
   * an unwritten column's heights stay as they are), then each column whose block or light write began has that
   * version bumped after the restore, so a MESH that read the replaced slots holds the old versions and is dropped
   * (SP5a §2.1).
   */
  rollback(): void;
  /** Every column whose padded view holds a changed voxel, over the writer's life (§2.6). */
  readonly dirty: Set<number>;
  /** The relights' time on `now`'s clock, summed over the writer's life. */
  relightMs: number;
}

/** A section writer over `store` with the scratch `s`, timing its relights on `now` (SP7c §5.6, D22). */
export function createSectionWriter(store: VoxelStore, s: EditScratch, now: () => number): SectionWriter {
  /** The writers reopened since the last `publishAll` or `rollback` (each published once). */
  const opened: EditWriter[] = [];
  /** Those whose block or light writes began: their versions are bumped on a rollback. */
  const wroteBlocks: EditWriter[] = [];
  const wroteLight: EditWriter[] = [];
  /** The world block columns (x, z) handed to `write`/`writeOne` since then: their heightmaps rescanned on a rollback. */
  const colX: number[] = [];
  const colZ: number[] = [];
  const open = (cx: number, cz: number): EditWriter => {
    const w = store.reopenPublished(cx, cz);
    if (!opened.includes(w)) opened.push(w);
    return w;
  };
  const forget = (): void => {
    opened.length = 0;
    wroteBlocks.length = 0;
    wroteLight.length = 0;
    colX.length = 0;
    colZ.length = 0;
  };
  /**
   * The relight `report` of the 3 × 3 around (cx, cz) into the dirty set (each column with a changed section, and the
   * neighbours its border and corner bits face), then each section whose light changed written back.
   */
  const writeBack = (cx: number, cz: number, report: RelightReport): void => {
    const cache = s.cache;
    for (let c = 0; c < COLUMNS; c++) {
      if (report.sections[c] !== 0 || report.edges[c] !== 0) addWithEdges(writer.dirty, cx + (c % 3) - 1, cz + ((c / 3) | 0) - 1, report.edges[c]!);
    }
    for (let m = 0; m < cache.copiedCount(); m++) {
      const key = cache.copiedAt(m);
      const c = (key / SECTIONS) | 0;
      const ly = key - c * SECTIONS;
      if (((report.sections[c]! >>> ly) & 1) === 0) continue;
      const lw = open(cx + (c % 3) - 1, cz + ((c / 3) | 0) - 1);
      if (!wroteLight.includes(lw)) wroteLight.push(lw);
      lw.replaceLight(ly, cache.copy(key));
    }
  };
  const writer: SectionWriter = {
    dirty: new Set<number>(),
    relightMs: 0,
    writeOne(x, y, z, value) {
      colX.push(x);
      colZ.push(z);
      const cx = x >> 4;
      const cz = z >> 4;
      const lx = x & 15;
      const lz = z & 15;
      const sy = (y + 64) >> 4;
      const idx = (((y + 64) & 15) << 8) | (lz << 4) | lx;
      const w = open(cx, cz);
      const f = store.final(cx, cz)!;
      const oldState = f.block(lx, y, lz);
      const oldFluid = f.fluid(lx, y, lz);
      // The section into scratch, the voxel set.
      const b = f.sectionBlocks(sy);
      const fl = f.sectionFluid(sy);
      if (typeof b === 'number') s.blocks.fill(b);
      else s.blocks.set(b);
      if (typeof fl === 'number') s.fluid.fill(fl);
      else s.fluid.set(fl);
      s.blocks[idx] = value >>> 8;
      s.fluid[idx] = value & 0xFF;
      // The old heights, before the write (raw aux values, y + 1).
      const aux = w.aux();
      const at = (lz << 4) | lx;
      const oldLb = aux.lightBlocking[at]!;
      const fromY = Math.min(319, Math.max(y, aux.worldSurface[at]! - 1, aux.oceanFloor[at]! - 1, aux.motionBlocking[at]! - 1, oldLb - 1));
      // The edited column and the neighbours whose ring holds the voxel.
      addWithEdges(writer.dirty, cx, cz, edgesOf(lx, lz));
      if (!wroteBlocks.includes(w)) wroteBlocks.push(w);
      w.replaceBlocks(sy, s.blocks, s.fluid);
      w.setDiffFlag();
      patchHeightmaps(f.block, f.fluid, aux, lx, lz, fromY);

      // Relight the 3 × 3 (D19), then write back each section whose light changed.
      const r0 = now();
      s.cache.open(store, cx, cz);
      writeBack(cx, cz, relight(s.cache, s.relight, ((y + ROW0) * W + 16 + lz) * W + 16 + lx, { state: oldState, fluid: oldFluid, lightBlocking: oldLb + ROW0 }));
      writer.relightMs += now() - r0;
    },
    write(cx, cz, sy, idx, values, n) {
      const w = open(cx, cz);
      const f = store.final(cx, cz)!;
      const b = f.sectionBlocks(sy);
      const fl = f.sectionFluid(sy);
      if (typeof b === 'number') s.blocks.fill(b);
      else s.blocks.set(b);
      if (typeof fl === 'number') s.fluid.fill(fl);
      else s.fluid.set(fl);
      const aux = w.aux();
      const seeds = s.seeds;
      const y0 = (sy << 4) - 64;
      seeds.n = 0;
      seeds.cols = 0;
      let nTouched = 0;
      try {
        for (let j = 0; j < n; j++) {
          const i = idx[j]!;
          const lx = i & 15;
          const lz = (i >> 4) & 15;
          const y = y0 + (i >> 8);
          const at = (lz << 4) | lx;
          if (s.seen[i] === 0) {
            // The voxel's value before the section write (its first write here).
            s.seen[i] = 1;
            const k = seeds.n++;
            seeds.at[k] = ((y + ROW0) * W + 16 + lz) * W + 16 + lx;
            seeds.state[k] = s.blocks[i]!;
            seeds.fluid[k] = s.fluid[i]!;
          }
          if (s.fromY[at] === -1000) {
            // The block column's old heights, before the write (raw aux values, y + 1), as `writeOne` takes them.
            const oldLb = aux.lightBlocking[at]!;
            s.fromY[at] = Math.min(319, Math.max(y, aux.worldSurface[at]! - 1, aux.oceanFloor[at]! - 1, aux.motionBlocking[at]! - 1, oldLb - 1));
            s.touched[nTouched++] = at;
            colX.push((cx << 4) | lx);
            colZ.push((cz << 4) | lz);
            const c = seeds.cols++;
            seeds.col[c] = (16 + lz) * W + 16 + lx;
            seeds.colLb[c] = oldLb + ROW0;
          } else if (y > s.fromY[at]!) s.fromY[at] = Math.min(319, y);
          const value = values[j]!;
          s.blocks[i] = value >>> 8;
          s.fluid[i] = value & 0xFF;
          addWithEdges(writer.dirty, cx, cz, edgesOf(lx, lz));
        }
        if (!wroteBlocks.includes(w)) wroteBlocks.push(w);
        w.replaceBlocks(sy, s.blocks, s.fluid);
        w.setDiffFlag();
        for (let t = 0; t < nTouched; t++) {
          const at = s.touched[t]!;
          patchHeightmaps(f.block, f.fluid, aux, at & 15, at >> 4, s.fromY[at]!);
        }

        // Relight the 3 × 3 once (D28's lever 4), then write back each section whose light changed.
        const r0 = now();
        s.cache.open(store, cx, cz);
        writeBack(cx, cz, relightMany(s.cache, s.relight, seeds));
        writer.relightMs += now() - r0;
      } finally {
        for (let j = 0; j < n; j++) s.seen[idx[j]!] = 0;
        for (let t = 0; t < nTouched; t++) s.fromY[s.touched[t]!] = -1000;
      }
    },
    publishAll() {
      for (const w of opened) w.publish();
      forget();
    },
    rollback() {
      for (const w of opened) w.rollback();
      for (let k = 0; k < colX.length; k++) {
        const x = colX[k]!;
        const z = colZ[k]!;
        const w = store.reopenPublished(x >> 4, z >> 4);
        const f = store.final(x >> 4, z >> 4)!;
        patchHeightmaps(f.block, f.fluid, w.aux(), x & 15, z & 15, 319);
      }
      const table = store.table;
      for (const w of wroteBlocks) table.bumpBlockVersion(table.find(w.cx, w.cz));
      for (const w of wroteLight) table.bumpLightVersion(table.find(w.cx, w.cz));
      forget();
    },
  };
  return writer;
}

/**
 * `applyEdits`' hooks. `beforeEdit(k)` runs before edit k's write (the test seam of SP5c spec §3.2; production passes
 * none). SP7c (spec §6.1, §3.2; SP7e spec §6.2; the sim handler's): `written(b)` is called once, after the batch is
 * accepted whole, outside the read section, with the voxels it changed (`changedVoxels`), a click's, a paste's, a
 * cut's or a move's alike (SP7e spec §6.1); not at all when there is none, nor for a refused or rolled-back batch;
 * `standingClass(x, y, z)`, asked during validation inside the read section, answers the class of the generated source
 * standing at (x, y, z), beside a voxel that a click or a tool empties (`fluidReturns`, SP7e spec §6.4; absent, every
 * class is `CLASS_MISSING`); `currentClass(x, y, z)`, asked there too, the class of the water or lava voxel (x, y, z)
 * holds now (`CLASS_FINITE`, `CLASS_PERMANENT` or `CLASS_MISSING`; the sim handler's `voxelClass` over the store), which
 * a take reads (`validate`; absent, every take removes).
 */
export interface EditHooks {
  beforeEdit?(k: number): void;
  written?(b: EditedVoxels): void;
  standingClass?(x: number, y: number, z: number): number;
  currentClass?(x: number, y: number, z: number): number;
}

/**
 * The voxels an accepted batch changed, for the `written` hook (SP7e spec §6.2): those of the edits that wrote
 * another value than the one they replaced, in edit order, then the voxels a take gathered (SP7d spec §9.3), in take
 * order. A voxel that comes twice stays once, where it first came, with what it held then.
 */
function changedVoxels(edits: readonly Edit[], prevValue: Uint32Array, written: Uint32Array, plan: GatherPlan): EditedVoxels {
  const most = edits.length + plan.written.length;
  const x = new Int32Array(most);
  const y = new Int32Array(most);
  const z = new Int32Array(most);
  const before = new Uint32Array(most);
  let n = 0;
  /** The voxels added, by `packedPos`; a batch of one needs none. */
  const seen = most > 1 ? new Set<number>() : null;
  const add = (vx: number, vy: number, vz: number, was: number): void => {
    if (seen !== null) {
      const key = packedPos(vx, vy, vz);
      if (seen.has(key)) return;
      seen.add(key);
    }
    x[n] = vx;
    y[n] = vy;
    z[n] = vz;
    before[n++] = was;
  };
  for (let k = 0; k < edits.length; k++) {
    const e = edits[k]!;
    if (written[k] !== prevValue[k]) add(e.x, e.y, e.z, prevValue[k]!);
  }
  for (let i = 0; i < plan.written.length; i++) add(plan.pos[3 * i]!, plan.pos[3 * i + 1]!, plan.pos[3 * i + 2]!, plan.before[i]!);
  return { n, x, y, z, before };
}

/**
 * Applies a batch of edits (§2.1, §2.2), validated whole first, then written in sub-batches of `SUB_BATCH` with a
 * drain between them (SP5c D21), all or nothing; see the module comment. Called outside any read section (the drain
 * needs depth 0). `now` is the clock behind `relightMs` (the relights' sum), `subBatchMaxMs` (the longest sub-batch)
 * and `editMs` (the whole call); `hooks` as `EditHooks` says. Each edit writes `editedValue`'s value (SP7c §6.2, §6.3);
 * a `looseFluid` or `still` edit whose value is the one it replaces (a bucket poured into water, a cut of a spring's own
 * voxel or of an endless lava pool) writes nothing, its entry kept.
 * A batch of exactly one take (`bucket: 'take'`) with the `currentClass` hook gathers (`gatherPlan`, SP7d spec §9.3):
 * see the module comment; a longer batch, or no `currentClass` hook, gathers nothing.
 */
export function applyEdits(
  store: VoxelStore, diffs: DiffStore, s: EditScratch, edits: readonly Edit[], now: () => number, hooks?: EditHooks,
): EditResult {
  const t0 = now();
  const n = edits.length;
  const prev = new Uint32Array(n);
  const next = new Uint32Array(n);
  /** The voxel value each edit replaces, from validation (SP5c D20): what the compensating pass writes back. */
  const prevValue = new Uint32Array(n);
  /** The value each edit writes, from validation (`editedValue`, SP7c §6.2, §6.3). */
  const written = new Uint32Array(n);
  /** The batch's writes, its dirty set and its relights' time (SP7c §5.6, D22). */
  const writer = createSectionWriter(store, s, now);
  /** Each edited column's `diffs.has` before the batch (D20's entry changes), gathered once the batch is valid. */
  const had = new Map<number, boolean>();
  let refused: EditRefusal | null = null;
  let limboMax = 0;
  let subBatchMaxMs = 0;
  /** Inside this call's read section (false only between a drain's `exitRead` and `enterRead`). */
  let reading = false;
  /** A sub-batch's end (SP5c spec §3.2): its retires still wait in this thread's limbo until the drain. */
  const endSubBatch = (ts: number): void => {
    limboMax = Math.max(limboMax, store.limboCount(store.thread));
    subBatchMaxMs = Math.max(subBatchMaxMs, now() - ts);
  };
  /** The drain between sub-batches: the read section ended and entered again (reclaimed only at depth 0). */
  const drain = (): void => {
    reading = false;
    store.exitRead();
    store.enterRead();
    reading = true;
  };
  /** Edit k's DiffStore entry set to `prev[k]`, its entry before the batch (a rollback's and the compensating pass's). */
  const restoreEntry = (k: number): void => {
    const e = edits[k]!;
    const sy = (e.y + 64) >> 4;
    const idx = (((e.y + 64) & 15) << 8) | ((e.z & 15) << 4) | (e.x & 15);
    if (prev[k] === NO_ENTRY) diffs.remove(e.x >> 4, e.z >> 4, sy, idx);
    else diffs.set(e.x >> 4, e.z >> 4, sy, idx, prev[k]!);
  };
  /**
   * The compensating pass (SP5c spec §3.2): after a `StoreFull` in the sub-batch starting at `s0` was rolled back and
   * drained, sub-batches s0/SUB_BATCH − 1 … 0 are undone, each edit in reverse order with the value it replaced (the
   * same write and relight) and its entry set from `prev` (never the per-edit rule, so an entry that equalled the
   * generated value before the batch is restored, not removed), each sub-batch published and drained. The diff flag
   * stays set. A throw here rolls back its own sub-batch and propagates (INTERNAL: the sim's failure, the last resort).
   */
  const compensate = (s0: number): void => {
    for (let j = s0 - 1; j >= 0; j -= SUB_BATCH) {
      const lo = Math.max(0, j - SUB_BATCH + 1);
      const ts = now();
      try {
        for (let i = j; i >= lo; i--) {
          const e = edits[i]!;
          writer.writeOne(e.x, e.y, e.z, prevValue[i]!);
          restoreEntry(i);
        }
        writer.publishAll();
      } catch (err) {
        writer.rollback();
        throw err;
      }
      endSubBatch(ts);
      drain();
    }
  };

  /** The gather-take's plan (SP7d spec §9.3, D23): empty unless the batch is one take that gathers. */
  let plan: GatherPlan = { pos: new Int32Array(0), before: new Uint32Array(0), written: new Uint32Array(0), eighths: 0 };
  /** Each gathered voxel's DiffStore entry before and after it, as `prev` and `next`. */
  let gatheredPrev = new Uint32Array(0);
  let gatheredNext = new Uint32Array(0);
  /** Per gathered voxel: 1 once its entry was recorded (a rollback restores it from `gatheredPrev`). */
  let gRecorded = new Uint8Array(0);
  /** Whether edit k, a click's or a tool's, leaves its voxel as it is: nothing is written and its entry stays. */
  const leaves = (k: number): boolean => written[k] === prevValue[k] && (edits[k]!.looseFluid === true || edits[k]!.still === true);

  store.enterRead();
  reading = true;
  try {
    refused = validate(store, edits, prevValue, written, hooks);
    // The headroom check (SP5c spec §3.2): a batch that may need more than one sub-batch's slots is refused whole when
    // either pool could not hold one more sub-batch's worst case.
    if (refused === null && n > SUB_BATCH
      && (headroom(store.blockPool) < HEADROOM_BLOCK_SLOTS || headroom(store.bytePool) < HEADROOM_BYTE_SLOTS)) refused = 'full';
    const currentClass = hooks?.currentClass?.bind(hooks);
    if (refused === null && n === 1 && edits[0]!.bucket === 'take' && currentClass !== undefined) {
      // The gather-take (SP7d spec §9.3, D23), read inside the read section before any write. A voxel whose entry
      // cannot be computed (its column's generated view gone) is skipped like a non-Published one.
      const e = edits[0]!;
      plan = gatherPlan({
        value: (x, y, z) => (store.blockAt(x, y, z) << 8) | store.fluidAt(x, y, z),
        currentClass,
        published3x3: (cx, cz) => {
          for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (!published(store, cx + dx, cz + dz)) return false;
          return store.generated(cx, cz) !== null;
        },
      }, e.x, e.y, e.z);
      gatheredPrev = new Uint32Array(plan.written.length);
      gatheredNext = new Uint32Array(plan.written.length);
      gRecorded = new Uint8Array(plan.written.length);
    }
    const gn = plan.written.length;
    if (refused === null) {
      for (const e of edits) {
        const key = colKey(e.x >> 4, e.z >> 4);
        if (!had.has(key)) had.set(key, diffs.has(e.x >> 4, e.z >> 4));
      }
      for (let i = 0; i < gn; i++) {
        const gcx = plan.pos[3 * i]! >> 4;
        const gcz = plan.pos[3 * i + 2]! >> 4;
        const key = colKey(gcx, gcz);
        if (!had.has(key)) had.set(key, diffs.has(gcx, gcz));
      }
      /** The sub-batch's edits by section (D28's lever 4). */
      const groupOf = new Map<number, number>();
      const most = Math.min(n, SUB_BATCH);
      const head = new Int32Array(most);
      const tail = new Int32Array(most);
      const link = new Int32Array(most);
      const ks = new Int32Array(most);
      /** A section group's voxel indices and values, as the writer takes them. */
      const groupIdx = new Int32Array(most);
      const groupValues = new Uint32Array(most);
      const order = new Int32Array(most);
      for (let s0 = 0; s0 < n; s0 += SUB_BATCH) {
        const end = Math.min(s0 + SUB_BATCH, n);
        const ts = now();
        /**
         * How many entries were recorded (`order[0 … recorded)`, the edits in the order their entries were set, each
         * section's after its write); the writer rescans the heightmaps of the block columns it was handed.
         */
        let recorded = 0;
        try {
          // The sub-batch's sections, in the order of each one's first edit; within one, the batch's order.
          groupOf.clear();
          let groups = 0;
          for (let k = s0; k < end; k++) {
            const e = edits[k]!;
            const key = colKey(e.x >> 4, e.z >> 4) * SECTIONS + ((e.y + 64) >> 4);
            const g = groupOf.get(key);
            link[k - s0] = -1;
            if (g === undefined) {
              groupOf.set(key, groups);
              head[groups] = tail[groups] = k - s0;
              groups++;
            } else {
              link[tail[g]!] = k - s0;
              tail[g] = k - s0;
            }
          }
          for (let g = 0; g < groups; g++) {
            /** The group's edits (`ks[0 … nk)`) and the voxels handed to the writer (`groupIdx`, `groupValues` [0 … nw)). */
            let nk = 0;
            let nw = 0;
            for (let j = head[g]!; j !== -1; j = link[j]!) {
              const k = s0 + j;
              hooks?.beforeEdit?.(k);
              const e = edits[k]!;
              ks[nk++] = k;
              // A bucket poured into water (SP7c §6.2), a cut of a spring's own voxel (SP7e §6.4).
              if (leaves(k)) continue;
              groupIdx[nw] = (((e.y + 64) & 15) << 8) | ((e.z & 15) << 4) | (e.x & 15);
              groupValues[nw++] = written[k]!;
            }
            const e0 = edits[ks[0]!]!;
            if (nw > 0) writer.write(e0.x >> 4, e0.z >> 4, (e0.y + 64) >> 4, groupIdx, groupValues, nw);
            for (let j = 0; j < nk; j++) {
              const k = ks[j]!;
              const e = edits[k]!;
              const cx = e.x >> 4;
              const cz = e.z >> 4;
              const sy = (e.y + 64) >> 4;
              const idx = (((e.y + 64) & 15) << 8) | ((e.z & 15) << 4) | (e.x & 15);
              if (leaves(k)) {
                prev[k] = next[k] = diffs.get(cx, cz, sy, idx);
                continue;
              }
              const value = written[k]!;
              // Read for a revert too: a move's may write something else (SP7e §6.4).
              const generated = generatedAt(store.generated(cx, cz)!, e.x, e.y, e.z);
              // The DiffStore (D20, `entryFor`): a value equal to the generated one removes the entry.
              prev[k] = diffs.get(cx, cz, sy, idx);
              const entry = entryFor(value, generated, false);
              if (entry === NO_ENTRY) diffs.remove(cx, cz, sy, idx);
              else diffs.set(cx, cz, sy, idx, entry);
              next[k] = diffs.get(cx, cz, sy, idx);
              order[recorded++] = k;
            }
          }
          // The gathered voxels (SP7d spec §9.3, D23; only a one-edit batch gathers, so this is its one sub-batch):
          // after the edit, through the same writer, a section at a time in the order of each section's first voxel
          // (within one, take order), each section's entries by the per-edit rule after its write.
          if (gn > 0) {
            const gDone = new Uint8Array(gn);
            const gIdx = new Int32Array(gn);
            const gValues = new Uint32Array(gn);
            const gOf = new Int32Array(gn);
            for (let i = 0; i < gn; i++) {
              if (gDone[i] !== 0) continue;
              const cx = plan.pos[3 * i]! >> 4;
              const cz = plan.pos[3 * i + 2]! >> 4;
              const sy = (plan.pos[3 * i + 1]! + 64) >> 4;
              let nw = 0;
              for (let j = i; j < gn; j++) {
                const gx = plan.pos[3 * j]!;
                const gy = plan.pos[3 * j + 1]!;
                const gz = plan.pos[3 * j + 2]!;
                if (gDone[j] !== 0 || gx >> 4 !== cx || gz >> 4 !== cz || (gy + 64) >> 4 !== sy) continue;
                gDone[j] = 1;
                gIdx[nw] = (((gy + 64) & 15) << 8) | ((gz & 15) << 4) | (gx & 15);
                gValues[nw] = plan.written[j]!;
                gOf[nw++] = j;
              }
              writer.write(cx, cz, sy, gIdx, gValues, nw);
              const p = store.generated(cx, cz)!;
              for (let t = 0; t < nw; t++) {
                const j = gOf[t]!;
                const idx = gIdx[t]!;
                gatheredPrev[j] = diffs.get(cx, cz, sy, idx);
                gRecorded[j] = 1;
                const entry = entryFor(gValues[t]!, generatedAt(p, plan.pos[3 * j]!, plan.pos[3 * j + 1]!, plan.pos[3 * j + 2]!), false);
                if (entry === NO_ENTRY) diffs.remove(cx, cz, sy, idx);
                else diffs.set(cx, cz, sy, idx, entry);
                gatheredNext[j] = diffs.get(cx, cz, sy, idx);
              }
            }
          }
          writer.publishAll();
        } catch (err) {
          // Any throw after validation runs the same recovery over its own sub-batch (SIM-2): its writers, heightmaps
          // and entries (in reverse, from `prev`), loops limited to this sub-batch, so the published ones stay intact.
          writer.rollback();
          for (let j = gn - 1; j >= 0; j--) {
            if (gRecorded[j] === 0) continue;
            const gx = plan.pos[3 * j]!;
            const gy = plan.pos[3 * j + 1]!;
            const gz = plan.pos[3 * j + 2]!;
            const idx = (((gy + 64) & 15) << 8) | ((gz & 15) << 4) | (gx & 15);
            if (gatheredPrev[j] === NO_ENTRY) diffs.remove(gx >> 4, gz >> 4, (gy + 64) >> 4, idx);
            else diffs.set(gx >> 4, gz >> 4, (gy + 64) >> 4, idx, gatheredPrev[j]!);
          }
          for (let j = recorded - 1; j >= 0; j--) restoreEntry(order[j]!);
          if (!(err instanceof StoreFull)) throw err;
          // A StoreFull (another thread took the headroom after the check) refuses the batch: the rolled-back slots
          // drained, then the published sub-batches undone by the compensating pass, so the batch stays all or nothing.
          refused = 'full';
          endSubBatch(ts);
          if (s0 > 0) {
            drain();
            compensate(s0);
          }
          break;
        }
        endSubBatch(ts);
        // The drain between sub-batches; the last sub-batch's `exitRead` is the `finally`'s.
        if (end < n) drain();
      }
    }
    if (refused !== null) {
      for (let k = 0; k < n; k++) {
        const e = edits[k]!;
        prev[k] = next[k] = diffs.get(e.x >> 4, e.z >> 4, (e.y + 64) >> 4, (((e.y + 64) & 15) << 8) | ((e.z & 15) << 4) | (e.x & 15));
      }
    }
  } finally {
    if (reading) store.exitRead();
  }
  // SP7c §6.1, SP7e §6.2: the accepted batch's changed voxels.
  if (refused === null && hooks?.written !== undefined) {
    const changed = changedVoxels(edits, prevValue, written, plan);
    if (changed.n > 0) hooks.written(changed);
  }
  // A refused batch left the DiffStore as it found it: no change to report.
  const added: number[] = [];
  const removed: number[] = [];
  if (refused === null) {
    for (const [key, before] of had) {
      const after = diffs.has(colKeyCx(key), colKeyCz(key));
      if (after && !before) added.push(key);
      else if (before && !after) removed.push(key);
    }
  }
  // What a single take gave (SP7e §7.7): a full voxel gathers nothing (`plan.eighths` 0), so its own volume counts.
  const gave = n === 1 && edits[0]!.bucket === 'take' && (refused === null || refused === 'permanent');
  const met = gave ? prevValue[0]! & 0xFF : NO_FLUID;
  return {
    prev,
    next,
    dirty: Float64Array.from(writer.dirty),
    entryAdded: Float64Array.from(added),
    entryRemoved: Float64Array.from(removed),
    refused,
    relightMs: writer.relightMs,
    editMs: now() - t0,
    limboMax,
    subBatchMaxMs,
    // A refused batch gathers nothing.
    gathered: refused === null ? plan.pos : new Int32Array(0),
    gatheredPrev: refused === null ? gatheredPrev : new Uint32Array(0),
    gatheredNext: refused === null ? gatheredNext : new Uint32Array(0),
    takenFluid: fluidType(met),
    takenEighths: !gave ? 0 : refused === 'permanent' ? 8 : Math.max(volumeOf(met), plan.eighths),
  };
}

/** Column (cx, cz)'s entries for D's overlay (§2.5), in fresh arrays, or null when it holds none (ruling R9). */
export function readDiff(diffs: DiffStore, cx: number, cz: number): ColumnDiff | null {
  return diffs.columnDiff(cx, cz);
}

/**
 * A box's voxels as the sim read them (SP5c spec §3.3): `values` each cell's `state << 8 | fluid`, `generated` its
 * generated value (`generatedAt`'s, with `gen`; else null), in index order `(y · d + z) · w + x`, fresh
 * (transferable); or both null with `why` `'outside'` (a cell outside the world) or `'unloaded'` (a column not
 * Published, or with `gen` its proto gone).
 */
export interface VolumeRead {
  readonly values: Uint32Array | null;
  readonly generated: Uint32Array | null;
  readonly why: 'outside' | 'unloaded' | null;
}

const OUTSIDE: VolumeRead = Object.freeze({ values: null, generated: null, why: 'outside' });
const UNLOADED: VolumeRead = Object.freeze({ values: null, generated: null, why: 'unloaded' });

/**
 * Reads the box of w × h × d voxels from (x0, y0, z0) (SP5c spec §3.3, D22). A box with any cell outside y −64 … 319
 * or the window [−524,288, 524,288) is `'outside'`, with nothing read. Otherwise one read section, cells in index order
 * `(y · d + z) · w + x` (x fastest, then z, then y): with `gen` the cell's generated value from its column's
 * `store.generated` view (`generatedAt`'s rule; each column's view taken once, `'unloaded'` when its proto is gone),
 * then `fluidAt`, then `blockAt`.
 * Streaming frees columns on the main thread at any moment and `blockAt` of a column not Published is −1, so the read
 * stops at the first −1 with `'unloaded'` (a −1 is never shifted into a value); since a free clears the Published
 * status before it releases any slot, a cell whose `blockAt`, read last, is not −1 read its proto and fluid whole.
 * `hook(i)` runs after cell i (tests only). Sizes are integers 1 … `MAX_COPY_SIDE` (the guard's), else `RangeError`.
 */
export function readVolume(
  store: VoxelStore, x0: number, y0: number, z0: number, w: number, h: number, d: number, gen: boolean, hook?: (i: number) => void,
): VolumeRead {
  for (const s of [w, h, d]) if (!Number.isInteger(s) || s < 1 || s > MAX_COPY_SIDE) throw new RangeError(`readVolume: size ${s} outside 1 … ${MAX_COPY_SIDE}`);
  if (!Number.isInteger(x0) || !Number.isInteger(y0) || !Number.isInteger(z0)) throw new RangeError(`readVolume: corner (${x0}, ${y0}, ${z0}) not integers`);
  if (!yInWorld(y0) || !yInWorld(y0 + h - 1) || x0 < -WINDOW_HALF || x0 + w > WINDOW_HALF || z0 < -WINDOW_HALF || z0 + d > WINDOW_HALF) return OUTSIDE;
  const values = new Uint32Array(w * h * d);
  const generated = gen ? new Uint32Array(w * h * d) : null;
  // The box's columns' generated views (at most 5 × 5), taken once inside the read section.
  const cx0 = x0 >> 4;
  const cz0 = z0 >> 4;
  const ncx = ((x0 + w - 1) >> 4) - cx0 + 1;
  const views: ColumnView[] = [];
  store.enterRead();
  try {
    if (generated !== null) {
      for (let cz = cz0; cz <= (z0 + d - 1) >> 4; cz++) {
        for (let cx = cx0; cx < cx0 + ncx; cx++) {
          const p = store.generated(cx, cz);
          if (p === null) return UNLOADED;
          views.push(p);
        }
      }
    }
    let i = 0;
    for (let y = y0; y < y0 + h; y++) {
      for (let z = z0; z < z0 + d; z++) {
        const pRow = ((z >> 4) - cz0) * ncx - cx0;
        for (let x = x0; x < x0 + w; x++, i++) {
          if (generated !== null) generated[i] = generatedAt(views[pRow + (x >> 4)]!, x, y, z);
          const fluid = store.fluidAt(x, y, z);
          const block = store.blockAt(x, y, z);
          if (block < 0) return UNLOADED;
          values[i] = (block << 8) | fluid;
          hook?.(i);
        }
      }
    }
  } finally {
    store.exitRead();
  }
  return { values, generated, why: null };
}
