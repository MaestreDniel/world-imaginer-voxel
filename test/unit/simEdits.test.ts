/**
 * The sim's edit pipeline (SP5a spec §2.1, §2.2, §2.4, §2.6): `applyEdits` validates a batch whole, then writes each
 * edit copy-on-write through the edit writer, patches the heightmaps, relights the 3 × 3, records the DiffStore and
 * publishes; a `StoreFull` rolls the batch back. The main cases run on a seed-42 region generated to 'L' by the region
 * harness (5 × 5 columns at the spawn, 1 thread, every proto kept, as `retainAllProtos`); the dirty-set and
 * `StoreFull` cases on a canned 5 × 5 store (stone up to y 69, air above), written with the store's writers, lit by
 * `lightRegion` and Published, protos kept. SP5b (lever 18f): a torch saved by the sim and overlaid by D after a reload
 * lights exactly as the one placed live, while the reload's air and planks overlays leave their columns unflagged.
 * SP7e (spec §6.3, §6.4): what a tool's edit accepts (`toolAccepts`) and what it writes in a cell it empties, over the canned
 * store.
 */
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { colKey, colKeyCx, colKeyCz } from '../../src/core/coords';
import { resolveProfile } from '../../src/core/params/profiles';
import { seedFromInput } from '../../src/core/seed';
import { findSpawn } from '../../src/gen/column/spawn';
import { createGenContext } from '../../src/gen/context';
import { writeFinalHeightmaps } from '../../src/gen/pipeline/finalHeightmaps';
import { centreSection, createLightScratch, DEFAULT_LIGHT_TABLES, lightRegion } from '../../src/light/initial';
import { createDiffStore, NO_ENTRY, type DiffStore } from '../../src/sim/diffStore';
import { voxelClass, type ClassOf } from '../../src/sim/fluidSim';
import { CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT } from '../../src/sim/permanence';
import {
  applyEdits, createEditScratch, createSectionWriter, editedValue, entryFor, gatherPlan, generatedAt, headroom, HEADROOM_BLOCK_SLOTS, HEADROOM_BYTE_SLOTS, MAX_COPY_SIDE, MAX_STEP_EDITS, readDiff, readVolume, SUB_BATCH,
  toolAccepts, validateStats, type Edit, type EditHooks, type EditRefusal, type EditResult, type GatherRead,
} from '../../src/sim/edits';
import { createStoreSimAccess } from '../../src/sim/simAccess';
import { GATHER_MAX_VOXELS } from '../../src/sim/simLimits';
import { wakeBatch } from '../../src/sim/wake';
import {
  endlessLavaByte, FLUID_FINITE, FLUID_LAVA, FLUID_NONE, FLUID_WATER, fluidType, LAVA_SOURCE, NO_FLUID, packFluid, WATER_SOURCE,
} from '../../src/world/blocks/fluid';
import { AIR, COBBLESTONE, DIRT, FLUID_MODE, GLASS, ICE, LADDER, OAK_PLANKS, STONE, TORCH, WALL_TORCH } from '../../src/world/blocks/index';
import { FLUID_MODE_BLOCK } from '../../src/world/blocks/kinds';
import type { ColumnDiff } from '../../src/world/store/api';
import { protoAt, REC_DIFF_FLAG, REC_GEN_FLUID_MASK, SECTIONS } from '../../src/world/store/columnTable';
import { copyLightRegion, lightIndex } from '../../src/world/store/padded';
import { PROTO_BLOCKS, PROTO_FLUID } from '../../src/world/store/section';
import type { SlabPool } from '../../src/world/store/pool';
import { createStore, StoreFull, type VoxelStore } from '../../src/world/store/store';
import { genRegion, litRegionHash } from '../harness/region';
import { testFloat, testRng } from '../harness/stats';

const MiB = 1 << 20;
const now = (): number => performance.now();
/** A voxel value as the sim holds it: `state << 8 | fluid`. */
const val = (state: number, fluid = 0): number => (state << 8) | fluid;
const valueAt = (s: VoxelStore, x: number, y: number, z: number): number => val(s.blockAt(x, y, z), s.fluidAt(x, y, z));
const set = (x: number, y: number, z: number, value: number, expectV: number): Edit => ({ x, y, z, op: 'set', value, expect: expectV });
/** Voxel `idx` in its section and the section, of world (x, y, z). */
const sectionOf = (y: number): number => (y + 64) >> 4;
const idxOf = (x: number, y: number, z: number): number => (((y + 64) & 15) << 8) | ((z & 15) << 4) | (x & 15);
const entry = (d: DiffStore, x: number, y: number, z: number): number => d.get(x >> 4, z >> 4, sectionOf(y), idxOf(x, y, z));

/** The block and light versions and the status of each column of the square (cx0, cz0, n). */
function versions(s: VoxelStore, cx0: number, cz0: number, n: number): number[] {
  const out: number[] = [];
  for (let cz = cz0; cz < cz0 + n; cz++) {
    for (let cx = cx0; cx < cx0 + n; cx++) {
      const base = s.table.find(cx, cz);
      out.push(s.table.blockVersion(base), s.table.lightVersion(base), s.table.status(base));
    }
  }
  return out;
}

const blockVersion = (s: VoxelStore, cx: number, cz: number): number => s.table.blockVersion(s.table.find(cx, cz));
/** Column (cx, cz)'s aux A slot (its heightmaps), as hex. */
const auxHex = (s: VoxelStore, cx: number, cz: number): string => {
  const a = s.final(cx, cz)!.aux()!;
  return Buffer.from(a.worldSurfaceWG.buffer, a.worldSurfaceWG.byteOffset, 4096).toString('hex');
};
/** A pool's live slots (`noise.bench.ts`' leak check): grown minus free. */
const live = (p: SlabPool): number => p.slotCount() - p.freeCount();
const lightVersions = (s: VoxelStore, cx0: number, cz0: number, n: number): number[] => versions(s, cx0, cz0, n).filter((_, i) => i % 3 === 1);

/** The dirty columns of a result, as sorted "cx,cz" strings. */
const cols = (keys: Float64Array): string[] => [...keys].map((k) => `${colKeyCx(k)},${colKeyCz(k)}`).sort();
const names = (...cs: Array<[number, number]>): string[] => cs.map(([cx, cz]) => `${cx},${cz}`).sort();

const lightScratch = createLightScratch();

/**
 * The reference for SP5c D20: `validate`'s backward scan as it stood before the `Map` (`src/sim/edits.ts` at 7f371c5,
 * `:250-269`), each edit's current value found by scanning back over the batch's earlier edits of the same voxel; a
 * `revert`'s value read through `store.generated` since SP7a D23 (the proto there before).
 */
function validateScan(store: VoxelStore, edits: readonly Edit[]): EditRefusal | null {
  for (let k = 0; k < edits.length; k++) {
    const e = edits[k]!;
    const cx = e.x >> 4;
    const cz = e.z >> 4;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (!store.publishedAt((cx + dx) << 4, (cz + dz) << 4)) return 'unloaded';
    const p = store.generated(cx, cz);
    let current = -1;
    for (let j = k - 1; j >= 0 && current < 0; j--) {
      const o = edits[j]!;
      if (o.x === e.x && o.y === e.y && o.z === e.z) current = o.op === 'revert' ? val(p!.block(e.x & 15, e.y, e.z & 15), p!.fluid(e.x & 15, e.y, e.z & 15)) : o.value;
    }
    if (current < 0) current = valueAt(store, e.x, e.y, e.z);
    if (current !== e.expect) return 'changed';
    if (p === null) return 'noProto';
  }
  return null;
}

/** Every column of the 3 × 3 around (cx, cz): its stored light against a fresh `lightRegion` (`mayEmit` true). */
function expectLightFresh(s: VoxelStore, cx: number, cz: number): void {
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      copyLightRegion(s.neighborhood(cx + dx, cz + dz), lightScratch.region);
      lightRegion(lightScratch, DEFAULT_LIGHT_TABLES, true);
      const f = s.final(cx + dx, cz + dz)!;
      for (let sy = 0; sy < SECTIONS; sy++) {
        const stored = f.sectionLight(sy);
        const want = typeof stored === 'number' ? new Uint8Array(4096).fill(stored) : stored;
        expect(Buffer.from(centreSection(lightScratch, sy)).equals(Buffer.from(want)), `(${cx + dx}, ${cz + dz}) sy ${sy}`).toBe(true);
      }
    }
  }
}

describe('applyEdits on a seed-42 region (SP5a spec §2.1, §2.2, §2.4)', () => {
  let store: VoxelStore;
  let cx0 = 0;
  let cz0 = 0;
  /** The centre column of the 5 × 5 (its 3 × 3 is Published). */
  let C: [number, number] = [0, 0];
  const diffs = createDiffStore();
  const scratch = createEditScratch();
  const run = (edits: readonly Edit[]): EditResult => applyEdits(store, diffs, scratch, edits, now);
  /** The first air voxel above the surface at block column (x, z). */
  const surface = (x: number, z: number): number => store.heightAt('worldSurface', x, z)!;

  beforeAll(async () => {
    const params = resolveProfile('default');
    const sp = findSpawn(createGenContext(seedFromInput('42'), params));
    C = [sp.x >> 4, sp.z >> 4];
    cx0 = C[0] - 2;
    cz0 = C[1] - 2;
    store = (await genRegion({ seed: '42', params, cx0, cz0, w: 5, h: 5, upTo: 'L', order: 'spiral', threads: 1 })).view.store;
  }, 120_000);

  test('a place: the voxel reads the value, prev NO_ENTRY, the entry set, REC_DIFF_FLAG set, blockVersion + 1, the 3 × 3\'s light equals a fresh lightRegion', () => {
    const x = 16 * C[0] + 6;
    const z = 16 * C[1] + 9;
    const y = surface(x, z);
    const before = valueAt(store, x, y, z);
    const bv = blockVersion(store, C[0], C[1]);
    expect(store.diffFlag(C[0], C[1])).toBe(false);
    const r = run([set(x, y, z, val(STONE), before)]);
    expect(r.refused).toBeNull();
    expect(valueAt(store, x, y, z)).toBe(val(STONE));
    expect([...r.prev]).toEqual([NO_ENTRY]);
    expect([...r.next]).toEqual([val(STONE)]);
    expect(entry(diffs, x, y, z)).toBe(val(STONE));
    expect(store.diffFlag(C[0], C[1])).toBe(true);
    expect(Atomics.load(store.table.ints, store.table.find(C[0], C[1]) + REC_DIFF_FLAG)).toBe(1);
    expect(blockVersion(store, C[0], C[1])).toBe(bv + 1);
    expect(store.table.status(store.table.find(C[0], C[1]))).toBe(3);
    expect(cols(r.dirty)).toContain(`${C[0]},${C[1]}`);
    expect(cols(r.entryAdded)).toEqual(names(C));
    expect(cols(r.entryRemoved)).toEqual([]);
    expect(r.relightMs).toBeGreaterThanOrEqual(0);
    expect(r.editMs).toBeGreaterThanOrEqual(r.relightMs);
    expectLightFresh(store, C[0], C[1]);
    // readDiff answers the column's entries in fresh arrays (ruling R9), null for a column without any.
    const d = readDiff(diffs, C[0], C[1])!;
    expect([...d.sy, ...d.idx, ...d.value]).toEqual([sectionOf(y), idxOf(x, y, z), val(STONE)]);
    expect(readDiff(diffs, C[0] + 1, C[1])).toBeNull();
    // Undo it, so the later cases start from the generated terrain.
    run([{ x, y, z, op: 'revert', value: 0, expect: val(STONE) }]);
  });

  test('a `set` to the proto\'s value removes the entry; `revert` writes the proto\'s value and removes it', () => {
    const x = 16 * C[0] + 3;
    const z = 16 * C[1] + 12;
    const y = surface(x, z);
    const generated = valueAt(store, x, y, z);
    const p = store.proto(C[0], C[1])!;
    expect(val(p.block(x & 15, y, z & 15), p.fluid(x & 15, y, z & 15))).toBe(generated);

    run([set(x, y, z, val(GLASS), generated)]);
    expect(entry(diffs, x, y, z)).toBe(val(GLASS));
    // A set equal to the proto's value removes the entry: `next` NO_ENTRY (ruling R27).
    const back = run([set(x, y, z, generated, val(GLASS))]);
    expect(back.refused).toBeNull();
    expect([...back.prev]).toEqual([val(GLASS)]);
    expect([...back.next]).toEqual([NO_ENTRY]);
    expect(entry(diffs, x, y, z)).toBe(NO_ENTRY);
    expect(valueAt(store, x, y, z)).toBe(generated);
    expect(cols(back.entryAdded)).toEqual([]);
    expect(cols(back.entryRemoved)).toEqual(names(C));

    run([set(x, y, z, val(TORCH), generated)]);
    expect(entry(diffs, x, y, z)).toBe(val(TORCH));
    const rev = run([{ x, y, z, op: 'revert', value: val(STONE), expect: val(TORCH) }]);
    expect(rev.refused).toBeNull();
    expect([...rev.prev]).toEqual([val(TORCH)]);
    expect([...rev.next]).toEqual([NO_ENTRY]);
    expect(valueAt(store, x, y, z)).toBe(generated);
    expect(entry(diffs, x, y, z)).toBe(NO_ENTRY);
    expect(diffs.size).toBe(0);
    expectLightFresh(store, C[0], C[1]);
  });

  test('a batch of 3 whose 2nd `expect` is stale: `refused` `\'changed\'` and nothing written (every version and value unchanged)', () => {
    const at = [[2, 2], [7, 4], [13, 11]].map(([lx, lz]) => {
      const x = 16 * C[0] + lx!;
      const z = 16 * C[1] + lz!;
      return { x, y: surface(x, z), z };
    });
    const values = at.map((v) => valueAt(store, v.x, v.y, v.z));
    const vs = versions(store, cx0, cz0, 5);
    const edits = at.map((v, k) => set(v.x, v.y, v.z, val(STONE), k === 1 ? values[k]! ^ 0x100 : values[k]!));
    const r = run(edits);
    expect(r.refused).toBe('changed');
    expect(r.dirty.length).toBe(0);
    expect(at.map((v) => valueAt(store, v.x, v.y, v.z))).toEqual(values);
    expect(versions(store, cx0, cz0, 5)).toEqual(vs);
    expect(diffs.size).toBe(0);
  });

  test('a voxel of a column whose 3 × 3 has a Decorated neighbour: `\'unloaded\'`', () => {
    // (cx0, ·) is Published, its west neighbour (cx0 − 1, ·) only Decorated (the 'L' region's D ring).
    expect(store.table.status(store.table.find(cx0 - 1, C[1]))).toBe(2);
    const x = 16 * cx0 + 5;
    const z = 16 * C[1] + 5;
    const y = surface(x, z);
    const before = valueAt(store, x, y, z);
    // A valid edit of the centre column first: the refusal of the 2nd refuses the batch before any write.
    const ox = 16 * C[0] + 1;
    const oz = 16 * C[1] + 1;
    const oy = surface(ox, oz);
    const other = valueAt(store, ox, oy, oz);
    const vs = versions(store, cx0, cz0, 5);
    const r = run([set(ox, oy, oz, val(STONE), other), set(x, y, z, val(STONE), before)]);
    expect(r.refused).toBe('unloaded');
    expect(valueAt(store, x, y, z)).toBe(before);
    expect(valueAt(store, ox, oy, oz)).toBe(other);
    expect(versions(store, cx0, cz0, 5)).toEqual(vs);
    expect(diffs.size).toBe(0);
  });

  test('the proto\'s slots are unchanged after 100 random edits (their words compared before and after)', () => {
    const snapshot = () => {
      const out: Array<number | number[]> = [];
      for (let cz = cz0; cz < cz0 + 5; cz++) {
        for (let cx = cx0; cx < cx0 + 5; cx++) {
          const base = store.table.find(cx, cz);
          const p = store.proto(cx, cz)!;
          for (let sy = 0; sy < SECTIONS; sy++) {
            out.push(store.table.ints[protoAt(base, sy) + PROTO_BLOCKS]!, store.table.ints[protoAt(base, sy) + PROTO_FLUID]!);
            const b = p.sectionBlocks(sy);
            const f = p.sectionFluid(sy);
            out.push(typeof b === 'number' ? b : [...b], typeof f === 'number' ? f : [...f]);
          }
        }
      }
      return out;
    };
    const before = snapshot();
    const next = testRng(9);
    const rng = () => testFloat(next);
    const palette = [val(STONE), val(AIR), val(GLASS), val(TORCH), val(ICE), val(DIRT), val(AIR, WATER_SOURCE)];
    let applied = 0;
    for (let k = 0; k < 100; k++) {
      // Inside the inner 3 × 3, whose 3 × 3s are Published, around the surface.
      const x = 16 * (C[0] - 1) + Math.floor(rng() * 48);
      const z = 16 * (C[1] - 1) + Math.floor(rng() * 48);
      const y = surface(x, z) - 3 + Math.floor(rng() * 6);
      const r = run([set(x, y, z, palette[Math.floor(rng() * palette.length)]!, valueAt(store, x, y, z))]);
      expect(r.refused, `edit ${k}`).toBeNull();
      applied++;
    }
    expect(applied).toBe(100);
    expect(diffs.size).toBeGreaterThan(0);
    expect(snapshot()).toEqual(before);
  });

  /** The voxel's generated value (`store.generated`: the proto with D's settled fluid, SP7a D23). */
  const generated = (x: number, y: number, z: number): number => {
    const p = store.generated(x >> 4, z >> 4)!;
    return val(p.block(x & 15, y, z & 15), p.fluid(x & 15, y, z & 15));
  };
  /** One edit putting the voxel to `value` from what it holds now. */
  const restore = (x: number, y: number, z: number, value: number): void => {
    expect(run([set(x, y, z, value, valueAt(store, x, y, z))]).refused).toBeNull();
  };

  test('linear validation equals the scan (SP5c D20): 1,000 random batches of 1-40 edits over 6 voxels of the centre column, sets and reverts, each `expect` right or stale, give the reference scan\'s `refused` and, when accepted, its values and `prev`/`next`', () => {
    const at: Array<{ x: number; y: number; z: number }> = [];
    for (const [lx, lz] of [[0, 0], [7, 8], [15, 15]] as const) {
      const x = 16 * C[0] + lx;
      const z = 16 * C[1] + lz;
      const y = surface(x, z);
      at.push({ x, y, z }, { x, y: y - 1, z });
    }
    const palette = [val(STONE), val(AIR), val(GLASS), val(TORCH), val(DIRT), val(AIR, WATER_SOURCE)];
    let accepted = 0;
    let refused = 0;
    for (let seed = 1; seed <= 1000; seed++) {
      const next = testRng(seed);
      const rng = () => testFloat(next);
      const n = 1 + Math.floor(rng() * 40);
      // Half the batches carry one stale `expect`, at a random edit; the reference scan decides the outcome.
      const staleAt = rng() < 0.5 ? Math.floor(rng() * n) : -1;
      const start = at.map((v) => valueAt(store, v.x, v.y, v.z));
      const model = start.slice();
      const edits: Edit[] = [];
      for (let k = 0; k < n; k++) {
        const i = Math.floor(rng() * at.length);
        const v = at[i]!;
        const expectV = k === staleAt ? model[i]! ^ 0x100 : model[i]!;
        if (rng() < 0.3) {
          edits.push({ x: v.x, y: v.y, z: v.z, op: 'revert', value: 0, expect: expectV });
          model[i] = generated(v.x, v.y, v.z);
        } else {
          const value = palette[Math.floor(rng() * palette.length)]!;
          edits.push(set(v.x, v.y, v.z, value, expectV));
          model[i] = value;
        }
      }
      const msg = `seed ${seed}, batch ${JSON.stringify(edits)}`;
      const want = validateScan(store, edits);
      // The DiffStore entries each edit finds and leaves (SP5b D20's per-edit rule); a refusal leaves them as found.
      const entries = at.map((v) => entry(diffs, v.x, v.y, v.z));
      const wantPrev: number[] = [];
      const wantNext: number[] = [];
      for (const e of edits) {
        const i = at.findIndex((v) => v.x === e.x && v.y === e.y && v.z === e.z);
        const g = generated(e.x, e.y, e.z);
        const value = e.op === 'revert' ? g : e.value;
        wantPrev.push(entries[i]!);
        if (want === null) entries[i] = e.op === 'revert' || value === g ? NO_ENTRY : value;
        wantNext.push(entries[i]!);
      }
      const r = run(edits);
      expect(r.refused, msg).toBe(want);
      expect([...r.prev], msg).toEqual(wantPrev);
      expect([...r.next], msg).toEqual(wantNext);
      expect(at.map((v) => entry(diffs, v.x, v.y, v.z)), msg).toEqual(entries);
      expect(at.map((v) => valueAt(store, v.x, v.y, v.z)), msg).toEqual(want === null ? model : start);
      if (want === null) {
        accepted++;
        // Undone after, so the next batch starts from the same voxels.
        for (let i = 0; i < at.length; i++) if (model[i] !== start[i]) restore(at[i]!.x, at[i]!.y, at[i]!.z, start[i]!);
      } else {
        refused++;
      }
    }
    // Both outcomes are exercised.
    expect(accepted).toBeGreaterThan(300);
    expect(refused).toBeGreaterThan(300);
  }, 120_000);

  test('a voxel set twice in one batch: the second edit\'s `expect` must be the first\'s `value`', () => {
    const x = 16 * C[0] + 4;
    const z = 16 * C[1] + 10;
    const y = surface(x, z);
    const orig = valueAt(store, x, y, z);
    expect(orig).not.toBe(val(GLASS));
    const vs = versions(store, cx0, cz0, 5);
    // The second edit expecting the store's value, not the first edit's: refused, nothing written.
    const stale = run([set(x, y, z, val(GLASS), orig), set(x, y, z, val(STONE), orig)]);
    expect(stale.refused).toBe('changed');
    expect(valueAt(store, x, y, z)).toBe(orig);
    expect(versions(store, cx0, cz0, 5)).toEqual(vs);
    const r = run([set(x, y, z, val(GLASS), orig), set(x, y, z, val(STONE), val(GLASS))]);
    expect(r.refused).toBeNull();
    expect(valueAt(store, x, y, z)).toBe(val(STONE));
    expect([...r.next]).toEqual([val(GLASS), val(STONE)]);
    restore(x, y, z, orig);
  });

  test('a `revert` then a `set` of the same voxel: the `set`\'s `expect` is the generated value', () => {
    const x = 16 * C[0] + 11;
    const z = 16 * C[1] + 3;
    const y = surface(x, z);
    const orig = valueAt(store, x, y, z);
    const g = generated(x, y, z);
    expect(g).not.toBe(val(GLASS));
    restore(x, y, z, val(GLASS));
    // The `set` expecting the value before the revert: refused, nothing written.
    const stale = run([{ x, y, z, op: 'revert', value: 0, expect: val(GLASS) }, set(x, y, z, val(TORCH), val(GLASS))]);
    expect(stale.refused).toBe('changed');
    expect(valueAt(store, x, y, z)).toBe(val(GLASS));
    const r = run([{ x, y, z, op: 'revert', value: 0, expect: val(GLASS) }, set(x, y, z, val(TORCH), g)]);
    expect(r.refused).toBeNull();
    expect(valueAt(store, x, y, z)).toBe(val(TORCH));
    expect([...r.prev]).toEqual([val(GLASS), NO_ENTRY]);
    expect([...r.next]).toEqual([NO_ENTRY, val(TORCH)]);
    restore(x, y, z, orig);
  });

  test('a one-edit batch builds no `Map`; a two-edit batch builds one (SP5c D20)', () => {
    const x = 16 * C[0] + 9;
    const z = 16 * C[1] + 6;
    const y = surface(x, z);
    const orig = valueAt(store, x, y, z);
    validateStats.maps = 0;
    expect(run([set(x, y, z, val(GLASS), orig)]).refused).toBeNull();
    expect(validateStats.maps).toBe(0);
    expect(run([set(x, y, z, val(STONE), val(GLASS)), set(x, y, z, val(GLASS), val(STONE))]).refused).toBeNull();
    expect(validateStats.maps).toBe(1);
    restore(x, y, z, orig);
  });

  test('createSectionWriter writes one group as applyEdits does (SP7c §5.6)', () => {
    // Three voxels of one section of the centre column: stone placed on the ground, a water source poured into the
    // air, and a buried stone broken to air. The columns are found by a scan: the second's first air voxel and the
    // third's highest stone voxel lie in the first's section.
    const [cx, cz] = C;
    const sy = sectionOf(surface(16 * cx + 4, 16 * cz + 4));
    const y0 = 16 * sy - 64;
    const spots: Array<[number, number, number]> = [[16 * cx + 4, surface(16 * cx + 4, 16 * cz + 4), 16 * cz + 4]];
    for (let lz = 1; lz < 15 && spots.length < 3; lz += 3) {
      for (let lx = 7; lx < 15 && spots.length < 3; lx += 3) {
        const x = 16 * cx + lx;
        const z = 16 * cz + lz;
        if (spots.length === 1) {
          if (sectionOf(surface(x, z)) === sy) spots.push([x, surface(x, z), z]);
          continue;
        }
        let y = y0 + 15;
        while (y >= y0 && store.blockAt(x, y, z) !== STONE) y--;
        if (y >= y0) spots.push([x, y, z]);
      }
    }
    expect(spots.length).toBe(3);
    const want = [val(STONE), val(AIR, WATER_SOURCE), val(AIR)];
    const before = spots.map(([x, y, z]) => valueAt(store, x, y, z));
    expect(before).toEqual([val(AIR), val(AIR), val(STONE)]);
    /** Every section's light of the centre's 3 × 3, one SHA-1 per section (a uniform section by its byte). */
    const lightHashes = (): string[] => {
      const out: string[] = [];
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const f = store.final(cx + dx, cz + dz)!;
          for (let s = 0; s < SECTIONS; s++) {
            const l = f.sectionLight(s);
            out.push(typeof l === 'number' ? `u${l}` : createHash('sha1').update(l).digest('hex'));
          }
        }
      }
      return out;
    };
    const light0 = lightHashes();
    const size = diffs.size;
    const revert = (): void => {
      const r = run(spots.map(([x, y, z], k) => ({ x, y, z, op: 'revert' as const, value: 0, expect: want[k]! })));
      expect(r.refused).toBeNull();
      expect(spots.map(([x, y, z]) => valueAt(store, x, y, z))).toEqual(before);
      expect(lightHashes()).toEqual(light0);
    };

    const r = run(spots.map(([x, y, z], k) => set(x, y, z, want[k]!, before[k]!)));
    expect(r.refused).toBeNull();
    const light1 = lightHashes();
    expect(light1).not.toEqual(light0);
    revert();

    const writer = createSectionWriter(store, scratch, now);
    const idx = Int32Array.from(spots, ([x, y, z]) => idxOf(x, y, z));
    const values = Uint32Array.from(want);
    store.enterRead();
    try {
      writer.write(cx, cz, sy, idx, values, 3);
      writer.publishAll();
    } finally {
      store.exitRead();
    }
    expect(spots.map(([x, y, z]) => valueAt(store, x, y, z))).toEqual(want);
    expect(lightHashes()).toEqual(light1);
    expect(cols(Float64Array.from(writer.dirty))).toEqual(cols(r.dirty));
    expect(writer.relightMs).toBeGreaterThanOrEqual(0);
    // The writer records no DiffStore entry; the revert restores the generated terrain for the later cases.
    expect(diffs.size).toBe(size);
    revert();
    expect(diffs.size).toBe(size);
  });

  test('a column whose proto was freed: `\'noProto\'`', () => {
    store.freeProto(C[0], C[1]);
    const x = 16 * C[0] + 8;
    const z = 16 * C[1] + 8;
    const y = surface(x, z);
    const before = valueAt(store, x, y, z);
    const vs = versions(store, cx0, cz0, 5);
    const size = diffs.size;
    const r = run([set(x, y, z, val(STONE), before)]);
    expect(r.refused).toBe('noProto');
    expect(valueAt(store, x, y, z)).toBe(before);
    expect(versions(store, cx0, cz0, 5)).toEqual(vs);
    expect(diffs.size).toBe(size);
  });
});

