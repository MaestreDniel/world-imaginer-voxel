/**
 * The tick commit (SP7c spec §2.2, §4.2 step 4 and "Store limits", §5.6; D16, D22): `createStoreSimAccess` stages the
 * engine's writes and commits them through the section writer `applyEdits` shares, coalesced per (column, section),
 * one relight per group, recording DiffStore entries by `entryFor` (modulo bit 7 where the generated voxel classifies
 * finite). The cases run on a seed-42 7 × 7 region generated to 'L' (1 thread, shared, every proto kept) around
 * `WATER_REGION`, a column whose 3 × 3 holds generated sea water; its inner 3 × 3 (every column's own 3 × 3
 * Published) is where the cases write. Each case leaves the store as it found it, on a fresh DiffStore.
 */
import { performance } from 'node:perf_hooks';
import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { colKey, colKeyCx, colKeyCz } from '../../src/core/coords';
import { resolveProfile } from '../../src/core/params/profiles';
import { createDiffStore, NO_ENTRY, type DiffStore } from '../../src/sim/diffStore';
import { createDrainMaps } from '../../src/sim/drainMap';
import { applyEdits, createEditScratch, entryFor, type Edit } from '../../src/sim/edits';
import { createFluidSim, type ClassOf } from '../../src/sim/fluidSim';
import { CLASS_FINITE, CLASS_PERMANENT } from '../../src/sim/permanence';
import { createStoreSimAccess } from '../../src/sim/simAccess';
import { FLUID_FINITE, FLUID_WATER, LAVA_SOURCE, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, DIRT, STONE } from '../../src/world/blocks/index';
import type { EditWriter } from '../../src/world/store/api';
import { REC_GEN_FLUID_MASK, SECTIONS } from '../../src/world/store/columnTable';
import { StoreFull, type VoxelStore } from '../../src/world/store/store';
import { genRegion } from '../harness/region';

const now = (): number => performance.now();
/** A voxel value as the sim holds it: `state << 8 | fluid`. */
const val = (state: number, fluid = 0): number => (state << 8) | fluid;
const valueAt = (s: VoxelStore, x: number, y: number, z: number): number => val(s.blockAt(x, y, z), s.fluidAt(x, y, z));
const idxOf = (x: number, y: number, z: number): number => (((y + 64) & 15) << 8) | ((z & 15) << 4) | (x & 15);
const entry = (d: DiffStore, x: number, y: number, z: number): number => d.get(x >> 4, z >> 4, (y + 64) >> 4, idxOf(x, y, z));
const generatedOf = (s: VoxelStore, x: number, y: number, z: number): number => {
  const g = s.generated(x >> 4, z >> 4)!;
  return val(g.block(x & 15, y, z & 15), g.fluid(x & 15, y, z & 15));
};
/** colKeys as sorted "cx,cz" strings. */
const cols = (keys: Float64Array | number[]): string[] => [...keys].map((k) => `${colKeyCx(k)},${colKeyCz(k)}`).sort();
const always = (c: number): ClassOf => () => c;

/**
 * The region's centre column: the scratch scan of Task 22 (seed 42, the default profile) took the nearest column to
 * the spawn (0, 0) whose point is open sea (`surfaceWaterLevel` 63, `surfaceEst` < 56, no river or lake mask), ring
 * by ring: (−58, −53). Its 3 × 3 holds 30,563 generated water voxels (564 of them flowing or falling, the cave springs'
 * falls), the sea's top at y 63, and every worldSurface at most 82, so y 128 … 255 is open sky.
 */
const WATER_REGION = { cx: -58, cz: -53 } as const;
/** A generated sea voxel of the centre column (the scan's): air holding `WATER_SOURCE`. */
const SEA = [-920, 62, -840] as const;
/** A generated flow (the scan's): a cave spring's flowing water of level 1, in column (−58, −53). */
const FLOW = [-913, -46, -833] as const;
const params = resolveProfile('default');
const region = { seed: '42', params, cx0: WATER_REGION.cx - 3, cz0: WATER_REGION.cz - 3, w: 7, h: 7, upTo: 'L', order: 'spiral', threads: 1, shared: true } as const;

