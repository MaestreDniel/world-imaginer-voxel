import { Worker } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdirSync } from 'node:fs';
import { build } from 'vite';
import { afterAll, describe, expect, test } from 'vitest';
import { Xoshiro128 } from '../../src/core/rng';
import { AIR, BEDROCK, PASS } from '../../src/world/blocks/index';
import { AUX_A_OFFSETS, AUX_B_OFFSETS } from '../../src/world/store/aux';
import {
  finalAt, NO_COLUMN, protoAt, RECORD_COUNT, RECORD_INTS, REC_AUX_A, REC_AUX_B, REC_BLOCK_VERSION, REC_CLAIMED,
  REC_CX, REC_CZ, REC_DIFF_FLAG, REC_EPOCH, REC_GEN_FLUID, REC_GEN_FLUID_MASK, REC_LIGHT_VERSION, REC_PROTO_FLAGS, REC_REVEAL, REC_STATUS,
  SECTIONS, STATUS_ABSENT, PROTO_ALIVE, WriterStale,
} from '../../src/world/store/columnTable';
import { EPOCH_CELL } from '../../src/world/store/epochs';
import { DEFAULT_MAX_BLOCK_BYTES, DEFAULT_MAX_BYTE_BYTES, type SlabPool } from '../../src/world/store/pool';
import {
  FINAL_BLOCKS, FINAL_CAVE, FINAL_FLUID, FINAL_LIGHT, FINAL_META, META_CUTOUT, META_FLUID, META_OPAQUE, PROTO_BLOCKS, PROTO_CAVE,
  PROTO_FLUID, uniformCode,
} from '../../src/world/store/section';
import {
  attachStore, createStore, DEFAULT_PASS, SlotBusy, StoreCorrupt, StoreFull, type VoxelStore,
} from '../../src/world/store/store';
import { paramsWith } from '../harness/gen';
import { genRegion } from '../harness/region';

const MiB = 1 << 20;
const words = (v: number) => new Uint16Array(4096).fill(v);
const bytes = (v: number) => new Uint8Array(4096).fill(v);
/** Voxel index of (lx, ly, lz) in a section (SP3a spec §1). */
const vi = (lx: number, ly: number, lz: number) => (ly << 8) | (lz << 4) | lx;
const WATER = 0x10;

/** Every refcount and the free-stack size of a pool. */
function snap(p: SlabPool): { free: number; count: number; refs: number[] } {
  const refs: number[] = [];
  for (let id = 0; id < p.slotCount(); id++) refs.push(p.refcount(id));
  return { free: p.freeCount(), count: p.slotCount(), refs };
}
const snapStore = (s: VoxelStore) => ({ blocks: snap(s.blockPool), bytes: snap(s.bytePool) });

/** Grows both pools once, so that a test's snapshots cover every slot it touches. */
function warm(s: VoxelStore): void {
  s.blockPool.free(s.blockPool.alloc());
  s.bytePool.free(s.bytePool.alloc());
}

/** A section with stone below ly 8 and air above, plus one bedrock voxel: dense blocks. */
function mixedBlocks(): Uint16Array {
  const b = words(0);
  b.fill(1, 0, 8 << 8);
  b[0] = 2;
  return b;
}

/** Water sources in the bottom half, nothing above: dense fluid. */
function mixedFluid(): Uint8Array {
  const f = bytes(0);
  f.fill(WATER, 0, 8 << 8);
  return f;
}