/**
 * SP7a D23, §9.3: the generated value an edit is compared with, and a `revert` writes, is D's output (`store.generated`:
 * the proto's blocks, with the settled fluid in the sections the generated-fluid layer holds), not the proto. Its own
 * seed-42 region (the same 5 × 5 at the spawn, so no earlier case's edits are in it), where the settle changed
 * sections of some inner columns; the spill voxel is found by a scan: in the first inner column (row-major) whose layer
 * holds a section, the first voxel there whose settled fluid is water over a proto voxel that is dry air.
 */
describe('the generated value is D\'s settled output (SP7a D23, §9.3)', () => {
  let store: VoxelStore;
  const diffs = createDiffStore();
  const scratch = createEditScratch();
  const run = (edits: readonly Edit[]): EditResult => applyEdits(store, diffs, scratch, edits, now);
  /** The settled column and its spill voxel (world coordinates), and a voxel of a section its layer does not hold. */
  let K: [number, number] = [0, 0];
  let S = { x: 0, y: 0, z: 0 };
  let U = { x: 0, y: 0, z: 0 };
  const protoOf = (v: { x: number; y: number; z: number }): number => {
    const p = store.proto(v.x >> 4, v.z >> 4)!;
    return val(p.block(v.x & 15, v.y, v.z & 15), p.fluid(v.x & 15, v.y, v.z & 15));
  };
  const generatedOf = (v: { x: number; y: number; z: number }): number => {
    const g = store.generated(v.x >> 4, v.z >> 4)!;
    return val(g.block(v.x & 15, v.y, v.z & 15), g.fluid(v.x & 15, v.y, v.z & 15));
  };
  const revert = (v: { x: number; y: number; z: number }, expectV: number): Edit => ({ ...v, op: 'revert', value: 0, expect: expectV });

  beforeAll(async () => {
    const params = resolveProfile('default');
    const sp = findSpawn(createGenContext(seedFromInput('42'), params));
    const [scx, scz] = [sp.x >> 4, sp.z >> 4];
    store = (await genRegion({ seed: '42', params, cx0: scx - 2, cz0: scz - 2, w: 5, h: 5, upTo: 'L', order: 'spiral', threads: 1 })).view.store;
    let found = false;
    for (let cz = scz - 1; cz <= scz + 1 && !found; cz++) {
      for (let cx = scx - 1; cx <= scx + 1 && !found; cx++) {
        const mask = store.table.ints[store.table.find(cx, cz) + REC_GEN_FLUID_MASK]!;
        if (mask === 0) continue;
        const p = store.proto(cx, cz)!;
        const g = store.generated(cx, cz)!;
        for (let sy = 0; sy < SECTIONS && !found; sy++) {
          if (((mask >>> sy) & 1) === 0) continue;
          for (let i = 0; i < 4096 && !found; i++) {
            const [lx, y, lz] = [i & 15, 16 * sy - 64 + (i >> 8), (i >> 4) & 15];
            if (p.block(lx, y, lz) !== AIR || p.fluid(lx, y, lz) !== NO_FLUID || fluidType(g.fluid(lx, y, lz)) !== FLUID_WATER) continue;
            K = [cx, cz];
            S = { x: 16 * cx + lx, y, z: 16 * cz + lz };
            const usy = [...Array(SECTIONS).keys()].find((s) => ((mask >>> s) & 1) === 0 && 16 * s - 64 > 0)!;
            U = { x: 16 * cx + 7, y: 16 * usy - 64 + 8, z: 16 * cz + 7 };
            found = true;
          }
        }
      }
    }
    expect(found, 'an inner column with a settled spill voxel over dry proto air').toBe(true);
  }, 120_000);

  test('a spill voxel: a `set` to its settled byte leaves no diff entry, to the proto\'s byte (dry air) leaves one; `revert` writes the settled byte; a batch\'s revert counts as the settled byte for the next `expect`', () => {
    const settled = generatedOf(S);
    const dry = protoOf(S);
    expect([dry, settled === dry]).toEqual([val(AIR), false]);
    // No diff yet: the world shows D's settled byte.
    expect(valueAt(store, S.x, S.y, S.z)).toBe(settled);

    expect(run([set(S.x, S.y, S.z, val(STONE), settled)]).refused).toBeNull();
    expect(entry(diffs, S.x, S.y, S.z)).toBe(val(STONE));
    const back = run([set(S.x, S.y, S.z, settled, val(STONE))]);
    expect(back.refused).toBeNull();
    expect([[...back.prev], [...back.next]]).toEqual([[val(STONE)], [NO_ENTRY]]);
    expect(entry(diffs, S.x, S.y, S.z)).toBe(NO_ENTRY);
    expect(valueAt(store, S.x, S.y, S.z)).toBe(settled);

    // The proto's dry air differs from the generated value: kept as an entry (a dry pocket in the spill).
    const pocket = run([set(S.x, S.y, S.z, dry, settled)]);
    expect(pocket.refused).toBeNull();
    expect([[...pocket.prev], [...pocket.next]]).toEqual([[NO_ENTRY], [dry]]);
    expect(entry(diffs, S.x, S.y, S.z)).toBe(dry);
    expect(valueAt(store, S.x, S.y, S.z)).toBe(dry);
    expect(cols(pocket.entryAdded)).toEqual(names(K));

    // A revert in a batch: the next edit's `expect` is the settled byte.
    const r = run([revert(S, dry), set(S.x, S.y, S.z, val(GLASS), settled)]);
    expect(r.refused).toBeNull();
    expect([[...r.prev], [...r.next]]).toEqual([[dry, NO_ENTRY], [NO_ENTRY, val(GLASS)]]);

    const rev = run([revert(S, val(GLASS))]);
    expect(rev.refused).toBeNull();
    expect([[...rev.prev], [...rev.next]]).toEqual([[val(GLASS)], [NO_ENTRY]]);
    expect(valueAt(store, S.x, S.y, S.z)).toBe(settled);
    expect(entry(diffs, S.x, S.y, S.z)).toBe(NO_ENTRY);
    expect(diffs.size).toBe(0);
    expectLightFresh(store, K[0], K[1]);
  });

  test('in a section the settle left alone the generated value is the proto\'s, as before', () => {
    const base = store.table.find(K[0], K[1]);
    expect((store.table.ints[base + REC_GEN_FLUID_MASK]! >>> sectionOf(U.y)) & 1).toBe(0);
    const g = protoOf(U);
    expect(generatedOf(U)).toBe(g);
    expect(valueAt(store, U.x, U.y, U.z)).toBe(g);
    const other = g === val(GLASS) ? val(STONE) : val(GLASS);
    expect(run([set(U.x, U.y, U.z, other, g)]).refused).toBeNull();
    expect(entry(diffs, U.x, U.y, U.z)).toBe(other);
    const rev = run([revert(U, other)]);
    expect([[...rev.prev], [...rev.next]]).toEqual([[other], [NO_ENTRY]]);
    expect(valueAt(store, U.x, U.y, U.z)).toBe(g);
    expect(run([set(U.x, U.y, U.z, other, g)]).refused).toBeNull();
    const same = run([set(U.x, U.y, U.z, g, other)]);
    expect([[...same.prev], [...same.next]]).toEqual([[other], [NO_ENTRY]]);
    expect(entry(diffs, U.x, U.y, U.z)).toBe(NO_ENTRY);
  });

  test('`readVolume` with `gen` reads the settled byte at the spill voxel, the proto\'s where the layer holds no section', () => {
    const r = readVolume(store, S.x - 1, S.y, S.z, 3, 1, 1, true);
    expect(r.why).toBeNull();
    expect([...r.generated!]).toEqual([-1, 0, 1].map((dx) => generatedOf({ x: S.x + dx, y: S.y, z: S.z })));
    expect(r.generated![1]).not.toBe(protoOf(S));
    const u = readVolume(store, U.x, U.y, U.z, 1, 1, 1, true);
    expect([...u.generated!]).toEqual([protoOf(U)]);
  });
});

/**
 * SP5c D21: a batch is applied `SUB_BATCH` (512) edits at a time, the read section ended and entered again between
 * sub-batches, so each sub-batch's retired slots are reclaimed before the next. Its own region (7 × 7, so the 64-wide
 * lit block's columns have their 3 × 3 loaded), generated with `shared: true`: an unshared store frees a retired slot at
 * once (`reclaim.ts:189`), so its limbo would read 0 with the sub-batches dropped.
 */
