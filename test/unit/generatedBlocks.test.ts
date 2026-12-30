/**
 * The generated-block layer (SP8b1 spec §4.5): a mask in int 15 and 24 block entries at 232, beside the generated-fluid
 * layer (SP7a D23). D changes a section's blocks with `replaceBlocks` and keeps a counted reference to the result with
 * `setGeneratedBlocks`, so `generated()` answers D's block where the proto has T's. The plan's Review Focus 3: a D
 * stopped and retried, and a record used again, keep no stale mask and no freed slot.
 */
import { describe, expect, test } from 'vitest';
import { ICE } from '../../src/world/blocks/index';
import {
  finalAt, REC_GEN_BLOCK_MASK, REC_GEN_BLOCKS, REC_GEN_FLUID, REC_GEN_FLUID_MASK, recordBase, SECTIONS,
} from '../../src/world/store/columnTable';
import type { SlabPool } from '../../src/world/store/pool';
import { FINAL_BLOCKS, uniformCode } from '../../src/world/store/section';
import { attachStore, createStore, WriterStale, type VoxelStore } from '../../src/world/store/store';

const MiB = 1 << 20;
const words = (v: number) => new Uint16Array(4096).fill(v);
const bytes = (v: number) => new Uint8Array(4096).fill(v);
/** Voxel index of (lx, ly, lz) in a section (SP3a spec §1). */
const vi = (lx: number, ly: number, lz: number) => (ly << 8) | (lz << 4) | lx;
const WATER = 0x10;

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

/**
 * `store.test.ts`' layer fixture: T of (cx, cz) writes section 5 (y 16 … 31) with dense blocks, fluid and cave, section
 * 6 (y 32 … 47) with stone and dense fluid, commit 1; D reopens at Proto and shares the 24 sections into the final set.
 * Returns D's open writer and the record's base.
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

/** Section 5's blocks with ice at (1, 24, 1), where the proto has air. */
function iced(): Uint16Array {
  const b = mixedBlocks();
  b[vi(1, 8, 1)] = ICE;
  return b;
}

/** Slots in use (allocated and not on the free stack). */
const used = (p: SlabPool) => p.slotCount() - p.freeCount();
const usedBoth = (s: VoxelStore) => [used(s.blockPool), used(s.bytePool)];

/** The 24 entries of the block layer of the record at `base`. */
const layerOf = (s: VoxelStore, base: number) => Array.from(s.table.ints.subarray(base + REC_GEN_BLOCKS, base + REC_GEN_BLOCKS + SECTIONS));
const EMPTY = new Array<number>(SECTIONS).fill(-1);