describe.each([true, false])('shared %s', (shared) => {
  const newStore = (o: { maxBlockBytes?: number; maxByteBytes?: number } = {}) =>
    createStore({ shared, maxBlockBytes: 4 * MiB, maxByteBytes: 4 * MiB, ...o });

  test('defaults and backing (SP3a spec §3.5): two pools, a column table, epoch cells', () => {
    const s = createStore({ shared });
    expect(s.shared).toBe(shared);
    expect(s.blockPool.maxSlots).toBe(DEFAULT_MAX_BLOCK_BYTES / 8192);
    expect(s.bytePool.maxSlots).toBe(DEFAULT_MAX_BYTE_BYTES / 4096);
    expect(s.blockPool.slotBytes).toBe(8192);
    expect(s.bytePool.slotBytes).toBe(4096);
    const h = s.handles();
    expect(h.shared).toBe(shared);
    for (const buf of [h.table, h.epochs, h.blocks.data, h.bytes.data]) expect(buf instanceof SharedArrayBuffer).toBe(shared);
    expect(h.table.byteLength).toBe(RECORD_COUNT * RECORD_INTS * 4);
    expect(Array.from(h.pass)).toEqual(Array.from(DEFAULT_PASS));
  });

  test('every record starts free (SP3a spec §3.2)', () => {
    const s = newStore();
    const ints = s.table.ints;
    for (const rec of [0, 1, 63, 64, 4095]) {
      const base = rec * RECORD_INTS;
      expect(ints[base + REC_CLAIMED]).toBe(0);
      expect(ints[base + REC_STATUS]).toBe(STATUS_ABSENT);
      expect(ints[base + REC_AUX_A]).toBe(-1);
      expect(ints[base + REC_AUX_B]).toBe(-1);
      for (let sy = 0; sy < SECTIONS; sy++) {
        expect(Array.from(ints.subarray(finalAt(base, sy), finalAt(base, sy) + 5))).toEqual([-1, -1, -1, 0, -1]);
        expect(Array.from(ints.subarray(protoAt(base, sy), protoAt(base, sy) + 3))).toEqual([-1, -1, -1]);
      }
    }
    expect(s.proto(0, 0)).toBeNull();
    expect(s.final(0, 0)).toBeNull();
  });

  test('claimColumn: cx, cz, epoch written; status Absent, versions 0, descriptors −1, aux −1', () => {
    const s = newStore();
    const w = s.claimColumn(-3, 70, 9);
    expect([w.cx, w.cz]).toEqual([-3, 70]);
    const base = s.table.find(-3, 70);
    expect(base).toBeGreaterThanOrEqual(0);
    const ints = s.table.ints;
    expect([ints[base + REC_CX], ints[base + REC_CZ], ints[base + REC_STATUS], ints[base + REC_EPOCH]]).toEqual([-3, 70, 0, 9]);
    expect([ints[base + REC_BLOCK_VERSION], ints[base + REC_LIGHT_VERSION], ints[base + REC_CLAIMED]]).toEqual([0, 0, 1]);
    expect([ints[base + REC_AUX_A], ints[base + REC_AUX_B]]).toEqual([-1, -1]);
    // Not committed: no reader sees it yet (proto needs status ≥ Proto, final ≥ Decorated).
    expect(s.proto(-3, 70)).toBeNull();
    expect(s.final(-3, 70)).toBeNull();
  });

  test('commit: blockVersion + 1 after a block write, then status; proto visible from Proto, final from Decorated', () => {
    const s = newStore();
    const w = s.claimColumn(1, 2, 0);
    const base = s.table.find(1, 2);
    w.setProto(0, words(1), bytes(0));
    w.commit(1);
    expect(s.table.blockVersion(base)).toBe(1);
    expect(s.table.status(base)).toBe(1);
    expect(s.proto(1, 2)).not.toBeNull();
    expect(s.final(1, 2)).toBeNull();
    w.shareFinal(0, bytes(0));
    w.commit(2);
    expect(s.table.blockVersion(base)).toBe(2);
    expect(s.final(1, 2)).not.toBeNull();
    // A commit with no write since the previous one bumps no version (SP4a spec §2.5).
    w.commit(3);
    expect(s.table.blockVersion(base)).toBe(2);
    expect(s.table.status(base)).toBe(3);
    expect(() => w.commit(0 as 1)).toThrow(RangeError);
    expect(() => w.commit(4 as 1)).toThrow(RangeError);
  });

  test('unwritten sections read as air, light 0 and no fluid', () => {
    const s = newStore();
    const w = s.claimColumn(0, 0, 0);
    w.commit(3);
    for (const v of [s.proto(0, 0)!, s.final(0, 0)!]) {
      for (const y of [-64, 0, 63, 319]) {
        expect(v.block(0, y, 0)).toBe(0);
        expect(v.fluid(15, y, 15)).toBe(0);
        expect(v.light(7, y, 3)).toBe(0);
      }
      expect(v.sectionBlocks(0)).toBe(0);
      expect(v.sectionFluid(23)).toBe(0);
      expect(v.aux()).toBeNull();
    }
    expect(s.blockPool.slotCount()).toBe(0);
    expect(s.bytePool.slotCount()).toBe(0);
  });

  test('setProto: per channel uniform or dense; reads by absolute y; copies its inputs', () => {
    const s = newStore();
    const w = s.claimColumn(5, -5, 0);
    const blocks = mixedBlocks();
    const fluid = mixedFluid();
    w.setProto(4, blocks, fluid); // y 0 … 15
    w.setProto(0, words(2), bytes(0)); // y −64 … −49: uniform bedrock, no fluid
    w.setProto(23, words(0), bytes(WATER)); // uniform air with uniform water: no slot
    blocks.fill(7);
    fluid.fill(0);
    w.commit(1);
    const base = s.table.find(5, -5);
    const ints = s.table.ints;
    expect(ints[protoAt(base, 4) + PROTO_BLOCKS]).toBeGreaterThanOrEqual(0);
    expect(ints[protoAt(base, 4) + PROTO_FLUID]).toBeGreaterThanOrEqual(0);
    expect([ints[protoAt(base, 0) + PROTO_BLOCKS], ints[protoAt(base, 0) + PROTO_FLUID]]).toEqual([-3, -1]);
    expect([ints[protoAt(base, 23) + PROTO_BLOCKS], ints[protoAt(base, 23) + PROTO_FLUID]]).toEqual([-1, -1 - WATER]);
    expect(s.blockPool.freeCount()).toBe(s.blockPool.slotCount() - 1);
    expect(s.bytePool.freeCount()).toBe(s.bytePool.slotCount() - 1);
    const v = s.proto(5, -5)!;
    expect([v.cx, v.cz]).toEqual([5, -5]);
    expect(v.block(0, 0, 0)).toBe(2);
    expect(v.block(1, 0, 0)).toBe(1);
    expect(v.block(15, 7, 15)).toBe(1);
    expect(v.block(15, 8, 15)).toBe(0);
    expect(v.fluid(3, 7, 3)).toBe(WATER);
    expect(v.fluid(3, 8, 3)).toBe(0);
    expect(v.block(9, -64, 9)).toBe(2);
    expect(v.block(9, 319, 9)).toBe(0);
    expect(v.fluid(9, 319, 9)).toBe(WATER);
    expect(v.light(9, 0, 9)).toBe(0); // a proto set has no light
    const sb = v.sectionBlocks(4) as Uint16Array;
    expect(sb).toBeInstanceOf(Uint16Array);
    expect(sb.length).toBe(4096);
    expect(sb[vi(0, 0, 0)]).toBe(2);
    expect(sb[vi(0, 9, 0)]).toBe(0);
    expect((v.sectionFluid(4) as Uint8Array)[vi(0, 0, 0)]).toBe(WATER);
    expect(v.sectionBlocks(0)).toBe(2);
    expect(v.sectionFluid(23)).toBe(WATER);
  });

  test('uniform ↔ dense per channel, both ways, releasing what a rewrite replaces', () => {
    const s = newStore();
    warm(s);
    const before = snapStore(s);
    const w = s.claimColumn(0, 0, 0);
    w.setProto(3, mixedBlocks(), bytes(0)); // blocks dense, fluid uniform
    expect(s.blockPool.freeCount()).toBe(before.blocks.free - 1);
    expect(s.bytePool.freeCount()).toBe(before.bytes.free);
    w.setProto(3, words(1), mixedFluid()); // blocks demoted, fluid promoted
    expect(s.blockPool.freeCount()).toBe(before.blocks.free);
    expect(s.bytePool.freeCount()).toBe(before.bytes.free - 1);
    w.setFinal(3, words(1), mixedFluid(), bytes(0)); // light dense, fluid uniform
    expect(s.bytePool.freeCount()).toBe(before.bytes.free - 2);
    w.setFinal(3, mixedBlocks(), bytes(0xf0), mixedFluid()); // blocks promoted, light demoted, fluid promoted
    expect(s.blockPool.freeCount()).toBe(before.blocks.free - 1);
    expect(s.bytePool.freeCount()).toBe(before.bytes.free - 2);
    w.setProto(3, words(0), bytes(0));
    w.setFinal(3, words(0), bytes(0), bytes(0));
    expect(snapStore(s)).toEqual(before);
    w.commit(2);
    const f = s.final(0, 0)!;
    expect(f.light(0, -16, 0)).toBe(0);
    s.freeColumn(0, 0);
    expect(snapStore(s)).toEqual(before);
  });

  test('setFinal: light reads; meta computed from blocks and fluid (SP3a spec §3.3)', () => {
    const s = newStore();
    const w = s.claimColumn(2, 3, 0);
    const light = bytes(0xf0);
    light[vi(4, 5, 6)] = 0x3a;
    w.setFinal(10, mixedBlocks(), light, mixedFluid());
    w.setFinal(11, words(1), bytes(0xf0), bytes(0));
    w.setFinal(12, words(0), bytes(0xf0), bytes(WATER));
    w.commit(2);
    const base = s.table.find(2, 3);
    const meta = (sy: number) => s.table.ints[finalAt(base, sy) + FINAL_META];
    expect(meta(10)).toBe((8 * 256) | META_OPAQUE | META_FLUID);
    expect(meta(11)).toBe(4096 | META_OPAQUE);
    expect(meta(12)).toBe(META_FLUID);
    expect(meta(13)).toBe(0);
    const v = s.final(2, 3)!;
    const y0 = 10 * 16 - 64;
    expect(v.light(4, y0 + 5, 6)).toBe(0x3a);
    expect(v.light(4, y0 + 5, 7)).toBe(0xf0);
    expect(v.block(0, y0, 0)).toBe(2);
    expect(v.fluid(0, y0, 0)).toBe(WATER);
    expect(v.fluid(0, y0 + 16, 0)).toBe(0);
    // The proto set is a separate set: untouched by setFinal.
    expect(s.proto(2, 3)!.block(0, y0, 0)).toBe(0);
  });

  test('meta uses the store\'s PASS table', () => {
    const pass = new Uint8Array(4096);
    pass[1] = 2; // stone as cutout, for the test
    const s = createStore({ shared, maxBlockBytes: MiB, maxByteBytes: MiB, pass });
    expect(Array.from(s.handles().pass.subarray(0, 3))).toEqual([0, 2, 0]);
    const w = s.claimColumn(0, 0, 0);
    w.setFinal(0, words(1), bytes(0), bytes(0));
    expect(s.table.ints[finalAt(s.table.find(0, 0), 0) + FINAL_META]).toBe(4096 | META_CUTOUT);
    expect(DEFAULT_PASS[0]).toBe(0);
    expect(DEFAULT_PASS[1]).toBe(1);
    expect(DEFAULT_PASS[2]).toBe(1);
    // The default is the registry's own PASS table, so appended states (SP3b) get their pass bits.
    expect(DEFAULT_PASS).toBe(PASS);
    expect(() => createStore({ shared, pass: new Uint8Array(10) })).toThrow(RangeError);
  });

  test('shareFinal: final blocks and fluid share the proto slots (refcount 2); light and meta as setFinal', () => {
    const s = newStore();
    const w = s.claimColumn(0, 0, 0);
    w.setProto(6, mixedBlocks(), mixedFluid());
    w.setProto(7, words(1), bytes(0));
    const base = s.table.find(0, 0);
    const ints = s.table.ints;
    const pb = ints[protoAt(base, 6) + PROTO_BLOCKS]!;
    const pf = ints[protoAt(base, 6) + PROTO_FLUID]!;
    const light = bytes(0xff);
    light[1] = 0;
    w.shareFinal(6, light);
    w.shareFinal(7, bytes(0xf0));
    expect(ints[finalAt(base, 6) + FINAL_BLOCKS]).toBe(pb);
    expect(ints[finalAt(base, 6) + FINAL_FLUID]).toBe(pf);
    expect(s.blockPool.refcount(pb)).toBe(2);
    expect(s.bytePool.refcount(pf)).toBe(2);
    expect(ints[finalAt(base, 6) + FINAL_LIGHT]).toBeGreaterThanOrEqual(0);
    expect(ints[finalAt(base, 6) + FINAL_META]).toBe((8 * 256) | META_OPAQUE | META_FLUID);
    expect([ints[finalAt(base, 7) + FINAL_BLOCKS], ints[finalAt(base, 7) + FINAL_LIGHT], ints[finalAt(base, 7) + FINAL_FLUID]])
      .toEqual([-2, -1 - 0xf0, -1]);
    expect(ints[finalAt(base, 7) + FINAL_META]).toBe(4096 | META_OPAQUE);
    w.commit(2);
    const f = s.final(0, 0)!;
    expect(f.light(1, 32, 0)).toBe(0);
    expect(f.light(2, 32, 0)).toBe(0xff);
    expect(f.block(0, 32, 0)).toBe(2);
  });

  test('the cave channel (SP6a spec §3.3, D20): setProto\'s optional cave array; a non-zero section takes one byte slot, an all-zero or absent one is uniform 0 with no slot; the proto view reads it', () => {
    const s = newStore();
    warm(s);
    const w = s.claimColumn(2, 3, 0);
    const cave = bytes(0);
    cave[vi(1, 2, 3)] = 4;
    cave[vi(15, 15, 15)] = 9;
    const free = s.bytePool.freeCount();
    w.setProto(5, words(1), bytes(0), cave); // y 16 … 31
    expect(s.bytePool.freeCount()).toBe(free - 1);
    cave.fill(0); // copied: the store keeps what it was given
    w.setProto(6, words(1), bytes(0), bytes(0));
    w.setProto(7, words(1), bytes(0));
    w.setProto(8, words(1), bytes(0), bytes(3)); // one kind over the whole section: uniform 3, no slot
    expect(s.bytePool.freeCount()).toBe(free - 1);
    expect(() => w.setProto(9, words(1), bytes(0), new Uint8Array(100))).toThrow(RangeError);
    w.commit(1);
    const base = s.table.find(2, 3);
    const ints = s.table.ints;
    expect(ints[protoAt(base, 5) + PROTO_CAVE]).toBeGreaterThanOrEqual(0);
    expect([6, 7, 8, 0].map((sy) => ints[protoAt(base, sy) + PROTO_CAVE])).toEqual([-1, -1, -4, -1]);
    const v = s.proto(2, 3)!;
    expect(v.cave(1, 18, 3)).toBe(4);
    expect(v.cave(15, 31, 15)).toBe(9);
    expect(v.cave(0, 18, 3)).toBe(0);
    expect(v.cave(5, 70, 5)).toBe(3); // section 8: y 64 … 79
    expect(v.cave(5, -64, 5)).toBe(0);
    const sc = v.sectionCave(5) as Uint8Array;
    expect(sc).toBeInstanceOf(Uint8Array);
    expect(sc.length).toBe(4096);
    expect([sc[vi(1, 2, 3)], sc[vi(15, 15, 15)], sc[vi(0, 0, 0)]]).toEqual([4, 9, 0]);
    expect([v.sectionCave(6), v.sectionCave(7), v.sectionCave(8), v.sectionCave(0)]).toEqual([0, 0, 3, 0]);
    expect(() => v.sectionCave(24)).toThrow(RangeError);
    expect(() => v.cave(16, 0, 0)).toThrow(RangeError);
    expect(() => v.cave(0, 320, 0)).toThrow(RangeError);
  });

  test('the cave channel: shareFinal shares the cave slot by reference (one slot, two references); the final view reads it; setFinal leaves the cave entry', () => {
    const s = newStore();
    const w = s.claimColumn(0, 0, 0);
    const cave = bytes(0);
    cave[vi(3, 4, 5)] = 6;
    w.setProto(6, mixedBlocks(), mixedFluid(), cave);
    w.setProto(7, words(1), bytes(0), bytes(2));
    const base = s.table.find(0, 0);
    const ints = s.table.ints;
    const pc = ints[protoAt(base, 6) + PROTO_CAVE]!;
    expect(pc).toBeGreaterThanOrEqual(0);
    const slots = s.bytePool.slotCount() - s.bytePool.freeCount();
    w.shareFinal(6, bytes(0));
    w.shareFinal(7, bytes(0));
    expect(ints[finalAt(base, 6) + FINAL_CAVE]).toBe(pc);
    expect(s.bytePool.refcount(pc)).toBe(2);
    expect(ints[finalAt(base, 7) + FINAL_CAVE]).toBe(-3);
    expect(s.bytePool.slotCount() - s.bytePool.freeCount()).toBe(slots);
    // setFinal writes blocks, light and fluid only: the shared cave entry stays.
    w.setFinal(6, mixedBlocks(), bytes(0), mixedFluid());
    expect(ints[finalAt(base, 6) + FINAL_CAVE]).toBe(pc);
    w.commit(2);
    const f = s.final(0, 0)!;
    expect(f.cave(3, 36, 5)).toBe(6);
    expect(f.cave(3, 37, 5)).toBe(0);
    expect(f.sectionCave(7)).toBe(2);
    expect((f.sectionCave(6) as Uint8Array)[vi(3, 4, 5)]).toBe(6);
  });

  test('the cave channel: replaceBlocks on an edited section keeps its cave entry (D\'s diff overlay and the sim\'s edits, SP6a spec §3.3)', () => {
    const s = newStore();
    const w = s.claimColumn(1, 1, 0);
    const cave = bytes(0);
    cave[vi(7, 0, 0)] = 2;
    w.setProto(4, mixedBlocks(), bytes(0), cave); // y 0 … 15
    w.commit(1);
    const base = s.table.find(1, 1);
    const ints = s.table.ints;
    const pc = ints[protoAt(base, 4) + PROTO_CAVE]!;
    const d = s.reopenColumn(1, 1, 1);
    for (let sy = 0; sy < SECTIONS; sy++) d.shareFinal(sy, bytes(0));
    d.replaceBlocks(4, words(0), mixedFluid()); // D's diff overlay
    d.commit(2);
    expect(ints[finalAt(base, 4) + FINAL_CAVE]).toBe(pc);
    expect(s.bytePool.refcount(pc)).toBe(2);
    s.reopenColumn(1, 1, 2).commit(3);
    const e = s.reopenPublished(1, 1);
    e.replaceBlocks(4, words(1), bytes(0)); // the sim's edit
    e.publish();
    expect(ints[finalAt(base, 4) + FINAL_CAVE]).toBe(pc);
    e.replaceBlocks(4, mixedBlocks(), bytes(0));
    e.rollback();
    expect(ints[finalAt(base, 4) + FINAL_CAVE]).toBe(pc);
    expect(s.bytePool.refcount(pc)).toBe(2);
    expect(s.final(1, 1)!.cave(7, 0, 0)).toBe(2);
    expect(s.final(1, 1)!.block(7, 0, 0)).toBe(1);
  });

  test('the cave channel: a rewrite and freeProto release the proto cave; a ProtoWriter writes it; each view reads its own set\'s cave; freeColumn brings the pools back', () => {
    const s = newStore();
    warm(s);
    const before = snapStore(s);
    const w = s.claimColumn(4, 4, 0);
    const caveA = bytes(0);
    caveA[0] = 1;
    w.setProto(3, mixedBlocks(), mixedFluid(), caveA); // y −16 … −1
    w.setProto(4, mixedBlocks(), bytes(0), caveA);
    w.setProto(4, mixedBlocks(), bytes(0)); // the rewrite releases the cave slot (absent: uniform 0)
    const base = s.table.find(4, 4);
    const ints = s.table.ints;
    expect(ints[protoAt(base, 4) + PROTO_CAVE]).toBe(-1);
    w.shareFinal(3, bytes(0));
    w.commit(2);
    s.freeProto(4, 4);
    expect(ints[protoAt(base, 3) + PROTO_CAVE]).toBe(-1);
    expect(s.final(4, 4)!.cave(0, -16, 0)).toBe(1);
    const p = s.reopenProto(4, 4);
    const caveB = bytes(0);
    caveB[0] = 5;
    p.setProto(3, mixedBlocks(), mixedFluid(), caveB);
    p.commitProto();
    expect(s.proto(4, 4)!.cave(0, -16, 0)).toBe(5);
    expect(s.final(4, 4)!.cave(0, -16, 0)).toBe(1);
    s.freeColumn(4, 4);
    expect(snapStore(s)).toEqual(before);
  });

  /**
   * The generated-fluid layer's fixture (SP7a D23, §4.2): T of (cx, cz) writes section 5 (y 16 … 31) with dense blocks,
   * fluid and cave, section 6 (y 32 … 47) with stone and dense fluid, commit 1; D reopens at Proto and shares the 24
   * sections into the final set. Returns D's open writer and the record's base.
   */
  function protoThenShare(s: VoxelStore, cx: number, cz: number): { d: ReturnType<VoxelStore['reopenColumn']>; base: number } {
    const w = s.claimColumn(cx, cz, 0);
    const cave = bytes(0);
    cave[vi(3, 0, 0)] = 1;
    w.setProto(5, mixedBlocks(), mixedFluid(), cave);
    w.setProto(6, words(1), mixedFluid());
    w.commit(1);
    const d = s.reopenColumn(cx, cz, 1);
    for (let sy = 0; sy < SECTIONS; sy++) d.shareFinal(sy, bytes(0));
    return { d, base: s.table.find(cx, cz) };
  }

  /** Section 5's settled fluid: the proto's water plus a level-2 flow at (1, 8, 1) (y 24), dense. */
  function settledFluid(): Uint8Array {
    const f = mixedFluid();
    f[vi(1, 8, 1)] = WATER | 2;
    return f;
  }

  test('replaceFluid (SP7a D23, §4.2): after shareFinal the final view reads the new bytes; the proto view, the final blocks slot and the cave entry are untouched; the proto fluid slot\'s refcount is back to its proto-only count', () => {
    const s = newStore();
    const { d, base } = protoThenShare(s, 2, 2);
    const ints = s.table.ints;
    const pb = ints[protoAt(base, 5) + PROTO_BLOCKS]!;
    const pf = ints[protoAt(base, 5) + PROTO_FLUID]!;
    const pc = ints[protoAt(base, 5) + PROTO_CAVE]!;
    expect([pb, pf, pc].every((c) => c >= 0)).toBe(true);
    expect(s.bytePool.refcount(pf)).toBe(2);
    d.replaceFluid(5, settledFluid());
    // Blocks and cave keep the slots shared with the proto (one slot, two references each).
    expect(ints[finalAt(base, 5) + FINAL_BLOCKS]).toBe(pb);
    expect(s.blockPool.refcount(pb)).toBe(2);
    expect(ints[finalAt(base, 5) + FINAL_CAVE]).toBe(pc);
    expect(s.bytePool.refcount(pc)).toBe(2);
    // The fluid moved to a slot of its own (copy-on-write); the proto's is back to its one reference.
    const ff = ints[finalAt(base, 5) + FINAL_FLUID]!;
    expect(ff).toBeGreaterThanOrEqual(0);
    expect(ff).not.toBe(pf);
    expect(s.drain()).toBe(0);
    expect(s.bytePool.refcount(pf)).toBe(1);
    expect(s.bytePool.refcount(ff)).toBe(1);
    d.commit(2);
    const f = s.final(2, 2)!;
    const p = s.proto(2, 2)!;
    expect(f.fluid(1, 24, 1)).toBe(WATER | 2);
    expect(p.fluid(1, 24, 1)).toBe(0);
    expect(f.sectionFluid(5)).toEqual(settledFluid());
    expect(p.sectionFluid(5)).toEqual(mixedFluid());
    expect(f.block(0, 16, 0)).toBe(2);
    expect(f.cave(3, 16, 0)).toBe(1);
    // A uniform settled section costs no slot: the entry is the uniform code.
    const usedBefore = s.bytePool.slotCount() - s.bytePool.freeCount();
    const l = s.reopenColumn(2, 2, 2);
    l.replaceFluid(7, bytes(WATER));
    expect(ints[finalAt(base, 7) + FINAL_FLUID]).toBe(uniformCode(WATER));
    expect(s.bytePool.slotCount() - s.bytePool.freeCount()).toBe(usedBefore);
  });

  test('replaceFluid bumps blockVersion once at commit (lightVersion unchanged) and recomputes the meta word\'s hasFluid bit', () => {
    const s = newStore();
    const { d, base } = protoThenShare(s, 0, 3);
    d.commit(2);
    const ints = s.table.ints;
    const v = [s.table.blockVersion(base), s.table.lightVersion(base)];
    expect(ints[finalAt(base, 5) + FINAL_META]).toBe((8 * 256) | META_OPAQUE | META_FLUID);
    expect(ints[finalAt(base, 7) + FINAL_META]).toBe(0);
    const w = s.reopenColumn(0, 3, 2);
    w.replaceFluid(5, bytes(0)); // the section's water drained: hasFluid off, the blocks' bits kept
    w.replaceFluid(7, bytes(WATER)); // an air section filled: hasFluid on, nonAir 0
    expect([s.table.blockVersion(base), s.table.lightVersion(base)]).toEqual(v);
    expect(ints[finalAt(base, 5) + FINAL_META]).toBe((8 * 256) | META_OPAQUE);
    expect(ints[finalAt(base, 7) + FINAL_META]).toBe(META_FLUID);
    w.commit(3);
    expect([s.table.blockVersion(base), s.table.lightVersion(base)]).toEqual([v[0]! + 1, v[1]]);
    expect(() => w.replaceFluid(24, bytes(0))).toThrow(RangeError);
    expect(() => w.replaceFluid(0, new Uint8Array(10))).toThrow(RangeError);
    expect(() => w.setGeneratedFluid(-1)).toThrow(RangeError);
  });

  test('the generated-fluid layer (SP7a D23, §9.3): setGeneratedFluid then D\'s overlay through replaceBlocks; generated() reads the settled fluid where the mask holds the section, the proto\'s elsewhere, and the proto\'s blocks', () => {
    const s = newStore();
    const { d, base } = protoThenShare(s, -2, 5);
    const ints = s.table.ints;
    expect(ints[base + REC_GEN_FLUID_MASK]).toBe(0);
    d.clearGeneratedFluid(); // D's first step: nothing to release on a fresh column
    d.replaceFluid(5, settledFluid());
    d.setGeneratedFluid(5);
    const ff = ints[finalAt(base, 5) + FINAL_FLUID]!;
    // A retained reference to the final fluid entry as it stands: one slot, two references, the mask bit set.
    expect(ints[base + REC_GEN_FLUID + 5]).toBe(ff);
    expect(s.bytePool.refcount(ff)).toBe(2);
    expect(ints[base + REC_GEN_FLUID_MASK]).toBe(1 << 5);
    // D's diff overlay: stone placed at (1, 8, 1), its water removed. The layer keeps the settled slot.
    const blocks = mixedBlocks();
    blocks[vi(1, 8, 1)] = 1;
    const overlay = settledFluid();
    overlay[vi(1, 8, 1)] = 0;
    d.replaceBlocks(5, blocks, overlay);
    expect(ints[base + REC_GEN_FLUID + 5]).toBe(ff);
    expect(ints[finalAt(base, 5) + FINAL_FLUID]).not.toBe(ff);
    expect(s.drain()).toBe(0);
    expect(s.bytePool.refcount(ff)).toBe(1);
    // generated() is null until the column is committed at Proto with its proto alive: here it is (status 1).
    expect(s.generated(-2, 5)).not.toBeNull();
    d.commit(2);
    const g = s.generated(-2, 5)!;
    const f = s.final(-2, 5)!;
    const p = s.proto(-2, 5)!;
    expect([g.cx, g.cz]).toEqual([-2, 5]);
    expect(g.fluid(1, 24, 1)).toBe(WATER | 2);
    expect(f.fluid(1, 24, 1)).toBe(0);
    expect(g.block(1, 24, 1)).toBe(0); // the proto's air, not the overlay's stone
    expect(f.block(1, 24, 1)).toBe(1);
    expect(g.sectionFluid(5)).toEqual(settledFluid());
    expect(g.sectionBlocks(5)).toEqual(p.sectionBlocks(5));
    expect(g.sectionCave(5)).toEqual(p.sectionCave(5));
    expect(g.cave(3, 16, 0)).toBe(1);
    // A section without the mask bit reads the proto's fluid through generated().
    expect(g.sectionFluid(6)).toEqual(mixedFluid());
    expect(g.fluid(0, 32, 0)).toBe(WATER);
    expect(g.sectionFluid(7)).toBe(0);
    // A proto view: no light.
    expect([g.light(0, 24, 0), g.sectionLight(5)]).toEqual([0, 0]);
    expect(g.auxB()).toBeNull();
    // A uniform settled section (all water) costs no slot in the layer: the entry is the uniform code.
    const used = () => s.bytePool.slotCount() - s.bytePool.freeCount();
    const l = s.reopenColumn(-2, 5, 2);
    l.replaceFluid(7, bytes(WATER));
    const usedBefore = used();
    l.setGeneratedFluid(7);
    expect(used()).toBe(usedBefore);
    expect(ints[base + REC_GEN_FLUID + 7]).toBe(uniformCode(WATER));
    expect(ints[base + REC_GEN_FLUID_MASK]).toBe((1 << 5) | (1 << 7));
    expect(s.generated(-2, 5)!.sectionFluid(7)).toBe(WATER);
    expect(s.generated(-2, 5)!.fluid(15, 56, 15)).toBe(WATER);
  });

  test('generated() is null where proto() is: an absent column, a claimed uncommitted one, another column\'s record, a freed proto', () => {
    const s = newStore();
    expect(s.generated(0, 0)).toBeNull();
    const w = s.claimColumn(0, 0, 0);
    w.setProto(5, mixedBlocks(), mixedFluid());
    expect(s.generated(0, 0)).toBeNull();
    w.commit(1);
    expect(s.generated(0, 0)).not.toBeNull();
    expect(s.generated(64, 0)).toBeNull();
    const d = s.reopenColumn(0, 0, 1);
    for (let sy = 0; sy < SECTIONS; sy++) d.shareFinal(sy, bytes(0));
    d.replaceFluid(5, settledFluid());
    d.setGeneratedFluid(5);
    d.commit(2);
    expect(s.generated(0, 0)!.fluid(1, 24, 1)).toBe(WATER | 2);
    s.freeProto(0, 0);
    expect(s.proto(0, 0)).toBeNull();
    expect(s.generated(0, 0)).toBeNull();
    // The layer lives with the final set: freeProto leaves it.
    const base = s.table.find(0, 0);
    expect(s.table.ints[base + REC_GEN_FLUID_MASK]).toBe(1 << 5);
  });

  test('hasProto() answers whether proto() gives a view: an absent column, a claimed uncommitted one, another column\'s record, a freed proto (SP7c rulings R15)', () => {
    const s = newStore();
    const both = (cx: number, cz: number): [boolean, boolean] => [s.hasProto(cx, cz), s.proto(cx, cz) !== null];
    expect(both(0, 0)).toEqual([false, false]);
    const w = s.claimColumn(0, 0, 0);
    w.setProto(5, mixedBlocks(), mixedFluid());
    expect(both(0, 0)).toEqual([false, false]);
    w.commit(1);
    expect(both(0, 0)).toEqual([true, true]);
    expect(both(64, 0), 'another column\'s record').toEqual([false, false]);
    s.freeProto(0, 0);
    expect(both(0, 0)).toEqual([false, false]);
  });

  test('hasFinal() answers whether final() gives a view: an absent column, a Proto one (whose generated value is the proto\'s), a Decorated one, another column\'s record (SP7f Task 23a)', () => {
    const s = newStore();
    const both = (cx: number, cz: number): [boolean, boolean] => [s.hasFinal(cx, cz), s.final(cx, cz) !== null];
    expect(both(6, 6)).toEqual([false, false]);
    const { d } = protoThenShare(s, 6, 6);
    expect(both(6, 6), 'at Proto, D reopened, not committed').toEqual([false, false]);
    expect(s.generated(6, 6), 'the generated value answers below Decorated').not.toBeNull();
    d.commit(2);
    expect(both(6, 6)).toEqual([true, true]);
    expect(both(70, 6), 'another column\'s record').toEqual([false, false]);
  });

  test('clearGeneratedFluid releases every layer entry and clears the mask; then freeColumn returns the pools to their counts before the column (no leak)', () => {
    const s = newStore();
    warm(s);
    const before = snapStore(s);
    const { d, base } = protoThenShare(s, 6, 6);
    const ints = s.table.ints;
    d.replaceFluid(5, settledFluid());
    d.setGeneratedFluid(5);
    d.replaceBlocks(5, mixedBlocks(), mixedFluid()); // the layer holds the settled slot alone
    d.replaceFluid(6, settledFluid());
    d.setGeneratedFluid(6); // shared with the final fluid entry
    d.replaceFluid(7, bytes(WATER));
    d.setGeneratedFluid(7); // uniform
    d.commit(2);
    const g5 = ints[base + REC_GEN_FLUID + 5]!;
    const g6 = ints[base + REC_GEN_FLUID + 6]!;
    expect([s.bytePool.refcount(g5), s.bytePool.refcount(g6)]).toEqual([1, 2]);
    const w = s.reopenColumn(6, 6, 2);
    w.clearGeneratedFluid();
    expect(ints[base + REC_GEN_FLUID_MASK]).toBe(0);
    for (let sy = 0; sy < SECTIONS; sy++) expect(ints[base + REC_GEN_FLUID + sy], `layer entry ${sy}`).toBe(-1);
    expect(s.drain()).toBe(0);
    expect(s.bytePool.refcount(g6)).toBe(1);
    // The generated view reads the proto's fluid again.
    expect(s.generated(6, 6)!.sectionFluid(5)).toEqual(mixedFluid());
    // A clear is no block write: commit(3) bumps no blockVersion.
    const bv = s.table.blockVersion(base);
    w.commit(3);
    expect(s.table.blockVersion(base)).toBe(bv);
    s.freeColumn(6, 6);
    expect(snapStore(s)).toEqual(before);
  });

  test('freeColumn releases the generated-fluid layer with the final set, the mask included (no leak); the writer\'s three methods are stale after it', () => {
    const s = newStore();
    warm(s);
    const before = snapStore(s);
    const { d, base } = protoThenShare(s, 1, -1);
    d.replaceFluid(5, settledFluid());
    d.setGeneratedFluid(5);
    d.replaceBlocks(5, mixedBlocks(), mixedFluid());
    d.replaceFluid(6, settledFluid());
    d.setGeneratedFluid(6);
    d.commit(2);
    s.freeColumn(1, -1);
    expect(snapStore(s)).toEqual(before);
    expect(s.table.ints[base + REC_GEN_FLUID_MASK]).toBe(0);
    expect(s.table.ints[base + REC_GEN_FLUID + 5]).toBe(-1);
    expect(() => d.replaceFluid(5, bytes(0))).toThrow(WriterStale);
    expect(() => d.setGeneratedFluid(5)).toThrow(WriterStale);
    expect(() => d.clearGeneratedFluid()).toThrow(WriterStale);
  });

  test('sharing and release: free the proto set, then the final set; every refcount and the stack come back', () => {
    const s = newStore();
    warm(s);
    const before = snapStore(s);
    const w = s.claimColumn(4, 4, 0);
    w.setProto(6, mixedBlocks(), mixedFluid());
    w.shareFinal(6, mixedFluid());
    w.aux().worldSurfaceWG[0] = 12;
    w.commit(2);
    const base = s.table.find(4, 4);
    const pb = s.table.ints[protoAt(base, 6) + PROTO_BLOCKS]!;
    s.freeProto(4, 4);
    expect(s.blockPool.refcount(pb)).toBe(1);
    expect(s.table.ints[protoAt(base, 6) + PROTO_BLOCKS]).toBe(-1);
    expect(s.table.ints[protoAt(base, 6) + PROTO_FLUID]).toBe(-1);
    // The final set still reads its (formerly shared) slots.
    const f = s.final(4, 4)!;
    expect(f.block(0, 32, 0)).toBe(2);
    expect(f.fluid(0, 32, 0)).toBe(WATER);
    expect(f.aux()!.worldSurfaceWG[0]).toBe(12);
    s.freeColumn(4, 4);
    expect(snapStore(s)).toEqual(before);
    expect(s.final(4, 4)).toBeNull();
    expect(s.table.find(4, 4)).toBe(-1);
  });

  test('sharing and release: freeing the whole column releases each shared slot twice', () => {
    const s = newStore();
    warm(s);
    const before = snapStore(s);
    const w = s.claimColumn(4, 4, 0);
    for (let sy = 0; sy < 6; sy++) {
      w.setProto(sy, mixedBlocks(), mixedFluid());
      if (sy % 2 === 0) w.shareFinal(sy, mixedFluid());
      else w.setFinal(sy, mixedBlocks(), bytes(1), bytes(0));
    }
    w.aux();
    w.auxB();
    w.commit(3);
    expect(s.blockPool.freeCount()).toBe(before.blocks.free - 9);
    s.freeColumn(4, 4);
    expect(snapStore(s)).toEqual(before);
    // freeProto and freeColumn of a free record do nothing.
    s.freeProto(4, 4);
    s.freeColumn(4, 4);
    expect(snapStore(s)).toEqual(before);
  });

  test('freeColumn works on a half-written column (no commit)', () => {
    const s = newStore();
    warm(s);
    const before = snapStore(s);
    const w = s.claimColumn(-1, -1, 3);
    w.setProto(0, mixedBlocks(), mixedFluid());
    w.setProto(1, mixedBlocks(), bytes(0));
    w.aux();
    s.freeColumn(-1, -1);
    expect(snapStore(s)).toEqual(before);
    const base = (63 + 64 * 63) * RECORD_INTS;
    expect(s.table.ints[base + REC_CLAIMED]).toBe(0);
    expect(s.table.ints[base + REC_CX]).toBe(NO_COLUMN);
    expect(s.table.ints[base + REC_AUX_A]).toBe(-1);
    expect(s.table.ints[protoAt(base, 0)]).toBe(-1);
  });

  test('a writer whose column was freed refuses to write', () => {
    const s = newStore();
    const w = s.claimColumn(0, 0, 0);
    s.freeColumn(0, 0);
    expect(() => w.setProto(0, words(1), bytes(0))).toThrow(/no longer holds/);
    expect(() => w.commit(1)).toThrow(/no longer holds/);
    expect(() => w.aux()).toThrow(/no longer holds/);
    s.claimColumn(64, 0, 0); // same record, another column
    expect(() => w.setFinal(0, words(1), bytes(0), bytes(0))).toThrow(/no longer holds/);
    expect(s.blockPool.slotCount()).toBe(0);
  });

  test('a writer whose record was freed and re-claimed by another column throws WriterStale on setProto, aux and commit', () => {
    const s = newStore();
    const w = s.claimColumn(5, 6, 0);
    w.setProto(0, words(1), bytes(0));
    s.freeColumn(5, 6);
    const other = s.claimColumn(5 + 64, 6 - 64, 1); // same record, another column
    const calls: Array<[string, () => unknown]> = [
      ['setProto', () => w.setProto(0, words(2), bytes(0))],
      ['aux', () => w.aux()],
      ['auxB', () => w.auxB()],
      ['commit', () => w.commit(1)],
    ];
    for (const [what, call] of calls) {
      let err: unknown;
      try { call(); } catch (e) { err = e; }
      expect(err, what).toBeInstanceOf(WriterStale);
      expect((err as Error).name).toBe('WriterStale');
    }
    // The new holder is untouched: no write, no version, no status from the stale writer.
    const base = s.table.find(5 + 64, 6 - 64);
    expect([s.table.status(base), s.table.blockVersion(base)]).toEqual([STATUS_ABSENT, 0]);
    expect(s.table.ints[base + REC_AUX_A]).toBe(-1);
    other.commit(1);
    expect(s.proto(5 + 64, 6 - 64)!.block(0, -64, 0)).toBe(0);
    // The same column freed and claimed again (the ABA the generation catches): the old writer is still stale.
    const w2 = s.claimColumn(0, 0, 0);
    s.freeColumn(0, 0);
    s.claimColumn(0, 0, 0);
    expect(() => w2.setProto(0, words(1), bytes(0))).toThrow(WriterStale);
    expect(() => w2.commit(1)).toThrow(WriterStale);
  });

  test("every commit of a claim writer sets the alive bit (T's commit(1), and a claim committed straight at 2 or 3); a reopenColumn writer's commit does not set it; after freeProto, proto() is null and the bit is clear, final() still reads the shared slots", () => {
    const s = newStore();
    const flags = (cx: number, cz: number) => s.table.ints[s.table.find(cx, cz) + REC_PROTO_FLAGS]!;
    expect(PROTO_ALIVE).toBe(1);
    // T's commit(1).
    const t = s.claimColumn(0, 0, 0);
    t.setProto(0, mixedBlocks(), bytes(0));
    expect(flags(0, 0)).toBe(0);
    t.commit(1);
    expect(flags(0, 0) & PROTO_ALIVE).toBe(PROTO_ALIVE);
    // Claims committed straight at 2 and at 3.
    for (const [cx, status] of [[1, 2], [2, 3]] as const) {
      const w = s.claimColumn(cx, 0, 0);
      w.setProto(6, mixedBlocks(), mixedFluid());
      w.shareFinal(6, bytes(0));
      w.commit(status);
      expect(flags(cx, 0) & PROTO_ALIVE).toBe(PROTO_ALIVE);
      expect(s.proto(cx, 0)).not.toBeNull();
    }
    // freeProto clears bit 0 only (bit 1, pinnedByTuning, is SP8b2's).
    Atomics.or(s.table.ints, s.table.find(1, 0) + REC_PROTO_FLAGS, 2);
    s.freeProto(1, 0);
    expect(flags(1, 0)).toBe(2);
    expect(s.proto(1, 0)).toBeNull();
    expect(s.neighborhood(0, 0).proto(1, 0)).toBeNull();
    const f = s.final(1, 0)!;
    expect(f.block(0, 32, 0)).toBe(2);
    expect(f.fluid(0, 32, 0)).toBe(WATER);
    // A reopenColumn writer's commit leaves the bit as it is.
    s.freeProto(0, 0);
    expect(flags(0, 0)).toBe(0);
    const d = s.reopenColumn(0, 0, 1);
    d.shareFinal(0, bytes(0));
    d.commit(2);
    expect(flags(0, 0)).toBe(0);
    expect(s.proto(0, 0)).toBeNull();
    expect(s.final(0, 0)).not.toBeNull();
    const l = s.reopenColumn(0, 0, 2);
    l.commit(3);
    expect(flags(0, 0)).toBe(0);
    // A free and re-claim starts with the bit clear.
    s.freeColumn(2, 0);
    s.claimColumn(2 + 64, 0, 0);
    expect(flags(2 + 64, 0)).toBe(0);
    expect(s.proto(2 + 64, 0)).toBeNull();
  });

  test('the status guard: a claim writer\'s commit(0 as 1) throws; reopenColumn(…, 2).commit(2) throws RangeError with blockVersion and lightVersion unchanged; reopenColumn(…, 1).commit(2) then commit(2) is legal; commit(3) then commit(2) throws', () => {
    const s = newStore();
    const w = s.claimColumn(3, 3, 0);
    w.setProto(0, mixedBlocks(), bytes(0));
    expect(() => w.commit(0 as 1)).toThrow(RangeError);
    const base = s.table.find(3, 3);
    expect([s.table.blockVersion(base), s.table.status(base)]).toEqual([0, 0]);
    w.commit(1);
    w.commit(1); // a repeat of the writer's own last status stays legal
    expect([s.table.blockVersion(base), s.table.status(base)]).toEqual([1, 1]);
    // reopenColumn(…, 1).commit(2) then commit(2) is legal.
    const d = s.reopenColumn(3, 3, 1);
    d.shareFinal(0, bytes(0));
    d.commit(2);
    d.commit(2);
    expect(() => d.commit(1)).toThrow(RangeError);
    expect([s.table.blockVersion(base), s.table.lightVersion(base), s.table.status(base)]).toEqual([2, 0, 2]);
    // reopenColumn(…, 2).commit(2) throws before any version bump.
    const l = s.reopenColumn(3, 3, 2);
    l.setFinal(1, mixedBlocks(), bytes(7), bytes(0));
    expect(() => l.commit(2)).toThrow(RangeError);
    expect([s.table.blockVersion(base), s.table.lightVersion(base), s.table.status(base)]).toEqual([2, 0, 2]);
    // commit(3) then commit(2) throws, and leaves the status at 3.
    l.commit(3);
    expect([s.table.blockVersion(base), s.table.lightVersion(base), s.table.status(base)]).toEqual([3, 1, 3]);
    expect(() => l.commit(2)).toThrow(RangeError);
    expect(s.table.status(base)).toBe(3);
    const c = s.claimColumn(4, 3, 0);
    c.commit(3);
    expect(() => c.commit(2)).toThrow(RangeError);
    expect(() => c.commit(1)).toThrow(RangeError);
    expect(s.table.status(s.table.find(4, 3))).toBe(3);
  });

  test('bad section indices and channel lengths are refused', () => {
    const s = newStore();
    const w = s.claimColumn(0, 0, 0);
    expect(() => w.setProto(-1, words(0), bytes(0))).toThrow(RangeError);
    expect(() => w.setProto(24, words(0), bytes(0))).toThrow(RangeError);
    expect(() => w.setProto(1.5, words(0), bytes(0))).toThrow(RangeError);
    expect(() => w.setProto(0, new Uint16Array(10), bytes(0))).toThrow(RangeError);
    expect(() => w.shareFinal(0, new Uint8Array(10))).toThrow(RangeError);
    w.commit(2);
    const v = s.final(0, 0)!;
    expect(() => v.block(16, 0, 0)).toThrow(RangeError);
    expect(() => v.block(0, -65, 0)).toThrow(RangeError);
    expect(() => v.block(0, 320, 0)).toThrow(RangeError);
    expect(() => v.light(0, 0, -1)).toThrow(RangeError);
    expect(() => v.sectionBlocks(24)).toThrow(RangeError);
  });

  test('SlotBusy on a held record; freeColumn then claim succeeds with no leaked slot', () => {
    const s = newStore();
    warm(s);
    const before = snapStore(s);
    const w = s.claimColumn(3, 3, 0);
    w.setProto(2, mixedBlocks(), mixedFluid());
    w.commit(1);
    expect(() => s.claimColumn(3, 3, 0)).toThrow(SlotBusy);
    expect(() => s.claimColumn(3 + 64, 3, 0)).toThrow(SlotBusy);
    expect(() => s.claimColumn(3, 3 - 128, 0)).toThrow(SlotBusy);
    let err: unknown;
    try { s.claimColumn(67, 3, 0); } catch (e) { err = e; }
    expect((err as Error).name).toBe('SlotBusy');
    // The failed claims left the holder intact.
    expect(s.proto(3, 3)!.block(0, -32, 0)).toBe(2);
    s.freeColumn(3, 3);
    const w2 = s.claimColumn(67, 3, 1);
    w2.commit(1);
    expect(s.proto(67, 3)!.block(0, -32, 0)).toBe(0);
    s.freeColumn(67, 3);
    expect(snapStore(s)).toEqual(before);
  });

  test('a record holding another column reads as absent; freeing the wrong column does nothing', () => {
    const s = newStore();
    const w = s.claimColumn(10, 20, 0);
    w.setProto(0, mixedBlocks(), bytes(0));
    w.commit(3);
    for (const [cx, cz] of [[74, 20], [10, 84], [-54, -44]] as const) {
      expect(s.proto(cx, cz)).toBeNull();
      expect(s.final(cx, cz)).toBeNull();
      s.freeColumn(cx, cz);
      s.freeProto(cx, cz);
    }
    expect(s.proto(10, 20)!.block(0, -64, 0)).toBe(2);
    expect(s.blockPool.freeCount()).toBe(s.blockPool.slotCount() - 1);
  });

  test('aux A and aux B: offsets, one slot each, allocated on first call and zero-filled even when recycled dirty', () => {
    const s = newStore();
    const w = s.claimColumn(0, 0, 0);
    const a = w.aux();
    expect(w.aux().worldSurfaceWG.byteOffset).toBe(a.worldSurfaceWG.byteOffset); // same slot on later calls
    const base = s.table.find(0, 0);
    const slotA = s.table.ints[base + REC_AUX_A]!;
    expect(slotA).toBeGreaterThanOrEqual(0);
    const at = slotA * 4096;
    for (const [k, off] of Object.entries(AUX_A_OFFSETS)) expect(a[k as keyof typeof a].byteOffset).toBe(at + off);
    expect(a.worldSurfaceWG.length).toBe(256);
    expect(a.tintTH.length).toBe(768);
    expect(s.table.ints[base + REC_AUX_B]).toBe(-1);
    const b = w.auxB();
    const slotB = s.table.ints[base + REC_AUX_B]!;
    expect(slotB).not.toBe(slotA);
    for (const [k, off] of Object.entries(AUX_B_OFFSETS)) expect(b[k as keyof typeof b].byteOffset).toBe(slotB * 4096 + off);
    // Dirty both slots, free the column; the next column gets the same slots back (LIFO) and reads zeros.
    s.bytePool.bytes.fill(0xab, slotA * 4096, slotA * 4096 + 4096);
    s.bytePool.bytes.fill(0xcd, slotB * 4096, slotB * 4096 + 4096);
    s.freeColumn(0, 0);
    const w2 = s.claimColumn(1, 0, 0);
    const a2 = w2.aux();
    const b2 = w2.auxB();
    const base2 = s.table.find(1, 0);
    expect(new Set([s.table.ints[base2 + REC_AUX_A], s.table.ints[base2 + REC_AUX_B]])).toEqual(new Set([slotA, slotB]));
    for (const v of [a2.worldSurfaceWG, a2.oceanFloorWG, a2.lightBlocking, a2.surfaceBiome, a2.tintTH, b2.caveBiomeQ, b2.surfaceBiomeQ]) {
      expect(v.every((x) => x === 0)).toBe(true);
    }
    expect(s.bytePool.u8(slotA).every((x) => x === 0)).toBe(true);
    expect(s.bytePool.u8(slotB).every((x) => x === 0)).toBe(true);
    // ColumnView.aux reads the same bytes.
    a2.oceanFloorWG[255] = -64;
    a2.surfaceBiome[17] = 9;
    w2.commit(1);
    const av = s.proto(1, 0)!.aux()!;
    expect(av.oceanFloorWG[255]).toBe(-64);
    expect(av.surfaceBiome[17]).toBe(9);
  });

  test('ColumnView.auxB (SP3b spec §7): null without a slot; otherwise the writer\'s slot, in the proto and final views', () => {
    const s = newStore();
    const w0 = s.claimColumn(0, 0, 0);
    w0.aux();
    w0.commit(3);
    for (const v of [s.proto(0, 0)!, s.final(0, 0)!]) {
      expect(v.aux()).not.toBeNull();
      expect(v.auxB()).toBeNull(); // aux A alone allocates no aux B slot
    }
    const w = s.claimColumn(1, 0, 0);
    const b = w.auxB();
    b.surfaceBiomeQ[15] = 7;
    b.caveBiomeQ[1535] = 3;
    w.commit(3);
    const slotB = s.table.ints[s.table.find(1, 0) + REC_AUX_B]!;
    for (const v of [s.proto(1, 0)!, s.final(1, 0)!]) {
      expect(v.aux()).toBeNull();
      const bv = v.auxB()!;
      for (const [k, off] of Object.entries(AUX_B_OFFSETS)) expect(bv[k as keyof typeof bv].byteOffset).toBe(slotB * 4096 + off);
      expect([bv.caveBiomeQ.length, bv.surfaceBiomeQ.length]).toEqual([1536, 16]);
      expect([bv.surfaceBiomeQ[15], bv.caveBiomeQ[1535], bv.caveBiomeQ[0]]).toEqual([7, 3, 0]);
    }
    // The view reads the record live: the writer's later bytes are visible through it.
    b.surfaceBiomeQ[0] = 5;
    expect(s.proto(1, 0)!.auxB()!.surfaceBiomeQ[0]).toBe(5);
  });

  test('the reveal table (SP7b D19, spec §3.5): setRevealTable round-trips 1,021 entries through one byte slot (a copy), rewrites a truncated header (count 0) in the same slot, and null releases it (the view null); a bad header or length is refused', () => {
    const s = newStore();
    warm(s);
    const w = s.claimColumn(4, -2, 0);
    const base = s.table.find(4, -2);
    const ints = s.table.ints;
    expect(ints[base + REC_REVEAL]).toBe(-1);
    w.setRevealTable(null); // nothing held: nothing released
    expect(ints[base + REC_REVEAL]).toBe(-1);
    const words = new Uint32Array(3 + 1021);
    words[0] = 1021;
    words[1] = 0x80000001;
    words[2] = 0xf;
    for (let i = 0; i < 1021; i++) words[3 + i] = (((i * 37) % 9) << 27 | (i % 500) << 17 | (i * 96)) >>> 0;
    const free = s.bytePool.freeCount();
    w.setRevealTable(words);
    expect(s.bytePool.freeCount()).toBe(free - 1);
    const slot = ints[base + REC_REVEAL]!;
    expect(slot).toBeGreaterThanOrEqual(0);
    const kept = words.slice();
    words.fill(0); // copied: the store keeps what it was given
    // A block write, published with the commit (blockVersion 1 from a claim that wrote nothing else).
    w.commit(1);
    expect(s.table.blockVersion(base)).toBe(1);
    const t = s.proto(4, -2)!.revealTable()!;
    expect(t.length).toBe(1024);
    expect([...t]).toEqual([...kept]);
    // A truncated header (bit 16, count 0) rewrites the same slot; the view holds the 3 header words.
    const d = s.reopenColumn(4, -2, 1);
    d.setRevealTable(Uint32Array.of(1 << 16, 5, 0));
    expect(ints[base + REC_REVEAL]).toBe(slot);
    expect(s.bytePool.freeCount()).toBe(free - 1);
    d.commit(2);
    for (const v of [s.proto(4, -2)!, s.final(4, -2)!]) expect([...v.revealTable()!]).toEqual([1 << 16, 5, 0]);
    // A header whose count is not the entries', fewer than 3 words or more than 1,024 are refused.
    const e = s.reopenColumn(4, -2, 2);
    expect(() => e.setRevealTable(Uint32Array.of(2, 0, 0, 7))).toThrow(RangeError);
    expect(() => e.setRevealTable(Uint32Array.of(0, 0))).toThrow(RangeError);
    const long = new Uint32Array(1025);
    long[0] = 1022;
    expect(() => e.setRevealTable(long)).toThrow(RangeError);
    expect(ints[base + REC_REVEAL]).toBe(slot);
    e.setRevealTable(null);
    expect(ints[base + REC_REVEAL]).toBe(-1);
    expect(s.bytePool.freeCount()).toBe(free);
    expect(s.final(4, -2)!.revealTable()).toBeNull();
  });

  test('freeColumn releases the reveal slot (the pools back to their counts before the column); the writer\'s setRevealTable is stale after it', () => {
    const s = newStore();
    warm(s);
    const before = snapStore(s);
    const w = s.claimColumn(0, 5, 0);
    w.setProto(6, mixedBlocks(), mixedFluid());
    w.setRevealTable(Uint32Array.of(2, 1, 0, 300, 301));
    w.commit(3);
    expect([...s.final(0, 5)!.revealTable()!]).toEqual([2, 1, 0, 300, 301]);
    s.freeColumn(0, 5);
    expect(snapStore(s)).toEqual(before);
    expect(() => w.setRevealTable(null)).toThrow(WriterStale);
  });

  test('StoreFull at the maximum; the descriptor keeps its old value and freeColumn releases everything', () => {
    const s = newStore({ maxBlockBytes: MiB, maxByteBytes: MiB }); // 128 block slots, 256 byte slots
    const cols: [number, number][] = [];
    let thrown: unknown = null;
    outer: for (let c = 0; c < 8; c++) {
      const w = s.claimColumn(c, 0, 0);
      cols.push([c, 0]);
      for (let sy = 0; sy < SECTIONS; sy++) {
        try {
          w.setProto(sy, mixedBlocks(), bytes(0));
        } catch (e) {
          thrown = e;
          expect(s.table.ints[protoAt(s.table.find(c, 0), sy) + PROTO_BLOCKS]).toBe(-1);
          break outer;
        }
      }
    }
    expect(thrown).toBeInstanceOf(StoreFull);
    expect(s.blockPool.slotCount()).toBe(128);
    expect(s.blockPool.freeCount()).toBe(0);
    for (const [cx, cz] of cols) s.freeColumn(cx, cz);
    expect(s.blockPool.freeCount()).toBe(128);
  });

  test('epoch cells live in the store and travel with its handles', () => {
    const s = newStore();
    expect(s.epochs.get(EPOCH_CELL.terrain)).toBe(0);
    s.epochs.set(EPOCH_CELL.light, 7);
    expect(s.epochs.bump(EPOCH_CELL.light)).toBe(8);
    const t = attachStore(s.handles());
    expect(t.epochs.get(EPOCH_CELL.light)).toBe(8);
    t.epochs.bump(EPOCH_CELL.mesh);
    expect(s.epochs.get(EPOCH_CELL.mesh)).toBe(1);
  });

  test('neighborhood: proto/final over the 3 × 3, and versions() in (dz, dx) order, −1 when absent', () => {
    const s = newStore();
    const n = s.neighborhood(10, -10);
    expect([n.cx, n.cz]).toEqual([10, -10]);
    expect(Array.from(n.versions())).toEqual(new Array(18).fill(-1));
    const a = s.claimColumn(9, -11, 0); // (dx, dz) = (−1, −1): entry 0
    a.setProto(0, words(1), bytes(0));
    a.commit(1);
    a.commit(1);
    const b = s.claimColumn(11, -10, 0); // (1, 0): entry 5
    b.commit(2);
    const c = s.claimColumn(10, -9, 0); // (0, 1): entry 7, claimed but never committed: absent
    s.claimColumn(10 + 64, -10, 0); // the centre's record holds another column: absent
    const v = n.versions();
    expect(v).toBeInstanceOf(Int32Array);
    expect(v.length).toBe(18);
    const expected = new Array(18).fill(-1);
    expected[0] = 1; // a's second commit writes nothing (SP4a spec §2.5)
    expected[1] = 0;
    expected[10] = 0; // b's commit writes nothing
    expected[11] = 0;
    expect(Array.from(v)).toEqual(expected);
    expect(n.proto(-1, -1)!.block(0, -64, 0)).toBe(1);
    expect(n.final(-1, -1)).toBeNull();
    expect(n.final(1, 0)).not.toBeNull();
    expect(n.proto(0, 1)).toBeNull();
    expect(n.proto(0, 0)).toBeNull();
    c.commit(1);
    expect(n.versions()[14]).toBe(0);
    // Protos answer for D's settle window (SETTLE_RADIUS 2), finals for the 3 × 3.
    expect(n.proto(2, 0)).toBeNull();
    expect(n.proto(-2, 2)).toBeNull();
    expect(() => n.proto(3, 0)).toThrow(RangeError);
    expect(() => n.proto(0, 1.5)).toThrow(RangeError);
    expect(() => n.final(0, -2)).toThrow(RangeError);
  });

  test('versionsInto writes what versions() returns, into a reused array, for a centre with absent neighbours (−1)', () => {
    const s = newStore();
    const n = s.neighborhood(20, -20);
    const out = new Int32Array(18).fill(7);
    n.versionsInto(out);
    expect(Array.from(out)).toEqual(new Array(18).fill(-1));
    const a = s.claimColumn(19, -21, 0); // (−1, −1)
    a.setProto(0, words(1), bytes(0));
    a.commit(1);
    const b = s.claimColumn(21, -20, 0); // (1, 0)
    b.setFinal(0, mixedBlocks(), bytes(3), bytes(0));
    b.commit(2);
    s.claimColumn(20, -19, 0); // (0, 1): claimed, never committed
    n.versionsInto(out);
    expect(Array.from(out)).toEqual(Array.from(n.versions()));
    expect([out[0], out[1], out[10], out[11], out[14], out[8]]).toEqual([1, 0, 1, 1, -1, -1]);
    // Reused: a freed neighbour's entries go back to −1, and the store-level form writes the same values.
    s.freeColumn(19, -21);
    out.fill(7);
    s.versionsInto(20, -20, out);
    expect(Array.from(out)).toEqual(Array.from(n.versions()));
    expect([out[0], out[1]]).toEqual([-1, -1]);
    // Only the first 18 entries of a longer array are written; a shorter one is refused.
    const long = new Int32Array(20).fill(99);
    n.versionsInto(long);
    expect(Array.from(long.subarray(0, 18))).toEqual(Array.from(out));
    expect([long[18], long[19]]).toEqual([99, 99]);
    expect(() => n.versionsInto(new Int32Array(17))).toThrow(RangeError);
    expect(() => s.versionsInto(20, -20, new Int32Array(17))).toThrow(RangeError);
  });

  test('protoStamp: −1 without a proto, else a value of the store and the claim: the same until the column is freed, another after', () => {
    const s = newStore();
    const n = s.neighborhood(5, 7);
    expect(n.protoStamp(2, -2)).toBe(-1);
    const fill = (t: VoxelStore): void => {
      const w = t.claimColumn(7, 5, 0);
      w.setProto(0, words(1), bytes(0));
      if (t === s) expect(n.protoStamp(2, -2), 'claimed, not committed').toBe(-1);
      w.commit(1);
    };
    fill(s);
    const first = n.protoStamp(2, -2);
    expect(first).toBeGreaterThan(0);
    expect(Number.isSafeInteger(first)).toBe(true);
    expect([n.protoStamp(2, -2), s.neighborhood(6, 5).protoStamp(1, 0)]).toEqual([first, first]);
    s.reopenColumn(7, 5, 1).commit(2);
    expect(n.protoStamp(2, -2), 'D keeps the proto').toBe(first);
    s.freeProto(7, 5);
    expect(n.protoStamp(2, -2)).toBe(-1);
    s.freeColumn(7, 5);
    expect(n.protoStamp(2, -2)).toBe(-1);
    fill(s);
    const again = n.protoStamp(2, -2);
    expect(again).toBeGreaterThan(0);
    expect(again).not.toBe(first);
    // Another store in the same state, and one attached to the same buffers, answer otherwise.
    const t = newStore();
    fill(t);
    expect(t.table.generation(t.table.find(7, 5))).toBe(1);
    expect([first, again]).not.toContain(t.neighborhood(5, 7).protoStamp(2, -2));
    expect(attachStore(t.handles()).neighborhood(5, 7).protoStamp(2, -2)).not.toBe(t.neighborhood(5, 7).protoStamp(2, -2));
    expect(() => n.protoStamp(3, 0)).toThrow(RangeError);
  });

  test("lightAt and heightAt read a Published column; −1 and null at status 2 and for an absent column; heightAt('motionBlocking', …) equals final().aux().motionBlocking at the same position", () => {
    const s = newStore();
    const kinds = ['worldSurfaceWG', 'oceanFloorWG', 'worldSurface', 'motionBlocking', 'oceanFloor', 'lightBlocking'] as const;
    const [cx, cz] = [5, -3];
    const light = new Uint8Array(4096);
    for (let i = 0; i < 4096; i++) light[i] = (i * 7) & 255;
    const w = s.claimColumn(cx, cz, 0);
    w.setFinal(0, mixedBlocks(), light, bytes(0));
    w.setFinal(23, words(1), bytes(9), bytes(0));
    const aux = w.aux();
    kinds.forEach((k, j) => {
      for (let p = 0; p < 256; p++) aux[k][p] = ((p * 13 + j * 31) % 385) - 64; // −64 … 320
    });
    w.commit(2);
    const bx = (lx: number) => cx * 16 + lx;
    const bz = (lz: number) => cz * 16 + lz;
    expect(s.lightAt(bx(3), -64, bz(2))).toBe(-1);
    expect(s.heightAt('motionBlocking', bx(3), bz(2))).toBeNull();
    s.reopenColumn(cx, cz, 2).commit(3);
    const f = s.final(cx, cz)!;
    for (const [lx, y, lz] of [[0, -64, 0], [3, -64, 2], [15, -49, 15], [7, -60, 11], [4, 300, 9], [4, 310, 9], [0, 319, 15], [9, 100, 1]] as const) {
      expect(s.lightAt(bx(lx), y, bz(lz)), `(${lx}, ${y}, ${lz})`).toBe(f.light(lx, y, lz));
    }
    expect(s.lightAt(bx(3), -64, bz(2))).toBe(light[(2 << 4) | 3]);
    expect(s.lightAt(bx(4), 310, bz(9))).toBe(9); // section 23: y 304 … 319
    for (const k of kinds) {
      for (let p = 0; p < 256; p++) expect(s.heightAt(k, bx(p & 15), bz(p >> 4))).toBe(f.aux()![k][p]);
    }
    expect(s.heightAt('motionBlocking', bx(6), bz(13))).toBe(f.aux()!.motionBlocking[13 * 16 + 6]);
    expect(kinds.some((k) => [...f.aux()![k]].includes(-64))).toBe(true);
    expect(kinds.some((k) => [...f.aux()![k]].includes(320))).toBe(true);
    // y outside −64 … 319, or not an integer: RangeError; an unknown heightmap kind too.
    for (const y of [-65, 320, 1.5]) expect(() => s.lightAt(bx(0), y, bz(0))).toThrow(RangeError);
    expect(() => s.heightAt('surfaceBiome' as 'motionBlocking', bx(0), bz(0))).toThrow(RangeError);
    // Absent columns: never claimed, and a record held by another column.
    expect(s.lightAt(bx(0) + 16, 0, bz(0))).toBe(-1);
    expect(s.heightAt('worldSurface', bx(0) + 16, bz(0))).toBeNull();
    expect(s.lightAt(bx(0) + 64 * 16, 0, bz(0))).toBe(-1);
    expect(s.heightAt('worldSurface', bx(0), bz(0) - 64 * 16)).toBeNull();
    // A Published column without aux A: light reads, the heightmap is null.
    s.claimColumn(cx + 2, cz, 0).commit(3);
    expect(s.lightAt(bx(0) + 32, 0, bz(0))).toBe(0);
    expect(s.heightAt('motionBlocking', bx(0) + 32, bz(0))).toBeNull();
    // Freed: absent again.
    s.freeColumn(cx, cz);
    expect(s.lightAt(bx(3), -64, bz(2))).toBe(-1);
    expect(s.heightAt('motionBlocking', bx(3), bz(2))).toBeNull();
  });

  test('diffFlag (SP5a spec §1.2, D23): false after a claim; true after an Atomics.store of REC_DIFF_FLAG; false again after freeColumn and a new claim; false when no record holds the column', () => {
    const s = newStore();
    const ints = s.table.ints;
    expect(s.diffFlag(4, -7)).toBe(false);
    s.claimColumn(4, -7, 0);
    const base = s.table.find(4, -7);
    expect(s.diffFlag(4, -7)).toBe(false);
    Atomics.store(ints, base + REC_DIFF_FLAG, 1);
    expect(s.diffFlag(4, -7)).toBe(true);
    // The record's other columns read false: it does not hold them.
    expect(s.diffFlag(4 + 64, -7)).toBe(false);
    s.freeColumn(4, -7);
    expect(s.diffFlag(4, -7)).toBe(false);
    const w = s.claimColumn(4, -7, 1);
    expect(s.diffFlag(4, -7)).toBe(false);
    // A commit keeps the flag: only a new claim clears it.
    Atomics.store(ints, base + REC_DIFF_FLAG, 1);
    w.commit(3);
    expect(s.diffFlag(4, -7)).toBe(true);
  });

  test('holder: free, self (claimed, uncommitted included), other (the record held by (cx + 64, cz))', () => {
    const s = newStore();
    expect(s.holder(3, 4)).toBe('free');
    expect(s.holder(3 + 64, 4)).toBe('free');
    const w = s.claimColumn(3, 4, 0);
    expect(s.holder(3, 4)).toBe('self');
    expect(s.holder(3 + 64, 4)).toBe('other');
    expect(s.holder(3, 4 - 64)).toBe('other');
    expect(s.holder(3 - 64, 4)).toBe('other');
    w.commit(1);
    expect(s.holder(3, 4)).toBe('self');
    expect(s.holder(4, 4)).toBe('free');
    s.freeColumn(3, 4);
    expect(s.holder(3, 4)).toBe('free');
    expect(s.holder(3 + 64, 4)).toBe('free');
    s.claimColumn(3 + 64, 4, 0);
    expect(s.holder(3 + 64, 4)).toBe('self');
    expect(s.holder(3, 4)).toBe('other');
  });

  test('attachStore in the same thread: one store, two handles; growth is seen without rebuilding', () => {
    const s = newStore();
    const t = attachStore(s.handles());
    expect(t.shared).toBe(shared);
    const w = s.claimColumn(0, 0, 0);
    for (let sy = 0; sy < SECTIONS; sy++) w.setProto(sy, mixedBlocks(), mixedFluid());
    w.commit(1);
    expect(t.proto(0, 0)!.block(0, 0, 0)).toBe(2);
    expect(s.blockPool.slotCount()).toBe(128);
    // t allocates past what s had grown to (6 × 24 dense sections > 128 slots); s reads the new slots through its
    // length-tracking views.
    for (let cx = 1; cx <= 5; cx++) {
      const w2 = t.claimColumn(cx, 0, 0);
      for (let sy = 0; sy < SECTIONS; sy++) {
        const b = mixedBlocks();
        b[1] = 100 * cx + sy;
        w2.setProto(sy, b, mixedFluid());
      }
      w2.commit(1);
    }
    expect(s.blockPool.slotCount()).toBe(256);
    for (let cx = 1; cx <= 5; cx++) {
      for (let sy = 0; sy < SECTIONS; sy++) expect(s.proto(cx, 0)!.block(1, sy * 16 - 64, 0)).toBe(100 * cx + sy);
    }
    expect(() => t.claimColumn(0, 0, 0)).toThrow(SlotBusy);
    s.freeColumn(1, 0);
    expect(t.proto(1, 0)).toBeNull();
  });

  test('a free and a same-column re-claim between a lookup\'s find and its status read is caught (SP4b spec §2.2): final() is null, reopenColumn and reopenProto throw', () => {
    const s = newStore();
    /** Runs `between` once inside the next `table.status` call (after the lookup's find), then reads the status. */
    const race = (between: () => void): void => {
      const status = s.table.status;
      s.table.status = (base) => {
        s.table.status = status;
        between();
        return status(base);
      };
    };
    /** Frees (1, 2) and claims it again at `status`: the same column in the same record (the ABA of spec §2.2). */
    const reclaim = (status: 1 | 2 | 3, freeProto = false) => () => {
      s.freeColumn(1, 2);
      const w = s.claimColumn(1, 2, 9);
      w.setProto(0, words(3), bytes(0));
      w.commit(status);
      if (freeProto) s.freeProto(1, 2);
    };
    const w = s.claimColumn(1, 2, 0);
    w.setProto(0, words(1), bytes(0));
    w.commit(2);
    race(reclaim(2));
    expect(s.final(1, 2)).toBeNull();
    // A lookup that did not race finds the new holder.
    expect(s.final(1, 2)).not.toBeNull();
    expect(s.proto(1, 2)!.block(0, -64, 0)).toBe(3);
    race(reclaim(1));
    expect(() => s.reopenColumn(1, 2, 1)).toThrow(/is not at status 1/);
    expect(s.reopenColumn(1, 2, 1).cx).toBe(1);
    // reopenProto over a Published column with a freed proto, re-claimed and freed again under the lookup.
    reclaim(3, true)();
    race(reclaim(3, true));
    expect(() => s.reopenProto(1, 2)).toThrow(/freed proto/);
    s.reopenProto(1, 2).commitProto();
    expect(s.proto(1, 2)).not.toBeNull();
  });
});