describe('a paste in sub-batches (SP5c spec §3.2)', () => {
  let store: VoxelStore;
  let cx0 = 0;
  let cz0 = 0;
  /** The centre column of the 7 × 7. */
  let C: [number, number] = [0, 0];
  const diffs = createDiffStore();
  const scratch = createEditScratch();
  /** The blocks' min corner: across the corner of columns C − 1 and C, in air above the footprint (`Y0` the solid
   * 32 × 32 × 32 block's, `YL` the 64 × 60 × 32 lit block's). */
  let X0 = 0;
  let Y0 = 0;
  let YL = 0;
  let Z0 = 0;
  const N = 32 * 32 * 32;
  /**
   * The solid block's first `n` voxels in the paste's order (§2.3: y ascending, then z, then x), each set to stone from
   * the value it holds. The limbo a sub-batch leaves depends on the order (each stone of a layer darkens the light
   * sections under it, re-written per edit): measured in SP5c Task 3 at SUB_BATCH 1,024, y descending left 6,719 entries
   * on this paste (the lit one 9,925) and y ascending 4,205 (4,441); at 512, y ascending 2,198 (2,536).
   */
  const block = (n = N): Edit[] => Array.from({ length: n }, (_, k) => {
    const x = X0 + (k & 31);
    const z = Z0 + ((k >> 5) & 31);
    const y = Y0 + (k >> 10);
    return set(x, y, z, val(STONE), valueAt(store, x, y, z));
  });
  /**
   * §10.3's `paste.maxLit` content as Task 5 lays it out (rulings P1): 32 × 12 × 32 oak-plank house shells with a glass
   * band on row 4 (corners planks) and 8 wall torches inside on row 6, 2 across x by 5 high (64 × 60 × 32), cut
   * shell-major to 32,768 changes, then written in the paste's order (y ascending, then z, then x).
   */
  const litBlock = (): Edit[] => {
    const cells: Array<[number, number, number, number]> = [];
    for (let i = 0; i < 10 && cells.length < N; i++) {
      const sx = i >= 5 ? 32 : 0;
      const sy = (i % 5) * 12;
      for (let y = 0; y < 12; y++) for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) {
        if (cells.length === N) break;
        const wallX = x === 0 || x === 31;
        const wallZ = z === 0 || z === 31;
        if (wallX || wallZ || y === 0 || y === 11) cells.push([sx + x, sy + y, z, y === 4 && (wallX || wallZ) && !(wallX && wallZ) ? GLASS : OAK_PLANKS]);
        else if (z === 30 && y === 6 && x % 4 === 2) cells.push([sx + x, sy + y, z, WALL_TORCH]);
      }
    }
    cells.sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0]);
    return cells.map(([x, y, z, s]) => set(X0 + x, YL + y, Z0 + z, val(s), valueAt(store, X0 + x, YL + y, Z0 + z)));
  };
  /** The undo of a paste as the block history posts it (`blockHistory.ts`): each voxel reverted, in reverse order. */
  const revertOf = (edits: readonly Edit[]): Edit[] => edits.map((e): Edit => ({ x: e.x, y: e.y, z: e.z, op: 'revert', value: 0, expect: e.value })).reverse();
  /** The solid block's four columns. */
  const quad = (): Array<[number, number]> => [[C[0] - 1, C[1] - 1], [C[0], C[1] - 1], [C[0] - 1, C[1]], [C[0], C[1]]];
  /** The lit block's eight columns. */
  const oct = (): Array<[number, number]> => [-1, 0, 1, 2].flatMap((dx): Array<[number, number]> => [[C[0] + dx, C[1] - 1], [C[0] + dx, C[1]]]);
  /** `store` with `exitRead` counted (each call passed through). */
  const counting = (): { s: VoxelStore; exits: () => number } => {
    let exits = 0;
    const s: VoxelStore = { ...store, exitRead: () => { exits++; store.exitRead(); } };
    return { s, exits: () => exits };
  };

  beforeAll(async () => {
    const params = resolveProfile('default');
    const sp = findSpawn(createGenContext(seedFromInput('42'), params));
    C = [sp.x >> 4, sp.z >> 4];
    cx0 = C[0] - 3;
    cz0 = C[1] - 3;
    store = (await genRegion({ seed: '42', params, cx0, cz0, w: 7, h: 7, upTo: 'L', order: 'spiral', threads: 1, shared: true })).view.store;
    expect(store.shared).toBe(true);
    X0 = 16 * (C[0] - 1);
    Z0 = 16 * (C[1] - 1);
    let top = -64;
    let topL = -64;
    for (let z = Z0; z < Z0 + 32; z++) {
      for (let x = X0; x < X0 + 64; x++) {
        const h = store.heightAt('worldSurface', x, z)!;
        if (x < X0 + 32) top = Math.max(top, h);
        topL = Math.max(topL, h);
      }
    }
    Y0 = top + 1;
    YL = topL + 1;
    expect(YL + 59).toBeLessThanOrEqual(319);
  }, 180_000);

  // Each case reverts what it pastes; a case that failed before its revert fails here, not in the next case's checks.
  beforeEach(() => {
    expect(diffs.size).toBe(0);
  });

  test('a 32,768-edit paste across a column corner, written y ascending (§2.3): every voxel stone, the four columns\' 3 × 3s\' light equal to a fresh `lightRegion`, `prev` `NO_ENTRY` and `next` the value, `limboMax` ≤ 4,096, the limbo empty after; its undo restores every voxel, empties the DiffStore, `limboMax` ≤ 4,096', () => {
    expect(SUB_BATCH).toBe(512);
    const edits = block();
    const before = edits.map((e) => e.expect);
    const r = applyEdits(store, diffs, scratch, edits, now);
    expect(r.refused).toBeNull();
    let wrong = 0;
    for (const e of edits) if (valueAt(store, e.x, e.y, e.z) !== val(STONE)) wrong++;
    expect(wrong).toBe(0);
    for (const [cx, cz] of quad()) expectLightFresh(store, cx, cz);
    expect(r.prev.every((p) => p === NO_ENTRY)).toBe(true);
    expect(r.next.every((v) => v === val(STONE))).toBe(true);
    expect(diffs.size).toBe(N);
    expect(r.limboMax).toBeGreaterThan(0);
    expect(r.limboMax).toBeLessThanOrEqual(4096);
    expect(store.limboCount(store.thread)).toBe(0);

    const back = applyEdits(store, diffs, scratch, revertOf(edits), now);
    expect(back.refused).toBeNull();
    let changed = 0;
    for (let k = 0; k < N; k++) if (valueAt(store, edits[k]!.x, edits[k]!.y, edits[k]!.z) !== before[k]) changed++;
    expect(changed).toBe(0);
    expect(diffs.size).toBe(0);
    expect(back.limboMax).toBeLessThanOrEqual(4096);
    expect(store.limboCount(store.thread)).toBe(0);
    for (const [cx, cz] of quad()) expectLightFresh(store, cx, cz);
  });

  test('the lit maximum paste (`paste.maxLit`\'s 64 × 60 × 32 shells of planks, glass and wall torches, 32,768 changes), written y ascending: every voxel its value, the eight columns\' 3 × 3s\' light equal to a fresh `lightRegion`, `limboMax` ≤ 4,096, the limbo empty after; its undo restores every voxel, empties the DiffStore, `limboMax` ≤ 4,096', () => {
    const edits = litBlock();
    expect(edits.length).toBe(N);
    const before = edits.map((e) => e.expect);
    const r = applyEdits(store, diffs, scratch, edits, now);
    expect(r.refused).toBeNull();
    let wrong = 0;
    for (const e of edits) if (valueAt(store, e.x, e.y, e.z) !== e.value) wrong++;
    expect(wrong).toBe(0);
    for (const [cx, cz] of oct()) expectLightFresh(store, cx, cz);
    expect(diffs.size).toBe(N);
    expect(r.limboMax).toBeGreaterThan(0);
    expect(r.limboMax).toBeLessThanOrEqual(4096);
    expect(store.limboCount(store.thread)).toBe(0);

    const back = applyEdits(store, diffs, scratch, revertOf(edits), now);
    expect(back.refused).toBeNull();
    let changed = 0;
    for (let k = 0; k < N; k++) if (valueAt(store, edits[k]!.x, edits[k]!.y, edits[k]!.z) !== before[k]) changed++;
    expect(changed).toBe(0);
    expect(diffs.size).toBe(0);
    expect(back.limboMax).toBeLessThanOrEqual(4096);
    expect(store.limboCount(store.thread)).toBe(0);
    for (const [cx, cz] of oct()) expectLightFresh(store, cx, cz);
  });

  test('a bulk lit batch under the batched relight (D28\'s lever 4): the lit block\'s first 4,096 changes (planks, glass, wall torches) shuffled across sections and columns, one voxel set twice: every voxel its last value, the eight columns\' 3 × 3s\' light equal to a fresh `lightRegion`, `dirty` holding every column whose padded view changed; its undo the same', () => {
    const lit = litBlock().slice(0, 4096);
    // Torches and glass in it, and a seeded shuffle, so each sub-batch's sections gather edits from apart in the batch.
    expect(lit.some((e) => e.value === val(WALL_TORCH))).toBe(true);
    expect(lit.some((e) => e.value === val(GLASS))).toBe(true);
    const rng = testRng(0x33d);
    const edits = lit.slice();
    for (let k = edits.length - 1; k > 0; k--) {
      const j = rng() % (k + 1);
      [edits[k], edits[j]] = [edits[j]!, edits[k]!];
    }
    // A voxel set twice in one sub-batch: planks, then its own value; the second edit expects the first's.
    const twice = edits[10]!;
    edits.splice(11, 0, { ...twice, value: val(STONE) }, { ...twice, value: twice.value, expect: val(STONE) });
    edits.splice(10, 1);
    const cs = oct();
    /** Every voxel of the eight columns' 3 × 3s: block, fluid and light, packed. */
    const xs0 = 16 * (C[0] - 2);
    const zs0 = 16 * (C[1] - 2);
    const snap = (): Uint32Array => {
      const out = new Uint32Array(96 * 64 * 384);
      let i = 0;
      for (let y = -64; y < 320; y++) for (let z = zs0; z < zs0 + 64; z++) for (let x = xs0; x < xs0 + 96; x++) {
        out[i++] = (((store.blockAt(x, y, z) << 8) | store.fluidAt(x, y, z)) << 8 | store.lightAt(x, y, z)) >>> 0;
      }
      return out;
    };
    /** The columns whose padded view holds a voxel that differs between the snapshots, missing from `dirty`. */
    const missing = (a: Uint32Array, b: Uint32Array, dirty: Float64Array): string[] => {
      const d = new Set(dirty);
      const out = new Set<string>();
      let i = 0;
      for (let y = -64; y < 320; y++) for (let z = zs0; z < zs0 + 64; z++) for (let x = xs0; x < xs0 + 96; x++, i++) {
        if (a[i] === b[i]) continue;
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          const cx = (x + dx) >> 4;
          const cz = (z + dz) >> 4;
          if (!d.has(colKey(cx, cz))) out.add(`${cx},${cz}`);
        }
      }
      return [...out].sort();
    };
    const s0 = snap();
    const r = applyEdits(store, diffs, scratch, edits, now);
    expect(r.refused).toBeNull();
    let wrong = 0;
    for (const e of lit) if (valueAt(store, e.x, e.y, e.z) !== e.value) wrong++;
    expect(wrong).toBe(0);
    for (const [cx, cz] of cs) expectLightFresh(store, cx, cz);
    const s1 = snap();
    expect(missing(s0, s1, r.dirty)).toEqual([]);
    expect(r.limboMax).toBeLessThanOrEqual(4096);

    const back = applyEdits(store, diffs, scratch, revertOf(lit), now);
    expect(back.refused).toBeNull();
    expect(lit.filter((e) => valueAt(store, e.x, e.y, e.z) !== e.expect).length).toBe(0);
    expect(diffs.size).toBe(0);
    for (const [cx, cz] of cs) expectLightFresh(store, cx, cz);
    const s2 = snap();
    expect(missing(s1, s2, back.dirty)).toEqual([]);
    expect([...s2].every((v, i) => v === s0[i])).toBe(true);
  });

  test('a stale `expect` at the last edit (k = 32,767): `refused` `\'changed\'`, nothing written (every value, block and light version, and the DiffStore unchanged), `limboMax` 0', () => {
    const edits = block();
    const last = edits[N - 1]!;
    edits[N - 1] = { ...last, expect: last.expect ^ 0x100 };
    const before = edits.map((e) => valueAt(store, e.x, e.y, e.z));
    const vs = versions(store, cx0, cz0, 7);
    const r = applyEdits(store, diffs, scratch, edits, now);
    expect(r.refused).toBe('changed');
    expect(r.dirty.length).toBe(0);
    let changed = 0;
    for (let k = 0; k < N; k++) if (valueAt(store, edits[k]!.x, edits[k]!.y, edits[k]!.z) !== before[k]) changed++;
    expect(changed).toBe(0);
    expect(versions(store, cx0, cz0, 7)).toEqual(vs);
    expect(diffs.size).toBe(0);
    expect(r.limboMax).toBe(0);
  });

  test('sub-batches counted through a store wrapper counting `exitRead`: 512 edits → 1, 513 → 2, 32,768 → 64', () => {
    for (const [n, want] of [[512, 1], [513, 2], [N, 64]] as const) {
      const edits = block(n);
      const c = counting();
      expect(applyEdits(c.s, diffs, scratch, edits, now).refused).toBeNull();
      expect(c.exits(), `${n} edits`).toBe(want);
      expect(applyEdits(store, diffs, scratch, revertOf(edits), now).refused).toBeNull();
      expect(diffs.size).toBe(0);
    }
  });

  test('`relightMs` is the sum over sub-batches, one relight per section a sub-batch writes (D28\'s lever 4); `subBatchMaxMs` < `editMs` (a clock ticking 1 per call: a 2,049-edit batch\'s relights take 1 each)', () => {
    let t = 0;
    const tick = (): number => ++t;
    const edits = block(2049);
    // The sections each sub-batch writes (a column's section, colKey · 24 + sy): 2 columns × 2 per 1,024-edit layer.
    let sections = 0;
    let most = 0;
    for (let s0 = 0; s0 < edits.length; s0 += SUB_BATCH) {
      const keys = new Set(edits.slice(s0, s0 + SUB_BATCH).map((e) => colKey(e.x >> 4, e.z >> 4) * 24 + sectionOf(e.y)));
      sections += keys.size;
      most = Math.max(most, keys.size);
    }
    expect([sections, most]).toEqual([9, 2]);
    const r = applyEdits(store, diffs, scratch, edits, tick);
    expect(r.refused).toBeNull();
    // One tick per relight, across all five sub-batches (4 × 512 + 1): one per section, not one per edit.
    expect(r.relightMs).toBe(sections);
    // The longest sub-batch spans at least its own relights, and less than the whole call of five.
    expect(r.subBatchMaxMs).toBeGreaterThanOrEqual(most);
    expect(r.subBatchMaxMs).toBeLessThan(r.editMs);
    expect(applyEdits(store, diffs, scratch, revertOf(edits), now).refused).toBeNull();
    expect(diffs.size).toBe(0);
  });

  test('inside an outer `enterRead` the batch is still applied whole and exact, and `limboMax` then counts every retire of the batch (no drain at depth > 0, `reclaim.ts:182`)', () => {
    const edits = block(4096);
    // The same batch at depth 0: each sub-batch's retires are reclaimed before the next.
    const atZero = applyEdits(store, diffs, scratch, edits, now);
    expect(atZero.refused).toBeNull();
    expect(applyEdits(store, diffs, scratch, revertOf(edits), now).refused).toBeNull();
    expect(store.limboCount(store.thread)).toBe(0);

    store.enterRead();
    try {
      const r = applyEdits(store, diffs, scratch, edits, now);
      expect(r.refused).toBeNull();
      let wrong = 0;
      for (const e of edits) if (valueAt(store, e.x, e.y, e.z) !== val(STONE)) wrong++;
      expect(wrong).toBe(0);
      expect(r.prev.every((p) => p === NO_ENTRY)).toBe(true);
      expect(r.next.every((v) => v === val(STONE))).toBe(true);
      for (const [cx, cz] of quad()) expectLightFresh(store, cx, cz);
      // Nothing drained: the limbo holds every retire of the batch, and limboMax is its count at the last sub-batch's end.
      expect(r.limboMax).toBe(store.limboCount(store.thread));
      expect(r.limboMax).toBeGreaterThan(atZero.limboMax);
    } finally {
      store.exitRead();
    }
    expect(store.limboCount(store.thread)).toBe(0);
    expect(applyEdits(store, diffs, scratch, revertOf(edits), now).refused).toBeNull();
    expect(diffs.size).toBe(0);
  });

  /** A hook throwing `StoreFull` before edit `at`'s write (another thread took the headroom), counting its throws. */
  const fullAt = (at: number): { beforeEdit(k: number): void; threw: number; last: number } => {
    const h = {
      threw: 0,
      last: -1,
      beforeEdit(k: number): void {
        h.last = k;
        if (k !== at) return;
        h.threw++;
        throw new StoreFull(`injected before edit ${at}`);
      },
    };
    return h;
  };

  test('a `StoreFull` thrown by the hook at edit 3,082 of an 8,192-edit paste (sub-batch 6 of 16): `refused` `\'full\'`; every voxel, every light section (against a fresh `lightRegion`), each block column\'s heightmaps (aux A) and every DiffStore entry equal to the batch\'s start; `dirty` ⊇ every edited column; `entryAdded` and `entryRemoved` empty; a later 1-edit batch is accepted', () => {
    const edits = block(8192);
    expect(Math.floor(3082 / SUB_BATCH)).toBe(6);
    expect(Math.ceil(8192 / SUB_BATCH)).toBe(16);
    const before = edits.map((e) => e.expect);
    const aux = quad().map(([cx, cz]) => auxHex(store, cx, cz));
    const hook = fullAt(3082);
    const r = applyEdits(store, diffs, scratch, edits, now, hook);
    expect(hook.threw).toBe(1);
    expect(hook.last).toBe(3082);
    expect(r.refused).toBe('full');
    let changed = 0;
    for (let k = 0; k < edits.length; k++) if (valueAt(store, edits[k]!.x, edits[k]!.y, edits[k]!.z) !== before[k]) changed++;
    expect(changed).toBe(0);
    for (const [cx, cz] of quad()) expectLightFresh(store, cx, cz);
    expect(quad().map(([cx, cz]) => auxHex(store, cx, cz))).toEqual(aux);
    expect(diffs.size).toBe(0);
    expect(r.prev.every((p) => p === NO_ENTRY)).toBe(true);
    expect(r.next.every((p) => p === NO_ENTRY)).toBe(true);
    const dirty = cols(r.dirty);
    for (const [cx, cz] of quad()) expect(dirty).toContain(`${cx},${cz}`);
    expect(cols(r.entryAdded)).toEqual([]);
    expect(cols(r.entryRemoved)).toEqual([]);
    expect(store.limboCount(store.thread)).toBe(0);

    const one = [edits[0]!];
    const after = applyEdits(store, diffs, scratch, one, now);
    expect(after.refused).toBeNull();
    expect(valueAt(store, one[0]!.x, one[0]!.y, one[0]!.z)).toBe(val(STONE));
    expect(applyEdits(store, diffs, scratch, revertOf(one), now).refused).toBeNull();
    expect(diffs.size).toBe(0);
  });

  test('a DiffStore entry equal to the generated value before the batch (written with `diffs.set` directly, as after an Apply) is restored by the compensating pass, not removed', () => {
    const edits = block(8192);
    // One voxel in each of sub-batches 0, 3 and 5 (all compensated) holds an entry equal to its generated value.
    const at = [0, 1700, 3000];
    for (const k of at) {
      const e = edits[k]!;
      diffs.set(e.x >> 4, e.z >> 4, sectionOf(e.y), idxOf(e.x, e.y, e.z), e.expect);
    }
    const r = applyEdits(store, diffs, scratch, edits, now, fullAt(3082));
    expect(r.refused).toBe('full');
    expect(diffs.size).toBe(at.length);
    for (const k of at) {
      const e = edits[k]!;
      expect(entry(diffs, e.x, e.y, e.z), `edit ${k}`).toBe(e.expect);
      expect(r.prev[k]).toBe(e.expect);
      expect(valueAt(store, e.x, e.y, e.z)).toBe(e.expect);
    }
    for (const k of at) {
      const e = edits[k]!;
      diffs.remove(e.x >> 4, e.z >> 4, sectionOf(e.y), idxOf(e.x, e.y, e.z));
    }
    expect(diffs.size).toBe(0);
  });

  /** The box's cells read one by one as the store holds them, in `readVolume`'s order `(y · d + z) · w + x`. */
  const expectedVolume = (x0: number, y0: number, z0: number, w: number, h: number, d: number, of: (x: number, y: number, z: number) => number): Uint32Array => {
    const out = new Uint32Array(w * h * d);
    for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) out[(y * d + z) * w + x] = of(x0 + x, y0 + y, z0 + z);
    return out;
  };
  /** The generated value of world voxel (x, y, z) (`store.generated`: the proto with D's settled fluid, SP7a D23). */
  const generatedValue = (x: number, y: number, z: number): number => {
    const p = store.generated(x >> 4, z >> 4)!;
    return val(p.block(x & 15, y, z & 15), p.fluid(x & 15, y, z & 15));
  };

  test('the caps (SP5c spec §3.3, §5): `MAX_STEP_EDITS` 32,768, `MAX_COPY_SIDE` 64', () => {
    expect(MAX_STEP_EDITS).toBe(32_768);
    expect(MAX_COPY_SIDE).toBe(64);
  });

  test('`readVolume` of a 20 × 10 × 20 box across a column corner equals `blockAt << 8 | fluidAt` cell for cell in `(y · d + z) · w + x` order, in one read section (SP5c spec §3.3)', () => {
    const x0 = 16 * C[0] - 10;
    const z0 = 16 * C[1] - 10;
    const y0 = store.heightAt('worldSurface', 16 * C[0], 16 * C[1])! - 6;
    let enters = 0;
    let exits = 0;
    const s: VoxelStore = { ...store, enterRead: () => { enters++; store.enterRead(); }, exitRead: () => { exits++; store.exitRead(); } };
    const r = readVolume(s, x0, y0, z0, 20, 10, 20, false);
    expect([r.why, r.generated]).toEqual([null, null]);
    expect(r.values).toBeInstanceOf(Uint32Array);
    expect([...r.values!]).toEqual([...expectedVolume(x0, y0, z0, 20, 10, 20, (x, y, z) => valueAt(store, x, y, z))]);
    // The box holds ground and air, so a wrong order would not pass by chance.
    expect(new Set(r.values).size).toBeGreaterThan(1);
    expect([enters, exits]).toEqual([1, 1]);
    expect(store.limboCount(store.thread)).toBe(0);
  });

  test('a box reaching a column outside the Published set: `values` null, `why` `\'unloaded\'` (and so with `gen`)', () => {
    // Column cx0 − 1 is outside the 7 × 7 region.
    for (const gen of [false, true]) {
      const r = readVolume(store, 16 * cx0 - 4, 60, 16 * C[1], 8, 2, 2, gen);
      expect([r.values, r.generated, r.why], `gen ${String(gen)}`).toEqual([null, null, 'unloaded']);
    }
  });

  test('y0 300, h 30: `outside`; x0 524,280, w 10: `outside`; the hook never called (and a box from y −64 or up to y 319 is inside)', () => {
    let calls = 0;
    const hook = (): void => { calls++; };
    const x = 16 * C[0];
    const z = 16 * C[1];
    for (const [x0, y0, z0, w, h, d] of [
      [x, 300, z, 1, 30, 1], [524_280, 70, z, 10, 1, 1], [x, -65, z, 1, 2, 1], [x, 70, -524_289, 1, 1, 2], [x, 70, 524_287, 1, 1, 2], [-524_289, 70, z, 2, 1, 1],
    ] as const) {
      const r = readVolume(store, x0, y0, z0, w, h, d, true, hook);
      expect([r.values, r.generated, r.why], `${x0}, ${y0}, ${z0} × ${w}, ${h}, ${d}`).toEqual([null, null, 'outside']);
    }
    expect(calls).toBe(0);
    expect(readVolume(store, x, -64, z, 1, 2, 1, false).why).toBeNull();
    expect(readVolume(store, x, 290, z, 1, 30, 1, false).why).toBeNull();
  });

  test('with `gen`, `generated` equals the region\'s generated values, and after a placed block the two differ only there', () => {
    // Columns C + 1 and C + 2, which no paste of this describe touches.
    const x0 = 16 * (C[0] + 2) - 10;
    const z0 = 16 * (C[1] + 2) - 10;
    const xp = x0 + 7;
    const zp = z0 + 13;
    const yp = store.heightAt('worldSurface', xp, zp)!;
    const y0 = yp - 5;
    const at = ((yp - y0) * 20 + (zp - z0)) * 20 + (xp - x0);
    const before = readVolume(store, x0, y0, z0, 20, 10, 20, true);
    expect(before.why).toBeNull();
    const want = expectedVolume(x0, y0, z0, 20, 10, 20, generatedValue);
    expect([...before.generated!]).toEqual([...want]);
    expect([...before.values!]).toEqual([...want]);
    const placed = set(xp, yp, zp, val(STONE), valueAt(store, xp, yp, zp));
    expect(placed.expect).not.toBe(val(STONE));
    expect(applyEdits(store, diffs, scratch, [placed], now).refused).toBeNull();
    const after = readVolume(store, x0, y0, z0, 20, 10, 20, true);
    expect([...after.generated!]).toEqual([...want]);
    const differ: number[] = [];
    for (let i = 0; i < want.length; i++) if (after.values![i] !== after.generated![i]) differ.push(i);
    expect(differ).toEqual([at]);
    expect(after.values![at]).toBe(val(STONE));
    expect(applyEdits(store, diffs, scratch, revertOf([placed]), now).refused).toBeNull();
  });
});

