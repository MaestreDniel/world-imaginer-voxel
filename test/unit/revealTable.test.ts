/**
 * The reveal table (SP7b spec §3.3, §3.5, D19): D's step 2b packs each spring-flow voxel's arrival into one byte-pool
 * slot referenced by the column record's int 14 (`REC_REVEAL`), and nothing generated changes. Pinned here:
 * - `GENERATOR_VERSION` stays 10, `test/goldens.json` keeps its keys (68; 69 since SP7e's obsidian, 70 since SP8b1's ores), and
 *   the stage registry's terrain 6 and decorate 2 are unchanged (§15.3);
 * - no golden reads the table: `sp7a.region.D.water`'s digest over `SETTLE_WINDOW_GOLDEN`'s interior, recomputed with
 *   every `REC_REVEAL` of the region set to −1, is the committed value (§3.5's second pin; in SP8b1's world, whose value
 *   is not recorded yet, the digest with the tables in place);
 * - the slot of `SETTLE_WINDOWS[0]`'s spring column (the interior column whose springs step accepts the window's water
 *   spring): its header count is its entries', sorted by index, each entry's voxel holding fluid in the final set and
 *   none in the proto (a spring-flow voxel);
 * - the table is the proto's only: a column freed and regenerated through T and D holds a byte-identical slot, and a
 *   re-D on a live record (`reopenColumn(cx, cz, 1)`, D again) keeps one slot (§3.5's record line).
 * One region, generated once: `SETTLE_WINDOW_GOLDEN`'s 6 × 6 interior decorated from its own 5 × 5s, T on the interior
 * grown by two rings (10 × 10), as the golden builds it (`settleWindowWaterDigest`).
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { GENERATOR_VERSION } from '../../src/core/constants';
import { hex64 } from '../../src/core/hash';
import { resolveProfile } from '../../src/core/params/profiles';
import { revealEntryIndex } from '../../src/core/revealEntry';
import { seedFromInput } from '../../src/core/seed';
import { STAGES } from '../../src/core/stage/registry';
import { createGenContext } from '../../src/gen/context';
import { newSpringList } from '../../src/gen/fluids/springs';
import { decorateStage } from '../../src/gen/pipeline/decorateStage';
import { terrainSpringsDebug } from '../../src/gen/pipeline/terrainStage';
import { fillColumnD, fillColumnT, finalFluidHash, genRegionDInProcess } from '../../src/metrics/region';
import { SETTLE_WINDOW_GOLDEN } from '../../src/metrics/sp7aGoldens';
import { REC_REVEAL } from '../../src/world/store/columnTable';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import { pick } from '../harness/genOptions';
import { SETTLE_WINDOWS } from '../harness/settleWindows';

const MiB = 1 << 20;
const NEVER = () => false;
const ctx = createGenContext(seedFromInput('42'), resolveProfile('default'));
const goldens = JSON.parse(readFileSync(new URL('../goldens.json', import.meta.url), 'utf8')) as {
  generatorVersion: number;
  entries: Record<string, string>;
};

/** The golden's interior: chunks (6a … 6a + 5, 6b … 6b + 5). */
const CX0 = 6 * SETTLE_WINDOW_GOLDEN.a;
const CZ0 = 6 * SETTLE_WINDOW_GOLDEN.b;
let store: VoxelStore;
/** `SETTLE_WINDOWS[0]`'s spring column. */
let SX = 0;
let SZ = 0;

/** A copy of (cx, cz)'s reveal slot words, or null without a slot. */
const tableOf = (cx: number, cz: number): number[] | null => {
  const t = store.final(cx, cz)!.revealTable();
  return t === null ? null : [...t];
};

beforeAll(() => {
  store = createStore({ shared: false, maxBlockBytes: 32 * MiB, maxByteBytes: 16 * MiB });
  genRegionDInProcess(store, ctx, CX0 - 2, CZ0 - 2, 10, 10);
  const w = SETTLE_WINDOWS[0]!;
  const list = newSpringList();
  const found: Array<[number, number]> = [];
  for (let cz = 6 * w.b; cz < 6 * w.b + 6; cz++) {
    for (let cx = 6 * w.a; cx < 6 * w.a + 6; cx++) {
      terrainSpringsDebug(ctx, cx, cz, list);
      if (list.n > 0) found.push([cx, cz]);
    }
  }
  expect(found, 'the coast window holds one spring column').toHaveLength(1);
  [SX, SZ] = found[0]!;
}, 120_000);