describe('view-free reads of a generated column (SP5a spec D25, §3.2)', () => {
  // One Published column at (CX, CZ) in a shared store (4 region threads): L on it, D on its ring (Decorated), T on
  // the next ring (Proto); nothing beyond. Seed 42's column (−14, 4) holds a lake's edge.
  const [CX, CZ] = [-14, 4];
  let region: Promise<VoxelStore> | null = null;
  const generated = (): Promise<VoxelStore> => (region ??= genRegion({
    seed: '42', params: paramsWith(), cx0: CX, cz0: CZ, w: 1, h: 1, upTo: 'L', order: 'spiral', threads: 4,
    workerDir: 'storeRegionWorker',
  }).then((r) => r.view.store));

  test('blockAt and fluidAt equal final(cx, cz).block and .fluid at 2,000 random voxels; publishedAt is true over the column', async () => {
    const s = await generated();
    expect(s.shared).toBe(true);
    const f = s.final(CX, CZ)!;
    const rng = new Xoshiro128(5);
    let fluids = 0;
    for (let i = 0; i < 2000; i++) {
      const [lx, lz, y] = [rng.nextInt(16), rng.nextInt(16), rng.nextInt(384) - 64];
      const [x, z] = [CX * 16 + lx, CZ * 16 + lz];
      expect(s.blockAt(x, y, z), `block (${x}, ${y}, ${z})`).toBe(f.block(lx, y, lz));
      expect(s.fluidAt(x, y, z), `fluid (${x}, ${y}, ${z})`).toBe(f.fluid(lx, y, lz));
      if (f.fluid(lx, y, lz) !== 0) fluids++;
      expect(s.publishedAt(x, z)).toBe(true);
    }
    // Some samples hit water.
    expect(fluids).toBeGreaterThan(0);
  }, 120_000);

  test('outside −64 … 319 a Published column reads as the padded copy\'s border: y −65 → BEDROCK, y 320 → AIR, fluid 0 there; never a RangeError', async () => {
    const s = await generated();
    for (let p = 0; p < 256; p++) {
      const [x, z] = [CX * 16 + (p & 15), CZ * 16 + (p >> 4)];
      for (const y of [-65, -1000]) expect([s.blockAt(x, y, z), s.fluidAt(x, y, z)], `(${x}, ${y}, ${z})`).toEqual([BEDROCK, 0]);
      for (const y of [320, 5000]) expect([s.blockAt(x, y, z), s.fluidAt(x, y, z)], `(${x}, ${y}, ${z})`).toEqual([AIR, 0]);
    }
  }, 120_000);

  test('a Decorated or absent column → −1, 0, false (inside the height range and outside it)', async () => {
    const s = await generated();
    const decorated = s.table.find(CX + 1, CZ);
    expect(decorated).toBeGreaterThanOrEqual(0);
    expect(s.table.status(decorated)).toBe(2);
    expect(s.final(CX + 1, CZ)).not.toBeNull();
    expect(s.table.find(CX + 4, CZ)).toBe(-1);
    for (const [cx, cz] of [[CX + 1, CZ], [CX - 1, CZ + 1], [CX + 4, CZ], [CX, CZ + 64]] as const) {
      for (const [lx, lz] of [[0, 0], [15, 15], [7, 4]] as const) {
        const [x, z] = [cx * 16 + lx, cz * 16 + lz];
        for (const y of [-65, -64, 64, 319, 320]) {
          expect([s.blockAt(x, y, z), s.fluidAt(x, y, z)], `(${x}, ${y}, ${z})`).toEqual([-1, 0]);
        }
        expect(s.publishedAt(x, z)).toBe(false);
      }
    }
  }, 120_000);
});