/**
 * `readVolume` on a canned store of its own (SP5c spec §3.3): streaming frees columns at any moment, so a read that meets
 * one freed between two cells answers `unloaded`; the shared region above cannot bring a freed column back.
 */
describe('readVolume and a column freed during the read (SP5c spec §3.3)', () => {
  test('a column freed by the hook between cells 100 and 101 (`store.freeColumn` of cell 101\'s column): `unloaded`, the hook called for cells 0 … 100 only (and so with `gen`)', () => {
    for (const gen of [false, true]) {
      const s = cannedStore();
      // 16 × 2 × 4 cells over columns (−1, 0) and (0, 0): cell 101 is (x −3, y 68, z 2), of column (−1, 0).
      const seen: number[] = [];
      const r = readVolume(s, -8, 68, 0, 16, 2, 4, gen, (i) => {
        seen.push(i);
        if (i === 100) s.freeColumn((-8 + (101 % 16)) >> 4, 0);
      });
      expect([r.values, r.generated, r.why], `gen ${String(gen)}`).toEqual([null, null, 'unloaded']);
      expect(seen).toEqual(Array.from({ length: 101 }, (_, i) => i));
    }
  });

  test('with `gen`, a column whose proto is gone: `unloaded`; without `gen` the same box reads', () => {
    const s = cannedStore();
    s.freeProto(0, 0);
    // y 69 (stone) and 70 (air).
    expect(readVolume(s, -8, TOP, 0, 16, 2, 4, true).why).toBe('unloaded');
    const r = readVolume(s, -8, TOP, 0, 16, 2, 4, false);
    expect(r.why).toBeNull();
    expect([...r.values!].slice(0, 16)).toEqual(Array(16).fill(val(STONE)));
    expect([...r.values!].slice(64, 80)).toEqual(Array(16).fill(val(AIR)));
  });
});

/** Stone at and below y 69, air above. */
const TOP = 69;

/**
 * The canned 5 × 5 store (columns −2 … 2): every column claimed, its proto written and shared into the final set
 * (`shareFinal`) with the light of one `lightRegion` over the same flat world (horizontally uniform, so every column's
 * light is the centre's), the final heightmaps written, then committed Published. Unshared with a 16 MiB byte pool
 * unless `o` says otherwise (the really full store's cases, SP5c §3.2, share it so its retires wait in the limbo).
 * `o.spring` is a voxel of column (0, 0) under the ground generated as a water source in the rock, which lights nothing;
 * `o.lava` the least corner of 4 × 3 × 3 voxels of one section there generated as lava sources, whose light is left out.
 */
function cannedStore(
  maxBlockBytes = 16 * MiB, o: { readonly shared?: boolean; readonly maxByteBytes?: number; readonly spring?: readonly [x: number, y: number, z: number]; readonly lava?: readonly [x: number, y: number, z: number] } = {},
): VoxelStore {
  const s = createStore({ shared: o.shared ?? false, maxBlockBytes, maxByteBytes: o.maxByteBytes ?? 16 * MiB });
  const r = lightScratch.region;
  r.blocks.fill(AIR);
  r.blocks.fill(STONE, lightIndex(-15, -64, -15), lightIndex(-15, TOP + 1, -15));
  r.fluid.fill(0);
  r.lightBlocking.fill(TOP + 1);
  lightRegion(lightScratch, DEFAULT_LIGHT_TABLES, true);
  const light = Array.from({ length: SECTIONS }, (_, sy) => centreSection(lightScratch, sy).slice());
  const blocks = Array.from({ length: SECTIONS }, (_, sy) => {
    const b = new Uint16Array(4096);
    for (let ly = 0; ly < 16; ly++) b.fill(sy * 16 - 64 + ly <= TOP ? STONE : AIR, ly << 8, (ly + 1) << 8);
    return b;
  });
  const fluid = new Uint8Array(4096);
  /** The section of column (0, 0) that holds the spring or the lava, its blocks and its fluid. */
  let [wetSy, wetBlocks, wetFluid] = [-1, blocks[0]!, fluid];
  const wet = (byte: number, ...vs: ReadonlyArray<readonly [x: number, y: number, z: number]>): void => {
    wetSy = sectionOf(vs[0]![1]);
    wetBlocks = blocks[wetSy]!.slice();
    wetFluid = new Uint8Array(4096);
    for (const v of vs) {
      wetBlocks[idxOf(...v)] = AIR;
      wetFluid[idxOf(...v)] = byte;
    }
  };
  if (o.spring !== undefined) wet(WATER_SOURCE, o.spring);
  if (o.lava !== undefined) {
    const [x, y, z] = o.lava;
    wet(LAVA_SOURCE, ...Array.from({ length: 36 }, (_, i) => [x + (i & 3), y + ((i / 12) | 0), z + ((i >> 2) % 3)] as const));
  }
  for (let cz = -2; cz <= 2; cz++) {
    for (let cx = -2; cx <= 2; cx++) {
      const w = s.claimColumn(cx, cz, 0);
      for (let sy = 0; sy < SECTIONS; sy++) {
        if (sy === wetSy && cx === 0 && cz === 0) w.setProto(sy, wetBlocks, wetFluid);
        else w.setProto(sy, blocks[sy]!, fluid);
        w.shareFinal(sy, light[sy]!);
      }
      writeFinalHeightmaps((_lx, y) => (y <= TOP ? STONE : AIR), () => 0, w.aux());
      w.commit(3);
    }
  }
  return s;
}

describe('applyEdits on a canned store: the dirty set and StoreFull (SP5a spec §2.2, §2.6)', () => {
  const scratch = createEditScratch();

  test('the largest paste on dry land, 32,768 `still` sets with no fluid near, wakes nothing (SP7e spec §6.2, §14)', () => {
    const s = cannedStore(33 * MiB, { shared: true, maxByteBytes: 40 * MiB });
    const d = createDiffStore();
    const access = createStoreSimAccess(s, d, scratch, () => CLASS_PERMANENT, now);
    const paste = Array.from({ length: MAX_STEP_EDITS }, (_, i): Edit => ({
      ...set(-16 + (i % 32), TOP + 1 + (i >> 10), -16 + ((i >> 5) % 32), val(STONE), val(AIR)), still: true,
    }));
    const heard: Array<[voxels: number, visits: number]> = [];
    const r = applyEdits(s, d, scratch, paste, now, {
      written: (b) => {
        access.beginTick?.();
        heard.push([b.n, wakeBatch(access, b, () => {})]);
        access.beginTick?.();
      },
      standingClass: () => CLASS_MISSING,
    });
    expect(r.refused).toBeNull();
    expect(heard).toEqual([[32_768, 0]]);
  });

  test('a torch at world (15, 70, 15) of column (0, 0): `dirty` is exactly {(0, 0), (1, 0), (0, 1), (1, 1)}', () => {
    const s = cannedStore();
    const r = applyEdits(s, createDiffStore(), scratch, [set(15, 70, 15, val(TORCH), val(AIR))], now);
    expect(r.refused).toBeNull();
    expect(s.lightAt(15, 70, 15) & 15).toBe(14);
    expect(cols(r.dirty)).toEqual(names([0, 0], [1, 0], [0, 1], [1, 1]));
  });

  test('glass at (16, 70, 5), which changes no light: (0, 0) is dirty through the block ring alone (local x 0 of column (1, 0))', () => {
    const s = cannedStore();
    const lv = lightVersions(s, -2, -2, 5);
    const r = applyEdits(s, createDiffStore(), scratch, [set(16, 70, 5, val(GLASS), val(AIR))], now);
    expect(r.refused).toBeNull();
    expect(lightVersions(s, -2, -2, 5)).toEqual(lv);
    expect(cols(r.dirty)).toEqual(names([0, 0], [1, 0]));
  });

  test('bucket water placed into air at (0, 70, 0): (−1, −1), (−1, 0), (0, −1) and (0, 0) are dirty', () => {
    const s = cannedStore();
    const r = applyEdits(s, createDiffStore(), scratch, [set(0, 70, 0, val(AIR, WATER_SOURCE), val(AIR))], now);
    expect(r.refused).toBeNull();
    expect(s.fluidAt(0, 70, 0)).toBe(WATER_SOURCE);
    expect(cols(r.dirty)).toEqual(names([-1, -1], [-1, 0], [0, -1], [0, 0]));
  });

  test('`StoreFull` on the 2nd edit (a store whose `maxBlockBytes` leaves room for one slot): `refused` `\'full\'`; the first edit\'s voxel, light, heightmaps (aux A equal to before) and entry restored; the versions of the touched columns + 1 and `dirty` those columns, every other version unchanged', () => {
    const s = cannedStore(MiB);
    // 25 dense block slots (section 8 of each column) of the pool's 128; hold all but one.
    while (s.blockPool.freeCount() > 1) s.blockPool.alloc();
    expect(s.blockPool.slotCount()).toBe(s.blockPool.maxSlots);
    const d = createDiffStore();
    const auxOf = (cx: number, cz: number) => {
      const a = s.final(cx, cz)!.aux()!;
      return Buffer.from(a.worldSurfaceWG.buffer, a.worldSurfaceWG.byteOffset, 4096);
    };
    const aux = auxOf(0, 0).toString('hex');
    const vs = versions(s, -2, -2, 5);
    const light = s.lightAt(5, 70, 5);
    expect(light).toBe(0xF0);
    const r = applyEdits(s, d, scratch, [set(5, 70, 5, val(STONE), val(AIR)), set(21, 70, 5, val(STONE), val(AIR))], now);
    expect(r.refused).toBe('full');
    // Edit 1 wrote (0, 0)'s blocks and light; edit 2's block write in (1, 0) began. A MESH that read their slots
    // mid-batch is dropped by the bumped versions (§2.1), and the columns are remeshed.
    expect(cols(r.dirty)).toEqual(names([0, 0], [1, 0]));
    expect(valueAt(s, 5, 70, 5)).toBe(val(AIR));
    expect(s.lightAt(5, 70, 5)).toBe(light);
    expect(s.heightAt('worldSurface', 5, 5)).toBe(TOP + 1);
    expect(auxOf(0, 0).toString('hex')).toBe(aux);
    expect(entry(d, 5, 70, 5)).toBe(NO_ENTRY);
    expect(d.size).toBe(0);
    expect(cols(r.entryAdded)).toEqual([]);
    expect(cols(r.entryRemoved)).toEqual([]);
    const want = vs.slice();
    const at = (cx: number, cz: number): number => 3 * (5 * (cz + 2) + (cx + 2));
    want[at(0, 0)]! += 1;
    want[at(0, 0) + 1]! += 1;
    want[at(1, 0)]! += 1;
    expect(versions(s, -2, -2, 5)).toEqual(want);
    // The light of the whole store still equals a fresh lightRegion over the edited 3 × 3.
    expectLightFresh(s, 0, 0);
  });

  test('another throw after the first write (an injected bug in the 2nd edit\'s `replaceLight`) runs the same recovery, then propagates: the voxels, light, heightmaps (aux A) and DiffStore as before the batch, the touched columns\' versions + 1, and a later batch writes (SIM-2)', () => {
    const s = cannedStore();
    const d = createDiffStore();
    const auxOf = (cx: number, cz: number) => {
      const a = s.final(cx, cz)!.aux()!;
      return Buffer.from(a.worldSurfaceWG.buffer, a.worldSurfaceWG.byteOffset, 4096).toString('hex');
    };
    const aux = [auxOf(0, 0), auxOf(1, 0)];
    const vs = versions(s, -2, -2, 5);
    const light = [s.lightAt(5, 70, 5), s.lightAt(21, 70, 5)];
    // The edit writer of (1, 0) is the one the batch reopens (one per record claim): its light write throws.
    const w = s.reopenPublished(1, 0);
    const replaceLight = w.replaceLight;
    w.replaceLight = () => {
      throw new TypeError('injected bug');
    };
    const batch = [set(5, 70, 5, val(STONE), val(AIR)), set(21, 70, 5, val(STONE), val(AIR))];
    try {
      expect(() => applyEdits(s, d, scratch, batch, now)).toThrow('injected bug');
    } finally {
      w.replaceLight = replaceLight;
    }
    expect([valueAt(s, 5, 70, 5), valueAt(s, 21, 70, 5)]).toEqual([val(AIR), val(AIR)]);
    expect([s.lightAt(5, 70, 5), s.lightAt(21, 70, 5)]).toEqual(light);
    expect([s.heightAt('worldSurface', 5, 5), s.heightAt('worldSurface', 21, 5)]).toEqual([TOP + 1, TOP + 1]);
    expect([auxOf(0, 0), auxOf(1, 0)]).toEqual(aux);
    expect(d.size).toBe(0);
    // Edit 1 wrote (0, 0)'s blocks and light, edit 2 (1, 0)'s blocks and began its light: a MESH that read them is dropped.
    const want = vs.slice();
    const at = (cx: number, cz: number): number => 3 * (5 * (cz + 2) + (cx + 2));
    for (const k of [at(0, 0), at(0, 0) + 1, at(1, 0), at(1, 0) + 1]) want[k]! += 1;
    expect(versions(s, -2, -2, 5)).toEqual(want);
    // The 3 × 3 around (0, 0) holds (1, 0) too.
    expectLightFresh(s, 0, 0);
    // The writers hold no kept code: the same batch now writes and publishes.
    const r = applyEdits(s, d, scratch, batch, now);
    expect(r.refused).toBeNull();
    expect([valueAt(s, 5, 70, 5), valueAt(s, 21, 70, 5)]).toEqual([val(STONE), val(STONE)]);
    expectLightFresh(s, 0, 0);
  });
});