describe.each([true, false])('shared %s', (shared) => {
  const newStore = () => createStore({ shared, maxBlockBytes: 4 * MiB, maxByteBytes: 4 * MiB });

  test('replaceBlocks then setGeneratedBlocks: generated() reads the new blocks, proto() the old', () => {
    const s = newStore();
    const { ints } = s.table;
    const { d, base } = protoThenShare(s, 2, 2);
    d.replaceBlocks(5, iced(), settledFluid());
    d.setGeneratedBlocks(5);
    d.setGeneratedFluid(5);
    const slot = ints[base + REC_GEN_BLOCKS + 5]!;
    expect(slot).toBe(ints[finalAt(base, 5) + FINAL_BLOCKS]);
    expect(s.blockPool.refcount(slot)).toBe(2);
    expect(ints[base + REC_GEN_BLOCK_MASK]).toBe(1 << 5);
    d.commit(2);
    expect(s.generated(2, 2)!.block(1, 24, 1)).toBe(ICE);
    expect(s.proto(2, 2)!.block(1, 24, 1)).not.toBe(ICE);
    expect(s.generated(2, 2)!.sectionBlocks(5)).toEqual(iced());
    expect(s.generated(2, 2)!.sectionBlocks(6)).toEqual(s.proto(2, 2)!.sectionBlocks(6));
  });

  test('a later edit: replaceBlocks again without the setters leaves generated() as it was', () => {
    const s = newStore();
    const { ints } = s.table;
    const { d, base } = protoThenShare(s, 2, 2);
    d.replaceBlocks(5, iced(), settledFluid());
    d.setGeneratedBlocks(5);
    d.setGeneratedFluid(5);
    const slot = ints[base + REC_GEN_BLOCKS + 5]!;
    // The diff overlay: a player's stone where D laid ice, its water gone.
    const edited = iced();
    edited[vi(1, 8, 1)] = 1;
    d.replaceBlocks(5, edited, mixedFluid());
    d.commit(2);
    expect(ints[base + REC_GEN_BLOCKS + 5]).toBe(slot);
    expect(ints[finalAt(base, 5) + FINAL_BLOCKS]).not.toBe(slot);
    expect(s.blockPool.refcount(slot)).toBe(1);
    expect(s.final(2, 2)!.block(1, 24, 1)).toBe(1);
    expect(s.generated(2, 2)!.sectionBlocks(5)).toEqual(iced());
    expect(s.generated(2, 2)!.sectionFluid(5)).toEqual(settledFluid());
  });

  test('the masks are apart: a section whose fluid alone was set keeps the proto\'s blocks', () => {
    const s = newStore();
    const { ints } = s.table;
    const { d, base } = protoThenShare(s, 2, 2);
    d.replaceBlocks(5, iced(), settledFluid());
    d.setGeneratedBlocks(5);
    d.setGeneratedFluid(5);
    d.replaceFluid(6, settledFluid());
    d.setGeneratedFluid(6);
    d.commit(2);
    expect(ints[base + REC_GEN_BLOCK_MASK]).toBe(1 << 5);
    expect(ints[base + REC_GEN_FLUID_MASK]).toBe((1 << 5) | (1 << 6));
    expect(ints[base + REC_GEN_BLOCKS + 6]).toBe(-1);
    expect(s.generated(2, 2)!.sectionBlocks(6)).toEqual(s.proto(2, 2)!.sectionBlocks(6));
    expect(s.generated(2, 2)!.sectionFluid(6)).toEqual(settledFluid());
  });

  test('freeColumn returns both pools\' used counts to those before the claim; the writer\'s setter is stale after it', () => {
    const s = newStore();
    const before = usedBoth(s);
    const { d, base } = protoThenShare(s, 2, 2);
    d.replaceBlocks(5, iced(), settledFluid());
    d.setGeneratedBlocks(5);
    d.setGeneratedFluid(5);
    d.replaceBlocks(5, mixedBlocks(), mixedFluid()); // the layers hold their slots alone
    d.replaceBlocks(6, iced(), settledFluid());
    d.setGeneratedBlocks(6); // shared with the final entry
    d.commit(2);
    expect(usedBoth(s)).not.toEqual(before);
    s.freeColumn(2, 2);
    expect(usedBoth(s)).toEqual(before);
    expect(s.table.ints[base + REC_GEN_BLOCK_MASK]).toBe(0);
    expect(layerOf(s, base)).toEqual(EMPTY);
    expect(() => d.setGeneratedBlocks(5)).toThrow(WriterStale);
  });

  test('a section of one block costs no slot in the layer: the entry is the uniform code', () => {
    const s = newStore();
    const { ints } = s.table;
    const { d, base } = protoThenShare(s, 2, 2);
    d.replaceBlocks(7, words(ICE), bytes(0));
    const before = usedBoth(s);
    d.setGeneratedBlocks(7);
    expect(usedBoth(s)).toEqual(before);
    expect(ints[base + REC_GEN_BLOCKS + 7]).toBe(uniformCode(ICE));
    expect(ints[base + REC_GEN_BLOCK_MASK]).toBe(1 << 7);
    expect(s.generated(2, 2)!.sectionBlocks(7)).toBe(ICE);
    expect(s.generated(2, 2)!.block(15, 48, 15)).toBe(ICE);
  });

  test('a section index outside 0 … 23 is refused', () => {
    const s = newStore();
    const { d } = protoThenShare(s, 2, 2);
    for (const sy of [-1, SECTIONS, 1.5]) expect(() => d.setGeneratedBlocks(sy)).toThrow(RangeError);
  });

  test('a stopped D (Review Focus 3): reopenColumn(1) leaves the mask and the layer; the retry\'s clearGeneratedFluid releases both layers', () => {
    const s = newStore();
    const { ints } = s.table;
    const { d, base } = protoThenShare(s, 2, 2);
    d.replaceBlocks(5, iced(), settledFluid());
    d.setGeneratedBlocks(5);
    d.setGeneratedFluid(5);
    const slot = ints[base + REC_GEN_BLOCKS + 5]!;
    // Stopped before its commit: the column stays at Proto and the retry reopens it.
    const retry = s.reopenColumn(2, 2, 1);
    expect(ints[base + REC_GEN_BLOCK_MASK]).toBe(1 << 5);
    expect(ints[base + REC_GEN_BLOCKS + 5]).toBe(slot);
    expect(s.blockPool.refcount(slot)).toBe(2);
    retry.clearGeneratedFluid();
    expect(ints[base + REC_GEN_BLOCK_MASK]).toBe(0);
    expect(ints[base + REC_GEN_FLUID_MASK]).toBe(0);
    expect(layerOf(s, base)).toEqual(EMPTY);
    expect(ints[base + REC_GEN_FLUID + 5]).toBe(-1);
    expect(s.blockPool.refcount(slot)).toBe(1);
    const g = s.generated(2, 2)!;
    const p = s.proto(2, 2)!;
    for (let sy = 0; sy < SECTIONS; sy++) {
      expect(g.sectionBlocks(sy), `blocks of section ${sy}`).toEqual(p.sectionBlocks(sy));
      expect(g.sectionFluid(sy), `fluid of section ${sy}`).toEqual(p.sectionFluid(sy));
    }
  });

  test('a record used again (Review Focus 3): a column 64 chunks away starts with an empty mask and layer', () => {
    const s = newStore();
    const { ints } = s.table;
    const { d, base } = protoThenShare(s, 2, 2);
    d.replaceBlocks(5, iced(), settledFluid());
    d.setGeneratedBlocks(5);
    d.setGeneratedFluid(5);
    d.commit(2);
    s.freeColumn(2, 2);
    const w = s.claimColumn(66, 2, 1);
    expect(recordBase(66, 2)).toBe(base);
    expect(ints[base + REC_GEN_BLOCK_MASK]).toBe(0);
    expect(layerOf(s, base)).toEqual(EMPTY);
    w.setProto(5, mixedBlocks(), mixedFluid());
    w.commit(1);
    expect(s.generated(66, 2)!.sectionBlocks(5)).toEqual(mixedBlocks());
  });
});