describe('deferred reclamation in the store (SP4b spec §2.5)', () => {
  test('freeColumn under an active reader leaves every slot in limbo until exitRead; the pools\' freeCount then equals the count before the claim', () => {
    const s = createStore({ shared: true, maxBlockBytes: 4 * MiB, maxByteBytes: 4 * MiB });
    warm(s);
    const before = [s.blockPool.freeCount(), s.bytePool.freeCount()];
    const w = s.claimColumn(4, 4, 0);
    for (const sy of [0, 5, 9]) w.setProto(sy, mixedBlocks(), mixedFluid());
    w.commit(1);
    const d = s.reopenColumn(4, 4, 1);
    for (const sy of [0, 5, 9]) d.shareFinal(sy, bytes(0));
    d.setFinal(12, mixedBlocks(), mixedFluid(), mixedFluid());
    d.aux();
    d.auxB();
    d.commit(2);
    const held = [s.blockPool.freeCount(), s.bytePool.freeCount()];
    // 3 proto blocks (shared) + 1 final; 3 proto fluid (shared) + final light and fluid + aux A and B.
    expect(held).toEqual([before[0]! - 4, before[1]! - 7]);
    const reader = attachStore(s.handles(), 2);
    reader.enterRead();
    s.freeColumn(4, 4);
    expect(s.final(4, 4)).toBeNull();
    expect([s.blockPool.freeCount(), s.bytePool.freeCount()]).toEqual(held);
    // One entry per release: blocks 3 proto + 4 final; bytes 3 proto fluid + 1 light + 4 final fluid + 2 aux.
    expect(s.limboCount(0)).toBe(7 + 10);
    expect(s.drain()).toBe(17);
    reader.exitRead();
    expect(s.drain()).toBe(0);
    expect(s.limboCount(0)).toBe(0);
    expect([s.blockPool.freeCount(), s.bytePool.freeCount()]).toEqual(before);
    // The freeing thread's own read section holds its releases until its exitRead, which drains them.
    s.claimColumn(4, 4, 0).setProto(3, mixedBlocks(), bytes(0));
    s.enterRead();
    s.freeColumn(4, 4);
    expect(s.limboCount(0)).toBe(1);
    s.exitRead();
    expect(s.limboCount(0)).toBe(0);
    expect([s.blockPool.freeCount(), s.bytePool.freeCount()]).toEqual(before);
  });

  test('clearGeneratedFluid and freeColumn under an active reader (SP7a D23): the layer\'s releases wait in limbo until exitRead; the free-slot counts then equal those before the column', () => {
    const s = createStore({ shared: true, maxBlockBytes: 4 * MiB, maxByteBytes: 4 * MiB });
    warm(s);
    const before = [s.blockPool.freeCount(), s.bytePool.freeCount()];
    const w = s.claimColumn(3, 3, 0);
    w.setProto(5, mixedBlocks(), mixedFluid());
    w.commit(1);
    const d = s.reopenColumn(3, 3, 1);
    for (let sy = 0; sy < SECTIONS; sy++) d.shareFinal(sy, bytes(0));
    const settled = mixedFluid();
    settled[0] = WATER | 1;
    d.replaceFluid(5, settled);
    d.setGeneratedFluid(5);
    d.replaceBlocks(5, mixedBlocks(), mixedFluid()); // the layer holds the settled slot alone
    d.commit(2);
    const reader = attachStore(s.handles(), 2);
    reader.enterRead();
    s.reopenColumn(3, 3, 2).clearGeneratedFluid();
    // The settled slot's last reference: in limbo, not yet free.
    expect(s.limboCount(0)).toBe(1);
    s.freeColumn(3, 3);
    expect(s.drain()).toBeGreaterThan(0);
    reader.exitRead();
    expect(s.drain()).toBe(0);
    expect(s.limboCount(0)).toBe(0);
    expect([s.blockPool.freeCount(), s.bytePool.freeCount()]).toEqual(before);
  });

  test('resetLight, freeProto and a ProtoWriter rewrite release through the thread\'s reclaimer', () => {
    const s = createStore({ shared: true, maxBlockBytes: 4 * MiB, maxByteBytes: 4 * MiB });
    warm(s);
    const before = [s.blockPool.freeCount(), s.bytePool.freeCount()];
    const w = s.claimColumn(0, 0, 0);
    w.setProto(1, mixedBlocks(), mixedFluid());
    w.setFinal(1, mixedBlocks(), mixedFluid(), bytes(0));
    w.commit(2);
    const reader = attachStore(s.handles(), 1);
    reader.enterRead();
    const l = s.reopenColumn(0, 0, 2);
    l.resetLight(); // the dense light of section 1
    l.setLight(1, bytes(0xf0));
    l.commit(3);
    s.freeProto(0, 0); // proto blocks and fluid of section 1
    const p = s.reopenProto(0, 0);
    p.setProto(1, mixedBlocks(), mixedFluid());
    p.setProto(1, words(0), bytes(0)); // the rewrite releases the two slots it replaces
    expect(s.limboCount(0)).toBe(1 + 2 + 2);
    reader.exitRead();
    s.freeColumn(0, 0);
    expect(s.drain()).toBe(0);
    expect([s.blockPool.freeCount(), s.bytePool.freeCount()]).toEqual(before);
  });
});