/**
 * SP5c spec §3.2 (D21): a really full store. The canned 5 × 5 store, shared (its retires wait in the limbo until a
 * drain), with a block pool of 33 MiB (4,224 slots) and a byte pool of 40 MiB (10,240 slots): both headrooms above
 * `HEADROOM_BLOCK_SLOTS` and `HEADROOM_BYTE_SLOTS` as built, each brought below its threshold by holding slots.
 */
describe('applyEdits on a really full store: the headroom check and the compensating pass (SP5c spec §3.2, D21)', () => {
  const scratch = createEditScratch();
  const full = (): VoxelStore => cannedStore(33 * MiB, { shared: true, maxByteBytes: 40 * MiB });
  /**
   * `n` underground stones of the editable 3 × 3 (columns −1 … 1) swapped for oak planks, 48 × 48 a layer from y 59
   * down: opaque for opaque, so no light changes and no byte slot (the fluid stays uniform).
   */
  const swap = (s: VoxelStore, n: number): Edit[] => Array.from({ length: n }, (_, k) => {
    const x = -16 + (k % 48);
    const z = -16 + (Math.floor(k / 48) % 48);
    const y = 59 - Math.floor(k / 2304);
    return set(x, y, z, val(OAK_PLANKS), valueAt(s, x, y, z));
  });
  /** `n` wall torches in the open air above the 3 × 3, 32 × 32 a layer at y 75: each relight writes light sections. */
  const torches = (s: VoxelStore, n: number): Edit[] => Array.from({ length: n }, (_, k) => {
    const x = -16 + (k & 31);
    const z = -16 + ((k >> 5) & 31);
    const y = 75 + (k >> 10);
    return set(x, y, z, val(WALL_TORCH), valueAt(s, x, y, z));
  });
  const inner = (): Array<[number, number]> => [-1, 0, 1].flatMap((cz) => [-1, 0, 1].map((cx): [number, number] => [cx, cz]));

  test('(a) block slots taken until `headroom(store.blockPool)` is 4,095: a 2,048-edit paste is refused `\'full\'` with nothing written, `dirty` empty, no version bumped; likewise with the byte pool\'s headroom at 8,191; a batch of `SUB_BATCH` edits is not checked', () => {
    const s = full();
    const d = createDiffStore();
    expect(HEADROOM_BLOCK_SLOTS).toBe(4096);
    expect(HEADROOM_BYTE_SLOTS).toBe(8192);
    expect(headroom(s.blockPool)).toBe(s.blockPool.freeCount() + s.blockPool.maxSlots - s.blockPool.slotCount());
    expect(headroom(s.blockPool)).toBeGreaterThanOrEqual(HEADROOM_BLOCK_SLOTS);
    expect(headroom(s.bytePool)).toBeGreaterThanOrEqual(HEADROOM_BYTE_SLOTS);
    const held: number[] = [];
    while (headroom(s.blockPool) > HEADROOM_BLOCK_SLOTS - 1) held.push(s.blockPool.alloc());
    expect(headroom(s.blockPool)).toBe(4095);
    expect(headroom(s.bytePool)).toBeGreaterThanOrEqual(HEADROOM_BYTE_SLOTS);

    const refusedWhole = (edits: readonly Edit[]): void => {
      const values = edits.map((e) => valueAt(s, e.x, e.y, e.z));
      const vs = versions(s, -2, -2, 5);
      const r = applyEdits(s, d, scratch, edits, now);
      expect(r.refused).toBe('full');
      expect(r.dirty.length).toBe(0);
      expect(r.limboMax).toBe(0);
      expect(cols(r.entryAdded)).toEqual([]);
      expect(cols(r.entryRemoved)).toEqual([]);
      expect(versions(s, -2, -2, 5)).toEqual(vs);
      expect(edits.filter((e, k) => valueAt(s, e.x, e.y, e.z) !== values[k]).length).toBe(0);
      expect(d.size).toBe(0);
    };
    refusedWhole(swap(s, 2048));

    // The check reads only a batch of more than SUB_BATCH edits: 512 at the same headroom are written.
    const small = swap(s, SUB_BATCH);
    expect(applyEdits(s, d, scratch, small, now).refused).toBeNull();
    expect(valueAt(s, small[0]!.x, small[0]!.y, small[0]!.z)).toBe(val(OAK_PLANKS));
    expect(applyEdits(s, d, scratch, small.map((e) => ({ ...e, value: e.expect, expect: e.value })), now).refused).toBeNull();
    expect(d.size).toBe(0);

    // The byte pool's threshold: block slots given back, byte slots taken until its headroom is 8,191.
    for (const id of held.splice(0)) s.blockPool.free(id);
    expect(headroom(s.blockPool)).toBeGreaterThanOrEqual(HEADROOM_BLOCK_SLOTS);
    while (headroom(s.bytePool) > HEADROOM_BYTE_SLOTS - 1) held.push(s.bytePool.alloc());
    expect(headroom(s.bytePool)).toBe(8191);
    refusedWhole(swap(s, 2048));
  });

  test('(b) a 4,096-edit batch, sub-batches 0-5 swapping underground stone for oak planks and 6-7 placing wall torches in the open air; the hook at edit 3,072 takes byte slots until 16 remain: sub-batch 6 throws `StoreFull`, `refused` `\'full\'`, the start state restored (voxels, light, heightmaps, DiffStore) and the compensating pass not throwing; once the hook\'s slots are freed and the limbo drained, every pool\'s live slots equal those before the batch', () => {
    const s = full();
    const d = createDiffStore();
    const edits = [...swap(s, 3072), ...torches(s, 1024)];
    expect(edits.length).toBe(4096);
    expect(Math.floor(3072 / SUB_BATCH)).toBe(6);
    expect(headroom(s.blockPool)).toBeGreaterThanOrEqual(HEADROOM_BLOCK_SLOTS);
    expect(headroom(s.bytePool)).toBeGreaterThanOrEqual(HEADROOM_BYTE_SLOTS);
    const values = edits.map((e) => valueAt(s, e.x, e.y, e.z));
    const aux = inner().map(([cx, cz]) => auxHex(s, cx, cz));
    const liveBefore = [live(s.blockPool), live(s.bytePool)];
    const held: number[] = [];
    let last = -1;
    const hook = {
      beforeEdit(k: number): void {
        last = k;
        // Another thread takes the byte pool's headroom between the check and sub-batch 6.
        if (k === 3072) while (headroom(s.bytePool) > 16) held.push(s.bytePool.alloc());
      },
    };
    const r = applyEdits(s, d, scratch, edits, now, hook);
    expect(held.length).toBeGreaterThan(0);
    expect(headroom(s.bytePool)).toBeLessThanOrEqual(16);
    // The StoreFull came from a real allocation in sub-batch 6 (a torch's relight), after sub-batches 0-5 published.
    expect(last).toBeGreaterThanOrEqual(3072);
    expect(last).toBeLessThan(3072 + SUB_BATCH);
    expect(r.refused).toBe('full');
    expect(edits.filter((e, k) => valueAt(s, e.x, e.y, e.z) !== values[k]).length).toBe(0);
    expectLightFresh(s, 0, 0);
    expect(inner().map(([cx, cz]) => auxHex(s, cx, cz))).toEqual(aux);
    expect(d.size).toBe(0);
    const dirty = cols(r.dirty);
    for (const [cx, cz] of inner()) expect(dirty).toContain(`${cx},${cz}`);
    expect(cols(r.entryAdded)).toEqual([]);
    expect(cols(r.entryRemoved)).toEqual([]);

    for (const id of held) s.bytePool.free(id);
    s.drain();
    expect(s.limboCount(s.thread)).toBe(0);
    expect([live(s.blockPool), live(s.bytePool)]).toEqual(liveBefore);
  });
});

describe('applyEdits on a canned store: the entry changes and the dirty-column set (SP5b spec §3.2, §3.3, D20)', () => {
  const scratch = createEditScratch();
  /** The canned store's generated value at y: stone at and below `TOP`, air above. */
  const generated = (y: number): number => val(y <= TOP ? STONE : AIR);
  const sortedKeys = (keys: Iterable<number>): number[] => [...keys].sort((a, b) => a - b);

  test('after 200 random edits (places, breaks, reverts, a refused batch), the union of `entryAdded` minus `entryRemoved` replayed into a set equals `diffs.columns()` after each batch', () => {
    const s = cannedStore();
    const d = createDiffStore();
    const replay = new Set<number>();
    const next = testRng(17);
    const rng = () => testFloat(next);
    const palette = [val(STONE), val(AIR), val(GLASS), val(TORCH), val(DIRT)];
    const tally = { places: 0, breaks: 0, reverts: 0, refused: 0, added: 0, removed: 0 };
    /** A random voxel holding an entry, as world (x, y, z), or null when the store holds none. */
    const someEntry = (): [number, number, number] | null => {
      const keys = [...d.columns()];
      if (keys.length === 0) return null;
      const key = keys[Math.floor(rng() * keys.length)]!;
      const cd = d.columnDiff(colKeyCx(key), colKeyCz(key))!;
      const k = Math.floor(rng() * cd.idx.length);
      const i = cd.idx[k]!;
      return [16 * colKeyCx(key) + (i & 15), 16 * cd.sy[k]! - 64 + (i >> 8), 16 * colKeyCz(key) + ((i >> 4) & 15)];
    };
    let posted = 0;
    for (let b = 0; posted < 200; b++) {
      const n = Math.min(1 + Math.floor(rng() * 3), 200 - posted);
      const batch: Edit[] = [];
      /** The value an earlier edit of the batch leaves at a voxel (the batch's `expect` chain). */
      const left = new Map<string, number>();
      for (let k = 0; k < n; k++) {
        const pick = rng() < 0.3 ? someEntry() : null;
        // Inside the inner 3 × 3 (columns −1 … 1), whose 3 × 3s are Published, around the stone's top.
        const [x, y, z] = pick ?? [-16 + Math.floor(rng() * 48), TOP - 2 + Math.floor(rng() * 5), -16 + Math.floor(rng() * 48)];
        const at = `${x},${y},${z}`;
        const cur = left.get(at) ?? valueAt(s, x, y, z);
        if (pick !== null) {
          batch.push({ x, y, z, op: 'revert', value: 0, expect: cur });
          left.set(at, generated(y));
          tally.reverts++;
        } else {
          const value = palette[Math.floor(rng() * palette.length)]!;
          batch.push(set(x, y, z, value, cur));
          left.set(at, value);
          if (value === val(AIR)) tally.breaks++;
          else tally.places++;
        }
      }
      // One batch, past the middle, with its last `expect` stale: refused `'changed'`, nothing written.
      const refuse = b === 60;
      if (refuse) {
        const e = batch[batch.length - 1]!;
        batch[batch.length - 1] = { ...e, expect: e.expect ^ 0x100 };
      }
      posted += n;
      const r = applyEdits(s, d, scratch, batch, now);
      expect(r.refused, `batch ${b}`).toBe(refuse ? 'changed' : null);
      if (refuse) {
        tally.refused++;
        expect([r.entryAdded.length, r.entryRemoved.length]).toEqual([0, 0]);
      }
      for (const key of r.entryAdded) replay.add(key);
      for (const key of r.entryRemoved) replay.delete(key);
      tally.added += r.entryAdded.length;
      tally.removed += r.entryRemoved.length;
      expect(sortedKeys(replay), `batch ${b}`).toEqual(sortedKeys(d.columns()));
    }
    expect(posted).toBe(200);
    expect(tally.refused).toBe(1);
    // The run exercised each kind of edit, and columns both gained and lost their entries.
    for (const kind of ['places', 'breaks', 'reverts', 'added', 'removed'] as const) expect(tally[kind], kind).toBeGreaterThan(0);
  });

  test('a batch refused `\'full\'` restores its entries and reports neither added nor removed, while its columns stay dirty (restored values marked)', () => {
    const s = cannedStore(MiB);
    while (s.blockPool.freeCount() > 1) s.blockPool.alloc();
    const d = createDiffStore();
    // An entry of (0, 0) from before the batch, its column's dirty mark already taken (as a flush would).
    d.set(0, 0, sectionOf(60), idxOf(3, 60, 3), val(GLASS));
    expect(sortedKeys(d.takeDirty())).toEqual([colKey(0, 0)]);
    const r = applyEdits(s, d, scratch, [set(5, 70, 5, val(STONE), val(AIR)), set(21, 70, 5, val(STONE), val(AIR))], now);
    expect(r.refused).toBe('full');
    expect([r.entryAdded.length, r.entryRemoved.length]).toEqual([0, 0]);
    // The first edit's entry was recorded, then restored; the earlier entry is untouched.
    expect(entry(d, 5, 70, 5)).toBe(NO_ENTRY);
    expect(entry(d, 3, 60, 3)).toBe(val(GLASS));
    expect(sortedKeys(d.columns())).toEqual([colKey(0, 0)]);
    // The recorded and restored column is marked; (1, 0), whose entry was never recorded, is not.
    expect(sortedKeys(d.takeDirty())).toEqual([colKey(0, 0)]);
    expect(sortedKeys(d.takeDirty())).toEqual([]);
  });
});

describe('a saved torch after a reload (SP5a spec §1.2, D23; SP5b lever 18f)', () => {
  test('a reloaded world\'s saved torch lights exactly as one placed live', async () => {
    const params = resolveProfile('default');
    const sp = findSpawn(createGenContext(seedFromInput('42'), params));
    const C: [number, number] = [sp.x >> 4, sp.z >> 4];
    const region = { seed: '42', params, cx0: C[0] - 2, cz0: C[1] - 2, w: 5, h: 5, upTo: 'L', order: 'spiral', threads: 1 } as const;
    const live = (await genRegion(region)).view.store;
    const diffs = createDiffStore();
    // A torch on the surface of C, planks on the surface of its east neighbour, the surface voxel of its south one dug out.
    const top = (x: number, z: number): number => live.heightAt('worldSurface', x, z)!;
    const torch: [number, number, number] = [16 * C[0] + 6, 0, 16 * C[1] + 9];
    torch[1] = top(torch[0], torch[2]);
    const planks: [number, number, number] = [16 * (C[0] + 1) + 8, 0, 16 * C[1] + 4];
    planks[1] = top(planks[0], planks[2]);
    const dug: [number, number, number] = [16 * C[0] + 3, 0, 16 * (C[1] + 1) + 12];
    dug[1] = top(dug[0], dug[2]) - 1;
    const edits = [set(...torch, val(TORCH), valueAt(live, ...torch)), set(...planks, val(OAK_PLANKS), valueAt(live, ...planks)), set(...dug, val(AIR), valueAt(live, ...dug))];
    expect(applyEdits(live, diffs, createEditScratch(), edits, now).refused).toBeNull();
    expect(live.final(C[0], C[1])!.light(torch[0] & 15, torch[1], torch[2] & 15) & 15, 'the live torch\'s block light').toBe(14);

    // The reload: the sim's entries, as a flush saves them, overlaid by D on a fresh generation.
    const saved = new Map<number, ColumnDiff>();
    for (let cz = region.cz0; cz < region.cz0 + region.h; cz++) {
      for (let cx = region.cx0; cx < region.cx0 + region.w; cx++) {
        const d = readDiff(diffs, cx, cz);
        if (d !== null) saved.set(colKey(cx, cz), d);
      }
    }
    expect(saved.size).toBe(3);
    const reloaded = (await genRegion({ ...region, diff: saved })).view.store;
    // Only the torch's column is flagged: the planks and the dug voxel emit nothing.
    expect([reloaded.diffFlag(C[0], C[1]), reloaded.diffFlag(C[0] + 1, C[1]), reloaded.diffFlag(C[0], C[1] + 1)]).toEqual([true, false, false]);
    for (const [x, y, z] of [torch, planks, dug]) expect(valueAt(reloaded, x, y, z), `(${x}, ${y}, ${z})`).toBe(valueAt(live, x, y, z));
    // Every lit column's light, voxel for voxel, and the whole region's lit hash.
    for (let cz = region.cz0; cz < region.cz0 + region.h; cz++) {
      for (let cx = region.cx0; cx < region.cx0 + region.w; cx++) {
        const a = live.final(cx, cz)!;
        const b = reloaded.final(cx, cz)!;
        for (let sy = 0; sy < SECTIONS; sy++) {
          const la = a.sectionLight(sy);
          const lb = b.sectionLight(sy);
          const wa = typeof la === 'number' ? new Uint8Array(4096).fill(la) : la;
          const wb = typeof lb === 'number' ? new Uint8Array(4096).fill(lb) : lb;
          expect(Buffer.from(wb).equals(Buffer.from(wa)), `(${cx}, ${cz}) sy ${sy}`).toBe(true);
        }
      }
    }
    expect(litRegionHash(reloaded, region.cx0, region.cz0, region.w, region.h)).toBe(litRegionHash(live, region.cx0, region.cz0, region.w, region.h));
  }, 120_000);
});

/**
 * SP7c (spec §6.1-§6.3, §3.2; D8, D12, D16; Spec correction 1; Review Focus 1): a click's `looseFluid` edit is
 * checked on the block state and written by the loose rule, a paste's `still` water is written finite, a voxel of the
 * sea emptied by a break holds it again beside a standing permanent source (SP7e spec §6.4), and the accepted batch's
 * changed voxels reach the `written` hook (the sim handler's scheduling). Its own seed-42 region (the same 5 × 5 at
 * the spawn): W is a proto water source of an inner column (an air voxel whose generated and proto fluid are
 * `WATER_SOURCE`), no spring's own (the voxel above or below it is no rock) and beside another generated source, with
 * a solid neighbour R (`FLUID_MODE` block, no fluid); A a dry air voxel over the surface of the centre column. Each
 * case leaves the voxels as it found them.
 */