test('a layer slot released inside a read section (Review Focus 3) is not handed out again before exitRead', () => {
  // Shared only: a store of one thread has no reader to wait for and frees at once.
  const s = createStore({ shared: true, maxBlockBytes: 4 * MiB, maxByteBytes: 4 * MiB });
  const { d, base } = protoThenShare(s, 2, 2);
  d.replaceBlocks(5, iced(), settledFluid());
  d.setGeneratedBlocks(5);
  d.replaceBlocks(5, mixedBlocks(), mixedFluid()); // the layer holds the slot alone
  d.commit(2);
  const slot = s.table.ints[base + REC_GEN_BLOCKS + 5]!;
  expect(s.blockPool.refcount(slot)).toBe(1);
  /** Every slot the block pool would hand out now without growing; put back afterwards. */
  const handedOut = (): number[] => {
    const got: number[] = [];
    while (s.blockPool.freeCount() > 0) got.push(s.blockPool.alloc());
    for (const id of got) s.blockPool.free(id);
    return got;
  };
  const reader = attachStore(s.handles(), 2);
  reader.enterRead();
  const seen = reader.generated(2, 2)!.sectionBlocks(5) as Uint16Array;
  s.reopenColumn(2, 2, 2).clearGeneratedFluid();
  expect(s.drain()).toBe(1);
  expect(handedOut()).not.toContain(slot);
  expect(seen).toEqual(iced());
  reader.exitRead();
  expect(s.drain()).toBe(0);
  expect(handedOut()).toContain(slot);
});