describe('the pool lock owner in the store (SP4b spec §2.6)', () => {
  test('attachStore(h, 2) allocates under owner 3; createStore under owner 1', () => {
    const s = createStore({ shared: true, maxBlockBytes: 4 * MiB, maxByteBytes: 4 * MiB });
    const h = s.handles();
    const s2 = attachStore(h, 2);
    expect(s2.blockPool.withLock(() => s2.blockPool.lockWord())).toBe(3);
    expect(s2.bytePool.withLock(() => s2.bytePool.lockWord())).toBe(3);
    expect(s.blockPool.withLock(() => s.blockPool.lockWord())).toBe(1);
    expect(s2.blockPool.lockWord()).toBe(0);
  });

  test('markDead(2) on a store whose pool lock word is 3 makes the next alloc throw StoreCorrupt', () => {
    const s = createStore({ shared: true, maxBlockBytes: 4 * MiB, maxByteBytes: 4 * MiB });
    const h = s.handles();
    const s1 = attachStore(h, 1);
    warm(s);
    new Int32Array(h.blocks.ctl)[0] = 3; // thread 2 died holding the block pool's lock
    s.markDead(2);
    expect(() => s.blockPool.alloc()).toThrow(StoreCorrupt); // the main thread, too
    expect(() => s1.blockPool.alloc()).toThrow('pool lock held by failed thread 2');
    expect(() => s1.claimColumn(0, 0, 0).setProto(0, mixedBlocks(), mixedFluid())).toThrow(StoreCorrupt);
    // The byte pool's lock is free, so its allocations go on.
    s1.bytePool.free(s1.bytePool.alloc());
  });
});