describe('SP7c edits: loose clicks, finite user water, the `written` hook (SP7c spec §6.1-§6.3, §3.2)', () => {
  let store: VoxelStore;
  const diffs = createDiffStore();
  const scratch = createEditScratch();
  let W = { x: 0, y: 0, z: 0 };
  let R = { x: 0, y: 0, z: 0 };
  let A = { x: 0, y: 0, z: 0 };
  const SOURCE = val(AIR, WATER_SOURCE);
  const at = (v: { x: number; y: number; z: number }): number => valueAt(store, v.x, v.y, v.z);
  const entryAt = (v: { x: number; y: number; z: number }): number => entry(diffs, v.x, v.y, v.z);
  /** The `written` calls, the values they say were replaced, and the hooks; `classOf` the standing sources' class. */
  const hooked = (classOf: ClassOf = () => CLASS_MISSING) => {
    const calls: Array<[number, number, number]> = [];
    const replaced: number[] = [];
    const hooks: EditHooks = {
      written: (b) => {
        for (let k = 0; k < b.n; k++) {
          calls.push([b.x[k]!, b.y[k]!, b.z[k]!]);
          replaced.push(b.before[k]!);
        }
      },
      standingClass: classOf,
    };
    return { calls, replaced, hooks };
  };
  const run = (edits: readonly Edit[], hooks?: EditHooks): EditResult => applyEdits(store, diffs, scratch, edits, now, hooks);
  const loose = (v: { x: number; y: number; z: number }, value: number, expectV: number): Edit => ({ ...v, op: 'set', value, expect: expectV, looseFluid: true });
  const exact = (v: { x: number; y: number; z: number }, value: number, expectV: number): Edit => ({ ...v, op: 'set', value, expect: expectV });
  /** Puts v back to its generated value with no entry. */
  const regen = (v: { x: number; y: number; z: number }): void => {
    expect(run([{ ...v, op: 'revert', value: 0, expect: at(v) }]).refused).toBeNull();
    expect(entryAt(v)).toBe(NO_ENTRY);
  };
  const water = (level: number): number => (FLUID_WATER << 4) | level;

  beforeAll(async () => {
    const params = resolveProfile('default');
    const sp = findSpawn(createGenContext(seedFromInput('42'), params));
    const [scx, scz] = [sp.x >> 4, sp.z >> 4];
    store = (await genRegion({ seed: '42', params, cx0: scx - 2, cz0: scz - 2, w: 5, h: 5, upTo: 'L', order: 'spiral', threads: 1 })).view.store;
    let found = false;
    for (let cz = scz - 1; cz <= scz + 1 && !found; cz++) {
      for (let cx = scx - 1; cx <= scx + 1 && !found; cx++) {
        const p = store.proto(cx, cz)!;
        const g = store.generated(cx, cz)!;
        for (let y = -63; y < 318 && !found; y++) {
          for (let lz = 1; lz < 15 && !found; lz++) {
            for (let lx = 1; lx < 15 && !found; lx++) {
              if (g.block(lx, y, lz) !== AIR || g.fluid(lx, y, lz) !== WATER_SOURCE || p.fluid(lx, y, lz) !== WATER_SOURCE) continue;
              if ([y - 1, y + 1].every((vy) => FLUID_MODE[g.block(lx, vy, lz)] === FLUID_MODE_BLOCK)) continue;
              const beside = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]] as const;
              if (!beside.some(([dx, dy, dz]) => generatedAt(g, 16 * cx + lx + dx, y + dy, 16 * cz + lz + dz) === SOURCE)) continue;
              for (const [dx, dy, dz] of [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 0, -1], [0, 0, 1]] as const) {
                const b = g.block(lx + dx, y + dy, lz + dz);
                if (b === AIR || FLUID_MODE[b] !== FLUID_MODE_BLOCK || g.fluid(lx + dx, y + dy, lz + dz) !== NO_FLUID) continue;
                W = { x: 16 * cx + lx, y, z: 16 * cz + lz };
                R = { x: W.x + dx, y: W.y + dy, z: W.z + dz };
                found = true;
                break;
              }
            }
          }
        }
      }
    }
    expect(found, 'an inner proto water source beside a solid voxel and another source').toBe(true);
    const x = 16 * scx + 6;
    const z = 16 * scz + 9;
    A = { x, y: store.heightAt('worldSurface', x, z)!, z };
    expect([at(W), at(A)]).toEqual([SOURCE, val(AIR)]);
  }, 120_000);

  test('a break beside a lake calls `written` once for the edited voxel; the handler schedules it and its 6 neighbours at now + 5', () => {
    // The handler's half (its `written` schedules the voxel and its 6 neighbours at `REVEAL_TICKS_WATER`) is pinned in
    // `simHandler.test.ts` ("after simResume, a break beside water: …").
    const before = at(R);
    const { calls, replaced, hooks } = hooked();
    const r = run([loose(R, val(AIR), before)], hooks);
    expect(r.refused).toBeNull();
    expect(at(R), 'a solid block breaks to dry air').toBe(val(AIR));
    expect([calls, replaced]).toEqual([[[R.x, R.y, R.z]], [before]]);
    regen(R);
    expect(at(R)).toBe(before);
  });

  test('an edit whose value equals the current value calls no `written`', () => {
    const { calls, replaced, hooks } = hooked();
    const stone = at(R);
    expect(run([exact(R, stone, stone)], hooks).refused).toBeNull();
    // A batch that sets A and puts it back: a voxel that comes twice comes once, with the value it had before the batch.
    expect(run([exact(A, val(GLASS), val(AIR)), exact(A, val(GLASS), val(GLASS)), exact(A, val(AIR), val(GLASS))], hooks).refused).toBeNull();
    expect(calls).toEqual([[A.x, A.y, A.z]]);
    expect(replaced, 'the value before the batch').toEqual([val(AIR)]);
    // A refused batch calls nothing.
    calls.length = 0;
    expect(run([exact(A, val(GLASS), val(AIR)), exact(A, val(STONE), val(DIRT))], hooks).refused).toBe('changed');
    expect(calls).toEqual([]);
    expect(at(A)).toBe(val(AIR));
    regen(A);
  });

  test('a `looseFluid` place of stone over a voxel whose fluid changed since the click (`expect` 3/8, now 5/8): accepted, `prev` the actual 5/8 value\'s entry, fluid cleared', () => {
    const now58 = val(AIR, water(3));
    expect(run([exact(A, now58, val(AIR))]).refused).toBeNull();
    const r = run([loose(A, val(STONE), val(AIR, water(5)))]);
    expect(r.refused).toBeNull();
    expect([[...r.prev], [...r.next]]).toEqual([[now58], [val(STONE)]]);
    expect(at(A)).toBe(val(STONE));
    regen(A);
  });

  test('the same place without `looseFluid`: refused `changed`', () => {
    const now58 = val(AIR, water(3));
    expect(run([exact(A, now58, val(AIR))]).refused).toBeNull();
    const r = run([exact(A, val(STONE), val(AIR, water(5)))]);
    expect(r.refused).toBe('changed');
    expect(at(A)).toBe(now58);
    regen(A);
  });

  test('a `looseFluid` break of a waterlogged ladder whose water moved keeps the current fluid byte', () => {
    expect(run([exact(A, val(LADDER, water(3)), val(AIR))]).refused).toBeNull();
    // The click read the ladder holding a source and broke it to air holding the source.
    const r = run([loose(A, val(AIR, WATER_SOURCE), val(LADDER, WATER_SOURCE))]);
    expect(r.refused).toBeNull();
    expect(at(A)).toBe(val(AIR, water(3)));
    regen(A);
  });

  test('a `looseFluid` place of a displace state (torch) where water arrived since the click: refused `changed`', () => {
    expect(run([exact(A, val(AIR, water(3)), val(AIR))]).refused).toBeNull();
    const r = run([loose(A, val(TORCH), val(AIR))]);
    expect(r.refused).toBe('changed');
    expect(at(A)).toBe(val(AIR, water(3)));
    regen(A);
  });

  test('undo keeps exact validation: a `set` whose voxel\'s fluid moved is refused `changed`', () => {
    // An undo step's set of A back to air, recorded when A held 3/8; the water moved to 5/8 since.
    expect(run([exact(A, val(AIR, water(3)), val(AIR))]).refused).toBeNull();
    const r = run([exact(A, val(AIR), val(AIR, water(5)))]);
    expect(r.refused).toBe('changed');
    expect(at(A)).toBe(val(AIR, water(3)));
    regen(A);
  });

  test('a paste\'s water (`still`, `AIR << 8 | 0x10`) is written `0x90`; over the same water byte it keeps the voxel\'s byte (no bit 7); `still` edits are written to the hook as clicks are', () => {
    const { calls, hooks } = hooked();
    const r = run([{ ...exact(A, SOURCE, val(AIR)), still: true }], hooks);
    expect(r.refused).toBeNull();
    expect([at(A), entryAt(A)]).toEqual([val(AIR, 0x90), val(AIR, 0x90)]);
    // A waterlogged ladder pasted over the sea's byte keeps the voxel's byte: its class stays.
    expect(run([{ ...exact(W, val(LADDER, WATER_SOURCE), SOURCE), still: true }], hooks).refused).toBeNull();
    expect(at(W)).toBe(val(LADDER, 0x10));
    expect(calls).toEqual([[A.x, A.y, A.z], [W.x, W.y, W.z]]);
    regen(A);
    regen(W);
  });

  test('a marked voxel\'s byte (88, SP7f §7.3) pastes as small water without bit 6; onto the marked voxel itself it changes nothing', () => {
    const marked = val(AIR, 88);
    const { calls, hooks } = hooked();
    expect(run([{ ...exact(A, marked, val(AIR)), still: true }], hooks).refused).toBeNull();
    expect([store.fluidAt(A.x, A.y, A.z), entryAt(A)]).toEqual([152, val(AIR, 152)]);
    // Onto a marked voxel: the byte as copied, and as the clipboard gives it (bit 6 cleared).
    expect(run([exact(A, marked, val(AIR, 152))]).refused).toBeNull();
    for (const value of [marked, val(AIR, 24)]) {
      expect(run([{ ...exact(A, value, marked), still: true }], hooks).refused).toBeNull();
      expect([store.fluidAt(A.x, A.y, A.z), entryAt(A)]).toEqual([88, marked]);
    }
    expect(calls, 'the first paste alone: the two that change nothing are not in it').toEqual([[A.x, A.y, A.z]]);
    regen(A);
  });

  test('a contact voxel rewritten by endless lava keeps no entry (SP7e §9.5)', () => {
    expect(entryFor((AIR << 8) | endlessLavaByte(3, 0x62, CLASS_PERMANENT), (AIR << 8) | 0x62, false)).toBe(NO_ENTRY);
  });

  test('pasted lava (`still`) is written small; over the same lava byte it keeps the voxel\'s byte (SP7e §9.5)', () => {
    const { calls, hooks } = hooked();
    // Into air: a lava source, and a contact's byte as it was copied.
    for (const byte of [LAVA_SOURCE, 0x60]) {
      expect(run([{ ...exact(A, val(AIR, byte), val(AIR)), still: true }], hooks).refused).toBeNull();
      expect([at(A), entryAt(A)], `byte ${byte}`).toEqual([val(AIR, 0xA0), val(AIR, 0xA0)]);
      regen(A);
    }
    expect(calls).toEqual([[A.x, A.y, A.z], [A.x, A.y, A.z]]);
    // Onto a voxel that holds the same bits 0-5, with bit 6 or without it: nothing changes.
    for (const held of [LAVA_SOURCE, 0x60]) {
      expect(run([exact(A, val(AIR, held), val(AIR))]).refused).toBeNull();
      for (const byte of [LAVA_SOURCE, 0x60]) {
        expect(run([{ ...exact(A, val(AIR, byte), val(AIR, held)), still: true }], hooks).refused).toBeNull();
        expect([at(A), entryAt(A)], `byte ${byte} onto ${held}`).toEqual([val(AIR, held), val(AIR, held)]);
      }
      regen(A);
    }
    expect(calls.length, 'the pastes that change nothing are not in it').toBe(2);
  });

  test('a lava bucket writes small lava (SP7e spec §7.6)', () => {
    // As the page posts it, and a plain source's byte: the sim's rule makes both small, as it does the water bucket's.
    for (const byte of [LAVA_SOURCE | FLUID_FINITE, LAVA_SOURCE]) {
      expect(run([loose(A, val(AIR, byte), val(AIR))]).refused).toBeNull();
      expect([at(A), entryAt(A)], `byte ${byte}`).toEqual([val(AIR, 160), val(AIR, 160)]);
      regen(A);
    }
    // Over water that came since the click, whatever its level.
    expect(run([exact(A, val(AIR, water(3)), val(AIR))]).refused).toBeNull();
    expect(run([loose(A, val(AIR, 160), val(AIR))]).refused).toBeNull();
    expect(at(A)).toBe(val(AIR, 160));
    regen(A);
  });

  test('into lava it changes nothing (SP7e spec §7.6)', () => {
    // An endless source, an endless flow, small lava of 3/8.
    for (const held of [LAVA_SOURCE, packFluid(FLUID_LAVA, 4), packFluid(FLUID_LAVA, 5, false, false, true)]) {
      expect(run([exact(A, val(AIR, held), val(AIR))]).refused).toBeNull();
      const { calls, hooks } = hooked();
      const r = run([loose(A, val(AIR, 160), val(AIR))], hooks);
      expect([r.refused, [...r.next], r.dirty.length], `into ${held}`).toEqual([null, [...r.prev], 0]);
      expect([at(A), entryAt(A), calls]).toEqual([val(AIR, held), val(AIR, held), []]);
      regen(A);
    }
  });

  test('a stone placed in the sea clears the fluid; a waterlogged ladder placed in the sea keeps `0x10` with no bit 7', () => {
    const r = run([loose(W, val(STONE), SOURCE)]);
    expect(r.refused).toBeNull();
    expect(at(W)).toBe(val(STONE));
    regen(W);
    expect(run([loose(W, val(LADDER, WATER_SOURCE), SOURCE)]).refused).toBeNull();
    expect(at(W)).toBe(val(LADDER, 0x10));
    regen(W);
  });

  test('a water bucket aimed at a sea voxel changes nothing', () => {
    const { calls, hooks } = hooked();
    const vs = versions(store, W.x >> 4, W.z >> 4, 1);
    const r = run([loose(W, SOURCE, SOURCE)], hooks);
    expect(r.refused).toBeNull();
    expect([at(W), entryAt(W), [...r.prev], [...r.next], r.dirty.length]).toEqual([SOURCE, NO_ENTRY, [NO_ENTRY], [NO_ENTRY], 0]);
    expect(versions(store, W.x >> 4, W.z >> 4, 1), 'nothing written').toEqual(vs);
    expect(calls).toEqual([]);
    // The bucket into dry air writes finite water.
    expect(run([loose(A, SOURCE, val(AIR))], hooks).refused).toBeNull();
    expect(at(A)).toBe(val(AIR, WATER_SOURCE | FLUID_FINITE));
    expect(calls).toEqual([[A.x, A.y, A.z]]);
    regen(A);
  });

  test('a stone placed into the sea, then broken: the break writes the generated `WATER_SOURCE`, its entry is removed (`next` = `NO_ENTRY`), and `written` hears that one voxel at each edit', () => {
    // Every standing source permanent by a fake (the sim handler's hook is the classifier). What the water does in the
    // 60 rounds after such a break is `fluidStep.test.ts`', on `simWorld`.
    const { calls, hooks } = hooked(() => CLASS_PERMANENT);
    const placed = run([loose(W, val(STONE), SOURCE)], hooks);
    expect(placed.refused).toBeNull();
    expect([at(W), entryAt(W)]).toEqual([val(STONE), val(STONE)]);
    const broken = run([loose(W, val(AIR), val(STONE))], hooks);
    expect(broken.refused).toBeNull();
    expect([[...broken.prev], [...broken.next]]).toEqual([[val(STONE)], [NO_ENTRY]]);
    expect([at(W), entryAt(W)]).toEqual([SOURCE, NO_ENTRY]);
    expect(calls).toEqual([[W.x, W.y, W.z], [W.x, W.y, W.z]]);
  });

  test('the same on a lake source: the break leaves air (finite water is not created)', () => {
    const { hooks } = hooked(() => CLASS_FINITE);
    expect(run([loose(W, val(STONE), SOURCE)], hooks).refused).toBeNull();
    const broken = run([loose(W, val(AIR), val(STONE))], hooks);
    expect(broken.refused).toBeNull();
    expect([at(W), entryAt(W), [...broken.next]]).toEqual([val(AIR), val(AIR), [val(AIR)]]);
    regen(W);
    expect(at(W)).toBe(SOURCE);
  });

  test('over a batch (SP7e spec §6.4): two stones side by side in the sea, broken together, are both sea again; a voxel broken and then filled keeps what its last edit wrote', () => {
    const { hooks } = hooked(() => CLASS_PERMANENT);
    const N = ([[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]] as const)
      .map(([dx, dy, dz]) => ({ x: W.x + dx, y: W.y + dy, z: W.z + dz })).find((v) => at(v) === SOURCE)!;
    const stones = [loose(W, val(STONE), SOURCE), loose(N, val(STONE), SOURCE)];
    expect(run(stones, hooks).refused).toBeNull();
    expect(run([loose(W, val(AIR), val(STONE)), loose(N, val(AIR), val(STONE))], hooks).refused).toBeNull();
    expect([at(W), at(N), entryAt(W), entryAt(N)]).toEqual([SOURCE, SOURCE, NO_ENTRY, NO_ENTRY]);
    expect(run(stones, hooks).refused).toBeNull();
    expect(run([loose(W, val(AIR), val(STONE)), loose(W, val(DIRT), val(AIR))], hooks).refused).toBeNull();
    expect([at(W), entryAt(W)]).toEqual([val(DIRT), val(DIRT)]);
    regen(W);
    regen(N);
  });

  test('a move\'s source cell (SP7e spec §6.4): a `still` `revert` of a voxel generated as water writes `AIR << 8`, its entry; the same without `still` (an undo\'s) writes the generated value and leaves no entry', () => {
    const { hooks } = hooked(() => CLASS_PERMANENT);
    const back = (still: boolean, expectV: number): Edit => ({ ...W, op: 'revert', value: 0, expect: expectV, tool: true, ...(still ? { still } : {}) });
    const moved = run([back(true, SOURCE)], hooks);
    expect(moved.refused).toBeNull();
    expect([at(W), entryAt(W), [...moved.prev], [...moved.next]]).toEqual([val(AIR), val(AIR), [NO_ENTRY], [val(AIR)]]);
    const undone = run([back(false, val(AIR))], hooks);
    expect(undone.refused).toBeNull();
    expect([at(W), entryAt(W), [...undone.prev], [...undone.next]]).toEqual([SOURCE, NO_ENTRY, [val(AIR)], [NO_ENTRY]]);
    // A source cell generated as rock comes back as rock, as before.
    const rock = at(R);
    expect(run([exact(R, val(GLASS), rock)]).refused).toBeNull();
    expect(run([{ ...R, op: 'revert', value: 0, expect: val(GLASS), still: true, tool: true }], hooks).refused).toBeNull();
    expect([at(R), entryAt(R)]).toEqual([rock, NO_ENTRY]);
  });

  // SP7c Task 30 (spec §6.4, D6): the empty bucket's `take`, answered by the voxel's class. `currentClass` is the sim
  // handler's rule (`voxelClass` over the store's value and generated value) with a fake `classOf` for the untouched
  // voxels (W the sea or a lake by the case).
  /** The hooks of a take: `written` recorded, `currentClass` by `voxelClass` with `classOf` for untouched voxels. */
  const takeHooks = (classOf: ClassOf) => {
    const { calls, hooks } = hooked();
    hooks.currentClass = (x, y, z) => {
      const g = store.generated(x >> 4, z >> 4);
      return voxelClass(valueAt(store, x, y, z), g === null ? -1 : generatedAt(g, x, y, z), classOf, x, y, z);
    };
    return { calls, hooks };
  };
  const take = (v: { x: number; y: number; z: number }, expectV: number): Edit => ({ ...loose(v, val(expectV >>> 8), expectV), bucket: 'take' });
  const finite = (n: number): number => (FLUID_WATER << 4) | (8 - n) | FLUID_FINITE;

  test('a take on a finite lake voxel holding 3/8: accepted, fluid 0, `written` called', () => {
    expect(run([exact(A, val(AIR, finite(3)), val(AIR))]).refused).toBeNull();
    const { calls, hooks } = takeHooks(() => CLASS_PERMANENT);
    const r = run([take(A, val(AIR, finite(3)))], hooks);
    expect(r.refused).toBeNull();
    expect(at(A)).toBe(val(AIR, NO_FLUID));
    expect([[...r.next]]).toEqual([[NO_ENTRY]]);
    expect(calls).toEqual([[A.x, A.y, A.z]]);
  });

  test('a take on a sea voxel: refused `permanent`, nothing written, `dirty`, `entryAdded`, `entryRemoved` empty', () => {
    const { calls, hooks } = takeHooks(() => CLASS_PERMANENT);
    const vs = versions(store, (W.x >> 4) - 1, (W.z >> 4) - 1, 3);
    const r = run([take(W, SOURCE)], hooks);
    expect(r.refused).toBe('permanent');
    expect([at(W), entryAt(W), [...r.prev], [...r.next]]).toEqual([SOURCE, NO_ENTRY, [NO_ENTRY], [NO_ENTRY]]);
    expect([r.dirty.length, r.entryAdded.length, r.entryRemoved.length]).toEqual([0, 0, 0]);
    expect(versions(store, (W.x >> 4) - 1, (W.z >> 4) - 1, 3), 'nothing written').toEqual(vs);
    expect(calls).toEqual([]);
  });

  test('on `CLASS_MISSING`: refused `permanent`', () => {
    const { calls, hooks } = takeHooks(() => CLASS_MISSING);
    const r = run([take(W, SOURCE)], hooks);
    expect(r.refused).toBe('permanent');
    expect(at(W)).toBe(SOURCE);
    expect(calls).toEqual([]);
  });

  test('on a voxel whose water left since the click: refused `changed`', () => {
    // The click saw 3/8 finite at A; the water moved on and A is dry air now.
    const { calls, hooks } = takeHooks(() => CLASS_FINITE);
    const r = run([take(A, val(AIR, finite(3)))], hooks);
    expect(r.refused).toBe('changed');
    expect(at(A)).toBe(val(AIR));
    expect(calls).toEqual([]);
  });

  test('on small lava: taken', () => {
    const small = val(AIR, LAVA_SOURCE | FLUID_FINITE);
    expect(run([exact(A, small, val(AIR))]).refused).toBeNull();
    const { calls, hooks } = takeHooks(() => CLASS_PERMANENT);
    const r = run([take(A, small)], hooks);
    expect(r.refused).toBeNull();
    expect([at(A), entryAt(A)]).toEqual([val(AIR), NO_ENTRY]);
    expect(calls).toEqual([[A.x, A.y, A.z]]);
  });

  test('on endless lava, or lava of a class not known yet: refused permanent, 8 eighths of lava', () => {
    const lava = val(AIR, LAVA_SOURCE);
    expect(run([exact(A, lava, val(AIR))]).refused).toBeNull();
    for (const cls of [CLASS_PERMANENT, CLASS_MISSING]) {
      const { calls, hooks } = hooked();
      hooks.currentClass = () => cls;
      const r = run([take(A, lava)], hooks);
      expect([r.refused, r.takenFluid, r.takenEighths], `class ${cls}`).toEqual(['permanent', FLUID_LAVA, 8]);
      expect([at(A), entryAt(A), [...r.next], r.dirty.length]).toEqual([lava, lava, [...r.prev], 0]);
      expect(calls).toEqual([]);
    }
    regen(A);
  });

  test('a waterlogging block placed in an untouched lake, then taken: accepted (finite by `voxelClass`)', () => {
    // W an untouched lake voxel: `classOf` finite there. The ladder keeps the lake's generated byte (no bit 7).
    const lake: ClassOf = (x, y, z) => (x === W.x && y === W.y && z === W.z ? CLASS_FINITE : CLASS_PERMANENT);
    const { calls, hooks } = takeHooks(lake);
    expect(run([loose(W, val(LADDER, WATER_SOURCE), SOURCE)], hooks).refused).toBeNull();
    expect(at(W)).toBe(val(LADDER, WATER_SOURCE));
    expect(hooks.currentClass!(W.x, W.y, W.z)).toBe(CLASS_FINITE);
    const r = run([take(W, val(LADDER, WATER_SOURCE))], hooks);
    expect(r.refused).toBeNull();
    expect(at(W)).toBe(val(LADDER, NO_FLUID));
    expect(calls).toEqual([[W.x, W.y, W.z], [W.x, W.y, W.z]]);
    regen(W);
    expect(at(W)).toBe(SOURCE);
  });

  test('what a take gave (SP7e spec §7.7): the sea, a full small voxel, two films, a dry voxel, lava', () => {
    const gave = (r: EditResult): unknown[] => [r.refused, r.takenFluid, r.takenEighths];
    // The sea: refused, nothing written, 8 eighths of water for the page.
    const sea = run([take(W, SOURCE)], takeHooks(() => CLASS_PERMANENT).hooks);
    expect(gave(sea)).toEqual(['permanent', FLUID_WATER, 8]);
    expect([[...sea.next], at(W)]).toEqual([[...sea.prev], SOURCE]);
    // A class not known yet answers the same.
    expect(gave(run([take(W, SOURCE)], takeHooks(() => CLASS_MISSING).hooks))).toEqual(['permanent', FLUID_WATER, 8]);
    // A film of 3 beside one of 2: the gather takes both.
    const B = { ...A, x: A.x + 1 };
    run([exact(A, val(AIR, finite(3)), val(AIR)), exact(B, val(AIR, finite(2)), val(AIR))]);
    expect(gave(run([take(A, val(AIR, finite(3)))], takeHooks(() => CLASS_PERMANENT).hooks))).toEqual([null, FLUID_WATER, 5]);
    expect([at(A), at(B)]).toEqual([val(AIR), val(AIR)]);
    // A full small voxel: 8 (the gather itself takes nothing).
    run([exact(A, val(AIR, finite(8)), val(AIR))]);
    expect(gave(run([take(A, val(AIR, finite(8)))], takeHooks(() => CLASS_PERMANENT).hooks))).toEqual([null, FLUID_WATER, 8]);
    // A dry voxel.
    expect(gave(run([take(A, val(AIR, finite(8)))], takeHooks(() => CLASS_FINITE).hooks))).toEqual(['changed', FLUID_NONE, 0]);
    // Lava, and a batch that is no take.
    const small = val(AIR, LAVA_SOURCE | FLUID_FINITE);
    const put = run([exact(A, small, val(AIR))]);
    expect(gave(put)).toEqual([null, FLUID_NONE, 0]);
    expect(gave(run([take(A, small)], takeHooks(() => CLASS_PERMANENT).hooks))).toEqual([null, FLUID_LAVA, 8]);
  });
});

