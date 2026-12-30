import { describe, expect, test } from 'vitest';
import {
  attachColumnTable, COLUMN_TABLE_BYTES, createColumnTable, finalAt, NO_COLUMN, protoAt, RECORD_COUNT, RECORD_INTS, recordBase,
  REC_AUX_A, REC_AUX_B, REC_BLOCK_VERSION, REC_CLAIMED, REC_CX, REC_CZ, REC_DIFF_FLAG, REC_EPOCH, REC_FINAL, REC_GEN,
  REC_GEN_BLOCK_MASK, REC_GEN_BLOCKS, REC_GEN_FLUID, REC_GEN_FLUID_MASK, REC_LIGHT_VERSION, REC_PROTO, REC_PROTO_FLAGS, REC_REVEAL, REC_STATUS, REC_UNSETTLED, SECTIONS,
  SlotBusy, STATUS_ABSENT,
  STATUS_DECORATED, STATUS_PROTO, STATUS_PUBLISHED, TORUS, type ColumnTable,
} from '../../src/world/store/columnTable';

/** Every record free, as `createStore` leaves it (SP3a spec §3.2). */
function expectFree(t: ColumnTable, base: number): void {
  const r = t.ints;
  expect(r[base + REC_CLAIMED]).toBe(0);
  expect(r[base + REC_GEN]! & 1).toBe(0);
  expect([r[base + REC_CX], r[base + REC_CZ]]).toEqual([NO_COLUMN, NO_COLUMN]);
  expect(r[base + REC_STATUS]).toBe(STATUS_ABSENT);
  expect(r[base + REC_AUX_A]).toBe(-1);
  expect(r[base + REC_AUX_B]).toBe(-1);
  expect(r[base + REC_REVEAL]).toBe(-1);
  for (let sy = 0; sy < SECTIONS; sy++) {
    const f = finalAt(base, sy);
    expect([r[f], r[f + 1], r[f + 2], r[f + 3], r[f + 4]]).toEqual([-1, -1, -1, 0, -1]);
    const p = protoAt(base, sy);
    expect([r[p], r[p + 1], r[p + 2]]).toEqual([-1, -1, -1]);
    expect(r[base + REC_GEN_FLUID + sy]).toBe(-1);
    expect(r[base + REC_GEN_BLOCKS + sy]).toBe(-1);
  }
  expect(r[base + REC_GEN_FLUID_MASK]).toBe(0);
  expect(r[base + REC_GEN_BLOCK_MASK]).toBe(0);
}

test('record layout (SP3a spec §3.2, master §2.3; the cave entries, SP6a spec §3.3; the generated-fluid layer, SP7a D23; the generated-block layer, SP8b1 spec §4.5)', () => {
  expect(TORUS).toBe(64);
  expect(RECORD_INTS).toBe(256);
  expect(RECORD_COUNT).toBe(4096);
  expect(COLUMN_TABLE_BYTES).toBe(64 * 64 * 256 * 4);
  expect(COLUMN_TABLE_BYTES).toBe(4_194_304);
  expect(SECTIONS).toBe(24);
  expect([REC_CX, REC_CZ, REC_STATUS, REC_EPOCH]).toEqual([0, 1, 2, 3]);
  expect([REC_BLOCK_VERSION, REC_LIGHT_VERSION, REC_PROTO_FLAGS]).toEqual([4, 5, 6]);
  expect([REC_AUX_A, REC_AUX_B, REC_UNSETTLED, REC_DIFF_FLAG, REC_CLAIMED]).toEqual([7, 8, 9, 10, 11]);
  expect(REC_GEN).toBe(12);
  // The generated-fluid mask in int 13 and the layer's 24 fluid entries after the proto descriptors (SP7a D23).
  expect([REC_GEN_FLUID_MASK, REC_GEN_FLUID]).toEqual([13, 208]);
  // The reveal table's byte-pool slot in int 14 (SP7b D19, spec §3.5).
  expect(REC_REVEAL).toBe(14);
  // The generated-block mask in int 15 and the layer's 24 block entries after the fluid layer (SP8b1 spec §4.5).
  expect([REC_GEN_BLOCK_MASK, REC_GEN_BLOCKS]).toEqual([15, 232]);
  expect([REC_FINAL, REC_PROTO]).toEqual([16, 136]);
  expect([STATUS_ABSENT, STATUS_PROTO, STATUS_DECORATED, STATUS_PUBLISHED]).toEqual([0, 1, 2, 3]);
  // 24 final descriptors of 5 ints (blocks, light, fluid, meta, cave) fill 16-135, 24 proto descriptors of 3 ints
  // (blocks, fluid, cave) fill 136-207.
  expect(finalAt(0, 0)).toBe(16);
  expect(finalAt(0, 23) + 5).toBe(136);
  expect(protoAt(0, 0)).toBe(136);
  expect(protoAt(0, 23) + 3).toBe(208);
  expect(REC_GEN_FLUID + SECTIONS).toBe(REC_GEN_BLOCKS);
  expect(REC_GEN_BLOCKS + SECTIONS).toBe(RECORD_INTS);
  expect(finalAt(RECORD_INTS, 1)).toBe(RECORD_INTS + 21);
  expect(protoAt(RECORD_INTS, 1)).toBe(RECORD_INTS + 139);
});