describe('attachStore across two threads (shared)', () => {
  const workers: Worker[] = [];
  afterAll(async () => {
    await Promise.all(workers.map((w) => w.terminate()));
  });

  test('a worker attaches, reads the main thread\'s column and writes one the main thread reads', async () => {
    const out = fileURLToPath(new URL('../.cache/storeAttach/', import.meta.url));
    mkdirSync(out, { recursive: true });
    await build({
      configFile: false, logLevel: 'silent',
      build: {
        outDir: out, emptyOutDir: true, minify: false,
        lib: { entry: fileURLToPath(new URL('../../src/world/store/store.ts', import.meta.url)), formats: ['es'], fileName: () => 'store.mjs' },
      },
    });
    const s = createStore({ shared: true, maxBlockBytes: 8 * MiB, maxByteBytes: 8 * MiB });
    const w = s.claimColumn(2, 2, 5);
    for (let sy = 0; sy < SECTIONS; sy++) {
      const b = mixedBlocks();
      b[1] = sy;
      w.setProto(sy, b, mixedFluid());
    }
    w.aux().worldSurfaceWG[3] = 77;
    w.commit(1);
    const worker = new Worker(new URL('./fixtures/storeWorker.mjs', import.meta.url), {
      workerData: { storeUrl: pathToFileURL(`${out}store.mjs`).href, handles: s.handles() },
    });
    workers.push(worker);
    const reply = await new Promise<{ ok: boolean; error?: string; read?: number[]; slotCount?: number }>((resolve, reject) => {
      worker.once('message', resolve);
      worker.once('error', reject);
    });
    expect(reply.error).toBeUndefined();
    expect(reply.ok).toBe(true);
    // The worker read what this thread wrote: section index at voxel 1, bedrock at voxel 0, water, aux.
    expect(reply.read).toEqual([...Array.from({ length: SECTIONS }, (_, sy) => sy), 2, WATER, 77]);
    // The worker wrote 5 × 24 more dense block sections (it grew the pool past this thread's 128 slots) and
    // bumped an epoch cell.
    expect(reply.slotCount).toBe(256);
    expect(s.blockPool.slotCount()).toBe(256);
    for (const cx of [3, 4, 5, 6, 7]) {
      const v = s.proto(cx, 2)!;
      expect(v).not.toBeNull();
      for (let sy = 0; sy < SECTIONS; sy++) expect(v.block(1, sy * 16 - 64, 0)).toBe(1000 + cx * 100 + sy);
      expect(v.aux()!.oceanFloorWG[255]).toBe(cx);
    }
    expect(s.epochs.get(EPOCH_CELL.terrain)).toBe(1);
    expect(s.table.blockVersion(s.table.find(3, 2))).toBe(1);
    for (let cx = 2; cx <= 7; cx++) s.freeColumn(cx, 2);
    expect(s.blockPool.freeCount()).toBe(s.blockPool.slotCount());
    expect(s.bytePool.freeCount()).toBe(s.bytePool.slotCount());
  }, 60_000);
});