describe('the gather-take (SP7d spec §9.3, D5, D23)', () => {
  /** Finite water holding n eighths, not falling (bit 7, bit 6 clear): what a partial take leaves. */
  const F = (n: number): number => val(AIR, packFluid(FLUID_WATER, 8 - n, false, false, true));
  /** Marks for the fake: voxels ('x,y,z') holding permanent water, lava or water of a missing class; columns ('cx,cz') whose 3 × 3 is not Published. */
  interface Marks { readonly permanent?: readonly string[]; readonly lava?: readonly string[]; readonly missing?: readonly string[]; readonly unpublished?: readonly string[] }
  /** A fake `GatherRead`: `cells` maps 'x,y,z' to eighths of finite water, every other voxel dry air, `marks` as `Marks`. */
  const films = (cells: Readonly<Record<string, number>>, marks: Marks = {}): GatherRead => ({
    value(x, y, z) {
      const k = `${x},${y},${z}`;
      if (marks.lava?.includes(k) === true) return val(AIR, LAVA_SOURCE);
      if (marks.permanent?.includes(k) === true || marks.missing?.includes(k) === true) return val(AIR, WATER_SOURCE);
      const n = cells[k];
      return n === undefined ? val(AIR) : F(n);
    },
    currentClass(x, y, z) {
      const k = `${x},${y},${z}`;
      return marks.permanent?.includes(k) === true ? CLASS_PERMANENT : marks.missing?.includes(k) === true ? CLASS_MISSING : CLASS_FINITE;
    },
    published3x3: (cx, cz) => marks.unpublished?.includes(`${cx},${cz}`) !== true,
  });
  const pos = (...ps: ReadonlyArray<readonly [number, number, number]>): number[] => ps.flat();

  test('n0 = 8: nothing gathered', () => {
    const p = gatherPlan(films({ '0,70,0': 8, '1,70,0': 1 }), 0, 70, 0);
    expect([...p.pos]).toEqual([]);
    expect([...p.written]).toEqual([]);
    expect(p.eighths).toBe(0);
  });

  test('n0 < 8 on a plane: SP7c\'s `bucketPlain` residue taken whole; `written` six `AIR << 8`', () => {
    const p = gatherPlan(films({ '0,70,0': 2, '-1,70,0': 1, '1,70,0': 1, '0,70,-1': 1, '0,70,1': 1, '-2,70,0': 1, '2,70,0': 1 }), 0, 70, 0);
    expect([...p.pos]).toEqual(pos([-1, 70, 0], [1, 70, 0], [0, 70, -1], [0, 70, 1], [-2, 70, 0], [2, 70, 0]));
    expect([...p.written]).toEqual(Array(6).fill(AIR << 8));
    expect(p.eighths).toBe(8);
  });

  test('the order: BFS distance, then +y, −x, +x, −z, +z, −y', () => {
    const p = gatherPlan(films({ '0,70,0': 1, '0,71,0': 1, '-1,70,0': 1, '1,70,0': 1, '0,70,-1': 1, '0,70,1': 1, '0,69,0': 1 }), 0, 70, 0);
    expect([...p.pos]).toEqual(pos([0, 71, 0], [-1, 70, 0], [1, 70, 0], [0, 70, -1], [0, 70, 1], [0, 69, 0]));
    expect(p.eighths).toBe(7);
  });

  test('the last voxel partial, finite m − k, not falling: `written` `[AIR << 8, F(3)]`', () => {
    const p = gatherPlan(films({ '0,70,0': 3, '-1,70,0': 4, '1,70,0': 4 }), 0, 70, 0);
    expect([...p.pos]).toEqual(pos([-1, 70, 0], [1, 70, 0]));
    expect([...p.written]).toEqual([AIR << 8, F(3)]);
    expect(p.eighths).toBe(8);
  });

  test.each<[string, Marks]>([
    ['permanent water', { permanent: ['1,70,0'] }],
    ['lava', { lava: ['1,70,0'] }],
    ['`CLASS_MISSING`', { missing: ['1,70,0'] }],
  ])('stopped by %s', (_n, marks) => {
    const p = gatherPlan(films({ '0,70,0': 2, '-1,70,0': 1, '2,70,0': 6 }, marks), 0, 70, 0);
    expect([...p.pos]).toEqual(pos([-1, 70, 0]));
    expect(p.eighths).toBe(3);
  });

  test('radius 4 (SP7e spec §7.5): a voxel 4 away is taken, one 5 away is not', () => {
    const cells: Record<string, number> = {};
    for (let x = 0; x <= 5; x++) cells[`${x},70,0`] = 1;
    const p = gatherPlan(films(cells), 0, 70, 0);
    expect([...p.pos]).toEqual(pos([1, 70, 0], [2, 70, 0], [3, 70, 0], [4, 70, 0]));
    expect(p.eighths).toBe(5);
  });

  test('at most 8 voxels changed: the aimed one and `GATHER_MAX_VOXELS − 1` gathered', () => {
    const cells: Record<string, number> = {};
    for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) cells[`${x},70,${z}`] = 1;
    const p = gatherPlan(films(cells), 0, 70, 0);
    expect([...p.pos]).toEqual(pos([-1, 70, 0], [1, 70, 0], [0, 70, -1], [0, 70, 1], [-2, 70, 0], [-1, 70, -1], [-1, 70, 1]));
    expect(p.pos.length / 3).toBe(GATHER_MAX_VOXELS - 1);
    expect(p.eighths).toBe(8);
  });

  test('a voxel whose column\'s 3 × 3 is not Published is skipped, not walked through', () => {
    const p = gatherPlan(films({ '15,70,3': 2, '14,70,3': 1, '16,70,3': 1, '17,70,3': 1 }, { unpublished: ['1,0'] }), 15, 70, 3);
    expect([...p.pos]).toEqual(pos([14, 70, 3]));
    expect(p.eighths).toBe(3);
  });

  describe('of lava (SP7e spec §7.6)', () => {
    /** Small lava (`L`) and small water (`F`) holding n eighths, not falling. */
    const L = (n: number): number => val(AIR, packFluid(FLUID_LAVA, 8 - n, false, false, true));
    /** A fake `GatherRead`: `cells` maps 'x,y,z' to its value, every other voxel dry air; bit 7 finite, else permanent. */
    const pool = (cells: Readonly<Record<string, number>>): GatherRead => {
      const value = (x: number, y: number, z: number): number => cells[`${x},${y},${z}`] ?? val(AIR);
      return { value, currentClass: (x, y, z) => ((value(x, y, z) & FLUID_FINITE) !== 0 ? CLASS_FINITE : CLASS_PERMANENT), published3x3: () => true };
    };

    test('small lava: whole volumes in take order, the last voxel left small lava', () => {
      const p = gatherPlan(pool({ '0,70,0': L(3), '-1,70,0': L(2), '1,70,0': L(6) }), 0, 70, 0);
      expect([...p.pos]).toEqual(pos([-1, 70, 0], [1, 70, 0]));
      expect([...p.before]).toEqual([L(2), L(6)]);
      expect([...p.written]).toEqual([val(AIR), val(AIR, packFluid(FLUID_LAVA, 5, false, false, true))]);
      expect(p.eighths).toBe(8);
    });

    test('a take on lava never takes small water, nor one on water small lava', () => {
      const cells = { '-1,70,0': F(2), '1,70,0': L(2), '0,70,-1': L(1), '0,70,1': F(1) };
      const lava = gatherPlan(pool({ ...cells, '0,70,0': L(3) }), 0, 70, 0);
      expect([[...lava.pos], lava.eighths]).toEqual([pos([1, 70, 0], [0, 70, -1]), 6]);
      const water = gatherPlan(pool({ ...cells, '0,70,0': F(3) }), 0, 70, 0);
      expect([[...water.pos], water.eighths]).toEqual([pos([-1, 70, 0], [0, 70, 1]), 6]);
    });

    test('endless lava is never taken nor walked through', () => {
      const p = gatherPlan(pool({ '0,70,0': L(3), '1,70,0': val(AIR, LAVA_SOURCE), '2,70,0': L(4), '-1,70,0': L(1) }), 0, 70, 0);
      expect([[...p.pos], p.eighths]).toEqual([pos([-1, 70, 0]), 4]);
      // Aimed at endless lava below 8/8 (a flow) nothing is gathered.
      expect(gatherPlan(pool({ '0,70,0': val(AIR, packFluid(FLUID_LAVA, 2)), '1,70,0': L(4) }), 0, 70, 0).eighths).toBe(0);
    });

    test('a poured lava bucket at rest: 8 eighths from any of its seven cells (S §9.4, example 1)', () => {
      // With `GATHER_RADIUS` 4 (S §7.5); with 2 they gave 8 from the middle, 7 from W and E, 6 from N and S, 4 from the ends.
      const rest = pool({ '0,70,0': L(2), '-1,70,0': L(1), '1,70,0': L(1), '0,70,-1': L(1), '0,70,1': L(1), '-2,70,0': L(1), '2,70,0': L(1) });
      const from = ([x, z]: readonly [number, number]): number => gatherPlan(rest, x, 70, z).eighths;
      expect(([[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-2, 0], [2, 0]] as const).map(from)).toEqual([8, 8, 8, 8, 8, 8, 8]);
    });
  });

  describe('in `applyEdits` on the canned store', () => {
    const scratch = createEditScratch();
    /** Lays each cell's eighths of finite water by an exact `set` of `F(n)` (an entry each). */
    const lay = (s: VoxelStore, d: DiffStore, cells: Readonly<Record<string, number>>): void => {
      for (const [k, n] of Object.entries(cells)) {
        const [x, y, z] = k.split(',').map(Number) as [number, number, number];
        expect(applyEdits(s, d, scratch, [set(x, y, z, F(n), valueAt(s, x, y, z))], now).refused).toBeNull();
      }
    };
    /** As above, with `currentClass` finite for bit-7 water, permanent for other water. */
    const hooked = (s: VoxelStore) => {
      const calls: Array<[number, number, number]> = [];
      const replaced: number[] = [];
      const hooks: EditHooks = {
        written: (b) => {
          for (let k = 0; k < b.n; k++) {
            calls.push([b.x[k]!, b.y[k]!, b.z[k]!]);
            replaced.push(b.before[k]!);
          }
        },
        currentClass: (x, y, z) => {
          const f = s.fluidAt(x, y, z);
          return fluidType(f) === FLUID_WATER && (f & FLUID_FINITE) === 0 ? CLASS_PERMANENT : CLASS_FINITE;
        },
      };
      return { calls, replaced, hooks };
    };
    /** The empty bucket's edit at (x, y, z), which saw `v` there. */
    const take = (x: number, y: number, z: number, v: number): Edit => ({ x, y, z, op: 'set', value: val(v >>> 8), expect: v, looseFluid: true, bucket: 'take' });
    const lengths = (r: EditResult): number[] => [r.gathered.length, r.gatheredPrev.length, r.gatheredNext.length];
    const PLANE = { '0,70,0': 2, '-1,70,0': 1, '1,70,0': 1, '0,70,-1': 1, '0,70,1': 1, '-2,70,0': 1, '2,70,0': 1 };

    test('a take of 2/8 among six 1/8 films: every voxel dry; gathered in take order with entries before and after; written for the aimed voxel, then each gathered one', () => {
      const s = cannedStore();
      const d = createDiffStore();
      lay(s, d, PLANE);
      const { calls, replaced, hooks } = hooked(s);
      const r = applyEdits(s, d, scratch, [take(0, 70, 0, F(2))], now, hooks);
      expect(r.refused).toBeNull();
      for (const k of Object.keys(PLANE)) {
        const [x, y, z] = k.split(',').map(Number) as [number, number, number];
        expect(valueAt(s, x, y, z), k).toBe(val(AIR));
        expect(entry(d, x, y, z), k).toBe(NO_ENTRY);
      }
      expect([...r.prev, ...r.next]).toEqual([F(2), NO_ENTRY]);
      expect([...r.gathered]).toEqual(pos([-1, 70, 0], [1, 70, 0], [0, 70, -1], [0, 70, 1], [-2, 70, 0], [2, 70, 0]));
      expect([...r.gatheredPrev]).toEqual(Array(6).fill(F(1)));
      expect([...r.gatheredNext]).toEqual(Array(6).fill(NO_ENTRY));
      expect(calls).toEqual([[0, 70, 0], [-1, 70, 0], [1, 70, 0], [0, 70, -1], [0, 70, 1], [-2, 70, 0], [2, 70, 0]]);
      expect(replaced).toEqual([F(2), ...Array<number>(6).fill(F(1))]);
    });

    test('a take of small lava gathers as one of water: every voxel dry, 8 eighths of lava given, one step\'s entries (SP7e spec §7.6)', () => {
      const s = cannedStore();
      const d = createDiffStore();
      const L = (n: number): number => val(AIR, packFluid(FLUID_LAVA, 8 - n, false, false, true));
      const at = Object.entries(PLANE).map(([k, n]) => [...k.split(',').map(Number), n] as [number, number, number, number]);
      for (const [x, y, z, n] of at) expect(applyEdits(s, d, scratch, [set(x, y, z, L(n), val(AIR))], now).refused).toBeNull();
      const r = applyEdits(s, d, scratch, [take(0, 70, 0, L(2))], now, hooked(s).hooks);
      expect([r.refused, r.takenFluid, r.takenEighths]).toEqual([null, FLUID_LAVA, 8]);
      for (const [x, y, z] of at) expect([valueAt(s, x, y, z), entry(d, x, y, z)]).toEqual([val(AIR), NO_ENTRY]);
      expect([...r.gatheredPrev]).toEqual(Array(6).fill(L(1)));
      expect([...r.gatheredNext]).toEqual(Array(6).fill(NO_ENTRY));
    });

    test('Review Focus 1: a take at lx 15 gathering from the neighbouring column: its entries, entryRemoved, dirty; the step\'s inverse restores both columns exactly', () => {
      const s = cannedStore();
      const d = createDiffStore();
      const cells = { '15,70,3': 2, '14,70,3': 1, '16,70,3': 1, '17,70,3': 1, '16,70,4': 1 };
      lay(s, d, cells);
      const { hooks } = hooked(s);
      const r = applyEdits(s, d, scratch, [take(15, 70, 3, F(2))], now, hooks);
      expect(r.refused).toBeNull();
      expect([...r.gathered]).toEqual(pos([14, 70, 3], [16, 70, 3], [17, 70, 3], [16, 70, 4]));
      expect([...r.gatheredPrev]).toEqual(Array(4).fill(F(1)));
      expect([...r.gatheredNext]).toEqual(Array(4).fill(NO_ENTRY));
      expect(cols(r.entryRemoved)).toEqual(names([0, 0], [1, 0]));
      expect(cols(r.entryAdded)).toEqual([]);
      expect(cols(r.dirty)).toEqual(names([0, 0], [1, 0]));
      expect(d.has(1, 0)).toBe(false);
      // The step's inverse as the history's undo posts it: the edit and the gathered voxels in reverse order, each a
      // `set` to its entry before (`revert` for `NO_ENTRY`), `expect` its value now.
      const step: Array<[number, number, number, number]> = [[15, 70, 3, r.prev[0]!]];
      for (let i = 0; i < r.gatheredPrev.length; i++) step.push([r.gathered[3 * i]!, r.gathered[3 * i + 1]!, r.gathered[3 * i + 2]!, r.gatheredPrev[i]!]);
      const inverse: Edit[] = step.reverse().map(([x, y, z, before]) => (before === NO_ENTRY
        ? { x, y, z, op: 'revert', value: 0, expect: valueAt(s, x, y, z) }
        : set(x, y, z, before, valueAt(s, x, y, z))));
      const u = applyEdits(s, d, scratch, inverse, now);
      expect(u.refused).toBeNull();
      for (const [k, n] of Object.entries(cells)) {
        const [x, y, z] = k.split(',').map(Number) as [number, number, number];
        expect(valueAt(s, x, y, z), k).toBe(F(n));
        expect(entry(d, x, y, z), k).toBe(F(n));
      }
      expect(cols(u.entryAdded)).toEqual(names([0, 0], [1, 0]));
      expect(lengths(u)).toEqual([0, 0, 0]);
    });

    test('a take on 8/8 finite gathers nothing; a take on permanent water is refused `permanent` with nothing gathered; a set batch and a take without `currentClass` gather nothing', () => {
      const full = cannedStore();
      const dFull = createDiffStore();
      lay(full, dFull, { '0,70,0': 8, '1,70,0': 1 });
      const r8 = applyEdits(full, dFull, scratch, [take(0, 70, 0, F(8))], now, hooked(full).hooks);
      expect(r8.refused).toBeNull();
      expect(lengths(r8)).toEqual([0, 0, 0]);
      expect([valueAt(full, 0, 70, 0), valueAt(full, 1, 70, 0)]).toEqual([val(AIR), F(1)]);

      const sea = cannedStore();
      const dSea = createDiffStore();
      lay(sea, dSea, { '1,70,0': 1 });
      expect(applyEdits(sea, dSea, scratch, [set(0, 70, 0, val(AIR, WATER_SOURCE), val(AIR))], now).refused).toBeNull();
      const rp = applyEdits(sea, dSea, scratch, [take(0, 70, 0, val(AIR, WATER_SOURCE))], now, hooked(sea).hooks);
      expect(rp.refused).toBe('permanent');
      expect(lengths(rp)).toEqual([0, 0, 0]);
      expect([valueAt(sea, 0, 70, 0), valueAt(sea, 1, 70, 0)]).toEqual([val(AIR, WATER_SOURCE), F(1)]);

      const plain = cannedStore();
      const dPlain = createDiffStore();
      lay(plain, dPlain, { '0,70,0': 2, '1,70,0': 1 });
      const rs = applyEdits(plain, dPlain, scratch, [set(0, 70, 0, val(AIR), F(2))], now, hooked(plain).hooks);
      expect(rs.refused).toBeNull();
      expect(lengths(rs)).toEqual([0, 0, 0]);
      expect(valueAt(plain, 1, 70, 0)).toBe(F(1));
      lay(plain, dPlain, { '0,70,0': 2 });
      const rt = applyEdits(plain, dPlain, scratch, [take(0, 70, 0, F(2))], now, { written: () => {} });
      expect(rt.refused).toBeNull();
      expect(lengths(rt)).toEqual([0, 0, 0]);
      expect([valueAt(plain, 0, 70, 0), valueAt(plain, 1, 70, 0)]).toEqual([val(AIR), F(1)]);
    });
  });
});