describe('the tick commit (SP7c §2.2, §4.2, §5.6; D16, D22)', () => {
  let store: VoxelStore;
  let diffs: DiffStore;
  const scratch = createEditScratch();
  /** An access over `s` (default the region's store) and the case's DiffStore, the voxels' class `classOf`. */
  const accessOf = (classOf: ClassOf, s: VoxelStore = store) => createStoreSimAccess(s, diffs, scratch, classOf, now);

  beforeAll(async () => {
    store = (await genRegion(region)).view.store;
    expect(store.shared).toBe(true);
    expect(valueAt(store, ...SEA)).toBe(val(AIR, WATER_SOURCE));
    expect(generatedOf(store, ...SEA)).toBe(val(AIR, WATER_SOURCE));
    expect(valueAt(store, ...FLOW)).toBe(val(AIR, packFluid(FLUID_WATER, 1)));
    expect(generatedOf(store, ...FLOW)).toBe(val(AIR, packFluid(FLUID_WATER, 1)));
  }, 180_000);

  beforeEach(() => {
    diffs = createDiffStore();
  });

  test('entryFor (SP7c D16)', () => {
    expect(entryFor(0x93, 0x13, true)).toBe(NO_ENTRY);
    expect(entryFor(0x93, 0x13, false)).toBe(0x93);
    const v = val(STONE);
    expect(entryFor(v, v, false)).toBe(NO_ENTRY);
    expect(entryFor(0x90 | (STONE << 8), 0x10, true)).toBe(0x90 | (STONE << 8));
  });

  test('a tick\'s 5,000 writes over two sections of one column commit as 2 groups', () => {
    const { cx, cz } = WATER_REGION;
    // Sections 14 and 15 (y 160 … 191) of the centre column: open sky.
    const at = (k: number): [number, number, number] => [16 * cx + (k & 15), 160 + (k >> 8), 16 * cz + ((k >> 4) & 15)];
    for (let k = 0; k < 8192; k++) expect(valueAt(store, ...at(k))).toBe(val(AIR));
    // The writer's own `replaceBlocks` calls, counted through the store (one per group), beside the commit's `groups`.
    let replaces = 0;
    const counting: VoxelStore = {
      ...store,
      reopenPublished: (wcx, wcz) => new Proxy(store.reopenPublished(wcx, wcz), {
        get: (t, k) => (k === 'replaceBlocks'
          ? (sy: number, b: Uint16Array, f: Uint8Array) => {
              replaces++;
              t.replaceBlocks(sy, b, f);
            }
          : Reflect.get(t, k)),
      }),
    };
    const a = accessOf(always(CLASS_PERMANENT), counting);
    const full = val(AIR, WATER_SOURCE | FLUID_FINITE);
    expect(full & 0xFF).toBe(0x90);
    for (let k = 0; k < 5000; k++) a.write(...at(k), full);
    const r = a.commit();
    // 4,096 voxels of section 14 and 904 of section 15: one `write` (one relight) each.
    expect(r.groups).toBe(2);
    expect(replaces, 'one section write per group').toBe(2);
    let wrong = 0;
    for (let k = 0; k < 8192; k++) if (valueAt(store, ...at(k)) !== (k < 5000 ? full : val(AIR))) wrong++;
    expect(wrong).toBe(0);
    expect(diffs.size).toBe(5000);
    expect(cols(r.dirty)).toContain(`${cx},${cz}`);
    expect(cols(r.entryAdded)).toEqual([`${cx},${cz}`]);
    // And back to air: 2 groups again, every entry removed.
    for (let k = 0; k < 5000; k++) a.write(...at(k), val(AIR));
    const back = a.commit();
    expect(back.groups).toBe(2);
    expect(replaces).toBe(4);
    for (let k = 0; k < 8192; k++) if (valueAt(store, ...at(k)) !== val(AIR)) wrong++;
    expect(wrong).toBe(0);
    expect(diffs.size).toBe(0);
    expect(cols(back.entryRemoved)).toEqual([`${cx},${cz}`]);
  });

  test('a lake voxel drained and refilled to 8/8 with bit 7 leaves no entry', () => {
    // The sea voxel stands for a lake's: the case's class function answers finite (D16 reads the generated class).
    const a = accessOf(always(CLASS_FINITE));
    const col = `${SEA[0] >> 4},${SEA[2] >> 4}`;
    a.write(...SEA, val(AIR));
    const drained = a.commit();
    expect(entry(diffs, ...SEA)).toBe(val(AIR));
    expect(cols(drained.entryAdded)).toEqual([col]);
    a.write(...SEA, val(AIR, WATER_SOURCE | FLUID_FINITE));
    const refilled = a.commit();
    expect(valueAt(store, ...SEA)).toBe(val(AIR, 0x90));
    expect(entry(diffs, ...SEA)).toBe(NO_ENTRY);
    // It was the column's only entry.
    expect(cols(refilled.entryRemoved)).toEqual([col]);
    expect(diffs.size).toBe(0);
    // The store as found: the generated byte, no entry.
    a.write(...SEA, val(AIR, WATER_SOURCE));
    a.commit();
    expect(valueAt(store, ...SEA)).toBe(val(AIR, WATER_SOURCE));
    expect(diffs.size).toBe(0);
  });

  test('small lava refilled to its generated amount leaves no entry', () => {
    // A store whose generated byte at SEA is lava's stands for a small pool: `generated` answers it, the class is finite.
    const lavaThere: VoxelStore = {
      ...store,
      generated: (cx, cz) => {
        const g = store.generated(cx, cz);
        return g === null ? null : { ...g, fluid: (x, y, z) => (g.fluid(x, y, z) === WATER_SOURCE ? LAVA_SOURCE : g.fluid(x, y, z)) };
      },
    };
    const refill = (c: number): number => {
      const a = accessOf(always(c), lavaThere);
      a.write(...SEA, val(AIR));
      a.commit();
      expect(entry(diffs, ...SEA)).toBe(val(AIR));
      a.write(...SEA, val(AIR, LAVA_SOURCE | FLUID_FINITE));
      a.commit();
      expect(valueAt(store, ...SEA)).toBe(val(AIR, 0xA0));
      return entry(diffs, ...SEA);
    };
    expect(refill(CLASS_FINITE)).toBe(NO_ENTRY);
    expect(diffs.size).toBe(0);
    // Where the pool is endless, small lava in it is a change.
    expect(refill(CLASS_PERMANENT)).toBe(val(AIR, 0xA0));
    // The store as found.
    const back = accessOf(always(CLASS_PERMANENT));
    back.write(...SEA, val(AIR, WATER_SOURCE));
    back.commit();
    expect(valueAt(store, ...SEA)).toBe(val(AIR, WATER_SOURCE));
    expect(diffs.size).toBe(0);
  });

  test('a spring flow returned to its generated byte leaves no entry', () => {
    const a = accessOf(always(CLASS_PERMANENT));
    const g = generatedOf(store, ...FLOW);
    a.write(...FLOW, val(AIR));
    a.commit();
    expect(entry(diffs, ...FLOW)).toBe(val(AIR));
    a.write(...FLOW, g);
    const r = a.commit();
    expect(valueAt(store, ...FLOW)).toBe(g);
    expect(entry(diffs, ...FLOW)).toBe(NO_ENTRY);
    expect(cols(r.entryRemoved)).toEqual([`${FLOW[0] >> 4},${FLOW[2] >> 4}`]);
    // A permanent class keeps bit 7 significant: the flow's byte with bit 7 is an entry.
    a.write(...FLOW, g | FLUID_FINITE);
    a.commit();
    expect(entry(diffs, ...FLOW)).toBe(g | FLUID_FINITE);
    a.write(...FLOW, g);
    a.commit();
    expect(diffs.size).toBe(0);
  });

  test('a permanent value equal to a generated finite byte leaves no entry (D16\'s accepted edge)', () => {
    const a = accessOf(always(CLASS_FINITE));
    a.write(...SEA, val(AIR));
    a.commit();
    expect(entry(diffs, ...SEA)).toBe(val(AIR));
    // Permanent water (bit 7 clear) holding exactly the generated finite byte: no entry, so a reload reads it
    // untouched (classified finite again).
    a.write(...SEA, val(AIR, WATER_SOURCE));
    a.commit();
    expect(valueAt(store, ...SEA)).toBe(val(AIR, WATER_SOURCE));
    expect(entry(diffs, ...SEA)).toBe(NO_ENTRY);
    expect(diffs.size).toBe(0);
  });

  test('a store whose pools have no headroom: reserve() false', () => {
    const pool = store.blockPool;
    const noRoom = new Proxy(pool, {
      get: (t, p) => (p === 'freeCount' ? () => 0 : p === 'slotCount' ? () => t.maxSlots : Reflect.get(t, p)),
    });
    const full = new Proxy(store, { get: (t, p) => (p === 'blockPool' ? noRoom : Reflect.get(t, p)) });
    expect(accessOf(always(CLASS_PERMANENT), full).reserve()).toBe(false);
    expect(accessOf(always(CLASS_PERMANENT)).reserve()).toBe(true);
  });

  test('commit runs at read depth 0', () => {
    let depth = 0;
    let atFirstWrite = -1;
    const wrapped = new WeakMap<EditWriter, EditWriter>();
    const counted: VoxelStore = {
      ...store,
      enterRead: () => { depth++; store.enterRead(); },
      exitRead: () => { depth--; store.exitRead(); },
      reopenPublished: (cx, cz) => {
        const w = store.reopenPublished(cx, cz);
        let p = wrapped.get(w);
        if (p === undefined) {
          p = new Proxy(w, {
            get: (t, k) => (k === 'replaceBlocks'
              ? (sy: number, b: Uint16Array, f: Uint8Array) => {
                  if (atFirstWrite < 0) atFirstWrite = depth;
                  t.replaceBlocks(sy, b, f);
                }
              : Reflect.get(t, k)),
          });
          wrapped.set(w, p);
        }
        return p;
      },
    };
    const a = accessOf(always(CLASS_PERMANENT), counted);
    const [x, y, z] = [16 * WATER_REGION.cx + 3, 200, 16 * WATER_REGION.cz + 5];
    // The evaluation reads (its read section entered at the first read), then writes.
    expect(a.value(x, y, z)).toBe(val(AIR));
    expect(depth).toBe(1);
    a.write(x, y, z, val(STONE));
    a.commit();
    // At the first `replaceBlocks`, the writer's section is the only one open; none after the commit.
    expect(atFirstWrite).toBe(1);
    expect(depth).toBe(0);
    expect(valueAt(store, x, y, z)).toBe(val(STONE));
    a.write(x, y, z, val(AIR));
    a.commit();
    expect(depth).toBe(0);
    expect(diffs.size).toBe(0);
  });

  test('StoreFull in commit rolls back whole and returns false', () => {
    const { cx, cz } = WATER_REGION;
    // Two groups of the centre column: a deep opaque voxel (section 0, so first) whose block changes to another opaque
    // one (no light changes, so its write opens the writer once), then a sky voxel (section 16), whose write opens it
    // again: the second `reopenPublished` throws `StoreFull` after the first group's entries were recorded.
    const deep: [number, number, number] = [16 * cx + 4, -62, 16 * cz + 4];
    const sky: [number, number, number] = [16 * cx + 4, 200, 16 * cz + 4];
    const deepBefore = valueAt(store, ...deep);
    expect(deepBefore >> 8).not.toBe(AIR);
    expect(deepBefore & 0xFF).toBe(0);
    expect(valueAt(store, ...sky)).toBe(val(AIR));
    const other = (deepBefore >> 8) === STONE ? DIRT : STONE;
    let calls = 0;
    const throwing: VoxelStore = {
      ...store,
      reopenPublished: (x, z) => {
        if (++calls === 2) throw new StoreFull('injected at the second reopenPublished');
        return store.reopenPublished(x, z);
      },
    };
    const table = store.table;
    const blockVersion = (): number => table.blockVersion(table.find(cx, cz));
    const lightVersion = (): number => table.lightVersion(table.find(cx, cz));
    const bv = blockVersion();
    const lv = lightVersion();
    // The DiffStore's writes counted: the first group's entry set, then restored from its `prev` (removed).
    const writes: string[] = [];
    const counting: DiffStore = {
      ...diffs,
      set: (...e) => { writes.push('set'); diffs.set(...e); },
      remove: (...e) => { writes.push('remove'); diffs.remove(...e); },
    };
    const a = createStoreSimAccess(throwing, counting, scratch, always(CLASS_PERMANENT), now);
    a.write(...deep, val(other));
    a.write(...sky, val(STONE));
    expect(a.endTick()).toBe(false);
    expect(calls).toBeGreaterThanOrEqual(2);
    expect(writes).toEqual(['set', 'remove']);
    // Values and entries as before; the column whose block write began has its block version bumped (a MESH that read
    // the replaced slot is dropped), its light version untouched (no light write began).
    expect(valueAt(store, ...deep)).toBe(deepBefore);
    expect(valueAt(store, ...sky)).toBe(val(AIR));
    expect(entry(diffs, ...deep)).toBe(NO_ENTRY);
    expect(diffs.size).toBe(0);
    expect(blockVersion()).toBe(bv + 1);
    expect(lightVersion()).toBe(lv);
    const folded = a.takeCommitted();
    expect(cols(folded.dirty)).toContain(`${cx},${cz}`);
    expect(cols(folded.entryAdded)).toEqual([]);
    expect(cols(folded.entryRemoved)).toEqual([]);
    expect(folded.groups).toBe(0);
    // The staging was cleared: the next tick commits nothing, and succeeds.
    expect(a.endTick()).toBe(true);
    expect(valueAt(store, ...deep)).toBe(deepBefore);
    expect(diffs.size).toBe(0);
  });

  test('a staged write whose column is no longer Published: endTick refuses, writes nothing and drops the staging (rulings R59 (c))', () => {
    // A step's writes wait for its commit across ticks; the page's holds keep their columns Published (§5.2), so this
    // is a guard: a commit into a column freed meanwhile would throw. Two sky voxels of two columns, the second freed.
    const { cx, cz } = WATER_REGION;
    const P: [number, number, number] = [16 * cx + 3, 200, 16 * cz + 3];
    const Q: [number, number, number] = [16 * (cx + 1) + 5, 200, 16 * cz + 5];
    expect([valueAt(store, ...P), valueAt(store, ...Q)]).toEqual([val(AIR), val(AIR)]);
    let freed = true;
    const gone: VoxelStore = { ...store, publishedAt: (x, z) => (freed && x >> 4 === cx + 1 && z >> 4 === cz ? false : store.publishedAt(x, z)) };
    const a = createStoreSimAccess(gone, diffs, scratch, always(CLASS_PERMANENT), now);
    a.write(...P, val(STONE));
    a.write(...Q, val(STONE));
    expect(a.endTick()).toBe(false);
    expect([valueAt(store, ...P), valueAt(store, ...Q), diffs.size]).toEqual([val(AIR), val(AIR), 0]);
    const folded = a.takeCommitted();
    expect([folded.dirty.length, folded.groups]).toEqual([0, 0]);
    // The staging dropped: reads answer the store again, and a later commit writes only its own.
    expect(a.value(...P)).toBe(val(AIR));
    freed = false;
    a.beginTick!();
    expect(a.endTick()).toBe(true);
    expect([valueAt(store, ...P), diffs.size]).toEqual([val(AIR), 0]);
    a.write(...P, val(STONE));
    expect(a.endTick()).toBe(true);
    expect(valueAt(store, ...P)).toBe(val(STONE));
    a.write(...P, val(AIR));
    expect(a.endTick()).toBe(true);
    expect([valueAt(store, ...P), diffs.size]).toEqual([val(AIR), 0]);
  });

  test('entryAdded/entryRemoved as applyEdits reports them', () => {
    // Two columns without entries and a third already holding one (so its `has` never flips).
    const P: [number, number, number] = [16 * WATER_REGION.cx + 2, 190, 16 * WATER_REGION.cz + 2];
    const Q: [number, number, number] = [16 * (WATER_REGION.cx + 1) + 7, 190, 16 * (WATER_REGION.cz - 1) + 9];
    const R: [number, number, number] = [16 * (WATER_REGION.cx - 1) + 11, 190, 16 * WATER_REGION.cz + 1];
    const Rkeep: [number, number, number] = [R[0] + 1, R[1], R[2]];
    const set = ([x, y, z]: readonly number[], value: number): Edit => ({ x: x!, y: y!, z: z!, op: 'set', value, expect: valueAt(store, x!, y!, z!) });
    const revert = ([x, y, z]: readonly number[], expectV: number): Edit => ({ x: x!, y: y!, z: z!, op: 'revert', value: 0, expect: expectV });
    const keep = applyEdits(store, diffs, scratch, [set(Rkeep, val(DIRT))], now);
    expect(keep.refused).toBeNull();
    const edited = applyEdits(store, diffs, scratch, [set(P, val(STONE)), set(Q, val(STONE)), set(R, val(STONE))], now);
    const reverted = applyEdits(store, diffs, scratch, [revert(P, val(STONE)), revert(Q, val(STONE)), revert(R, val(STONE))], now);
    expect(edited.refused).toBeNull();
    expect(reverted.refused).toBeNull();
    expect(cols(edited.entryAdded)).toEqual(cols([colKey(P[0] >> 4, P[2] >> 4), colKey(Q[0] >> 4, Q[2] >> 4)]));
    const a = accessOf(always(CLASS_PERMANENT));
    for (const v of [P, Q, R]) a.write(...v, val(STONE));
    const added = a.commit();
    for (const v of [P, Q, R]) a.write(...v, val(AIR));
    const removed = a.commit();
    expect(cols(added.entryAdded)).toEqual(cols(edited.entryAdded));
    expect(cols(added.entryRemoved)).toEqual(cols(edited.entryRemoved));
    expect(cols(removed.entryAdded)).toEqual(cols(reverted.entryAdded));
    expect(cols(removed.entryRemoved)).toEqual(cols(reverted.entryRemoved));
    // Sorted ascending.
    expect([...added.entryAdded]).toEqual([...added.entryAdded].sort((u, v) => u - v));
    // Folded by endTick: a column that gained and lost its entries between two takes is in the set it now matches.
    for (const v of [P, Q]) a.write(...v, val(STONE));
    expect(a.endTick()).toBe(true);
    a.write(...P, val(AIR));
    expect(a.endTick()).toBe(true);
    const folded = a.takeCommitted();
    expect(cols(folded.entryAdded)).toEqual(cols([colKey(Q[0] >> 4, Q[2] >> 4)]));
    expect(cols(folded.entryRemoved)).toEqual(cols([colKey(P[0] >> 4, P[2] >> 4)]));
    expect(folded.groups).toBe(3);
    expect(a.takeCommitted().groups).toBe(0);
    a.write(...Q, val(AIR));
    a.commit();
    expect(applyEdits(store, diffs, scratch, [revert(Rkeep, val(DIRT))], now).refused).toBeNull();
    expect(diffs.size).toBe(0);
  });

  test('held sections: an evaluation reads a column\'s final set, proto and generated value each through one view (rulings R26)', () => {
    const { cx, cz } = WATER_REGION;
    const calls = { blockAt: 0, fluidAt: 0, final: 0, proto: 0, generated: 0 };
    const counting: VoxelStore = {
      ...store,
      blockAt: (x, y, z) => { calls.blockAt++; return store.blockAt(x, y, z); },
      fluidAt: (x, y, z) => { calls.fluidAt++; return store.fluidAt(x, y, z); },
      final: (x, z) => { calls.final++; return store.final(x, z); },
      proto: (x, z) => { calls.proto++; return store.proto(x, z); },
      generated: (x, z) => { calls.generated++; return store.generated(x, z); },
    };
    const a = accessOf(always(CLASS_PERMANENT), counting);
    // Section 7 (y 48 … 63) of the centre column, the sea's top layers: every read as the store holds it.
    const p = store.proto(cx, cz)!;
    let wrong = 0;
    for (let k = 0; k < 4096; k++) {
      const x = 16 * cx + (k & 15);
      const y = 48 + (k >> 8);
      const z = 16 * cz + ((k >> 4) & 15);
      if (a.value(x, y, z) !== valueAt(store, x, y, z)) wrong++;
      if (a.protoFluid(x, y, z) !== p.fluid(x & 15, y, z & 15)) wrong++;
      if (a.generated(x, y, z) !== generatedOf(store, x, y, z)) wrong++;
    }
    expect(wrong).toBe(0);
    expect(calls, 'one view each, no per-voxel store read').toEqual({ blockAt: 0, fluidAt: 0, final: 1, proto: 1, generated: 1 });
    // A staged write reads back; the commit leaves the section and its views.
    a.write(16 * cx + 3, 200, 16 * cz + 3, val(STONE));
    expect(a.value(16 * cx + 3, 200, 16 * cz + 3)).toBe(val(STONE));
    a.write(16 * cx + 3, 200, 16 * cz + 3, val(AIR));
    a.commit();
    const finals = calls.final;
    expect(a.value(16 * cx + 4, 60, 16 * cz + 4)).toBe(valueAt(store, 16 * cx + 4, 60, 16 * cz + 4));
    expect(calls.final, 'taken again after the commit').toBe(finals + 1);
    a.beginTick!();
  });

  test('held sections: an edit between two ticks is read at the next tick (beginTick leaves the section)', () => {
    const { cx, cz } = WATER_REGION;
    const at: [number, number, number] = [16 * cx + 5, 200, 16 * cz + 6];
    const a = accessOf(always(CLASS_PERMANENT));
    expect(a.value(...at)).toBe(val(AIR));
    const edit = (value: number): void => {
      const r = applyEdits(store, diffs, scratch, [{ x: at[0], y: at[1], z: at[2], op: 'set', value, expect: valueAt(store, ...at) }], now);
      expect(r.refused).toBeNull();
    };
    edit(val(STONE));
    a.beginTick!();
    expect(a.value(...at), 'the edit, read at the next tick').toBe(val(STONE));
    edit(val(AIR));
    a.beginTick!();
    expect(a.value(...at)).toBe(val(AIR));
    a.beginTick!();
    expect(diffs.size).toBe(0);
  });

  test('layer reads answer as the voxel reads; startLayer reads the values before the tick\'s staged writes (rulings R35)', () => {
    const { cx, cz } = WATER_REGION;
    const a = accessOf(always(CLASS_PERMANENT));
    const out = new Int32Array(256 + 7);
    const layerOf = (read: (x: number, y: number, z: number) => number, lcx: number, lcz: number, y: number): number[] =>
      Array.from({ length: 256 }, (_, i) => read(16 * lcx + (i & 15), y, 16 * lcz + (i >> 4)));
    const check = (lcx: number, lcz: number, y: number, label: string): void => {
      a.startLayer!(lcx, lcz, y, out, 7);
      expect([...out.subarray(7)], `${label}: startLayer`).toEqual(layerOf((x, yy, z) => a.value(x, yy, z), lcx, lcz, y));
      a.generatedLayer!(lcx, lcz, y, out, 7);
      expect([...out.subarray(7)], `${label}: generatedLayer`).toEqual(layerOf((x, yy, z) => a.generated(x, yy, z), lcx, lcz, y));
    };
    // `hasProto` finds the proto as `protoFluid(16cx, −64, 16cz) ≥ 0` does, outside a read section (rulings R36, 40c
    // m2).
    expect([a.hasProto!(cx, cz), a.hasProto!(cx + 40, cz)], 'hasProto outside a read section').toEqual([true, false]);
    for (const y of [-64, 0, 47, 48, 62, 63, 200, 319, -65, 320]) for (const [dx, dz] of [[0, 0], [1, -1], [-1, 1]] as const) check(cx + dx, cz + dz, y, `(${dx}, ${dz}) y ${y}`);
    // A column outside the region: −1 throughout.
    check(cx + 40, cz, 62, 'no column');
    // And inside the evaluation's read section, which the reads above entered.
    for (const [hx, hz] of [[cx, cz], [cx + 1, cz - 1], [cx + 40, cz]] as const) {
      expect(a.hasProto!(hx, hz), `hasProto (${hx}, ${hz}) in a read section`).toBe(a.protoFluid(16 * hx, -64, 16 * hz) >= 0);
    }
    expect(a.hasProto!(cx + 40, cz)).toBe(false);
    a.startLayer!(cx + 40, cz, 62, out, 7);
    expect(out.subarray(7).every((v) => v === -1)).toBe(true);
    // A staged write reads back through value, not through startLayer, until the commit.
    const [x, y, z] = [16 * cx + 3, 200, 16 * cz + 5];
    a.write(x, y, z, val(STONE));
    expect(a.value(x, y, z)).toBe(val(STONE));
    a.startLayer!(cx, cz, y, out, 0);
    expect(out[(5 << 4) | 3], 'the start value').toBe(val(AIR));
    a.commit();
    a.startLayer!(cx, cz, y, out, 0);
    expect(out[(5 << 4) | 3], 'committed').toBe(val(STONE));
    a.write(x, y, z, val(AIR));
    a.commit();
    a.beginTick!();
    expect(valueAt(store, x, y, z)).toBe(val(AIR));
  });

  test('startValue reads a voxel as startLayer reads its layer: the values before the step\'s staged writes, −1 outside y −64 … 319 and where no column is (SP7f R57)', () => {
    const { cx, cz } = WATER_REGION;
    const a = accessOf(always(CLASS_PERMANENT));
    const out = new Int32Array(256);
    for (const y of [-65, -64, 0, 47, 62, 63, 200, 319, 320]) {
      for (const [lcx, lcz] of [[cx, cz], [cx + 1, cz - 1], [cx + 40, cz]] as const) {
        a.startLayer!(lcx, lcz, y, out, 0);
        const voxels = Array.from({ length: 256 }, (_, i) => a.startValue!(16 * lcx + (i & 15), y, 16 * lcz + (i >> 4)));
        expect(voxels, `(${lcx}, ${lcz}) y ${y}`).toEqual([...out]);
      }
    }
    expect(a.startValue!(16 * (cx + 40), 62, 16 * cz), 'no column').toBe(-1);
    // A staged write reads back through value, not through startValue, until the commit.
    const [x, y, z] = [16 * cx + 3, 200, 16 * cz + 5];
    a.write(x, y, z, val(STONE));
    expect([a.value(x, y, z), a.startValue!(x, y, z)]).toEqual([val(STONE), val(AIR)]);
    a.commit();
    expect(a.startValue!(x, y, z), 'committed').toBe(val(STONE));
    a.write(x, y, z, val(AIR));
    a.commit();
    a.beginTick!();
    expect([valueAt(store, x, y, z), a.startValue!(x, y, z)]).toEqual([val(AIR), val(AIR)]);
  });

  test('fluidFree: whether a section holds no fluid, its staged writes included; true where no column is Published (SP7e spec §6.2)', () => {
    const { cx, cz } = WATER_REGION;
    const a = accessOf(always(CLASS_PERMANENT));
    // Section 14, y 160 … 175: open sky, its fluid the uniform 0.
    expect(store.final(cx, cz)!.sectionFluid(14)).toBe(0);
    expect(a.fluidFree!(cx, cz, 14), 'open sky').toBe(true);
    expect(a.fluidFree!(cx, cz, (SEA[1] + 64) >> 4), 'the sea').toBe(false);
    a.write(16 * cx + 3, 165, 16 * cz + 5, val(AIR, WATER_SOURCE | FLUID_FINITE));
    expect(a.fluidFree!(cx, cz, 14), 'water staged').toBe(false);
    expect(a.fluidFree!(cx, cz, 15), 'the section over it').toBe(true);
    // The same once committed, and dry again.
    a.commit();
    expect(a.fluidFree!(cx, cz, 14), 'water committed').toBe(false);
    a.write(16 * cx + 3, 165, 16 * cz + 5, val(AIR));
    a.commit();
    a.beginTick!();
    expect(valueAt(store, 16 * cx + 3, 165, 16 * cz + 5)).toBe(val(AIR));
    expect(a.fluidFree!(cx + 40, cz, 7), 'no column').toBe(true);
    // A column that holds water, no longer Published.
    const hidden: VoxelStore = { ...store, publishedAt: (x, z) => (x >> 4 === cx && z >> 4 === cz ? false : store.publishedAt(x, z)) };
    const h = accessOf(always(CLASS_PERMANENT), hidden);
    expect(h.fluidFree!(cx, cz, (SEA[1] + 64) >> 4), 'not Published').toBe(true);
    h.beginTick!();
    a.beginTick!();
  });

  test('reads outside y −64 … 319: value, protoFluid and generated −1, entry NO_ENTRY; a write throws (rulings R16)', () => {
    const a = accessOf(always(CLASS_PERMANENT));
    const [x, z] = [16 * WATER_REGION.cx + 1, 16 * WATER_REGION.cz + 1];
    for (const y of [-65, -66, 320]) {
      expect(a.value(x, y, z)).toBe(-1);
      expect(a.protoFluid(x, y, z)).toBe(-1);
      expect(a.generated(x, y, z)).toBe(-1);
      expect(entry(diffs, x, y, z)).toBe(NO_ENTRY);
      expect(() => a.write(x, y, z, val(STONE))).toThrow(RangeError);
    }
    expect(a.value(x, -64, z)).toBe(valueAt(store, x, -64, z));
    a.commit();
  });

  test('the engine commits each tick', async () => {
    // A region of its own: the case rewrites a proto.
    const s = (await genRegion(region)).view.store;
    // Task 13's lone source on a flat floor, in the sky of the centre column 3 blocks west of the boundary with
    // (cx + 1, cz): a stone floor 25 × 25 at y 149 (so no drop lies within the room search's reach of the diamond),
    // the source at y 150, a proto water source (the proto rewritten through `reopenProto`) and its final value.
    const [sx, sy, sz] = [16 * (WATER_REGION.cx + 1) - 3, 150, 16 * WATER_REGION.cz + 8];
    const ccx = sx >> 4;
    const ccz = sz >> 4;
    // The generated-fluid layer does not hold the source's section, so its generated value is the proto's.
    expect((s.table.ints[s.table.find(ccx, ccz) + REC_GEN_FLUID_MASK]! >>> ((sy + 64) >> 4)) & 1).toBe(0);
    const proto = s.proto(ccx, ccz)!;
    const sections = Array.from({ length: SECTIONS }, (_, k) => {
      const b = proto.sectionBlocks(k);
      const f = proto.sectionFluid(k);
      const c = proto.sectionCave(k);
      return {
        b: typeof b === 'number' ? new Uint16Array(4096).fill(b) : b.slice(),
        f: typeof f === 'number' ? new Uint8Array(4096).fill(f) : f.slice(),
        c: typeof c === 'number' ? new Uint8Array(4096).fill(c) : c.slice(),
      };
    });
    sections[(sy + 64) >> 4]!.f[idxOf(sx, sy, sz)] = WATER_SOURCE;
    s.freeProto(ccx, ccz);
    const pw = s.reopenProto(ccx, ccz);
    sections.forEach((sec, k) => pw.setProto(k, sec.b, sec.f, sec.c));
    pw.commitProto();
    expect(generatedOf(s, sx, sy, sz)).toBe(val(AIR, WATER_SOURCE));
    const floor: Edit[] = [];
    for (let dz = -12; dz <= 12; dz++) {
      for (let dx = -12; dx <= 12; dx++) {
        expect(valueAt(s, sx + dx, sy, sz + dz)).toBe(val(AIR));
        floor.push({ x: sx + dx, y: sy - 1, z: sz + dz, op: 'set', value: val(STONE), expect: valueAt(s, sx + dx, sy - 1, sz + dz) });
      }
    }
    expect(applyEdits(s, diffs, scratch, floor, now).refused).toBeNull();
    expect(applyEdits(s, diffs, scratch, [{ x: sx, y: sy, z: sz, op: 'set', value: val(AIR, WATER_SOURCE), expect: val(AIR) }], now).refused).toBeNull();
    expect(entry(diffs, sx, sy, sz)).toBe(NO_ENTRY);

    const a = createStoreSimAccess(s, diffs, scratch, always(CLASS_PERMANENT), now);
    const sim = createFluidSim({
      world: a, classOf: always(CLASS_PERMANENT), lacked: () => NaN, decorated: () => true, drain: createDrainMaps(), drying: null,
    });
    // Its 6 neighbours scheduled at tick 0 (Task 13's).
    for (const [dx, dy, dz] of [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]] as const) sim.schedule(sx + dx, sy + dy, sz + dz);
    let changed = 0;
    for (let t = 1; t <= 35; t++) {
      const reserved = a.reserve();
      expect(reserved).toBe(true);
      changed += sim.tick(reserved).changed;
    }
    expect(changed).toBe(112);
    // The store holds the radius-7 diamond: level d at distance d, the source's entry none, each flow's its value.
    const touched = new Set<number>();
    for (let dz = -12; dz <= 12; dz++) {
      for (let dx = -12; dx <= 12; dx++) {
        const [x, z] = [sx + dx, sz + dz];
        const d = Math.abs(dx) + Math.abs(dz);
        const want = d <= 7 ? val(AIR, packFluid(FLUID_WATER, d)) : val(AIR);
        expect(valueAt(s, x, sy, z), `${x},${sy},${z}`).toBe(want);
        expect(entry(diffs, x, sy, z), `${x},${sy},${z}`).toBe(d === 0 || d > 7 ? NO_ENTRY : want);
        if (d === 0 || d > 7) continue;
        for (let nz = -1; nz <= 1; nz++) for (let nx = -1; nx <= 1; nx++) touched.add(colKey((x + nx) >> 4, (z + nz) >> 4));
      }
    }
    // `takeCommitted().dirty` holds every column whose padded view holds a written voxel (§2.6), sorted.
    const folded = a.takeCommitted();
    const dirty = cols(folded.dirty);
    for (const k of touched) expect(dirty).toContain(`${colKeyCx(k)},${colKeyCz(k)}`);
    expect([...folded.dirty]).toEqual([...folded.dirty].sort((u, v) => u - v));
    expect(folded.groups).toBeGreaterThan(0);
    // The floor's entries came first, so no column gained its first entry from the ticks.
    expect(cols(folded.entryAdded)).toEqual([]);
  }, 180_000);
});