describe('the reveal table hashed by no golden, GENERATOR_VERSION unchanged (SP7b spec §3.5, §15.3)', () => {
  // SP7f's one push (its spec §6.7): `GENERATOR_VERSION` 11, terrain 7 and decorate 3, the 68 goldens re-recorded once.
  // SP7e's `sp7e.registry` (its spec §11) is the 69th, SP8b1's `sp8b1.registry` (its spec §6) the 70th.
  test('GENERATOR_VERSION is 11; test/goldens.json holds 70 keys at generator version 11 (SP7f spec §6.7, SP7e spec §11, SP8b1 spec §6)', () => {
    expect(GENERATOR_VERSION).toBe(11);
    expect(goldens.generatorVersion).toBe(11);
    expect(Object.keys(goldens.entries)).toHaveLength(70);
  });

  test("the stage registry's terrain 7 and decorate 3 (SP7f spec §6.7)", () => {
    expect(STAGES.find((d) => d.id === 'terrain')!.version).toBe(7);
    expect(STAGES.find((d) => d.id === 'decorate')!.version).toBe(3);
  });

  test("sp7a.region.D.water's digest, recomputed with every REC_REVEAL of the region set to −1, is the committed value", () => {
    const ints = store.table.ints;
    const withTables = hex64(finalFluidHash(store, CX0, CZ0, 6, 6));
    const held: Array<[number, number]> = [];
    for (let cz = CZ0 - 2; cz < CZ0 + 8; cz++) {
      for (let cx = CX0 - 2; cx < CX0 + 8; cx++) {
        const base = store.table.find(cx, cz);
        if (ints[base + REC_REVEAL]! >= 0) held.push([base, ints[base + REC_REVEAL]!]);
        ints[base + REC_REVEAL] = -1;
      }
    }
    try {
      expect(held.length, 'the coast window holds a spring column with a slot').toBeGreaterThan(0);
      expect(hex64(finalFluidHash(store, CX0, CZ0, 6, 6))).toBe(pick(goldens.entries['sp7a.region.D.water'], withTables));
    } finally {
      for (const [base, slot] of held) ints[base + REC_REVEAL] = slot;
    }
  });
});

describe("the slot D's step 2b writes (SP7b spec §3.3, §3.5, D19)", () => {
  test("SETTLE_WINDOWS[0]'s spring column: the header count is its entries', sorted by index, each a voxel holding fluid in the final set and none in the proto", () => {
    expect(SETTLE_WINDOWS[0]).toMatchObject(SETTLE_WINDOW_GOLDEN);
    const t = tableOf(SX, SZ);
    expect(t, `spring column (${SX}, ${SZ}) holds a slot`).not.toBeNull();
    const count = t![0]! & 0xffff;
    expect(t![0]! >>> 16, 'not truncated, no other header bit').toBe(0);
    expect(count).toBe(t!.length - 3);
    expect(count).toBeGreaterThan(0);
    const fin = store.final(SX, SZ)!;
    const proto = store.proto(SX, SZ)!;
    let last = -1;
    for (const e of t!.slice(3)) {
      const i = revealEntryIndex(e);
      expect(i, 'ascending by index, each once').toBeGreaterThan(last);
      last = i;
      const [lx, y, lz] = [i & 15, (i >> 8) - 64, (i >> 4) & 15];
      expect(fin.fluid(lx, y, lz), `final fluid at (${lx}, ${y}, ${lz})`).not.toBe(0);
      expect(proto.fluid(lx, y, lz), `proto fluid at (${lx}, ${y}, ${lz})`).toBe(0);
    }
  });

  test('a column freed (freeColumn) and regenerated through T and D holds a byte-identical slot', () => {
    const before = tableOf(SX, SZ)!;
    store.freeColumn(SX, SZ);
    expect(fillColumnT(store, ctx, SX, SZ, NEVER)).toBe(true);
    expect(fillColumnD(store, ctx, SX, SZ, NEVER)).toBe(true);
    expect(tableOf(SX, SZ)).toEqual(before);
  });

  test('a re-D on a live record (reopenColumn(cx, cz, 1), D again) keeps one slot: the same slot, the byte pool\'s live count unchanged', () => {
    const before = tableOf(SX, SZ)!;
    store.freeColumn(SX, SZ);
    expect(fillColumnT(store, ctx, SX, SZ, NEVER)).toBe(true);
    const nb = store.neighborhood(SX, SZ);
    expect(decorateStage(ctx, nb, store.reopenColumn(SX, SZ, 1), NEVER)).toBe(true);
    const base = store.table.find(SX, SZ);
    const slot = store.table.ints[base + REC_REVEAL]!;
    expect(slot).toBeGreaterThanOrEqual(0);
    const live = store.bytePool.slotCount() - store.bytePool.freeCount();
    const again = store.reopenColumn(SX, SZ, 1);
    expect(decorateStage(ctx, nb, again, NEVER)).toBe(true);
    expect(store.table.ints[base + REC_REVEAL]).toBe(slot);
    expect(store.bytePool.slotCount() - store.bytePool.freeCount()).toBe(live);
    again.commit(2);
    expect(tableOf(SX, SZ)).toEqual(before);
  });
});