/**
 * SP7e (spec §6.3): what the undo or redo of a tool's step accepts (`toolAccepts`: E the value the step left, N the value
 * now), and the same over the canned store, where `validate` and `editedValue` read it through `editAccepts`.
 */
describe('SP7e edits: a tool\'s step accepts moved fluid (SP7e spec §6.3)', () => {
  const V = val;
  const F = WATER_SOURCE;
  const f = packFluid(FLUID_WATER, 3);

  test.each<[string, number, number, boolean]>([
    ['nothing happened', V(OAK_PLANKS), V(OAK_PLANKS), true],
    ['fluid came', V(AIR), V(AIR, f), true],
    ['fluid went', V(AIR, F), V(AIR), true],
    ['fluid came into a ladder', V(LADDER), V(LADDER, f), true],
    ['a torch washed away', V(TORCH), V(AIR, f), true],
    ['a wall torch washed away, the water gone', V(WALL_TORCH), V(AIR), true],
    ['water turned to stone', V(AIR, F), V(STONE), true],
    ['air, then cobblestone', V(AIR), V(COBBLESTONE), true],
    ['a torch, then stone', V(TORCH), V(STONE), true],
    ['a block put in air by hand', V(AIR), V(OAK_PLANKS), false],
    ['a block taken by hand', V(OAK_PLANKS), V(AIR), false],
    ['a block changed for stone', V(OAK_PLANKS), V(STONE), false],
    ['a ladder is no torch', V(LADDER), V(AIR, f), false],
    ['another torch', V(TORCH), V(WALL_TORCH), false],
  ])('toolAccepts: %s', (_, left, now_, ok) => expect(toolAccepts(left, now_)).toBe(ok));

  describe('over the canned store', () => {
    let store: VoxelStore;
    let diffs: DiffStore;
    const scratch = createEditScratch();
    const run = (edits: readonly Edit[]): EditResult => applyEdits(store, diffs, scratch, edits, now);
    const at = (x: number): number => valueAt(store, x, TOP + 1, 5);
    const put = (x: number, value: number, expectV: number): Edit => set(x, TOP + 1, 5, value, expectV);
    const back = (x: number, expectV: number): Edit => ({ ...put(x, 0, expectV), op: 'revert' });

    beforeEach(() => {
      store = cannedStore();
      diffs = createDiffStore();
    });

    test('an edit with `tool` over a cell whose fluid moved is taken; on a `revert` it writes the generated value', () => {
      expect(run([put(3, V(AIR, f), V(AIR)), put(4, V(AIR, f), V(AIR))]).refused).toBeNull();
      const r = run([{ ...put(3, V(OAK_PLANKS), V(AIR, F)), tool: true }, { ...back(4, V(AIR, F)), tool: true }]);
      expect(r.refused).toBeNull();
      expect([[...r.prev], [...r.next]]).toEqual([[V(AIR, f), V(AIR, f)], [V(OAK_PLANKS), NO_ENTRY]]);
      expect([at(3), at(4)]).toEqual([V(OAK_PLANKS), V(AIR)]);
    });

    test('one refused cell refuses the batch `\'changed\'` and nothing is written in the others', () => {
      expect(run([put(3, V(AIR, f), V(AIR)), put(4, V(OAK_PLANKS), V(AIR))]).refused).toBeNull();
      const r = run([{ ...put(3, V(GLASS), V(AIR, F)), tool: true }, { ...back(4, V(AIR, F)), tool: true }, { ...put(5, V(GLASS), V(AIR)), tool: true }]);
      expect([r.refused, r.dirty.length]).toEqual(['changed', 0]);
      expect([at(3), at(4), at(5)]).toEqual([V(AIR, f), V(OAK_PLANKS), V(AIR)]);
    });

    test('`generatedExpect` compares with the generated value whatever `expect` says, with `tool` by the table, without it exactly', () => {
      const own = (x: number, expectV: number): Edit => ({ ...put(x, V(GLASS), expectV), generatedExpect: true });
      expect(run([put(3, V(OAK_PLANKS), V(AIR)), put(4, V(AIR, f), V(AIR))]).refused).toBeNull();
      expect(run([{ ...own(3, V(OAK_PLANKS)), tool: true }]).refused, 'the hand\'s planks, though `expect` names them').toBe('changed');
      expect(run([own(4, V(AIR, f))]).refused, 'exact').toBe('changed');
      expect([at(3), at(4)]).toEqual([V(OAK_PLANKS), V(AIR, f)]);
      expect(run([{ ...own(4, V(DIRT)), tool: true }, own(5, V(DIRT))]).refused).toBeNull();
      expect([at(4), at(5)]).toEqual([V(GLASS), V(GLASS)]);
    });

    test('`generatedExpect` in a column whose proto was freed: `\'noProto\'`, before the comparison', () => {
      expect(run([put(3, V(OAK_PLANKS), V(AIR))]).refused).toBeNull();
      store.freeProto(0, 0);
      expect(run([{ ...put(3, V(GLASS), V(OAK_PLANKS)), tool: true, generatedExpect: true }]).refused).toBe('noProto');
      expect(run([put(3, V(GLASS), V(DIRT))]).refused, 'an exact edit is compared first, as before').toBe('changed');
      expect(at(3)).toBe(V(OAK_PLANKS));
    });

    test('an edit with no flag stays exact', () => {
      expect(run([put(3, V(AIR, f), V(AIR))]).refused).toBeNull();
      expect(run([put(3, V(OAK_PLANKS), V(AIR, F))]).refused).toBe('changed');
      expect(run([back(3, V(AIR, F))]).refused).toBe('changed');
      expect(at(3)).toBe(V(AIR, f));
    });

    test('a `still` set with `tool` still writes small water, and keeps the byte of a cell at the same level', () => {
      expect(run([put(3, V(AIR, f), V(AIR)), put(4, V(AIR, F), V(AIR))]).refused).toBeNull();
      const paste = (x: number): Edit => ({ ...put(x, V(AIR, F), V(AIR)), still: true, tool: true });
      expect(run([paste(3), paste(4)]).refused).toBeNull();
      expect([at(3), at(4)]).toEqual([V(AIR, F | FLUID_FINITE), V(AIR, F)]);
    });
  });
});

/** SP7e (spec §6.4): what a tool's edit writes in a cell it empties; which cells come back is `fluidReturn.test.ts`'. */
describe('SP7e edits: a cell that a tool empties (SP7e spec §6.4)', () => {
  test('`editedValue`: a `still` `revert` leaves out the water or lava that was generated, and keeps the block', () => {
    const revert: Edit = { x: 0, y: 0, z: 0, op: 'revert', value: 0, expect: val(STONE), still: true, tool: true };
    const ofGenerated = (e: Edit, generated: number): number => editedValue(e, val(STONE), generated);
    expect(ofGenerated(revert, val(AIR, WATER_SOURCE))).toBe(val(AIR));
    expect(ofGenerated(revert, val(AIR, packFluid(FLUID_WATER, 3))), 'a flow').toBe(val(AIR));
    expect(ofGenerated(revert, val(LADDER, WATER_SOURCE)), 'a ladder in water').toBe(val(LADDER));
    expect(ofGenerated(revert, val(AIR, LAVA_SOURCE)), 'lava').toBe(val(AIR));
    expect(ofGenerated(revert, val(AIR, packFluid(FLUID_LAVA, 2))), 'a flow of lava').toBe(val(AIR));
    expect(ofGenerated(revert, val(DIRT))).toBe(val(DIRT));
    expect(ofGenerated({ ...revert, still: false }, val(AIR, WATER_SOURCE)), 'an undo\'s').toBe(val(AIR, WATER_SOURCE));
    expect(ofGenerated({ ...revert, still: false }, val(AIR, LAVA_SOURCE)), 'an undo\'s, of lava').toBe(val(AIR, LAVA_SOURCE));
  });

  test('a spring\'s own voxel cut, or a move\'s source: nothing is written, `prev` equals `next`; a stone on it, cut: the spring again, with no entry', () => {
    const spring = [5, 10, 5] as const;
    const SPRING = val(AIR, WATER_SOURCE);
    const store = cannedStore(undefined, { spring });
    const diffs = createDiffStore();
    const scratch = createEditScratch();
    let written = 0;
    const run = (e: Edit): EditResult => applyEdits(store, diffs, scratch, [e], now, { written: (b) => { written += b.n; } });
    const cut = (expectV: number): Edit => ({ ...set(...spring, val(AIR), expectV), still: true, tool: true });
    expect(valueAt(store, ...spring)).toBe(SPRING);
    const vs = versions(store, -1, -1, 3);
    for (const e of [cut(SPRING), { ...cut(SPRING), op: 'revert' } as const]) {
      const r = run(e);
      expect([r.refused, [...r.prev], [...r.next], r.dirty.length], e.op).toEqual([null, [NO_ENTRY], [NO_ENTRY], 0]);
      expect(valueAt(store, ...spring), e.op).toBe(SPRING);
    }
    expect([written, versions(store, -1, -1, 3)], 'nothing written').toEqual([0, vs]);
    expect(run(set(...spring, val(STONE), SPRING)).refused).toBeNull();
    const r = run(cut(val(STONE)));
    expect([r.refused, [...r.prev], [...r.next]]).toEqual([null, [val(STONE)], [NO_ENTRY]]);
    expect([valueAt(store, ...spring), entry(diffs, ...spring)]).toEqual([SPRING, NO_ENTRY]);
  });

  test('endless lava cut beside standing lava: lava again with nothing written; while its class is unknown the whole batch is refused `\'regenerating\'` and nothing of it is written', () => {
    const lava = [4, 10, 4] as const;
    const LAVA = val(AIR, LAVA_SOURCE);
    const store = cannedStore(undefined, { lava });
    const diffs = createDiffStore();
    const scratch = createEditScratch();
    let written = 0;
    const cut = (x: number, y: number, z: number, expectV: number): Edit => ({ ...set(x, y, z, val(AIR), expectV), still: true, tool: true });
    const run = (edits: readonly Edit[], cls?: number): EditResult => applyEdits(store, diffs, scratch, edits, now, {
      written: (b) => { written += b.n; }, ...(cls === undefined ? {} : { standingClass: () => cls }),
    });
    // The pool's two inner voxels, and a stone of the ground far from it.
    const inner = [cut(5, 11, 5, LAVA), cut(6, 11, 5, LAVA)];
    const batch = [cut(12, TOP, 12, val(STONE)), ...inner];
    const vs = versions(store, -1, -1, 3);
    // No hook: every class is unknown.
    for (const cls of [CLASS_MISSING, undefined]) {
      const r = run(batch, cls);
      expect([r.refused, [...r.prev], [...r.next], r.dirty.length]).toEqual(['regenerating', [NO_ENTRY, NO_ENTRY, NO_ENTRY], [NO_ENTRY, NO_ENTRY, NO_ENTRY], 0]);
    }
    expect([valueAt(store, 12, TOP, 12), diffs.size, written, versions(store, -1, -1, 3)], 'nothing written').toEqual([val(STONE), 0, 0, vs]);
    expect(run([batch[0]!], CLASS_MISSING).refused, 'far from lava').toBeNull();
    written = 0;
    const r = run(inner, CLASS_PERMANENT);
    expect([r.refused, [...r.prev], [...r.next], r.dirty.length, written]).toEqual([null, [NO_ENTRY, NO_ENTRY], [NO_ENTRY, NO_ENTRY], 0, 0]);
    expect([valueAt(store, 5, 11, 5), valueAt(store, 6, 11, 5)]).toEqual([LAVA, LAVA]);
    // Finite lava does not come back.
    expect(run(inner, CLASS_FINITE).refused).toBeNull();
    expect([valueAt(store, 5, 11, 5), valueAt(store, 6, 11, 5)]).toEqual([val(AIR), val(AIR)]);
  });
});