test('record = torus slot (cx & 63) + 64·(cz & 63), negative coordinates included', () => {
  expect(recordBase(0, 0)).toBe(0);
  expect(recordBase(1, 0)).toBe(RECORD_INTS);
  expect(recordBase(0, 1)).toBe(64 * RECORD_INTS);
  expect(recordBase(-1, -1)).toBe((63 + 64 * 63) * RECORD_INTS);
  expect(recordBase(64, -64)).toBe(0);
  expect(recordBase(-32768, 32767)).toBe((0 + 64 * 63) * RECORD_INTS);
  const seen = new Set<number>();
  for (let cz = -32; cz < 32; cz++) for (let cx = 100; cx < 164; cx++) seen.add(recordBase(cx, cz));
  expect(seen.size).toBe(RECORD_COUNT);
});

describe.each([true, false])('shared %s', (shared) => {
  test('the buffer is fixed, of the requested kind, and every record starts free', () => {
    const t = createColumnTable(shared);
    expect(t.buffer instanceof SharedArrayBuffer).toBe(shared);
    expect(t.buffer.byteLength).toBe(COLUMN_TABLE_BYTES);
    if (t.buffer instanceof SharedArrayBuffer) expect(t.buffer.growable).toBe(false);
    else expect(t.buffer.resizable).toBe(false);
    for (let rec = 0; rec < RECORD_COUNT; rec++) expectFree(t, rec * RECORD_INTS);
    expect(t.find(0, 0)).toBe(-1);
  });

  test('claim writes cx, cz and epoch, leaves the rest initial; find sees only the holder', () => {
    const t = createColumnTable(shared);
    const base = t.claim(-3, 70, 9);
    expect(base).toBe(recordBase(-3, 70));
    expect(t.ints[base + REC_CLAIMED]).toBe(1);
    expect(t.ints[base + REC_CX]).toBe(-3);
    expect(t.ints[base + REC_CZ]).toBe(70);
    expect(t.epoch(base)).toBe(9);
    expect(t.status(base)).toBe(STATUS_ABSENT);
    expect(t.blockVersion(base)).toBe(0);
    expect(t.lightVersion(base)).toBe(0);
    expect(t.find(-3, 70)).toBe(base);
    // Same record, another column: absent (spec §3.2 "a read of a column whose record holds another column").
    expect(t.find(-3 + 64, 70)).toBe(-1);
    expect(t.find(-3, 70 - 64)).toBe(-1);
    expect(t.find(-2, 70)).toBe(-1);
  });

  test('claiming a held record throws SlotBusy, for another column and for the same one', () => {
    const t = createColumnTable(shared);
    const base = t.claim(5, 5, 1);
    for (const [cx, cz] of [[5, 5], [69, 5], [5, -59]] as const) {
      let err: unknown;
      try {
        t.claim(cx, cz, 2);
      } catch (e) {
        err = e;
      }
      expect(err).toBeInstanceOf(SlotBusy);
      expect((err as Error).name).toBe('SlotBusy');
    }
    // The failed claims changed nothing.
    expect(t.ints[base + REC_CX]).toBe(5);
    expect(t.epoch(base)).toBe(1);
    expect(t.find(5, 5)).toBe(base);
  });

  test('unclaim frees the record; a later claim of another column on it succeeds and starts initial, versions kept (SP4b spec §2.3)', () => {
    const t = createColumnTable(shared);
    const base = t.claim(0, 0, 4);
    t.setStatus(base, STATUS_PROTO);
    t.bumpBlockVersion(base);
    t.bumpLightVersion(base);
    t.ints[base + REC_PROTO_FLAGS] = 7;
    t.ints[base + REC_UNSETTLED] = 3;
    t.ints[base + REC_DIFF_FLAG] = 1;
    t.setStatus(base, STATUS_ABSENT);
    t.clear(base);
    t.unclaim(base);
    expectFree(t, base);
    expect(t.find(0, 0)).toBe(-1);
    expect(t.claim(64, 64, 5)).toBe(base);
    expect(t.find(64, 64)).toBe(base);
    expect(t.status(base)).toBe(STATUS_ABSENT);
    expect(t.blockVersion(base)).toBe(1);
    expect(t.lightVersion(base)).toBe(1);
    expect(t.ints[base + REC_PROTO_FLAGS]).toBe(0);
    expect(t.ints[base + REC_UNSETTLED]).toBe(0);
    expect(t.ints[base + REC_DIFF_FLAG]).toBe(0);
  });

  test('claim resets a record left dirty by a holder (descriptors, aux ids, the generated-fluid and generated-block layers), versions kept (SP4b spec §2.3)', () => {
    const t = createColumnTable(shared);
    const base = t.claim(1, 2, 0);
    t.ints[finalAt(base, 3) + 3] = 99;
    t.ints[protoAt(base, 3)] = 12;
    // The cave entries (SP6a spec §3.3): final int 4 and proto int 2.
    t.ints[finalAt(base, 5) + 4] = 7;
    t.ints[protoAt(base, 5) + 2] = 8;
    t.ints[base + REC_AUX_A] = 4;
    // The generated-fluid mask and a layer entry (SP7a D23).
    t.ints[base + REC_GEN_FLUID_MASK] = 1 << 5;
    t.ints[base + REC_GEN_FLUID + 5] = 3;
    // The generated-block mask and a layer entry (SP8b1 spec §4.5).
    t.ints[base + REC_GEN_BLOCK_MASK] = 1 << 5;
    t.ints[base + REC_GEN_BLOCKS + 5] = 9;
    // The reveal table's slot (SP7b D19).
    t.ints[base + REC_REVEAL] = 6;
    t.bumpBlockVersion(base);
    t.unclaim(base);
    t.claim(1, 2, 1);
    t.unclaim(base);
    expectFree(t, base);
    expect(t.blockVersion(base)).toBe(1);
  });

  test('a fresh claim reads int 14 (REC_REVEAL) as −1, not 0 (byte slot 0), on a never-used record and on one left at 0 (SP7b spec §3.5)', () => {
    const t = createColumnTable(shared);
    const fresh = t.claim(7, 8, 0);
    expect(t.ints[fresh + REC_REVEAL]).toBe(-1);
    const base = t.claim(9, 8, 0);
    t.ints[base + REC_REVEAL] = 0;
    t.unclaim(base);
    expect(t.claim(9, 8, 1)).toBe(base);
    expect(t.ints[base + REC_REVEAL]).toBe(-1);
  });

  test('the generation is even while free and odd while held: 0, claim → 1, unclaim → 2, claim → 3 (SP4b spec §2.2)', () => {
    const t = createColumnTable(shared);
    const base = recordBase(7, 9);
    expect(REC_GEN).toBe(12);
    expect(t.generation(base)).toBe(0);
    expect(t.claim(7, 9, 0)).toBe(base);
    expect(t.generation(base)).toBe(1);
    t.unclaim(base);
    expect(t.generation(base)).toBe(2);
    t.claim(7 + 64, 9, 0);
    expect(t.generation(base)).toBe(3);
    expect(t.ints[base + REC_GEN]).toBe(3);
    // A failed claim (SlotBusy) leaves the generation alone.
    expect(() => t.claim(7, 9, 0)).toThrow(SlotBusy);
    expect(t.generation(base)).toBe(3);
  });

  test('find against a re-claim: a base found before an unclaim and re-claim of another column is not returned for the old column (g changed)', () => {
    const t = createColumnTable(shared);
    const base = t.claim(3, 4, 0);
    expect(t.find(3, 4)).toBe(base);
    const g = t.generation(base);
    t.unclaim(base);
    expect(t.find(3, 4)).toBe(-1);
    t.claim(3 - 64, 4 + 64, 1);
    expect(t.generation(base)).toBe(g + 2);
    expect(t.find(3, 4)).toBe(-1);
    expect(t.find(3 - 64, 4 + 64)).toBe(base);
    // A record whose generation is even reads as free, whatever its other fields say (a claim between its
    // compare-exchange and its generation bump, or an unclaim between its bump and its cx/cz stores).
    t.unclaim(base);
    Atomics.store(t.ints, base + REC_CLAIMED, 1);
    Atomics.store(t.ints, base + REC_CX, 3);
    Atomics.store(t.ints, base + REC_CZ, 4);
    expect(t.generation(base) % 2).toBe(0);
    expect(t.find(3, 4)).toBe(-1);
  });

  test('find re-reads the generation: a record freed and claimed by an aliasing column between its cx and cz reads is not returned (SP4b spec §2.2)', () => {
    const t = createColumnTable(shared);
    const base = t.claim(3, 69, 0);
    // Warm find first, so its optimised code takes the interposed call too.
    for (let i = 0; i < 20_000; i++) expect(t.find(3, 5)).toBe(-1);
    // The interleaving a single thread cannot make on its own: `find` calls the global `Atomics.load` at call time, so
    // a wrapper runs another thread's unclaim and claim of (67, 5) just before find's cz read. Each read then matches
    // (3, 5): cx 3 from (3, 69), cz 5 from (67, 5). Only the generation's re-read (g1 1, g2 3) refuses the torn match.
    const atomics = Atomics as unknown as { load: (a: Int32Array, i: number) => number };
    const load = atomics.load;
    let interposed = 0;
    atomics.load = (a, i) => {
      if (a === t.ints && i === base + REC_CZ && interposed === 0) {
        interposed++;
        t.unclaim(base);
        expect(t.claim(67, 5, 1)).toBe(base);
      }
      return load(a, i);
    };
    let found: number;
    try {
      found = t.find(3, 5);
    } finally {
      atomics.load = load;
    }
    expect(interposed).toBe(1);
    expect(t.generation(base)).toBe(3);
    expect(found).toBe(-1);
    expect(t.find(3, 5)).toBe(-1);
    expect(t.find(67, 5)).toBe(base);
  });

  test('versions never decrease across claims: claim (0, 0), bump block and light, unclaim, claim (64, 0) on the same record → blockVersion 1, lightVersion 1', () => {
    const t = createColumnTable(shared);
    const base = t.claim(0, 0, 0);
    t.bumpBlockVersion(base);
    t.bumpLightVersion(base);
    t.clear(base);
    t.unclaim(base);
    expect(t.claim(64, 0, 1)).toBe(base);
    expect(t.blockVersion(base)).toBe(1);
    expect(t.lightVersion(base)).toBe(1);
    expect(t.bumpBlockVersion(base)).toBe(2);
  });

  test('a never-used record starts at versions 0', () => {
    const t = createColumnTable(shared);
    for (const rec of [0, 1, 4095]) {
      const base = rec * RECORD_INTS;
      expect([t.blockVersion(base), t.lightVersion(base), t.generation(base)]).toEqual([0, 0, 0]);
    }
    const base = t.claim(-1, -1, 0);
    expect([t.blockVersion(base), t.lightVersion(base)]).toEqual([0, 0]);
  });

  test('status, epoch and versions', () => {
    const t = createColumnTable(shared);
    const base = t.claim(-1, -1, 3);
    expect(t.bumpBlockVersion(base)).toBe(1);
    expect(t.bumpBlockVersion(base)).toBe(2);
    expect(t.bumpLightVersion(base)).toBe(1);
    expect(t.blockVersion(base)).toBe(2);
    expect(t.lightVersion(base)).toBe(1);
    t.setStatus(base, STATUS_PUBLISHED);
    expect(t.status(base)).toBe(STATUS_PUBLISHED);
    expect(t.status(recordBase(0, 0))).toBe(STATUS_ABSENT);
  });

  test('attachColumnTable over the same buffer sees the same records', () => {
    const t = createColumnTable(shared);
    const u = attachColumnTable(t.buffer);
    const base = t.claim(10, -10, 6);
    expect(u.find(10, -10)).toBe(base);
    expect(u.epoch(base)).toBe(6);
    expect(() => u.claim(74, -10, 0)).toThrow(SlotBusy);
    u.unclaim(base);
    expect(t.find(10, -10)).toBe(-1);
  });
});

test('a record being claimed never matches a lookup of its previous column', () => {
  const t = createColumnTable(false);
  const base = t.claim(5, 5, 0);
  t.unclaim(base);
  // Another column takes the record: between the compare-exchange and the cx/cz writes, cx/cz are NO_COLUMN.
  Atomics.store(t.ints, base + REC_CLAIMED, 1);
  expect(t.find(5, 5)).toBe(-1);
  expect(NO_COLUMN).toBeGreaterThan(1 << 20);
});

test('attachColumnTable refuses a buffer of another size', () => {
  expect(() => attachColumnTable(new ArrayBuffer(16))).toThrow(RangeError);
});
