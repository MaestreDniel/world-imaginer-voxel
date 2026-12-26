/**
 * The sim worker's message handler (SP5a spec §2.1): attached to a shared store as thread 15, it runs `applyEdits`
 * for an `edits` message and reads the DiffStore for a `diff` request, in the order the messages come, and answers
 * with transferable arrays. A message the guard refuses is BAD_MESSAGE with nothing written; a throw out of the edit
 * pipeline is an `error` reply carrying the message's id (STORE_CORRUPT for `StoreCorrupt`, else INTERNAL). The store
 * is a seed-42 region generated to 'L' by the region harness on a shared store (5 × 5 columns at the spawn, 1 thread,
 * every proto kept, as `retainAllProtos`); the handler attaches to its handles as the page's sim does.
 * SP7c (§4.4, §5.1, D23): the tick loop's cases run handlers on a fake clock over a seed-42 7 × 7 region at the spawn,
 * centred on column C; the region harness keeps protos two rings past it (T on R + 2), so they cover C ± 5 and every
 * column within 1 of C has its 9 × 9 whole and ticks (D, the column west of C, among them).
 * The entry-set order case (§5.1), the RD ring's handler case at RD 4 (§5.2, Spec correction 4) and Review Focus 5's
 * teleport (§7, with the page's `createSimDisc`) run the real client over the real handler in process
 * (`inProcessSimWorker`, Spec correction 11: no live-worker sim test in `check`). §8.2's settled-world reload and
 * "dry until touched" run as handler cases on the fake clock (Spec correction 11): the store holds what the read-through
 * D would build from the loaded entries, written through a handler that never resumes. §8.3's terrain Apply (a
 * `simPause`, then a `simResume`) runs as handler cases on the fake clock too, over a MemoryKV.
 * SP7d S1 (§9.5): an SP7c save with a big lake partly drained opens unchanged (classes stay unsaved, the format is
 * SP7c's) and runs the real client over the real handler in process on a 7 × 7 region around the lake's column: the
 * untouched lake reads permanent, the residue finite, and once touched the drained patch refills to its generated water,
 * nothing farther than 12 blocks from it changing (§9.5 as built, rulings R31).
 */
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { REVEAL_TICKS_WATER, SIM_POST_MS, SIM_SEARCH_VISITS } from '../../src/core/constants';
import { colKey, colKeyCx, colKeyCz } from '../../src/core/coords';
import { createFnv64, hex64, type Hash64 } from '../../src/core/hash';
import { resolveProfile } from '../../src/core/params/profiles';
import { seedFromInput } from '../../src/core/seed';
import { createSimClient } from '../../src/engine/simClient';
import { findSpawn } from '../../src/gen/column/spawn';
import { createGenContext } from '../../src/gen/context';
import { decodeColumnDiff, encodeColumnDiff, encodeColumnSections, TICK_TIMER, type FluidTick } from '../../src/persist/diffCodec';
import type { KV, WriteOp } from '../../src/persist/kv';
import { createMemoryKV, type MemoryKV } from '../../src/persist/memory';
import { assembleHistory, createStepIds, flushOps, todayStateTable, wholeWrite, writeRecord, type HistoryRecord, type HistoryWrite, type StateRecord, type WorldRecord } from '../../src/persist/saves';
import { createDiffStore, NO_ENTRY } from '../../src/sim/diffStore';
import { applyEdits, generatedAt, MAX_STEP_EDITS, readVolume } from '../../src/sim/edits';
import { createFluidSim, voxelClass, type FluidSim } from '../../src/sim/fluidSim';
import { CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT, createPermanence, type Permanence } from '../../src/sim/permanence';
import { CLOCK_BASE_TICKS } from '../../src/sim/simLimits';
import { createSimDisc, simHoldSet } from '../../src/ui/world/worldPage';
import { FLUID_FINITE, FLUID_LAVA, FLUID_WATER, fluidType, hasFluid, LAVA_SOURCE, packFluid, volumeOf, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, COBBLESTONE, DIRT, FLUID_MODE, GLASS, OAK_PLANKS, OBSIDIAN, STONE, TORCH } from '../../src/world/blocks/index';
import { FLUID_MODE_BLOCK } from '../../src/world/blocks/kinds';
import { packEdits, type BackedUpMsg, type CopiedMsg, type DiffMsg, type Edit, type EditedMsg, type ErrorMsg, type FlushedMsg, type FromSim, type LoadedMsg, type TickedMsg } from '../../src/workers/protocol';
import { createMemorySimHandler, createSimHandler, flushSyncPart, SIM_DRAIN_MS, type SimHandler, type SimReply, type TickSource } from '../../src/workers/simHandler';
import { R_READER, SIM_THREAD } from '../../src/world/store/reclaim';
import type { ColumnDiff } from '../../src/world/store/api';
import { attachStore, type VoxelStore } from '../../src/world/store/store';
import { createFakeClock } from '../harness/fakeClock';
import { inProcessSimWorker } from '../harness/inProcessSim';
import { contactsLeft, voxels } from '../harness/lavaScenarios';
import { freshLightMismatches } from '../harness/lightCheck';
import { genRegion } from '../harness/region';

// The edit pipeline itself, wrapped so one case can inject a bug into it (every other call runs the real one).
vi.mock('../../src/sim/edits', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/sim/edits')>();
  return { ...real, applyEdits: vi.fn(real.applyEdits) };
});
// The tick engine and the store's attach, wrapped so the tick loop's cases can read the engine a handler built and
// inject a throw into a tick's commit through its store (every call runs the real one).
vi.mock('../../src/sim/fluidSim', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/sim/fluidSim')>();
  return { ...real, createFluidSim: vi.fn(real.createFluidSim) };
});
// The classifier, wrapped so an Apply's case can read the class caches of the engine a handler built.
vi.mock('../../src/sim/permanence', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/sim/permanence')>();
  return { ...real, createPermanence: vi.fn(real.createPermanence) };
});
vi.mock('../../src/world/store/store', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/world/store/store')>();
  return { ...real, attachStore: vi.fn(real.attachStore) };
});

/** A voxel value as the sim holds it: `state << 8 | fluid`. */
const val = (state: number, fluid = 0): number => (state << 8) | fluid;
const valueAt = (s: VoxelStore, x: number, y: number, z: number): number => val(s.blockAt(x, y, z), s.fluidAt(x, y, z));
const sectionOf = (y: number): number => (y + 64) >> 4;
const idxOf = (x: number, y: number, z: number): number => (((y + 64) & 15) << 8) | ((z & 15) << 4) | (x & 15);
const blockVersion = (s: VoxelStore, cx: number, cz: number): number => s.table.blockVersion(s.table.find(cx, cz));
/** Handles `m` and returns its one reply, posted at once (`attach`, `edits` and `diff` with no `load` pending). */
const call = (h: SimHandler, m: unknown): SimReply => {
  const out: SimReply[] = [];
  h.handle(m, (r) => out.push(r));
  expect(out, `one reply posted at once to ${JSON.stringify(m)?.slice(0, 80)}`).toHaveLength(1);
  return out[0]!;
};

// ---------------------------------------------------------------- a saved world in a MemoryKV (SP5b spec §2.1-§2.3)

/** Two header genKeys: the world's (`load`'s) and an older one some columns were written under. */
const GEN: Hash64 = [0x01234567, 0x89abcdef];
const GEN_OLD: Hash64 = [0x0badf00d, 0x00c0ffee];
const UPDATED = 1_700_000_000_000;
/** One water step on the fake clock: `REVEAL_TICKS_WATER` ticks. */
const STEP_MS = REVEAL_TICKS_WATER * 50;
/** A column's entries in canonical order (by `sy`, then `idx`). */
const diffOf = (entries: ReadonlyArray<readonly [sy: number, idx: number, value: number]>): ColumnDiff => {
  const e = [...entries].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return { sy: Uint8Array.from(e.map((x) => x[0])), idx: Uint16Array.from(e.map((x) => x[1])), value: Uint32Array.from(e.map((x) => x[2])) };
};
const entriesOf = (d: { sy: Uint8Array; idx: Uint16Array; value: Uint32Array }): number[][] => [...d.sy].map((sy, k) => [sy, d.idx[k]!, d.value[k]!]);
const stateOf = (worldId: string): StateRecord => ({
  worldId, flushSeq: 4, updated: UPDATED, player: null, time: { t: 0.25, speedIndex: 0 }, hotbar: { v: 1, active: 0, slots: [] }, places: [],
});
const recordOf = (id: string): WorldRecord => ({
  id, name: 'My world', seedText: '42', seed: [42, 0], profile: 'default', params: {}, schemaVersion: 1, paramsHash: '0'.repeat(16),
  generatorVersion: 5, genKey: hex64(GEN), stateTable: todayStateTable(), created: 1, backupOf: null,
});
const historyOf = (worldId: string): HistoryWrite => wholeWrite({ worldId, done: [{ edits: [{ x: 1, y: 70, z: 2, before: NO_ENTRY, after: val(STONE) }] }], undone: [] });
/** The ops `historyOps` adds for a one-step whole write (SP5c spec §5): its step, the delete of every other id, the index. */
const historyOpsOf = (worldId: string) => [['put', 'historySteps', [worldId, 0]], ['deleteRange', 'historySteps', null], ['put', 'history', worldId]];
/** World `worldId`'s history as stored (its index and `historySteps` records), as one record; null with no index. */
const storedHistory = (kv: MemoryKV, worldId: string): HistoryRecord | null => assembleHistory(
  kv.dump('history').find(([k]) => k === worldId)?.[1],
  new Map(kv.dump('historySteps').flatMap(([k, v]) => (Array.isArray(k) && k[0] === worldId ? [[k[1] as number, v]] : []))),
);
/** Writes `cols` (encoded under `genKey`) and the world's state through the sim's own flush batch. */
async function seed(kv: KV, worldId: string, cols: ReadonlyArray<readonly [cx: number, cz: number, d: ColumnDiff]>, genKey: Hash64 = GEN): Promise<void> {
  const w = await kv.write(flushOps(worldId, cols.map(([cx, cz, d]) => ({ key: colKey(cx, cz), bytes: encodeColumnDiff(d, genKey) })), stateOf(worldId), null, null));
  expect(w.status).toBe('complete');
}
/** Writes each column's record with its trailer's ticks under its own genKey (SP7c §8.1), as a flush would. */
async function seedTicks(kv: KV, worldId: string, cols: ReadonlyArray<readonly [cx: number, cz: number, d: ColumnDiff, ticks: readonly FluidTick[], genKey: Hash64]>): Promise<void> {
  const w = await kv.write(flushOps(worldId, cols.map(([cx, cz, d, ticks, genKey]) => ({ key: colKey(cx, cz), bytes: encodeColumnDiff(d, genKey, ticks) })), stateOf(worldId), null, null));
  expect(w.status).toBe('complete');
}
/** A column's bytes that `decodeColumnDiff` refuses (version 9). */
async function seedCorrupt(kv: KV, worldId: string, cx: number, cz: number): Promise<void> {
  expect((await kv.write([{ op: 'put', store: 'diffs', key: [worldId, colKey(cx, cz)], value: Uint8Array.of(9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0) }])).status).toBe('complete');
}
const loadMsg = (id: number, worldId: string, o: Record<string, unknown> = {}) => ({
  type: 'load', id, db: 'wi10-test', worldId, flushSeq: 4, genKey: hex64(GEN), updated: UPDATED, stateTable: todayStateTable(), rewrite: null, fluidSim: true, lavaSim: true, ...o,
});
/** A handler over `kv` and the replies it posts, in order; `until(n)` waits for the n-th. */
function over(kv: KV | (() => Promise<KV>), h?: SimHandler) {
  const handler = h ?? createSimHandler({ openKV: typeof kv === 'function' ? kv : async () => kv });
  const got: SimReply[] = [];
  return {
    handler,
    got,
    send: (m: unknown, onPost?: (r: SimReply) => void): void => handler.handle(m, (r) => { onPost?.(r); got.push(r); }),
    until: (n: number) => vi.waitFor(() => expect(got).toHaveLength(n), { timeout: 2000 }),
  };
}
const loadedOf = (r: SimReply): LoadedMsg => {
  expect(r.msg.type, JSON.stringify(r.msg)).toBe('loaded');
  return r.msg as LoadedMsg;
};
const sortedKeys = (a: Iterable<number>): number[] => [...a].sort((x, y) => x - y);
/** Today's table reversed, plus a key that no longer parses: stored id i is today's N − 1 − i, and N is unknown. */
const permuted = (): string[] => [...todayStateTable()].reverse().concat(['nope[x=1]']);
const storedId = (s: number): number => todayStateTable().length - 1 - s;

describe('the sim handler on a shared seed-42 region (SP5a spec §2.1)', () => {
  let store: VoxelStore;
  /** The centre column of the 5 × 5 (its 3 × 3 is Published). */
  let C: [number, number] = [0, 0];
  const handler = createMemorySimHandler();
  let id = 100;
  const set = (x: number, y: number, z: number, value: number, expectV: number) => ({ x, y, z, op: 'set', value, expect: expectV });
  const revert = (x: number, y: number, z: number, expectV: number) => ({ x, y, z, op: 'revert', value: 0, expect: expectV });
  const post = (edits: unknown[]) => call(handler, { type: 'edits', id: ++id, edits });
  const edited = (r: { msg: FromSim }): EditedMsg => {
    expect(r.msg.type, JSON.stringify(r.msg)).toBe('edited');
    return r.msg as EditedMsg;
  };
  const surface = (x: number, z: number): number => store.heightAt('worldSurface', x, z)!;
  /** Another handler attached to the same store as thread 15 (the page's sim after a reload), for the cases that latch it. */
  const attachedHandler = (h: SimHandler = createMemorySimHandler()) => {
    expect(call(h, { type: 'attach', handles: store.handles(), thread: 15 }).msg).toEqual({ type: 'attached' });
    return h;
  };

  beforeAll(async () => {
    const params = resolveProfile('default');
    const sp = findSpawn(createGenContext(seedFromInput('42'), params));
    C = [sp.x >> 4, sp.z >> 4];
    store = (await genRegion({ seed: '42', params, cx0: C[0] - 2, cz0: C[1] - 2, w: 5, h: 5, upTo: 'L', order: 'spiral', threads: 1, shared: true })).view.store;
    expect(store.shared).toBe(true);
    expect(call(handler, { type: 'attach', handles: store.handles(), thread: 15 }).msg).toEqual({ type: 'attached' });
  }, 120_000);

  test('SIM_DRAIN_MS is 100 (§2.1)', () => {
    expect(SIM_DRAIN_MS).toBe(100);
  });

  test('edits → `edited` with the result of `applyEdits`', () => {
    const x = 16 * C[0] + 6;
    const z = 16 * C[1] + 9;
    const y = surface(x, z);
    const before = valueAt(store, x, y, z);
    const bv = blockVersion(store, C[0], C[1]);
    const r = post([set(x, y, z, val(STONE), before)]);
    const m = edited(r);
    expect(m.id).toBe(id);
    expect(m.refused).toBeNull();
    expect([...m.prev]).toEqual([NO_ENTRY]);
    expect([...m.next]).toEqual([val(STONE)]);
    expect([...m.dirty]).toContain(colKey(C[0], C[1]));
    expect([...m.entryAdded]).toEqual([colKey(C[0], C[1])]);
    expect([...m.entryRemoved]).toEqual([]);
    expect(m.relightMs).toBeGreaterThanOrEqual(0);
    expect(m.editMs).toBeGreaterThanOrEqual(m.relightMs);
    // Written through the sim's own attachment: the main thread reads the voxel and the bumped version.
    expect(valueAt(store, x, y, z)).toBe(val(STONE));
    expect(blockVersion(store, C[0], C[1])).toBe(bv + 1);
    // Every array of the result is transferred whole (SP7d §9.3: the gathered voxels' three too, empty for a set).
    expect(r.transfer).toEqual([
      m.prev.buffer, m.next.buffer, m.dirty.buffer, m.entryAdded.buffer, m.entryRemoved.buffer, m.gathered.buffer, m.gatheredPrev.buffer, m.gatheredNext.buffer,
    ]);
    expect([m.gathered.length, m.gatheredPrev.length, m.gatheredNext.length]).toEqual([0, 0, 0]);
    for (const a of [m.prev, m.next, m.dirty, m.entryAdded, m.entryRemoved, m.gathered, m.gatheredPrev, m.gatheredNext]) expect(a.byteLength).toBe(a.buffer.byteLength);
    // A refusal comes back as a result too: the same voxel, expected at its old value, is `changed`.
    const refused = edited(post([set(x, y, z, val(DIRT), before)]));
    expect(refused.refused).toBe('changed');
    expect([...refused.prev]).toEqual([val(STONE)]);
    expect([refused.entryAdded.length, refused.entryRemoved.length]).toEqual([0, 0]);
    expect(valueAt(store, x, y, z)).toBe(val(STONE));
    // Undo it, so the later cases start from the generated terrain: the column's last entry goes.
    const undone = edited(post([revert(x, y, z, val(STONE))]));
    expect(undone.refused).toBeNull();
    expect([[...undone.entryAdded], [...undone.entryRemoved]]).toEqual([[], [colKey(C[0], C[1])]]);
    expect(valueAt(store, x, y, z)).toBe(before);
  });

  test('`edited` carries `limboMax` and `subBatchMaxMs` from `applyEdits` (SP5c spec §3.2)', async () => {
    const real = (await vi.importActual<typeof import('../../src/sim/edits')>('../../src/sim/edits')).applyEdits;
    const x = 16 * C[0] + 4;
    const z = 16 * C[1] + 10;
    const y = surface(x, z);
    const before = valueAt(store, x, y, z);
    // The real pipeline runs; its two figures are replaced by values the handler could not have made up.
    vi.mocked(applyEdits).mockImplementationOnce((...args) => ({ ...real(...args), limboMax: 3979, subBatchMaxMs: 61.5 }));
    const m = edited(post([set(x, y, z, val(GLASS), before)]));
    expect(m.refused).toBeNull();
    expect(valueAt(store, x, y, z)).toBe(val(GLASS));
    expect([m.limboMax, m.subBatchMaxMs]).toEqual([3979, 61.5]);
    // Unmocked: the reply's figures are the call's own result.
    const back = edited(post([revert(x, y, z, val(GLASS))]));
    const r = vi.mocked(applyEdits).mock.results.at(-1)!.value as { limboMax: number; subBatchMaxMs: number };
    expect([back.limboMax, back.subBatchMaxMs]).toEqual([r.limboMax, r.subBatchMaxMs]);
    expect(back.subBatchMaxMs).toBeLessThanOrEqual(back.editMs);
    expect(valueAt(store, x, y, z)).toBe(before);
  });

  test('`diff` after two edits of a column → its canonical entries, transferred', () => {
    const x0 = 16 * C[0] + 11;
    const z0 = 16 * C[1] + 2;
    const y0 = surface(x0, z0);
    const x1 = 16 * C[0] + 3;
    const z1 = 16 * C[1] + 14;
    const y1 = surface(x1, z1) + 1;
    // The higher voxel first, so the canonical order (by section, then voxel) is not the order of the edits.
    const [hi, lo] = y1 > y0 ? [[x1, y1, z1], [x0, y0, z0]] : [[x0, y0, z0], [x1, y1, z1]];
    const vHi = valueAt(store, hi[0]!, hi[1]!, hi[2]!);
    const vLo = valueAt(store, lo[0]!, lo[1]!, lo[2]!);
    expect(edited(post([set(hi[0]!, hi[1]!, hi[2]!, val(GLASS), vHi)])).refused).toBeNull();
    expect(edited(post([set(lo[0]!, lo[1]!, lo[2]!, val(STONE), vLo)])).refused).toBeNull();
    const r = call(handler, { type: 'diff', id: 7, cx: C[0], cz: C[1] });
    expect(r.msg.type).toBe('diff');
    const d = r.msg as DiffMsg;
    expect([d.id, d.cx, d.cz]).toEqual([7, C[0], C[1]]);
    const want = [
      [sectionOf(hi[1]!), idxOf(hi[0]!, hi[1]!, hi[2]!), val(GLASS)],
      [sectionOf(lo[1]!), idxOf(lo[0]!, lo[1]!, lo[2]!), val(STONE)],
    ].sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!);
    expect([...d.sy]).toEqual(want.map((e) => e[0]));
    expect([...d.idx]).toEqual(want.map((e) => e[1]));
    expect([...d.value]).toEqual(want.map((e) => e[2]));
    expect(d.sy).toBeInstanceOf(Uint8Array);
    expect(d.idx).toBeInstanceOf(Uint16Array);
    expect(d.value).toBeInstanceOf(Uint32Array);
    expect(r.transfer).toEqual([d.sy.buffer, d.idx.buffer, d.value.buffer]);
    for (const a of [d.sy, d.idx, d.value]) expect(a.byteLength).toBe(a.buffer.byteLength);
    // A column with no entries answers zero-length arrays (ruling R9).
    const none = call(handler, { type: 'diff', id: 8, cx: C[0] + 1, cz: C[1] }).msg as DiffMsg;
    expect([none.type, none.id, none.sy.length, none.idx.length, none.value.length]).toEqual(['diff', 8, 0, 0, 0]);
    expect(edited(post([revert(hi[0]!, hi[1]!, hi[2]!, val(GLASS)), revert(lo[0]!, lo[1]!, lo[2]!, val(STONE))])).refused).toBeNull();
    expect((call(handler, { type: 'diff', id: 9, cx: C[0], cz: C[1] }).msg as DiffMsg).sy.length).toBe(0);
  });

  test('messages are handled in order: an `edits` then a `diff` of the same column returns the new entry', () => {
    const [cx, cz] = [C[0] + 1, C[1] - 1];
    const x = 16 * cx + 7;
    const z = 16 * cz + 8;
    const y = surface(x, z);
    const before = valueAt(store, x, y, z);
    const replies = [
      call(handler, { type: 'edits', id: 20, edits: [set(x, y, z, val(GLASS), before)] }),
      call(handler, { type: 'diff', id: 21, cx, cz }),
      call(handler, { type: 'edits', id: 22, edits: [set(x, y, z, val(DIRT), val(GLASS))] }),
      call(handler, { type: 'diff', id: 23, cx, cz }),
    ].map((r) => r.msg);
    expect(replies.map((m) => [m.type, (m as { id: number }).id])).toEqual([['edited', 20], ['diff', 21], ['edited', 22], ['diff', 23]]);
    expect([...(replies[1] as DiffMsg).value]).toEqual([val(GLASS)]);
    expect([...(replies[3] as DiffMsg).value]).toEqual([val(DIRT)]);
    expect(edited(post([revert(x, y, z, val(DIRT))])).refused).toBeNull();
  });

  test('an `edits` posted during the load runs after it, in order (SP5b D18)', async () => {
    const [cx, cz] = [C[0] - 1, C[1] + 1];
    const x = 16 * cx + 4;
    const z = 16 * cz + 13;
    const y = surface(x, z);
    const before = valueAt(store, x, y, z);
    // The saved world holds an entry at the voxel (not the store's value: nothing loaded reaches the store) and one more.
    const kv = createMemoryKV({ readDelayMs: 50 });
    await seed(kv, 'w-edit', [[cx, cz, diffOf([[sectionOf(y), idxOf(x, y, z), val(DIRT)], [0, 0, val(STONE)]])]]);
    const o = over(kv, attachedHandler(createSimHandler({ openKV: async () => kv })));
    o.send(loadMsg(60, 'w-edit'));
    o.send({ type: 'edits', id: 61, edits: [set(x, y, z, val(GLASS), before)] });
    o.send({ type: 'diff', id: 62, cx, cz });
    expect(o.got).toEqual([]);
    await o.until(3);
    expect(o.got.map((r) => [r.msg.type, (r.msg as { id: number }).id])).toEqual([['loaded', 60], ['edited', 61], ['diff', 62]]);
    // The edit saw the loaded entry, and its column already held entries.
    const e = edited(o.got[1]!);
    expect([e.refused, [...e.prev], [...e.next], [...e.entryAdded]]).toEqual([null, [val(DIRT)], [val(GLASS)], []]);
    expect(entriesOf(o.got[2]!.msg as DiffMsg)).toEqual([[0, 0, val(STONE)], [sectionOf(y), idxOf(x, y, z), val(GLASS)]]);
    // Undone, so the later cases start from the generated terrain.
    expect(edited(call(o.handler, { type: 'edits', id: 63, edits: [revert(x, y, z, val(GLASS))] })).refused).toBeNull();
    expect(valueAt(store, x, y, z)).toBe(before);
  });

  test('a malformed message → `BAD_MESSAGE` and nothing written', () => {
    const x = 16 * C[0] + 5;
    const z = 16 * C[1] + 5;
    const y = surface(x, z);
    const before = valueAt(store, x, y, z);
    const versions = [blockVersion(store, C[0], C[1]), store.table.lightVersion(store.table.find(C[0], C[1]))];
    // A handler of its own: an error reply latches it (SIM-1).
    const h = attachedHandler();
    const bad = (m: unknown): ErrorMsg => {
      const r = call(h, m);
      expect(r.msg.type).toBe('error');
      expect(r.transfer).toEqual([]);
      return r.msg as ErrorMsg;
    };
    // The batch's first edit is fine, its second not: the guard refuses the whole message, with its id.
    const m = bad({ type: 'edits', id: 30, edits: [set(x, y, z, val(STONE), before), set(x, y + 1.5, z, val(STONE), 0)] });
    expect([m.code, m.jobId, m.epoch]).toEqual(['BAD_MESSAGE', 30, null]);
    expect([bad({ type: 'edits', id: 31, edits: [set(x, y, z, 2 ** 32, before)] }).code, bad({ type: 'diff', id: 32, cx: 0.5, cz: 0 }).code]).toEqual(['BAD_MESSAGE', 'BAD_MESSAGE']);
    // An id the guard cannot read answers jobId null.
    expect([bad(5).jobId, bad({ type: 'edits', id: 'x', edits: [] }).jobId]).toEqual([null, null]);
    // A second attach to another thread is refused too.
    expect(bad({ type: 'attach', handles: store.handles(), thread: 14 }).code).toBe('BAD_MESSAGE');
    expect(valueAt(store, x, y, z)).toBe(before);
    expect([blockVersion(store, C[0], C[1]), store.table.lightVersion(store.table.find(C[0], C[1]))]).toEqual(versions);
    expect((call(h, { type: 'diff', id: 33, cx: C[0], cz: C[1] }).msg as DiffMsg).sy.length).toBe(0);
  });

  test('a repeated attach to the same store as 15 is answered `attached` again', () => {
    expect(call(handler, { type: 'attach', handles: store.handles(), thread: 15 }).msg).toEqual({ type: 'attached' });
  });

  describe('`copy` (SP5c spec §3.3, D22)', () => {
    const copied = (r: SimReply): CopiedMsg => {
      expect(r.msg.type, JSON.stringify(r.msg)).toBe('copied');
      return r.msg as CopiedMsg;
    };
    /** A 4 × 3 × 5 box around the centre column's surface. */
    const box = () => {
      const x0 = 16 * C[0] + 3;
      const z0 = 16 * C[1] + 6;
      return { x0, y0: surface(x0, z0) - 1, z0, w: 4, h: 3, d: 5 };
    };

    test('a `copy` answers `copied` with the box\'s values (and its generated values with `gen`), each buffer transferred', () => {
      const b = box();
      const want = readVolume(store, b.x0, b.y0, b.z0, b.w, b.h, b.d, true);
      const r = call(handler, { type: 'copy', id: 60, ...b, gen: false });
      const m = copied(r);
      expect([m.id, m.why, m.generated]).toEqual([60, null, null]);
      expect([...m.values!]).toEqual([...want.values!]);
      expect(r.transfer).toEqual([m.values!.buffer]);
      const g = call(handler, { type: 'copy', id: 61, ...b, gen: true });
      const mg = copied(g);
      expect([...mg.values!]).toEqual([...want.values!]);
      expect([...mg.generated!]).toEqual([...want.generated!]);
      expect(g.transfer).toEqual([mg.values!.buffer, mg.generated!.buffer]);
    });

    test('a `copy` outside answers `copied` with `why` `\'outside\'`, no `error` reply, and a later `edits` is accepted (the handler not latched)', () => {
      const h = attachedHandler();
      const x = 16 * C[0] + 2;
      const z = 16 * C[1] + 2;
      for (const [id, o] of [[62, { x0: x, y0: 300, z0: z, w: 1, h: 30, d: 1 }], [63, { x0: 524_280, y0: 70, z0: z, w: 10, h: 1, d: 1 }]] as const) {
        const r = call(h, { type: 'copy', id, ...o, gen: true });
        expect(copied(r)).toEqual({ type: 'copied', id, values: null, generated: null, why: 'outside' });
        expect(r.transfer).toEqual([]);
      }
      const y = surface(x, z);
      const before = valueAt(store, x, y, z);
      const r = call(h, { type: 'edits', id: 64, edits: [set(x, y, z, before, before)] });
      expect(edited(r).refused).toBeNull();
      expect(valueAt(store, x, y, z)).toBe(before);
    });

    test('a `copy` after an `error` latched the handler still answers (it writes nothing, as `diff`)', () => {
      const h = attachedHandler();
      expect((call(h, { type: 'edits', id: 65, edits: [{ x: 0.5, y: 70, z: 0, op: 'set', value: 0, expect: 0 }] }).msg as ErrorMsg).code).toBe('BAD_MESSAGE');
      const b = box();
      const m = copied(call(h, { type: 'copy', id: 66, ...b, gen: false }));
      expect([...m.values!]).toEqual([...readVolume(store, b.x0, b.y0, b.z0, b.w, b.h, b.d, false).values!]);
    });

    test('a malformed `copy` (w 65) answers BAD_MESSAGE', () => {
      const m = call(attachedHandler(), { type: 'copy', id: 67, ...box(), w: 65, gen: false }).msg as ErrorMsg;
      expect([m.type, m.jobId, m.code]).toEqual(['error', 67, 'BAD_MESSAGE']);
    });

    test('an `edits` of `MAX_STEP_EDITS` + 1 answers BAD_MESSAGE, with `applyEdits` not called', () => {
      const x = 16 * C[0] + 2;
      const z = 16 * C[1] + 3;
      const y = surface(x, z);
      const before = valueAt(store, x, y, z);
      const calls = vi.mocked(applyEdits).mock.calls.length;
      const m = call(attachedHandler(), { type: 'edits', id: 68, edits: Array.from({ length: MAX_STEP_EDITS + 1 }, () => set(x, y, z, before, before)) }).msg as ErrorMsg;
      expect([m.type, m.jobId, m.code]).toEqual(['error', 68, 'BAD_MESSAGE']);
      expect(vi.mocked(applyEdits).mock.calls.length).toBe(calls);
    });
  });

  describe('the packed `edits` form (SP5c spec §10.4, D28\'s lever 1)', () => {
    /** A batch of `n` voxels above the surface across the centre column's corner (4 columns), as a bulk paste writes. */
    const batch = (n: number, value: number) => {
      const out: Edit[] = [];
      for (let k = 0; out.length < n; k++) {
        const x = 16 * C[0] - 3 + (k % 6);
        const z = 16 * C[1] - 3 + (((k / 6) | 0) % 6);
        const y = surface(x, z) + 2 + ((k / 36) | 0);
        out.push({ x, y, z, op: 'set', value, expect: valueAt(store, x, y, z) });
      }
      return out;
    };
    const undo = (es: readonly Edit[]): Edit[] => es.map((e): Edit => ({ ...e, op: 'revert', value: 0, expect: e.value })).reverse();
    const sameResult = (a: EditedMsg, b: EditedMsg) => {
      expect([a.refused, b.refused]).toEqual([null, null]);
      expect([...b.prev]).toEqual([...a.prev]);
      expect([...b.next]).toEqual([...a.next]);
      expect(sortedKeys(b.dirty)).toEqual(sortedKeys(a.dirty));
      expect([sortedKeys(b.entryAdded), sortedKeys(b.entryRemoved)]).toEqual([sortedKeys(a.entryAdded), sortedKeys(a.entryRemoved)]);
    };

    test('a packed batch equals its object form\'s result: the reply\'s entries and dirty set, every voxel and its light; its undo too', () => {
      const es = batch(100, val(GLASS));
      const lightOf = () => es.map((e) => store.lightAt(e.x, e.y, e.z));
      const startValues = es.map((e) => valueAt(store, e.x, e.y, e.z));
      const startLight = lightOf();
      const object = edited(call(handler, { type: 'edits', id: ++id, edits: es }));
      const objValues = es.map((e) => valueAt(store, e.x, e.y, e.z));
      const objLight = lightOf();
      const objUndo = edited(call(handler, { type: 'edits', id: ++id, edits: undo(es) }));
      expect(es.map((e) => valueAt(store, e.x, e.y, e.z))).toEqual(startValues);
      const packed = edited(call(handler, { type: 'edits', id: ++id, packed: packEdits(es) }));
      sameResult(object, packed);
      expect(es.map((e) => valueAt(store, e.x, e.y, e.z))).toEqual(objValues);
      expect(objValues.every((v) => v === val(GLASS))).toBe(true);
      expect(lightOf()).toEqual(objLight);
      const packedUndo = edited(call(handler, { type: 'edits', id: ++id, packed: packEdits(undo(es)) }));
      sameResult(objUndo, packedUndo);
      expect(es.map((e) => valueAt(store, e.x, e.y, e.z))).toEqual(startValues);
      expect(lightOf()).toEqual(startLight);
      // A stale `expect` refuses the packed batch as the object form does, with nothing written.
      const stale = edited(call(handler, { type: 'edits', id: ++id, packed: packEdits(es.map((e, k) => (k === 99 ? { ...e, expect: val(DIRT) } : e))) }));
      expect(stale.refused).toBe('changed');
      expect(es.map((e) => valueAt(store, e.x, e.y, e.z))).toEqual(startValues);
    });

    test('a packed batch over `MAX_STEP_EDITS` is BAD_MESSAGE, with `applyEdits` not called', () => {
      const x = 16 * C[0] + 2;
      const z = 16 * C[1] + 3;
      const y = surface(x, z);
      const before = valueAt(store, x, y, z);
      const calls = vi.mocked(applyEdits).mock.calls.length;
      const one: Edit = { x, y, z, op: 'set', value: before, expect: before };
      const m = call(attachedHandler(), { type: 'edits', id: 69, packed: packEdits(Array.from({ length: MAX_STEP_EDITS + 1 }, () => one)) }).msg as ErrorMsg;
      expect([m.type, m.jobId, m.code]).toEqual(['error', 69, 'BAD_MESSAGE']);
      expect(vi.mocked(applyEdits).mock.calls.length).toBe(calls);
    });
  });

  test('after an error reply (an INTERNAL, a BAD_MESSAGE) a later `edits` batch writes nothing: an INTERNAL `error` with its id, `applyEdits` not called; a `diff` still answers (SIM-1)', () => {
    const x = 16 * C[0] + 12;
    const z = 16 * C[1] + 7;
    const y = surface(x, z);
    const before = valueAt(store, x, y, z);
    const versions = [blockVersion(store, C[0], C[1]), store.table.lightVersion(store.table.find(C[0], C[1]))];
    const internal = attachedHandler();
    vi.mocked(applyEdits).mockImplementationOnce(() => {
      throw new TypeError('injected bug');
    });
    expect((call(internal, { type: 'edits', id: 50, edits: [set(x, y, z, val(STONE), before)] }).msg as ErrorMsg).code).toBe('INTERNAL');
    const malformed = attachedHandler();
    expect((call(malformed, { type: 'edits', id: 51, edits: [set(x, y + 0.5, z, val(STONE), before)] }).msg as ErrorMsg).code).toBe('BAD_MESSAGE');
    const calls = vi.mocked(applyEdits).mock.calls.length;
    for (const [h, id] of [[internal, 52], [malformed, 53]] as const) {
      const r = call(h, { type: 'edits', id, edits: [set(x, y, z, val(STONE), before)] });
      const m = r.msg as ErrorMsg;
      expect([m.type, m.jobId, m.epoch, m.code]).toEqual(['error', id, null, 'INTERNAL']);
      expect(m.message).toContain('nothing written');
      expect(r.transfer).toEqual([]);
      expect((call(h, { type: 'diff', id: id + 10, cx: C[0], cz: C[1] }).msg as DiffMsg).type).toBe('diff');
    }
    expect(vi.mocked(applyEdits).mock.calls.length).toBe(calls);
    expect(valueAt(store, x, y, z)).toBe(before);
    expect([blockVersion(store, C[0], C[1]), store.table.lightVersion(store.table.find(C[0], C[1]))]).toEqual(versions);
  });

  describe('`flush` and `record` (SP5b spec §3.2, §3.3, D18, D21)', () => {
    let fid = 200;
    /** A saved world loaded into a handler of its own, attached to the region's store, over `kv`. */
    const opened = async (kv: MemoryKV, worldId: string, o: Record<string, unknown> = {}) => {
      const s = over(kv, attachedHandler(createSimHandler({ openKV: async () => kv })));
      s.send(loadMsg(1, worldId, o));
      await s.until(1);
      loadedOf(s.got[0]!);
      return s;
    };
    /** A `flush` of `worldId`'s state (its `flushSeq` the sim's to set), `st` over it. */
    const flushOf = (id: number, worldId: string, history: HistoryWrite | null = null, st: Partial<StateRecord> = {}) =>
      ({ type: 'flush', id, state: { ...stateOf(worldId), flushSeq: 0, ...st }, history });
    const okOf = (r: SimReply): Extract<FlushedMsg, { ok: true }> => {
      expect(r.msg, JSON.stringify(r.msg)).toMatchObject({ type: 'flushed', ok: true });
      return r.msg as Extract<FlushedMsg, { ok: true }>;
    };
    /** A voxel above the surface of column (C + dx, C + dz), at (lx, lz) in it; `before` its value now. */
    const spot = (dx: number, dz: number, lx: number, lz: number) => {
      const [cx, cz] = [C[0] + dx, C[1] + dz];
      const x = 16 * cx + lx;
      const z = 16 * cz + lz;
      const y = surface(x, z) + 1;
      return { x, y, z, cx, cz, key: colKey(cx, cz), before: valueAt(store, x, y, z) };
    };
    type Spot = ReturnType<typeof spot>;
    /** Small water: placed or taken away on dry land it wakes its 7 voxels, where glass wakes nothing (SP7e spec §6.2). */
    const POOL = val(AIR, WATER_SOURCE | FLUID_FINITE);
    const place = (h: SimHandler, s: Spot, value = val(GLASS)): void => {
      expect(s.before).not.toBe(value);
      expect(edited(call(h, { type: 'edits', id: ++fid, edits: [set(s.x, s.y, s.z, value, s.before)] })).refused).toBeNull();
    };
    /** Reverts `s`, which holds `value`, so the later cases start from the generated terrain. */
    const undo = (h: SimHandler, s: Spot, value = val(GLASS)): void => {
      expect(edited(call(h, { type: 'edits', id: ++fid, edits: [revert(s.x, s.y, s.z, value)] })).refused).toBeNull();
      expect(valueAt(store, s.x, s.y, s.z)).toBe(s.before);
    };
    /** The world's stored columns, decoded, by colKey. */
    const diffsOf = (kv: MemoryKV, worldId: string) => new Map((kv.dump('diffs') as Array<[readonly [string, number], Uint8Array]>)
      .filter(([k]) => k[0] === worldId).map(([k, b]) => [k[1], decodeColumnDiff(b, todayStateTable().length)]));
    const stateIn = async (kv: KV, worldId: string): Promise<StateRecord> => (await kv.read([{ op: 'get', store: 'state', key: worldId }]))[0] as StateRecord;
    const diffAt = (h: SimHandler, s: Spot): number[][] => entriesOf(call(h, { type: 'diff', id: ++fid, cx: s.cx, cz: s.cz }).msg as DiffMsg);
    const opsOf = (ops: readonly WriteOp[]) => ops.map((op) => [op.op, op.store, op.op === 'deleteRange' ? null : op.key]);

    test('a flush writes the dirty columns, the state with `flushSeq` 1 and the history in one write; a second with nothing dirty writes the state only with `flushSeq` 2', async () => {
      const kv = createMemoryKV();
      const s = await opened(kv, 'wf1', { flushSeq: 0 });
      const a = spot(0, 0, 1, 1);
      const b = spot(1, 0, 2, 13);
      place(s.handler, a);
      place(s.handler, b);
      const write = vi.spyOn(kv, 'write');
      const H = historyOf('wf1');
      s.send(flushOf(10, 'wf1', H));
      await s.until(2);
      expect(write).toHaveBeenCalledTimes(1);
      const ops = write.mock.calls[0]![0];
      expect(opsOf(ops)).toEqual([['put', 'diffs', ['wf1', a.key]], ['put', 'diffs', ['wf1', b.key]], ['put', 'state', 'wf1'], ...historyOpsOf('wf1')]);
      const bytes = ops.slice(0, 2).reduce((n, op) => n + ((op as { value: Uint8Array }).value.byteLength), 0);
      const f = okOf(s.got[1]!);
      expect([f.id, f.flushSeq, f.columns, f.bytes]).toEqual([10, 1, 2, bytes]);
      // Committed: each column decodes to the DiffStore's entries, the state carries `flushSeq` 1, the history is as posted.
      const d = diffsOf(kv, 'wf1');
      expect(sortedKeys(d.keys())).toEqual(sortedKeys([a.key, b.key]));
      for (const p of [a, b]) expect(entriesOf(d.get(p.key)!.diff)).toEqual(diffAt(s.handler, p));
      expect(await stateIn(kv, 'wf1')).toEqual({ ...stateOf('wf1'), flushSeq: 1 });
      expect(storedHistory(kv, 'wf1')).toEqual(writeRecord(H));
      // Nothing dirty: the state only.
      s.send(flushOf(11, 'wf1'));
      await s.until(3);
      expect(write).toHaveBeenCalledTimes(2);
      expect(write.mock.calls[1]![0]).toEqual([{ op: 'put', store: 'state', key: 'wf1', value: { ...stateOf('wf1'), flushSeq: 2 } }]);
      const f2 = okOf(s.got[2]!);
      expect([f2.id, f2.flushSeq, f2.columns, f2.bytes]).toEqual([11, 2, 0, 0]);
      undo(s.handler, b);
      undo(s.handler, a);
    });

    test('a column reverted to its generated value keeps its key while its edits\' ticks are pending: no section, the ticks in its trailer (SP7c §5.5; a column with neither is deleted, `flushSyncPart`\'s case)', async () => {
      const kv = createMemoryKV();
      const s = await opened(kv, 'wf2', { flushSeq: 0 });
      const a = spot(-1, 0, 14, 3);
      place(s.handler, a, POOL);
      s.send(flushOf(10, 'wf2'));
      await s.until(2);
      okOf(s.got[1]!);
      expect([...diffsOf(kv, 'wf2').keys()]).toEqual([a.key]);
      undo(s.handler, a, POOL);
      const write = vi.spyOn(kv, 'write');
      s.send(flushOf(11, 'wf2'));
      await s.until(3);
      expect(okOf(s.got[2]!).columns).toBe(1);
      // This sim never resumes, so the two edits' ticks (the voxel and its 6 neighbours, all in a's column) are pending.
      expect(opsOf(write.mock.calls[0]![0])).toEqual([['put', 'diffs', ['wf2', a.key]], ['put', 'state', 'wf2']]);
      const d = diffsOf(kv, 'wf2').get(a.key)!;
      expect(d.diff.sy).toHaveLength(0);
      expect(d.ticks.map((t) => t.dueOffset)).toEqual([5, 5, 5, 5, 5, 5, 5]);
    });

    test('an edit on a column\'s edge marks the column its neighbour\'s tick lands in: a flush before any tick writes it, ticks only (SP7c §5.5)', async () => {
      const kv = createMemoryKV();
      const s = await opened(kv, 'wf5', { flushSeq: 0 });
      // lx 15: the +x neighbour's tick lands in the next column east, which holds no entry.
      const a = spot(0, 0, 15, 6);
      const east = colKey(a.cx + 1, a.cz);
      place(s.handler, a, POOL);
      s.send(flushOf(10, 'wf5'));
      await s.until(2);
      expect(okOf(s.got[1]!).columns).toBe(2);
      const d = diffsOf(kv, 'wf5');
      expect(sortedKeys(d.keys())).toEqual(sortedKeys([a.key, east]));
      expect(d.get(east)!.diff.sy).toHaveLength(0);
      expect(d.get(east)!.ticks).toEqual([{ packedPos: ((a.y + 64) << 8) | ((a.z & 15) << 4), dueOffset: 5 }]);
      expect(d.get(a.key)!.ticks).toHaveLength(6);
      undo(s.handler, a, POOL);
    });

    test('an abort (`failAt(3)`) merges the columns back: the next flush commits the union with `flushSeq` + 1, and a history and a `record` of the aborted batch are in it', async () => {
      const kv = createMemoryKV();
      await seed(kv, 'wf3', []);
      const s = await opened(kv, 'wf3');
      const a = spot(0, 1, 8, 8);
      const b = spot(1, 1, 13, 12);
      const c = spot(0, -1, 3, 6);
      place(s.handler, a);
      place(s.handler, b);
      const R: WorldRecord = { ...recordOf('wf3'), name: 'Renamed' };
      s.send({ type: 'record', world: R });
      // A `record` has no reply.
      expect(s.got).toHaveLength(1);
      const H1 = historyOf('wf3');
      const dumps = () => (['worlds', 'state', 'history', 'historySteps', 'diffs'] as const).map((st) => kv.dump(st));
      const before = dumps();
      // The batch: a, b, the state, the history (its step at op 3), the record.
      kv.failAt(3);
      s.send(flushOf(10, 'wf3', H1));
      await s.until(2);
      expect(s.got[1]!.msg).toEqual({ type: 'flushed', id: 10, ok: false, status: 'abort', errorName: 'AbortError' });
      expect(dumps()).toEqual(before);
      place(s.handler, c);
      const write = vi.spyOn(kv, 'write');
      s.send(flushOf(11, 'wf3'));
      await s.until(3);
      const f = okOf(s.got[2]!);
      expect([f.flushSeq, f.columns]).toEqual([5, 3]);
      expect(opsOf(write.mock.calls[0]![0])).toEqual([
        ['put', 'diffs', ['wf3', a.key]], ['put', 'diffs', ['wf3', b.key]], ['put', 'diffs', ['wf3', c.key]],
        ['put', 'state', 'wf3'], ...historyOpsOf('wf3'), ['put', 'worlds', 'wf3'],
      ]);
      expect(sortedKeys(diffsOf(kv, 'wf3').keys())).toEqual(sortedKeys([a.key, b.key, c.key]));
      expect((await stateIn(kv, 'wf3')).flushSeq).toBe(5);
      expect(storedHistory(kv, 'wf3')).toEqual(writeRecord(H1));
      expect(kv.dump('worlds')).toEqual([['wf3', R]]);
      for (const p of [c, b, a]) undo(s.handler, p);
    });

    test('two flushes posted while one is in flight: the first queued is replaced by the second, the queued history kept when the second has none; both queued ids get the merged write\'s outcome (ruling P4)', async () => {
      const kv = createMemoryKV({ writeDelayMs: 30 });
      const s = await opened(kv, 'wf4', { flushSeq: 0 });
      const a = spot(-1, -1, 2, 2);
      const b = spot(1, -1, 10, 5);
      place(s.handler, a);
      const write = vi.spyOn(kv, 'write');
      const H1 = historyOf('wf4');
      const H2: HistoryWrite = { ...H1, undone: [1], steps: [{ id: 1, edits: [] }] };
      s.send(flushOf(10, 'wf4', H1));
      place(s.handler, b);
      s.send(flushOf(11, 'wf4', H2, { time: { t: 0.5, speedIndex: 1 } }));
      s.send(flushOf(12, 'wf4', null, { time: { t: 0.75, speedIndex: 2 } }));
      // One flush in flight: the queued one runs only when it settles.
      expect(write).toHaveBeenCalledTimes(1);
      await s.until(4);
      expect(write).toHaveBeenCalledTimes(2);
      expect(opsOf(write.mock.calls[0]![0])).toEqual([['put', 'diffs', ['wf4', a.key]], ['put', 'state', 'wf4'], ...historyOpsOf('wf4')]);
      const second = write.mock.calls[1]![0];
      expect(opsOf(second)).toEqual([
        ['put', 'diffs', ['wf4', b.key]], ['put', 'state', 'wf4'], ['put', 'historySteps', ['wf4', 1]], ['deleteRange', 'historySteps', null],
        ['put', 'history', 'wf4'],
      ]);
      // The newest state, and the replaced flush's history.
      expect(second[1]).toEqual({ op: 'put', store: 'state', key: 'wf4', value: { ...stateOf('wf4'), flushSeq: 2, time: { t: 0.75, speedIndex: 2 } } });
      expect(second.at(-1)).toEqual({ op: 'put', store: 'history', key: 'wf4', value: { worldId: 'wf4', done: [0], undone: [1] } });
      expect(storedHistory(kv, 'wf4')).toEqual({ worldId: 'wf4', done: [{ edits: H1.steps[0]!.edits }], undone: [{ edits: [] }] });
      const [f1, f2, f3] = s.got.slice(1).map(okOf);
      expect([f1!.id, f1!.flushSeq, f1!.columns]).toEqual([10, 1, 1]);
      expect([f2!.id, f2!.flushSeq, f2!.columns]).toEqual([11, 2, 1]);
      expect({ ...f3!, id: 11 }).toEqual(f2);
      expect(f3!.id).toBe(12);
      undo(s.handler, b);
      undo(s.handler, a);
    });

    test('a flush writes only the steps it carries: a step stored by an earlier flush is kept, not written again; a dropped step\'s record is deleted (SP5c spec §5, D28\'s lever 3)', async () => {
      const kv = createMemoryKV();
      const s = await opened(kv, 'wh', { flushSeq: 0 });
      const step = (x: number, n = 1) => ({ edits: Array.from({ length: n }, (_, i) => ({ x, y: 70 + i, z: 2, before: NO_ENTRY, after: val(STONE) })) });
      const s1 = step(1, 32_768);
      const s2 = step(2);
      const s3 = step(3);
      const ids = createStepIds(null);
      const H1 = ids.write('wh', [s1, s2, s3], [], false);
      s.send(flushOf(10, 'wh', H1));
      await s.until(2);
      okOf(s.got[1]!);
      ids.committed(H1);
      // Ctrl+Z of s3, then a step s4 recorded (the redo side cleared): the write carries s4 alone.
      const s4 = step(4);
      const H2 = ids.write('wh', [s1, s2, s4], [], false);
      expect(H2.steps.map((x) => x.id)).toEqual([3]);
      const write = vi.spyOn(kv, 'write');
      s.send(flushOf(11, 'wh', H2));
      await s.until(3);
      okOf(s.got[2]!);
      const puts = write.mock.calls[0]![0].filter((op) => op.op === 'put' && op.store === 'historySteps');
      expect(puts.map((op) => (op as { key: unknown }).key)).toEqual([['wh', 3]]);
      expect(storedHistory(kv, 'wh')).toEqual({ worldId: 'wh', done: [s1, s2, s4], undone: [] });
      expect(kv.dump('historySteps').map(([k]) => k)).toEqual([['wh', 0], ['wh', 1], ['wh', 3]]);
      expect(kv.dump('history')).toEqual([['wh', { worldId: 'wh', done: [0, 1, 3], undone: [] }]]);
    });

    test('a history write the guard refuses is BAD_MESSAGE with nothing written: an id twice, a step its index does not name, a step with no edits array', async () => {
      const kv = createMemoryKV();
      const s = await opened(kv, 'wg', { flushSeq: 0 });
      const edits = [{ x: 1, y: 70, z: 2, before: NO_ENTRY, after: val(STONE) }];
      const bad = [
        { worldId: 'wg', done: [0, 0], undone: [], steps: [] },
        { worldId: 'wg', done: [0], undone: [], steps: [{ id: 1, edits }] },
        { worldId: 'wg', done: [0], undone: [], steps: [{ id: 0, edits: null }] },
        { worldId: 'wg', done: [-1], undone: [], steps: [] },
        { worldId: 'wg', done: [0], undone: [] },
      ];
      for (const [i, history] of bad.entries()) {
        const e = call(s.handler, { ...flushOf(20 + i, 'wg'), history }).msg as ErrorMsg;
        expect([e.type, e.jobId, e.code], JSON.stringify(history)).toEqual(['error', 20 + i, 'BAD_MESSAGE']);
      }
      expect([kv.dump('history'), kv.dump('historySteps')]).toEqual([[], []]);
    });

    test('Review Focus 1: edits A posted, `flush` posted, edits B posted before A\'s reply; the flush\'s write `crashNext()`ed: a fresh handler\'s `load` on the same KV gives exactly the previous committed flush\'s columns, and `kv.read([{ op: \'get\', store: \'state\', key: worldId }])` gives its `flushSeq`; with the write completing instead, A\'s column is in it and B\'s column is dirty again and in the next flush with `flushSeq` + 1', async () => {
      const kv = createMemoryKV();
      const s = await opened(kv, 'wr1', { flushSeq: 0 });
      const p = spot(-1, 1, 5, 9);
      // B in A's column, at another voxel: the column is taken by the flush, then marked again.
      const a = spot(0, 0, 13, 2);
      const b = spot(0, 0, 2, 7);
      // The previous committed flush: column P.
      place(s.handler, p);
      s.send(flushOf(10, 'wr1'));
      await s.until(2);
      expect(okOf(s.got[1]!).flushSeq).toBe(1);
      const committed = kv.dump('diffs');
      // A, the flush whose write never settles (the tab died before `oncomplete`), B.
      place(s.handler, a);
      kv.crashNext();
      s.send(flushOf(11, 'wr1', historyOf('wr1')));
      place(s.handler, b);
      // The reopen: a fresh handler's `load` on the same KV.
      const [st] = await kv.read([{ op: 'get', store: 'state', key: 'wr1' }]);
      expect((st as StateRecord).flushSeq).toBe(1);
      const fresh = over(kv);
      fresh.send(loadMsg(1, 'wr1', { flushSeq: (st as StateRecord).flushSeq }));
      await fresh.until(1);
      expect(sortedKeys(loadedOf(fresh.got[0]!).entryCols)).toEqual([p.key]);
      expect(diffAt(fresh.handler, p)).toEqual(diffAt(s.handler, p));
      expect(diffAt(fresh.handler, a)).toEqual([]);
      expect(kv.dump('diffs')).toEqual(committed);
      expect(kv.dump('history')).toEqual([]);
      // The crashed flush is never answered.
      expect(s.got).toHaveLength(2);
      for (const q of [b, a, p]) undo(s.handler, q);

      // The write completing instead.
      const kv2 = createMemoryKV({ writeDelayMs: 20 });
      const s2 = await opened(kv2, 'wr2', { flushSeq: 0 });
      place(s2.handler, a);
      s2.send(flushOf(20, 'wr2'));
      // Between the flush's encode and its settle.
      place(s2.handler, b);
      await s2.until(2);
      expect([okOf(s2.got[1]!).flushSeq, okOf(s2.got[1]!).columns]).toEqual([1, 1]);
      // A's column holds A's entry only: B came after the encode.
      expect(entriesOf(diffsOf(kv2, 'wr2').get(a.key)!.diff)).toEqual([[sectionOf(a.y), idxOf(a.x, a.y, a.z), val(GLASS)]]);
      const write = vi.spyOn(kv2, 'write');
      s2.send(flushOf(21, 'wr2'));
      await s2.until(3);
      expect([okOf(s2.got[2]!).flushSeq, okOf(s2.got[2]!).columns]).toEqual([2, 1]);
      expect(opsOf(write.mock.calls[0]![0])).toEqual([['put', 'diffs', ['wr2', a.key]], ['put', 'state', 'wr2']]);
      const both = diffAt(s2.handler, a);
      expect(both).toHaveLength(2);
      expect(entriesOf(diffsOf(kv2, 'wr2').get(a.key)!.diff)).toEqual(both);
      undo(s2.handler, b);
      undo(s2.handler, a);
    });

    test('a column flushed before any `record` carries `load`\'s genKey in its header; after a `record` with another genKey, the next flushed column carries that one', async () => {
      const kv = createMemoryKV();
      const s = await opened(kv, 'wg', { flushSeq: 0 });
      const a = spot(1, 0, 6, 6);
      const a2 = spot(1, 0, 9, 11);
      place(s.handler, a);
      s.send(flushOf(10, 'wg'));
      await s.until(2);
      okOf(s.got[1]!);
      expect(diffsOf(kv, 'wg').get(a.key)!.genKey).toEqual(GEN);
      const R: WorldRecord = { ...recordOf('wg'), genKey: hex64(GEN_OLD) };
      s.send({ type: 'record', world: R });
      place(s.handler, a2);
      s.send(flushOf(11, 'wg'));
      await s.until(3);
      okOf(s.got[2]!);
      expect(diffsOf(kv, 'wg').get(a.key)!.genKey).toEqual(GEN_OLD);
      expect(kv.dump('worlds')).toEqual([['wg', R]]);
      undo(s.handler, a2);
      undo(s.handler, a);
    });

    test('after an `error` reply nothing is flushed', async () => {
      const kv = createMemoryKV();
      const s = await opened(kv, 'we', { flushSeq: 0 });
      // A malformed batch latches the handler.
      expect((call(s.handler, { type: 'edits', id: 30, edits: [set(0, 70.5, 0, val(STONE), 0)] }).msg as ErrorMsg).code).toBe('BAD_MESSAGE');
      const write = vi.spyOn(kv, 'write');
      const e = call(s.handler, flushOf(31, 'we')).msg as ErrorMsg;
      expect([e.type, e.jobId, e.code]).toEqual(['error', 31, 'INTERNAL']);
      expect(e.message).toContain('nothing written');
      const posted: SimReply[] = [];
      s.handler.handle({ type: 'record', world: recordOf('we') }, (r) => posted.push(r));
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(posted).toEqual([]);
      expect(write).not.toHaveBeenCalled();
      expect(kv.dump('state')).toEqual([]);
      // A handler with no world loaded refuses a flush, with its id.
      const none = call(createMemorySimHandler(), flushOf(32, 'we')).msg as ErrorMsg;
      expect([none.type, none.jobId, none.code]).toEqual(['error', 32, 'BAD_MESSAGE']);
    });

    test('`syncMs` and `commitMs` are finite and ≥ 0', async () => {
      const kv = createMemoryKV({ writeDelayMs: 15 });
      const s = await opened(kv, 'wt', { flushSeq: 0 });
      const a = spot(0, 1, 11, 14);
      place(s.handler, a);
      s.send(flushOf(10, 'wt'));
      await s.until(2);
      const f = okOf(s.got[1]!);
      for (const ms of [f.syncMs, f.commitMs]) expect(Number.isFinite(ms) && ms >= 0, `${ms}`).toBe(true);
      undo(s.handler, a);
    });

    describe('`backup` (SP5b spec §3.6, D11, D26)', () => {
      const COPY_NAME = 'My world (before the change)';
      /** A `backup` of `worldId` into `newId`: the kept record (`recordOf`) with the copy's id, name and `backupOf`. */
      const backupOf = (id: number, worldId: string, newId: string, history: HistoryWrite = historyOf(worldId), st: Partial<StateRecord> = {}) => ({
        type: 'backup', id, newWorld: { ...recordOf(worldId), id: newId, name: COPY_NAME, backupOf: worldId }, newId,
        state: { ...stateOf(worldId), flushSeq: 0, ...st }, history,
      });
      const backedUpOf = (r: SimReply): BackedUpMsg => {
        expect(r.msg.type, JSON.stringify(r.msg)).toBe('backedUp');
        return r.msg as BackedUpMsg;
      };
      const worldsIn = (kv: MemoryKV) => new Map(kv.dump('worlds') as Array<[string, WorldRecord]>);
      const historiesIn = (kv: MemoryKV) => new Map(kv.dump('history').map(([k]) => [k as string, storedHistory(kv, k as string)]));

      test('a backup writes the pending flush and the copy in one write: the copy\'s diff keys, record (with `backupOf`) and state equal the original\'s', async () => {
        const kv = createMemoryKV();
        const s = await opened(kv, 'wb1', { flushSeq: 0 });
        const a = spot(0, 0, 4, 4);
        const b = spot(-1, 1, 11, 7);
        place(s.handler, a);
        s.send(flushOf(10, 'wb1'));
        await s.until(2);
        okOf(s.got[1]!);
        // b is the pending flush's: edited after the last committed flush.
        place(s.handler, b);
        const write = vi.spyOn(kv, 'write');
        const H = historyOf('wb1');
        const B = backupOf(11, 'wb1', 'wb1c', H, { updated: UPDATED + 5000, time: { t: 0.5, speedIndex: 1 } });
        s.send(B);
        await s.until(3);
        expect(backedUpOf(s.got[2]!)).toEqual({ type: 'backedUp', id: 11, ok: true, error: null });
        expect(write).toHaveBeenCalledTimes(1);
        const ops = write.mock.calls[0]![0];
        // The pending flush first (b, the state, the history), then the copy: its record, state, history and every column.
        expect(opsOf(ops.slice(0, 10))).toEqual([
          ['put', 'diffs', ['wb1', b.key]], ['put', 'state', 'wb1'], ...historyOpsOf('wb1'),
          ['put', 'worlds', 'wb1c'], ['put', 'state', 'wb1c'], ...historyOpsOf('wb1c'),
        ]);
        expect(ops.slice(10).map((op) => [op.op, op.store, op.op === 'deleteRange' ? null : op.key[0]])).toEqual([['put', 'diffs', 'wb1c'], ['put', 'diffs', 'wb1c']]);
        const original = diffsOf(kv, 'wb1');
        const copy = diffsOf(kv, 'wb1c');
        expect(sortedKeys(original.keys())).toEqual(sortedKeys([a.key, b.key]));
        expect(sortedKeys(copy.keys())).toEqual(sortedKeys(original.keys()));
        for (const [k, d] of original) {
          expect(entriesOf(copy.get(k)!.diff)).toEqual(entriesOf(d.diff));
          expect(copy.get(k)!.genKey).toEqual(GEN);
        }
        // The record: the kept one's but for its id, name and `backupOf` (ruling P30).
        const copied = worldsIn(kv).get('wb1c')!;
        expect([copied.id, copied.name, copied.backupOf]).toEqual(['wb1c', COPY_NAME, 'wb1']);
        expect({ ...copied, id: 'wb1', name: 'My world', backupOf: null }).toEqual(recordOf('wb1'));
        expect(worldsIn(kv).has('wb1')).toBe(false);
        // The state: the backup's but for its worldId and `updated` (the original's last committed), with the flushSeq
        // written for the original in the same write; the history: the backup's, under each id.
        expect(await stateIn(kv, 'wb1')).toEqual({ ...B.state, flushSeq: 2 });
        expect(await stateIn(kv, 'wb1c')).toEqual({ ...B.state, worldId: 'wb1c', flushSeq: 2, updated: UPDATED });
        expect(historiesIn(kv)).toEqual(new Map([['wb1', writeRecord(H)], ['wb1c', { ...writeRecord(H), worldId: 'wb1c' }]]));
        // Nothing is left dirty: a flush now writes the state only, with `flushSeq` 3.
        s.send(flushOf(12, 'wb1'));
        await s.until(4);
        expect([okOf(s.got[3]!).flushSeq, okOf(s.got[3]!).columns]).toEqual([3, 0]);
        undo(s.handler, b);
        undo(s.handler, a);
      });

      test('an aborted backup merges the flush back; a flush it absorbed gets the same outcome (ruling P4); a closed connection answers `closed`', async () => {
        const kv = createMemoryKV({ writeDelayMs: 20 });
        const s = await opened(kv, 'wb2', { flushSeq: 0 });
        const a = spot(1, 1, 6, 2);
        const b = spot(1, -1, 3, 12);
        place(s.handler, a);
        // A flush in flight; then a queued flush, which the backup absorbs, and the backup's write aborts.
        s.send(flushOf(10, 'wb2'));
        kv.failAt(0);
        place(s.handler, b);
        const H = historyOf('wb2');
        s.send(flushOf(11, 'wb2'));
        s.send(backupOf(12, 'wb2', 'wb2c', H));
        await s.until(4);
        expect(okOf(s.got[1]!).flushSeq).toBe(1);
        expect(s.got[2]!.msg).toEqual({ type: 'flushed', id: 11, ok: false, status: 'abort', errorName: 'AbortError' });
        expect(backedUpOf(s.got[3]!)).toEqual({ type: 'backedUp', id: 12, ok: false, error: 'AbortError' });
        // Nothing of the backup's write: flush 10's column and state only, no copy.
        expect(sortedKeys(diffsOf(kv, 'wb2').keys())).toEqual([a.key]);
        expect([kv.dump('worlds'), kv.dump('history'), (await stateIn(kv, 'wb2')).flushSeq]).toEqual([[], [], 1]);
        // The flush part merged back: the next flush commits b's column and the backup's history, with `flushSeq` 2.
        const write = vi.spyOn(kv, 'write');
        s.send(flushOf(13, 'wb2'));
        await s.until(5);
        const f = okOf(s.got[4]!);
        expect([f.id, f.flushSeq, f.columns]).toEqual([13, 2, 1]);
        expect(opsOf(write.mock.calls[0]![0])).toEqual([['put', 'diffs', ['wb2', b.key]], ['put', 'state', 'wb2'], ...historyOpsOf('wb2')]);
        expect(historiesIn(kv)).toEqual(new Map([['wb2', writeRecord(H)]]));
        expect(worldsIn(kv).size).toBe(0);
        // A closed connection: `closed`.
        kv.closeNow();
        s.send(backupOf(14, 'wb2', 'wb2d', H));
        await s.until(6);
        expect(backedUpOf(s.got[5]!)).toEqual({ type: 'backedUp', id: 14, ok: false, error: 'closed' });
        undo(s.handler, b);
        undo(s.handler, a);
      });

      test('a backup posted during an in-flight flush writes after it, with `flushSeq` + 2', async () => {
        const kv = createMemoryKV({ writeDelayMs: 30 });
        const s = await opened(kv, 'wb3', { flushSeq: 0 });
        const a = spot(-1, -1, 7, 9);
        const b = spot(0, 1, 2, 3);
        place(s.handler, a);
        const write = vi.spyOn(kv, 'write');
        const H1 = historyOf('wb3');
        const H2: HistoryWrite = { ...H1, undone: [1], steps: [...H1.steps, { id: 1, edits: [] }] };
        s.send(flushOf(10, 'wb3', H1));
        place(s.handler, b);
        s.send(flushOf(11, 'wb3', null, { updated: UPDATED + 1 }));
        const B = backupOf(12, 'wb3', 'wb3c', H2, { updated: UPDATED + 2 });
        s.send(B);
        // One write in flight: the backup waits for it, absorbing the queued flush.
        expect(write).toHaveBeenCalledTimes(1);
        await s.until(4);
        expect(write).toHaveBeenCalledTimes(2);
        const f1 = okOf(s.got[1]!);
        expect([f1.id, f1.flushSeq, f1.columns]).toEqual([10, 1, 1]);
        // The absorbed flush is answered with the backup write's outcome: its flush part's flushSeq, columns and bytes.
        const f2 = okOf(s.got[2]!);
        const second = write.mock.calls[1]![0];
        const twoSteps = (w: string) => [['put', 'historySteps', [w, 0]], ['put', 'historySteps', [w, 1]], ['deleteRange', 'historySteps', null], ['put', 'history', w]];
        expect(opsOf(second.slice(0, 12))).toEqual([
          ['put', 'diffs', ['wb3', b.key]], ['put', 'state', 'wb3'], ...twoSteps('wb3'),
          ['put', 'worlds', 'wb3c'], ['put', 'state', 'wb3c'], ...twoSteps('wb3c'),
        ]);
        expect([f2.id, f2.flushSeq, f2.columns, f2.bytes]).toEqual([11, 2, 1, (second[0] as { value: Uint8Array }).value.byteLength]);
        expect(backedUpOf(s.got[3]!)).toEqual({ type: 'backedUp', id: 12, ok: true, error: null });
        // The original: the backup's state and history with `flushSeq` 2; the copy: the same, `updated` flush 10's.
        expect(second[1]).toEqual({ op: 'put', store: 'state', key: 'wb3', value: { ...B.state, flushSeq: 2 } });
        expect(second[5]).toEqual({ op: 'put', store: 'history', key: 'wb3', value: { worldId: 'wb3', done: [0], undone: [1] } });
        expect(historiesIn(kv)).toEqual(new Map([['wb3', writeRecord(H2)], ['wb3c', { ...writeRecord(H2), worldId: 'wb3c' }]]));
        expect(await stateIn(kv, 'wb3c')).toEqual({ ...B.state, worldId: 'wb3c', flushSeq: 2, updated: UPDATED });
        expect(sortedKeys(diffsOf(kv, 'wb3c').keys())).toEqual(sortedKeys([a.key, b.key]));
        undo(s.handler, b);
        undo(s.handler, a);
      });

      test('the copy\'s `state.updated` is `load`\'s `updated` before any committed flush, then the last committed one\'s', async () => {
        const kv = createMemoryKV();
        const s = await opened(kv, 'wb4', { flushSeq: 0, updated: 111 });
        const a = spot(-1, 0, 13, 1);
        place(s.handler, a);
        s.send(backupOf(10, 'wb4', 'wb4c', historyOf('wb4'), { updated: 150 }));
        await s.until(2);
        expect(backedUpOf(s.got[1]!).ok).toBe(true);
        expect((await stateIn(kv, 'wb4c')).updated).toBe(111);
        // The backup's own write was a committed state of the original too.
        s.send(backupOf(11, 'wb4', 'wb4d', historyOf('wb4'), { updated: 180 }));
        await s.until(3);
        expect((await stateIn(kv, 'wb4d')).updated).toBe(150);
        s.send(flushOf(12, 'wb4', null, { updated: 222 }));
        await s.until(4);
        okOf(s.got[3]!);
        s.send(backupOf(13, 'wb4', 'wb4e', historyOf('wb4'), { updated: 250 }));
        await s.until(5);
        expect((await stateIn(kv, 'wb4e')).updated).toBe(222);
        expect((await stateIn(kv, 'wb4')).updated).toBe(250);
        undo(s.handler, a);
      });

      test('backupCopyOps walks the union: the columns with entries and those with ticks only, ascending (SP7c §5.5)', async () => {
        const kv = createMemoryKV();
        const s = await opened(kv, 'wb5', { flushSeq: 0 });
        const a = spot(1, 0, 5, 9);
        const b = spot(-1, -1, 10, 4);
        // a placed and reverted: no entry left in its column, its 7 ticks pending (this sim never resumes); b kept.
        place(s.handler, a, POOL);
        undo(s.handler, a, POOL);
        place(s.handler, b, POOL);
        const write = vi.spyOn(kv, 'write');
        s.send(backupOf(10, 'wb5', 'wb5c'));
        await s.until(2);
        expect(backedUpOf(s.got[1]!).ok).toBe(true);
        const copied = write.mock.calls[0]![0].filter((op) => op.op === 'put' && op.store === 'diffs' && (op.key as readonly [string, number])[0] === 'wb5c');
        expect(copied.map((op) => (op as { key: readonly [string, number] }).key[1])).toEqual(sortedKeys([a.key, b.key]));
        const copy = diffsOf(kv, 'wb5c');
        const packed = (x: number, y: number, z: number): number => ((y + 64) << 8) | ((z & 15) << 4) | (x & 15);
        const around = (p: Spot): number[] => [[0, 0, 0], [-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]]
          .map(([dx, dy, dz]) => packed(p.x + dx!, p.y + dy!, p.z + dz!)).sort((u, v) => u - v);
        expect(copy.get(a.key)!.diff.sy).toHaveLength(0);
        expect(copy.get(a.key)!.ticks).toEqual(around(a).map((packedPos) => ({ packedPos, dueOffset: 5 })));
        expect(entriesOf(copy.get(b.key)!.diff)).toEqual(diffAt(s.handler, b));
        expect(copy.get(b.key)!.ticks).toEqual(around(b).map((packedPos) => ({ packedPos, dueOffset: 5 })));
        undo(s.handler, b, POOL);
      });
    });
  });

  test('a throw inside `applyEdits` other than `StoreFull` (an injected bug, a `StoreCorrupt`) → an `error` reply with that `jobId` and `INTERNAL`/`STORE_CORRUPT`', () => {
    const x = 16 * C[0] + 9;
    const z = 16 * C[1] + 4;
    const y = surface(x, z);
    const before = valueAt(store, x, y, z);
    // An injected bug: any other throw is INTERNAL.
    vi.mocked(applyEdits).mockImplementationOnce(() => {
      throw new TypeError('injected bug');
    });
    const internal = call(handler, { type: 'edits', id: 40, edits: [set(x, y, z, val(STONE), before)] }).msg as ErrorMsg;
    expect([internal.type, internal.jobId, internal.epoch, internal.code, internal.message]).toEqual(['error', 40, null, 'INTERNAL', 'injected bug']);
    // A real StoreCorrupt (SP4b spec §2.6): thread 2 died holding the block pool's lock, so the sim's copy-on-write
    // allocation finds a dead owner (on a handler of its own: the INTERNAL reply latched this one). The store is left
    // corrupt: this case runs last.
    new Int32Array(store.handles().blocks.ctl)[0] = 3;
    store.markDead(2);
    const corrupt = call(attachedHandler(), { type: 'edits', id: 41, edits: [set(x, y, z, val(STONE), before)] }).msg as ErrorMsg;
    expect([corrupt.type, corrupt.jobId, corrupt.epoch, corrupt.code]).toEqual(['error', 41, null, 'STORE_CORRUPT']);
    expect(corrupt.message).toContain('failed thread 2');
    // Nothing was written, and the handler left its read section: thread 15 announces no epoch.
    expect(valueAt(store, x, y, z)).toBe(before);
    expect(Atomics.load(new Int32Array(store.handles().reclaim), R_READER + SIM_THREAD)).toBe(0);
  });
});

describe('the sim\'s tick loop (SP7c §4.4, §5.1)', () => {
  let store: VoxelStore;
  /** The centre column of the 7 × 7: its 9 × 9 holds every proto the classifier reads (`tickReady`), so it ticks. */
  let C: [number, number] = [0, 0];
  /**
   * The column west of C; its ticks run too (the order case's w1 recedes there): the protos cover C ± 5, so D's 9 × 9
   * is whole.
   */
  let D: [number, number] = [0, 0];
  const params = resolveProfile('default');
  const resume = { type: 'simResume', seedText: '42', params } as const;
  /**
   * Permanent water that nothing feeds, at its weakest (level 7, bit 7 clear): it offers its sides nothing, so it goes
   * dry in one write at its first evaluation. A source or a fuller flow would first feed its sides and fade with them
   * (SP7f spec §7.1).
   */
  const UNFED = val(AIR, packFluid(FLUID_WATER, 7));
  let id = 500;
  const set = (x: number, y: number, z: number, value: number, expectV: number) => ({ x, y, z, op: 'set', value, expect: expectV });
  const edits = (...es: unknown[]) => ({ type: 'edits', id: ++id, edits: es });
  /** A handler on a fake clock over `kv`, attached as thread 15; what it posted, in order, with the clock's time of each post. */
  const fresh = (kv: MemoryKV = createMemoryKV(), searchBudget = Infinity, maxUpdates?: number) => {
    const clock = createFakeClock();
    // The tick counts below assume classes ready at a first touch: no held tick (Task 40a) unless a case asks for one.
    const handler = createSimHandler({ openKV: async () => kv, clock, searchBudget, ...(maxUpdates === undefined ? {} : { maxUpdates }) });
    const got: FromSim[] = [];
    const at: number[] = [];
    const send = (m: unknown): void => handler.handle(m, (r) => {
      got.push(r.msg);
      at.push(clock.now());
    });
    send({ type: 'attach', handles: store.handles(), thread: 15 });
    expect(got).toEqual([{ type: 'attached' }]);
    got.length = 0;
    at.length = 0;
    // The engine the attach built (§4.4: it exists from `attach`), and its classifier.
    const sim = vi.mocked(createFluidSim).mock.results.at(-1)!.value as FluidSim;
    const perm = vi.mocked(createPermanence).mock.results.at(-1)!.value as Permanence;
    const ticked = (): TickedMsg[] => got.filter((m): m is TickedMsg => m.type === 'ticked');
    return { clock, handler, got, at, send, sim, perm, ticked };
  };
  /** The dry air voxel over the floor at (lx, lz) of `col` (C by default): the first above the column's highest non-air voxel, a solid one. */
  const spot = (lx: number, lz: number, col: readonly [number, number] = C): [number, number, number] => {
    const x = 16 * col[0] + lx;
    const z = 16 * col[1] + lz;
    const y = store.heightAt('worldSurface', x, z)!;
    expect(valueAt(store, x, y, z), `(${x}, ${y}, ${z}) is dry air`).toBe(val(AIR));
    expect(store.blockAt(x, y - 1, z), `the floor under (${x}, ${y}, ${z})`).not.toBe(AIR);
    return [x, y, z];
  };
  /** Places water that nothing feeds (`UNFED`) at p, accepted. */
  const place = (t: ReturnType<typeof fresh>, p: [number, number, number]): void => {
    const n = t.got.length;
    t.send(edits(set(...p, UNFED, val(AIR))));
    expect((t.got[n] as EditedMsg).refused, JSON.stringify(t.got[n])).toBeNull();
    expect(valueAt(store, ...p)).toBe(UNFED);
  };
  /**
   * Re-schedules p one tick on in `t`'s engine (an explicit delay, `FluidSim.schedule`; a pending voxel keeps the earlier
   * dueTick). Rulings R59: an edit's first evaluation waits for the next grid tick, so two edits a tick apart act on the
   * same tick; the cases that need two recedes on consecutive ticks (two commits closer than `SIM_POST_MS`) place the
   * second one after the first's grid tick and bring it to the next tick this way.
   */
  const soon = (t: ReturnType<typeof fresh>, p: [number, number, number]): void => {
    t.sim.schedule(...p, 1);
  };
  /** Puts p back to dry air through a handler that never resumes (no tick), so each case leaves the store as it found it. */
  const restore = (...ps: Array<[number, number, number]>): void => {
    const h = createMemorySimHandler();
    expect(call(h, { type: 'attach', handles: store.handles(), thread: 15 }).msg).toEqual({ type: 'attached' });
    for (const p of ps) if (valueAt(store, ...p) !== val(AIR)) expect((call(h, edits(set(...p, val(AIR), valueAt(store, ...p)))).msg as EditedMsg).refused).toBeNull();
    for (const p of ps) expect(valueAt(store, ...p)).toBe(val(AIR));
    h.drain();
  };

  beforeAll(async () => {
    const sp = findSpawn(createGenContext(seedFromInput('42'), params));
    C = [sp.x >> 4, sp.z >> 4];
    D = [C[0] - 1, C[1]];
    store = (await genRegion({ seed: '42', params, cx0: C[0] - 3, cz0: C[1] - 3, w: 7, h: 7, upTo: 'L', order: 'spiral', threads: 1, shared: true })).view.store;
    expect(store.shared).toBe(true);
  }, 180_000);

  test('the flush writes the engine\'s ticks: a flush before the tick lands encodes C\'s 7 ticks at dueOffset 5, from the last multiple of 30 (SP7c §5.5, §8.1; R-b)', async () => {
    const kv = createMemoryKV();
    const t = fresh(kv);
    t.send(loadMsg(1, 'wt1', { flushSeq: 0 }));
    await vi.waitFor(() => expect(t.got.map((m) => m.type)).toEqual(['loaded']), { timeout: 2000 });
    t.got.length = 0;
    const p = spot(8, 8);
    t.send(resume);
    place(t, p);
    // Two ticks run (50 and 100 ms); the water and its 6 neighbours, all in C, are due at the fifth.
    t.clock.advance(100);
    expect(valueAt(store, ...p)).toBe(UNFED);
    t.send({ type: 'flush', id: 2, state: { ...stateOf('wt1'), flushSeq: 0 }, history: null });
    await vi.waitFor(() => expect(t.got.map((m) => m.type)).toEqual(['edited', 'flushed']), { timeout: 2000 });
    expect(t.got[1]).toMatchObject({ type: 'flushed', id: 2, ok: true, columns: 1 });
    const stored = (kv.dump('diffs') as Array<[readonly [string, number], Uint8Array]>).filter(([k]) => k[0] === 'wt1');
    expect(stored.map(([k]) => k[1])).toEqual([colKey(...C)]);
    const d = decodeColumnDiff(stored[0]![1], todayStateTable().length);
    expect(entriesOf(d.diff)).toEqual([[sectionOf(p[1]), idxOf(...p), UNFED]]);
    const [x, y, z] = p;
    const packed = (px: number, py: number, pz: number): number => ((py + 64) << 8) | ((pz & 15) << 4) | (px & 15);
    const want = [[x, y, z], [x - 1, y, z], [x + 1, y, z], [x, y - 1, z], [x, y + 1, z], [x, y, z - 1], [x, y, z + 1]].map(([a, b, c]) => packed(a!, b!, c!)).sort((u, v) => u - v);
    // Due at the grid tick 5, saved at simTick 2: R-b counts the offset from the last multiple of 30, 0 (rulings R56).
    expect(d.ticks).toEqual(want.map((packedPos) => ({ packedPos, dueOffset: 5 })));
    // The tick lands: the water recedes, leaving the store as it found it.
    t.clock.advance(1000);
    expect(valueAt(store, ...p)).toBe(val(AIR));
    t.handler.stop();
  });

  test('no tick before the first simResume', () => {
    const t = fresh();
    const p = spot(8, 8);
    place(t, p);
    t.clock.advance(1000);
    expect(valueAt(store, ...p), 'still water').toBe(UNFED);
    expect(t.got.map((m) => m.type)).toEqual(['edited']);
    expect(t.clock.pending, 'no timer armed').toBe(0);
    // The edit was scheduled at once (the engine exists from `attach`): the first simResume runs it (Spec correction 3).
    t.send(resume);
    t.clock.advance(250);
    expect(valueAt(store, ...p)).toBe(val(AIR));
    t.handler.stop();
  });

  test('the held tick is wired (SP7c §2.3, Task 40a): at the default budget the first touch holds, simTick waits, and the water recedes at simTick 5 as with no limit', () => {
    const t = fresh(createMemoryKV(), SIM_SEARCH_VISITS);
    const p = spot(8, 8);
    t.send(resume);
    place(t, p);
    // Five wall ticks: the water's tick (due at simTick 5) waits for its columns' classes, each tick spending its budget.
    t.clock.advance(250);
    expect(valueAt(store, ...p), 'still water').toBe(UNFED);
    expect(t.sim.simTick, 'held ticks do not advance simTick').toBeLessThan(5);
    expect(t.perm.stats.samplesBuilt, 'the classes under way').toBeGreaterThan(0);
    let wall = 5;
    while (valueAt(store, ...p) !== val(AIR)) {
      expect(++wall, 'the hold ends').toBeLessThan(100);
      t.clock.advance(50);
    }
    expect(t.sim.simTick, 'it receded at its own tick').toBe(5);
    t.handler.stop();
  });

  test('a held tick is a busy tick in ticked\'s tick p95 (SP7c §2.3: the search\'s time counts; Task 42), its 0 updates not shown', () => {
    const t = fresh(createMemoryKV(), SIM_SEARCH_VISITS);
    // Each held tick takes 3 ms of the fake clock (a stall inside the tick); a tick that runs takes none.
    const tick = t.sim.tick.bind(t.sim);
    let heldTicks = 0;
    vi.spyOn(t.sim, 'tick').mockImplementation((ok) => {
      const r = tick(ok);
      if (r.held) {
        heldTicks++;
        t.clock.advance(3);
      }
      return r;
    });
    const p = spot(8, 8);
    t.send(resume);
    place(t, p);
    t.got.length = 0;
    let wall = 0;
    while (valueAt(store, ...p) !== val(AIR)) {
      expect(++wall, 'the hold ends').toBeLessThan(100);
      t.clock.advance(50);
    }
    expect(heldTicks, 'the first touch held').toBeGreaterThan(0);
    const m = t.ticked().at(-1)!;
    // The busy ticks of the last 2 s: the held ones (3 ms each) and the recede (0 ms, 7 updates), so the p95 is 3 ms.
    expect(m.tickP95Ms).toBe(3);
    expect(m.updates, 'the last tick that ran, not a held tick\'s 0').toBe(7);
    t.handler.stop();
  });

  test('ticked carries every busy tick since the last post, oldest first: its duration and whether it was held, each in one post, a quiet tick in none (SP7c §12.3: the page\'s whole-flood tick p95, Task 44c)', () => {
    const t = fresh(createMemoryKV(), SIM_SEARCH_VISITS);
    // A held tick takes 3 ms of the fake clock, a tick with updates 1 ms, a quiet tick none; each busy one logged.
    const tick = t.sim.tick.bind(t.sim);
    const busy: Array<[ms: number, held: number]> = [];
    vi.spyOn(t.sim, 'tick').mockImplementation((ok) => {
      const r = tick(ok);
      if (r.held) {
        t.clock.advance(3);
        busy.push([3, 1]);
      } else if (r.updates > 0) {
        t.clock.advance(1);
        busy.push([1, 0]);
      }
      return r;
    });
    const p = spot(8, 8);
    t.send(resume);
    place(t, p);
    t.got.length = 0;
    let wall = 0;
    while (valueAt(store, ...p) !== val(AIR)) {
      expect(++wall, 'the hold ends').toBeLessThan(100);
      t.clock.advance(50);
    }
    const posts = t.ticked();
    expect(posts.length, 'the recede was posted').toBeGreaterThan(0);
    const posted = posts.flatMap((m) => {
      expect(m.busyMs.length, 'one held flag per duration').toBe(m.busyHeld.length);
      return [...m.busyMs].map((ms, k): [number, number] => [ms, m.busyHeld[k]!]);
    });
    // Every busy tick up to the last post, in order: the held ones first, then the recede's.
    expect(busy.filter(([, h]) => h === 1).length, 'the first touch held').toBeGreaterThan(0);
    expect(posted).toEqual(busy.slice(0, posted.length));
    expect(posted.at(-1), 'the recede, the last post\'s last').toEqual([1, 0]);
    expect(posted.filter(([, h]) => h === 1)).toEqual(busy.filter(([, h]) => h === 1));
    t.handler.stop();
  });

  test('more busy ticks than the ring holds without a post: the next post carries the newest 128, oldest first (SP7c §12.3, Task 44c)', () => {
    // A small search budget: the first touch holds for more than 128 ticks, none of them posted (nothing changes).
    const t = fresh(createMemoryKV(), Math.ceil(SIM_SEARCH_VISITS / 100));
    const tick = t.sim.tick.bind(t.sim);
    const busy: Array<[ms: number, held: number]> = [];
    vi.spyOn(t.sim, 'tick').mockImplementation((ok) => {
      const r = tick(ok);
      if (r.held || r.updates > 0) {
        // Each busy tick a distinct duration, so the posted ones name themselves.
        const ms = 0.25 * (busy.length + 1);
        t.clock.advance(ms);
        busy.push([ms, r.held ? 1 : 0]);
      }
      return r;
    });
    const p = spot(8, 8);
    t.send(resume);
    place(t, p);
    t.got.length = 0;
    let wall = 0;
    while (t.ticked().length === 0) {
      expect(++wall, 'the hold ends').toBeLessThan(2000);
      t.clock.advance(50);
    }
    const m = t.ticked()[0]!;
    expect(busy.filter(([, h]) => h === 1).length, 'more held ticks than the ring').toBeGreaterThan(128);
    expect([...m.busyMs].map((ms, k) => [ms, m.busyHeld[k]!])).toEqual(busy.slice(-128));
    t.handler.stop();
  });

  test('a post shows its step\'s peak "+n deferred" and updates, not the commit tick\'s 0, and a held tick lowers neither (SP7c §12.4; rulings R41, R59 (f)); the store changes only at the step\'s commit', () => {
    // The cap 2: the water and its 6 neighbours, due at the grid tick 5, take ticks 5 … 8 (2, 2, 2, 1 updates; 5, 3,
    // 1, 0 deferred), one step committed at 8. Tick 7 reports held (the mock), as a held tick does: no updates, nothing
    // deferred.
    const clock = createFakeClock();
    const handler = createSimHandler({ openKV: async () => createMemoryKV(), clock, searchBudget: Infinity, maxUpdates: 2 });
    const got: FromSim[] = [];
    handler.handle({ type: 'attach', handles: store.handles(), thread: 15 }, (r) => got.push(r.msg));
    const sim = vi.mocked(createFluidSim).mock.results.at(-1)!.value as FluidSim;
    const tick = sim.tick.bind(sim);
    vi.spyOn(sim, 'tick').mockImplementation((ok) => {
      const r = tick(ok);
      return sim.simTick === 7 ? { ...r, held: true, updates: 0, deferred: 0 } : r;
    });
    const p = spot(8, 8);
    handler.handle(resume, (r) => got.push(r.msg));
    handler.handle(edits(set(...p, UNFED, val(AIR))), (r) => got.push(r.msg));
    got.length = 0;
    // Ticks 5 … 7 evaluate the water (it recedes) and stage its write: the store still holds it, and nothing is posted.
    clock.advance(350);
    expect(sim.simTick).toBe(7);
    expect(sim.stepOpen).toBe(true);
    expect(valueAt(store, ...p), 'staged, not committed').toBe(UNFED);
    expect(got).toEqual([]);
    clock.advance(50);
    expect(valueAt(store, ...p), 'committed at tick 8').toBe(val(AIR));
    const posts = got.filter((m): m is TickedMsg => m.type === 'ticked');
    expect(posts.map((m) => [m.updates, m.deferred])).toEqual([[2, 5]]);
    clock.advance(1000);
    handler.stop();
  });

  test.each([36, 37, 38, 39, 40])('a quiet spell ends the since-post window: a no-op backlog of %i a minute before placed water leaves nothing in its first post, whose older busy ticks carry their age (SP7c §12.3; rulings R62)', (n) => {
    // The cap 2: n dry air voxels high above p, evaluated 2 a tick, change nothing (as L12's undo/redo neighbours), so
    // nothing is posted and the "+n deferred" of their first tick is the largest of the bench; n from 36 to 40 ends the
    // backlog at each phase of the 5-tick grid. A minute later the water and its 6 neighbours take one step of 4 ticks
    // (2, 2, 2, 1 updates; 5, 3, 1, 0 deferred).
    const clock = createFakeClock();
    const handler = createSimHandler({ openKV: async () => createMemoryKV(), clock, searchBudget: Infinity, maxUpdates: 2 });
    const got: FromSim[] = [];
    handler.handle({ type: 'attach', handles: store.handles(), thread: 15 }, (r) => got.push(r.msg));
    const sim = vi.mocked(createFluidSim).mock.results.at(-1)!.value as FluidSim;
    const p = spot(8, 8);
    handler.handle(resume, (r) => got.push(r.msg));
    for (let k = 0; k < n; k++) sim.schedule(p[0], p[1] + 20 + k, p[2], 1);
    // A `view` wakes the loop (scheduling straight into the engine does not).
    handler.handle({ type: 'view', seq: 1, cx: C[0], cz: C[1], simDistance: 6 }, (r) => got.push(r.msg));
    clock.advance(5000);
    expect([sim.pendingCount(), got.filter((m) => m.type === 'ticked').length], 'the backlog ran out, posting nothing').toEqual([0, 0]);
    got.length = 0;
    clock.advance(60_000);
    handler.handle(edits(set(...p, UNFED, val(AIR))), (r) => got.push(r.msg));
    clock.advance(1000);
    expect(valueAt(store, ...p), 'the water receded').toBe(val(AIR));
    const posts = got.filter((m): m is TickedMsg => m.type === 'ticked');
    expect(posts.length).toBeGreaterThan(0);
    const m = posts[0]!;
    // The step's own peak, not the backlog's.
    expect([m.updates, m.deferred]).toEqual([2, 5]);
    // Every busy tick carried has its age at the post: the step's 4 within the last second, the backlog's ⌈n / 2⌉ (the
    // newest 128 of a post's first window) older than the quiet minute.
    expect(m.busyAgoMs.length, 'one age per busy tick').toBe(m.busyMs.length);
    const ages = [...m.busyAgoMs];
    expect(ages.filter((a) => a < 1000).length, 'the step\'s own busy ticks').toBe(4);
    expect(ages.filter((a) => a >= 60_000).length, 'the backlog\'s').toBe(Math.ceil(n / 2));
    expect(ages.every((a, k) => k === 0 || a <= ages[k - 1]!), 'oldest first').toBe(true);
    handler.stop();
  });

  test('after simResume, placed water that nothing feeds recedes at its tick and ticked carries it', () => {
    const t = fresh();
    const p = spot(8, 8);
    t.send(resume);
    expect(t.got, 'simResume has no reply').toEqual([]);
    place(t, p);
    expect([...(t.got[0] as EditedMsg).entryAdded]).toEqual([colKey(...C)]);
    t.got.length = 0;
    // The entry without bit 7 is permanent and nothing feeds it (SP7f spec §7.1): it recedes at its tick, 5 ticks
    // (250 ms) on.
    t.clock.advance(249);
    expect(t.got).toEqual([]);
    expect(valueAt(store, ...p)).toBe(UNFED);
    t.clock.advance(1);
    expect(valueAt(store, ...p)).toBe(val(AIR));
    expect(t.got).toHaveLength(1);
    const m = t.ticked()[0]!;
    expect([...m.dirty]).toContain(colKey(...C));
    expect([...m.entryAdded]).toEqual([]);
    expect([...m.entryRemoved]).toEqual([colKey(...C)]);
    expect(m.ticks).toBeGreaterThanOrEqual(1);
    // The figures: 5 ticks since the start, the last tick with updates' 7 (the water and its 6 neighbours), nothing
    // deferred or parked, 5 ticks in the last 2 s (2.5 TPS); the fake clock does not move inside a tick.
    expect([m.ticks, m.updates, m.deferred, m.parked, m.tps, m.tickP95Ms]).toEqual([5, 7, 0, 0, 2.5, 0]);
    // The recede's neighbours tick once more and change nothing: one post, empty, says the queue is too (SP7e spec §14),
    // and the loop sleeps.
    t.clock.advance(1000);
    expect(t.got).toHaveLength(2);
    expect([t.ticked()[1]!.dirty.length, t.ticked()[1]!.pending]).toEqual([0, 0]);
    expect(t.clock.pending).toBe(0);
  });

  test('a post with changes carries the queue\'s count of that moment, and once the queue is empty one more says 0 (SP7e spec §14)', () => {
    const t = fresh();
    const p = spot(8, 8);
    t.send(resume);
    place(t, p);
    expect((t.got[0] as EditedMsg).pending).toBe(7);
    expect(t.sim.pendingCount()).toBe(7);
    // Its grid tick: the recede, whose neighbours tick once more.
    t.clock.advance(250);
    expect(t.ticked()).toHaveLength(1);
    expect(t.ticked()[0]!.dirty.length).toBeGreaterThan(0);
    expect(t.ticked()[0]!.pending).toBe(t.sim.pendingCount());
    expect(t.ticked()[0]!.pending).toBeGreaterThan(0);
    t.clock.advance(1000);
    expect(t.ticked().slice(1).map((m) => [m.dirty.length, m.pending])).toEqual([[0, 0]]);
    // An edit that wakes nothing: its reply says so, and no post follows.
    const q = spot(4, 4);
    t.send(edits(set(...q, val(STONE), val(AIR))));
    expect((t.got.at(-1) as EditedMsg).pending).toBe(0);
    t.clock.advance(1000);
    expect(t.ticked()).toHaveLength(2);
    t.handler.stop();
    restore(q);
  });

  /** The centre of the first 5 × 5 × 5 of dry rock in C, from the bottom up. */
  const rock = (): [number, number, number] => {
    const x = 16 * C[0] + 8;
    const z = 16 * C[1] + 8;
    for (let y = -56; y < 60; y++) {
      let whole = true;
      for (let dy = -2; dy <= 2 && whole; dy++) {
        for (let dz = -2; dz <= 2 && whole; dz++) {
          for (let dx = -2; dx <= 2 && whole; dx++) {
            const v = valueAt(store, x + dx, y + dy, z + dz);
            whole = FLUID_MODE[v >> 8] === FLUID_MODE_BLOCK && !hasFluid(v & 0xFF);
          }
        }
      }
      if (whole) return [x, y, z];
    }
    throw new Error('no closed rock in column C');
  };

  test('the queue empties without a change: one `ticked` says so (SP7e spec §14)', () => {
    const [x, y, z] = rock();
    const was = valueAt(store, x, y, z);
    const beside = valueAt(store, x + 1, y, z);
    const still = createMemorySimHandler();
    expect(call(still, { type: 'attach', handles: store.handles(), thread: 15 }).msg).toEqual({ type: 'attached' });
    const lay = (...es: unknown[]): void => { expect((call(still, edits(...es)).msg as EditedMsg).refused).toBeNull(); };
    const water = val(AIR, WATER_SOURCE | FLUID_FINITE);
    lay(set(x, y, z, water, was));
    const t = fresh();
    t.send(resume);
    t.send(edits(set(x + 1, y, z, val(OAK_PLANKS), beside)));
    const r = t.got[0] as EditedMsg;
    expect([r.refused, r.pending]).toEqual([null, 7]);
    t.clock.advance(1000);
    expect(t.got.map((m) => m.type)).toEqual(['edited', 'ticked']);
    expect(t.ticked().map((m) => [m.dirty.length, m.entryAdded.length, m.entryRemoved.length, m.updates, m.pending])).toEqual([[0, 0, 0, 7, 0]]);
    expect(valueAt(store, x, y, z)).toBe(water);
    t.clock.advance(5000);
    expect(t.got, 'nothing more to say').toHaveLength(2);
    t.handler.stop();
    lay(set(x, y, z, was, water), set(x + 1, y, z, beside, val(OAK_PLANKS)));
    still.drain();
  });

  /**
   * One bucket poured over three walled cells of `rock` in `t`'s engine, at 0 ms: it rests at 3, 3 and 2 eighths, so
   * one film waits for its timer and nothing else is due. `body` runs then, with the middle cell; after it, or after a
   * failure anywhere, `t`'s handler is stopped and the rock put back, the voxel beside the three (x + 2) included, so
   * one red test leaves the shared store as it was for the next.
   */
  const pouredFilm = async (t: ReturnType<typeof fresh>, body: (at: readonly [number, number, number]) => void | Promise<void>): Promise<void> => {
    const [x, y, z] = rock();
    const row = [x - 1, x, x + 1, x + 2].map((cx) => ({ cx, was: valueAt(store, cx, y, z) }));
    const cells = row.slice(0, 3);
    const still = createMemorySimHandler();
    expect(call(still, { type: 'attach', handles: store.handles(), thread: 15 }).msg).toEqual({ type: 'attached' });
    const lay = (...es: unknown[]): void => { expect((call(still, edits(...es)).msg as EditedMsg).refused).toBeNull(); };
    try {
      lay(...cells.map(({ cx, was }) => set(cx, y, z, val(AIR), was)));
      t.send(resume);
      t.send(edits(set(x, y, z, val(AIR, WATER_SOURCE | FLUID_FINITE), val(AIR))));
      expect((t.got.at(-1) as EditedMsg).refused).toBeNull();
      t.clock.advance(5000);
      expect(cells.map(({ cx }) => volumeOf(store.fluidAt(cx, y, z))).sort()).toEqual([2, 3, 3]);
      expect([t.sim.nextDue(), t.sim.timerCount(), t.clock.pending], 'asleep until the timer').toEqual([-1, 1, 1]);
      expect(t.sim.simTick, 'no tick runs in the sleep').toBeLessThan(100);
      await body([x, y, z]);
    } finally {
      t.handler.stop();
      const changed = row.filter(({ cx, was }) => valueAt(store, cx, y, z) !== was);
      if (changed.length > 0) {
        // Soft, so a refused restore is told beside the body's own failure and not in its place.
        const back = call(still, edits(...changed.map(({ cx, was }) => set(cx, y, z, was, valueAt(store, cx, y, z))))).msg as EditedMsg;
        expect.soft(back.refused, 'the rock put back').toBeNull();
      }
      still.drain();
    }
  };

  test('an edit in a film\'s sleep schedules from the tick the clock shows, not from the one the film came to rest at (SP7e spec §7.3)', async () => {
    const t = fresh();
    await pouredFilm(t, ([x, y, z]) => {
      t.clock.advance(100 * 50 + 20);
      const shown = Math.floor(t.clock.now() / 50);
      t.send(edits(set(x + 2, y, z, val(OAK_PLANKS), valueAt(store, x + 2, y, z))));
      const r = t.got.at(-1) as EditedMsg;
      expect([r.refused, r.pending]).toEqual([null, 7]);
      expect(t.sim.simTick).toBe(shown);
      expect(t.sim.nextDue()).toBeGreaterThan(shown);
      expect(t.sim.nextDue()).toBeLessThanOrEqual(shown + REVEAL_TICKS_WATER);
    });
  });

  test('a `view` and a flush in a film\'s sleep read the tick the clock shows: the timer stands still with what is left of it (SP7e spec §7.3)', async () => {
    const t = fresh();
    t.send(loadMsg(1, 'wt18', { flushSeq: 0 }));
    await vi.waitFor(() => expect(t.got.map((m) => m.type)).toEqual(['loaded']), { timeout: 2000 });
    await pouredFilm(t, async () => {
      const shown = (): number => Math.floor(t.clock.now() / 50);
      const ends = t.sim.nextTimer();
      t.clock.advance(100 * 50 + 20);
      t.send({ type: 'flush', id: 2, state: { ...stateOf('wt18'), flushSeq: 0 }, history: null });
      expect(t.sim.simTick, 'the flush').toBe(shown());
      await vi.waitFor(() => expect(t.got.at(-1)!.type).toBe('flushed'), { timeout: 2000 });
      t.clock.advance(100 * 50);
      const left = ends - shown();
      t.send({ type: 'view', seq: 1, cx: C[0] + 40, cz: C[1], simDistance: 2 });
      expect(t.sim.simTick, 'the view').toBe(shown());
      expect([t.sim.nextTimer(), t.sim.timerCount(), t.clock.pending], 'outside: nothing to wait for').toEqual([-1, 1, 0]);
      t.clock.advance(5000);
      t.send({ type: 'view', seq: 2, cx: C[0], cz: C[1], simDistance: 2 });
      expect(t.sim.nextTimer() - t.sim.simTick).toBe(left);
      expect(t.clock.pending).toBe(1);
    });
  });

  test('two flushes 60 ticks apart with only a film waiting write its column twice, the timer\'s offset 60 lower (SP7e spec §7.4)', async () => {
    const kv = createMemoryKV();
    const t = fresh(kv);
    t.send(loadMsg(1, 'wt19', { flushSeq: 0 }));
    await vi.waitFor(() => expect(t.got.map((m) => m.type)).toEqual(['loaded']), { timeout: 2000 });
    await pouredFilm(t, async () => {
      /** Flushes: the columns written, and C's stored records. */
      const flushed = async (id: number): Promise<{ columns: number; ticks: readonly FluidTick[] }> => {
        t.send({ type: 'flush', id, state: { ...stateOf('wt19'), flushSeq: 0 }, history: null });
        await vi.waitFor(() => expect(t.got.at(-1)).toMatchObject({ type: 'flushed', id, ok: true }), { timeout: 2000 });
        const stored = kv.dump('diffs') as Array<[readonly [string, number], Uint8Array]>;
        const bytes = stored.find(([k]) => k[0] === 'wt19' && k[1] === colKey(...C))![1];
        return { columns: (t.got.at(-1) as FlushedMsg & { ok: true }).columns, ticks: decodeColumnDiff(bytes, todayStateTable().length).ticks };
      };
      const first = await flushed(2);
      expect(first.ticks.map((k) => k.packedPos >= TICK_TIMER), 'the film\'s timer alone').toEqual([true]);
      t.clock.advance(60 * 50);
      const second = await flushed(3);
      expect(second.columns, 'C alone').toBe(1);
      expect(second.ticks).toEqual(first.ticks.map((k) => ({ ...k, dueOffset: k.dueOffset - 60 })));
    });
  });

  test('a load in a film\'s sleep counts its timers from the tick the clock shows (SP7e spec §7.4)', async () => {
    const kv = createMemoryKV();
    // A timer of another column, 50 ticks from its end at the save.
    await seedTicks(kv, 'wt70', [[C[0] + 1, C[1], diffOf([]), [{ packedPos: 5 | TICK_TIMER, dueOffset: 50 }], GEN]]);
    const t = fresh(kv);
    await pouredFilm(t, async () => {
      t.clock.advance(100 * 50 + 20);
      const shown = Math.floor(t.clock.now() / 50);
      t.send(loadMsg(1, 'wt70'));
      await vi.waitFor(() => expect(t.got.at(-1)!.type).toBe('loaded'), { timeout: 2000 });
      expect(t.sim.simTick).toBe(shown);
      expect(t.sim.nextTimer()).toBe(shown - (shown % CLOCK_BASE_TICKS) + 50);
    });
  });

  test('ticked is posted at most every SIM_POST_MS', () => {
    const t = fresh();
    // Four such waters at C's mid-edges, each dirtying C and the column beside its edge, placed before any tick and brought
    // from their grid tick 5 to ticks 1 … 4 (explicit delays; rulings R59 puts an edit's first evaluation on the grid):
    // they recede at 50 … 200 ms, one commit a tick.
    const sides: Array<[lx: number, lz: number, dcx: number, dcz: number]> = [[0, 8, -1, 0], [8, 0, 0, -1], [15, 8, 1, 0], [8, 15, 0, 1]];
    const ps = sides.map(([lx, lz]) => spot(lx, lz));
    t.send(resume);
    for (let i = 0; i < 4; i++) {
      place(t, ps[i]!);
      t.sim.schedule(...ps[i]!, 1 + i);
    }
    t.got.length = 0;
    t.at.length = 0;
    t.clock.advance(1000);
    for (const p of ps) expect(valueAt(store, ...p)).toBe(val(AIR));
    expect(t.got.every((m) => m.type === 'ticked')).toBe(true);
    expect(t.at.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < t.at.length; i++) expect(t.at[i]! - t.at[i - 1]!, `post ${i}`).toBeGreaterThanOrEqual(SIM_POST_MS);
    // Each column beside an edge is in exactly one post; C lost its last entry in exactly one.
    for (const [, , dcx, dcz] of sides) {
      const key = colKey(C[0] + dcx, C[1] + dcz);
      expect(t.ticked().filter((m) => m.dirty.includes(key)), `column (${dcx}, ${dcz})`).toHaveLength(1);
    }
    expect(t.ticked().filter((m) => m.entryRemoved.includes(colKey(...C)))).toHaveLength(1);
    expect(t.ticked().reduce((n, m) => n + m.ticks, 0), 'every tick counted once').toBeGreaterThanOrEqual(4);
  });

  test('a pending ticked is posted before the reply to the next message', () => {
    const t = fresh();
    const a = spot(0, 8);
    const b = spot(15, 8);
    const stone = spot(8, 8);
    t.send(resume);
    place(t, a);
    t.got.length = 0;
    // a recedes at 250 ms (its grid tick 5) and is posted at once; b, placed then and brought to tick 6 (`soon`),
    // recedes at 300 ms, within SIM_POST_MS of that post, so it waits.
    t.clock.advance(250);
    expect(t.ticked()).toHaveLength(1);
    place(t, b);
    soon(t, b);
    t.got.length = 0;
    t.clock.advance(50);
    expect(t.ticked()).toHaveLength(0);
    expect(valueAt(store, ...b)).toBe(val(AIR));
    t.clock.advance(10);
    t.send(edits(set(...stone, val(STONE), val(AIR))));
    expect(t.got.map((m) => m.type)).toEqual(['ticked', 'edited']);
    expect([...t.ticked()[0]!.dirty]).toContain(colKey(C[0] + 1, C[1]));
    // The post went out with the reply: its timer is gone, and nothing more changes; the queue's end is posted, empty.
    t.clock.advance(1000);
    expect(t.got).toHaveLength(3);
    expect([t.ticked()[1]!.dirty.length, t.ticked()[1]!.pending]).toEqual([0, 0]);
    t.handler.stop();
    restore(stone);
  });

  test('during `simPause` nothing ticks and the ticks are dropped', () => {
    const t = fresh();
    const p = spot(8, 8);
    t.send(resume);
    place(t, p);
    t.clock.advance(100);
    expect(t.sim.simTick).toBe(2);
    t.send({ type: 'simPause' });
    expect(t.got.map((m) => m.type), 'simPause has no reply').toEqual(['edited']);
    expect(t.clock.pending, 'the loop\'s timer disarmed').toBe(0);
    t.clock.advance(1000);
    expect(t.sim.simTick, 'no tick ran').toBe(2);
    expect(valueAt(store, ...p)).toBe(UNFED);
    expect(t.ticked()).toEqual([]);
    expect(t.sim.pendingCount(), 'dropped at the pause (SP7e spec §12.4)').toBe(0);
    // What a `simResume` after it does is the Apply's cases' (§8.3); the water is put back by hand.
    t.handler.stop();
    restore(p);
  });

  test('the ticks after a `view` far away forget the classifier\'s notes on the columns left behind (SP7e spec §9.7)', () => {
    const t = fresh();
    t.send(resume);
    t.perm.prepare(...C, Infinity);
    expect(t.perm.columns().length, 'the notes of C and its neighbours').toBeGreaterThanOrEqual(9);
    t.send({ type: 'view', seq: 1, cx: C[0] + 40, cz: C[1], simDistance: 2 });
    // At most 4 columns a tick, and a walk's reach is the 9 × 9.
    for (let n = 0; n < 21; n++) t.sim.tick();
    expect(Array.from(t.perm.columns())).toEqual([]);
    t.handler.stop();
  });

  test('view answers viewed with its seq', () => {
    const t = fresh();
    t.send({ type: 'view', seq: 7, cx: C[0], cz: C[1], simDistance: 4 });
    expect(t.got).toEqual([{ type: 'viewed', seq: 7 }]);
    t.send({ type: 'view', seq: 8, cx: C[0] + 40, cz: C[1], simDistance: 2 });
    expect(t.got).toEqual([{ type: 'viewed', seq: 7 }, { type: 'viewed', seq: 8 }]);
  });

  test('a throw in a tick is an INTERNAL error reply and latches', () => {
    const t = fresh();
    const s = vi.mocked(attachStore).mock.results.at(-1)!.value as VoxelStore;
    const p = spot(8, 8);
    t.send(resume);
    place(t, p);
    t.got.length = 0;
    // The tick's commit opens C's writer (`reopenPublished`): it throws once.
    const spy = vi.spyOn(s, 'reopenPublished').mockImplementationOnce(() => {
      throw new TypeError('injected writer bug');
    });
    t.clock.advance(250);
    expect(spy).toHaveBeenCalled();
    expect(t.got).toEqual([{ type: 'error', jobId: null, epoch: null, code: 'INTERNAL', message: 'injected writer bug' }]);
    // The commit rolled back, the loop stopped and the handler latched: the next batch writes nothing.
    expect(valueAt(store, ...p)).toBe(UNFED);
    expect(t.clock.pending).toBe(0);
    t.send(edits(set(...p, val(AIR), UNFED)));
    expect([(t.got[1] as ErrorMsg).code, (t.got[1] as ErrorMsg).message]).toEqual(['INTERNAL', 'the sim failed earlier (INTERNAL: injected writer bug): nothing written']);
    spy.mockRestore();
    restore(p);
  });

  test('a throw out of onTick (the post) is an INTERNAL error reply and latches, as a throw in a tick (SP7c §4.5; Task 24\'s review m1)', () => {
    const t = fresh();
    const p = spot(8, 8);
    t.send(resume);
    place(t, p);
    t.got.length = 0;
    // The recede's tick posts its `ticked` at once (`onTick`); building it reads `parkedCount`, which throws once.
    const spy = vi.spyOn(t.sim, 'parkedCount').mockImplementationOnce(() => {
      throw new TypeError('injected post bug');
    });
    t.clock.advance(250);
    expect(spy).toHaveBeenCalled();
    expect(valueAt(store, ...p), 'the tick ran').toBe(val(AIR));
    // The error reply posts the pending `ticked` first (D23), then latches: the loop stopped.
    expect(t.got.map((m) => m.type)).toEqual(['ticked', 'error']);
    expect(t.got[1]).toEqual({ type: 'error', jobId: null, epoch: null, code: 'INTERNAL', message: 'injected post bug' });
    expect(t.clock.pending).toBe(0);
    t.send(edits(set(...p, UNFED, val(AIR))));
    expect([(t.got[2] as ErrorMsg).code, (t.got[2] as ErrorMsg).message]).toEqual(['INTERNAL', 'the sim failed earlier (INTERNAL: injected post bug): nothing written']);
    spy.mockRestore();
  });

  test('simResume with params the schema refuses is BAD_PARAMS', () => {
    const t = fresh();
    t.send({ type: 'simResume', seedText: '42', params: {} });
    expect(t.got).toHaveLength(1);
    const e = t.got[0] as ErrorMsg;
    expect([e.type, e.jobId, e.code]).toEqual(['error', null, 'BAD_PARAMS']);
    // It latches: a batch is refused and nothing ticks.
    t.send(edits(set(...spot(8, 8), UNFED, val(AIR))));
    expect((t.got[1] as ErrorMsg).code).toBe('INTERNAL');
    expect(t.clock.pending).toBe(0);
  });

  test('stop() ends the loop\'s timers', () => {
    const t = fresh();
    const a = spot(0, 8);
    const b = spot(15, 8);
    t.send(resume);
    place(t, a);
    t.got.length = 0;
    // At 300 ms b's recede (placed after a's at 250, brought to tick 6 by `soon`) waits for its post: the loop's timer
    // and the post's are armed.
    t.clock.advance(250);
    place(t, b);
    soon(t, b);
    t.got.length = 0;
    t.clock.advance(50);
    expect(t.ticked()).toHaveLength(0);
    expect(t.clock.pending).toBe(2);
    t.handler.stop();
    expect(t.clock.pending).toBe(0);
    t.clock.advance(1000);
    expect(t.got).toHaveLength(0);
  });

  test('an accepted batch invalidates the kept drain grids it reaches: the next tick sees a pasted block (rulings R16)', () => {
    // A stone trough high over C, lx 2 … 7 at lz 8, holding 2/8 of water at lx 2 and 1/8 at the others, its floor open
    // under lx 7: along the drain map lx 2 passes an eighth on (the hole lies past the search's 4 blocks). Laid through
    // a handler that never resumes, so nothing is scheduled before the pastes.
    const Y = 300;
    const at = (lx: number, y = Y, lz = 8): [number, number, number] => [16 * C[0] + lx, y, 16 * C[1] + lz];
    const thin = (n: number): number => val(AIR, packFluid(FLUID_WATER, 8 - n, false, false, true));
    const hole = at(7, Y - 1);
    const stones = [at(1), at(8), at(7, Y - 2)];
    for (let lx = 2; lx <= 7; lx++) {
      stones.push(at(lx, Y, 7), at(lx, Y, 9));
      if (lx < 7) stones.push(at(lx, Y - 1));
    }
    const waters = [2, 3, 4, 5, 6, 7].map((lx) => at(lx));
    const layer = createMemorySimHandler();
    expect(call(layer, { type: 'attach', handles: store.handles(), thread: 15 }).msg).toEqual({ type: 'attached' });
    const lay = [...stones.map((p) => set(...p, val(STONE), val(AIR))), ...waters.map((p, i) => set(...p, thin(i === 0 ? 2 : 1), val(AIR)))];
    expect((call(layer, edits(...lay)).msg as EditedMsg).refused).toBeNull();
    layer.drain();
    const t = fresh();
    const paste = (...es: ReturnType<typeof set>[]): void => {
      const n = t.got.length;
      t.send(edits(...es.map((e) => ({ ...e, still: true }))));
      expect((t.got[n] as EditedMsg).refused, JSON.stringify(t.got[n])).toBeNull();
    };
    /** One evaluation of p (scheduled straight into the engine, the loop woken by a `view` centred on C). */
    const evaluate = (seq: number, p: [number, number, number]): void => {
      t.sim.schedule(...p, 1);
      t.send({ type: 'view', seq, cx: C[0], cz: C[1], simDistance: 4 });
      t.clock.advance(50);
    };
    t.send(resume);
    // lx 5 has nowhere to move its eighth, but its evaluation builds the layer's grid, the hole its opening.
    evaluate(1, at(5));
    expect([valueAt(store, ...at(5)), t.sim.pendingCount()]).toEqual([thin(1), 0]);
    // The hole pasted over: lx 2, evaluated too (the paste wakes only the hole's 7 voxels), has nothing to run to. With
    // the grid kept from before it would pass an eighth on.
    paste(set(...hole, val(STONE), val(AIR)));
    evaluate(2, at(2));
    t.clock.advance(1000);
    expect([...waters.map((p) => valueAt(store, ...p)), t.sim.pendingCount()]).toEqual([thin(2), thin(1), thin(1), thin(1), thin(1), thin(1), 0]);
    // Cut open again, it runs out.
    paste(set(...hole, val(AIR), val(STONE)));
    t.clock.advance(5000);
    expect(waters.reduce((n, p) => n + volumeOf(valueAt(store, ...p) & 0xFF), 0), 'of the 7 eighths laid').toBeLessThan(7);
    t.handler.stop();
    // The water that ran out below, over the columns round C.
    const spilt: Array<[number, number, number]> = [];
    for (let y = Y - 60; y < Y; y++) {
      for (let lz = -16; lz < 32; lz++) for (let lx = -16; lx < 32; lx++) if (hasFluid(valueAt(store, ...at(lx, y, lz)) & 0xFF)) spilt.push(at(lx, y, lz));
    }
    restore(...stones, ...waters, hole, ...spilt);
  });

  /** A solid voxel of C (`FLUID_MODE` block, no fluid) with a water neighbour, its column's interior (lx, lz 1 … 14). */
  const besideWater = (): [number, number, number] => {
    const [cx, cz] = C;
    for (let y = -63; y < 318; y++) {
      for (let lz = 1; lz < 15; lz++) {
        for (let lx = 1; lx < 15; lx++) {
          const x = 16 * cx + lx;
          const z = 16 * cz + lz;
          const b = store.blockAt(x, y, z);
          if (b === AIR || FLUID_MODE[b] !== FLUID_MODE_BLOCK || store.fluidAt(x, y, z) !== 0) continue;
          for (const [dx, dy, dz] of [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]] as const) {
            if (fluidType(store.fluidAt(x + dx, y + dy, z + dz)) === FLUID_WATER) return [x, y, z];
          }
        }
      }
    }
    throw new Error('no solid voxel beside water in C');
  };
  /** Puts p back to `value` through a handler that never resumes (no tick). */
  const putBack = (p: [number, number, number], value: number): void => {
    const h = createMemorySimHandler();
    expect(call(h, { type: 'attach', handles: store.handles(), thread: 15 }).msg).toEqual({ type: 'attached' });
    expect((call(h, edits(set(...p, value, valueAt(store, ...p)))).msg as EditedMsg).refused).toBeNull();
    expect(valueAt(store, ...p)).toBe(value);
    h.drain();
  };

  test('after `simResume`, a break beside water: `pendingCount()` is 7, each due at `simTick` + 5; a paste on dry land leaves it unchanged', () => {
    const t = fresh();
    const r = besideWater();
    const before = valueAt(store, ...r);
    const pasted = spot(8, 8);
    t.send(resume);
    t.clock.advance(100);
    expect(t.sim.pendingCount()).toBe(0);
    // A click's break (`looseFluid`, SP7c §6.2): the handler's `written` schedules the voxel and its 6 neighbours.
    t.send(edits({ ...set(...r, val(AIR), before), looseFluid: true }));
    expect((t.got.at(-1) as EditedMsg).refused).toBeNull();
    expect(t.sim.pendingCount()).toBe(7);
    const ticks = t.sim.ticksOf(C[0], C[1]);
    expect(ticks.length).toBe(7);
    for (const k of ticks) expect(k.dueOffset, `due at simTick ${t.sim.simTick} + 5`).toBe(5);
    // A paste with no fluid near it (SP7e spec §6.2) schedules nothing.
    t.send(edits({ ...set(...pasted, val(STONE), val(AIR)), still: true }));
    expect((t.got.at(-1) as EditedMsg).refused).toBeNull();
    expect(t.sim.pendingCount()).toBe(7);
    t.handler.stop();
    putBack(r, before);
    restore(pasted);
  });

  test('cut a box while water runs through it: accepted, the reply names the water that was there, and the cut wakes the water round it (SP7e spec §6.1)', () => {
    const t = fresh();
    const r = besideWater();
    const before = valueAt(store, ...r);
    t.send(resume);
    t.send(edits({ ...set(...r, val(AIR), before), looseFluid: true }));
    expect((t.got.at(-1) as EditedMsg).refused).toBeNull();
    // What the page reads for its cut; then the water comes, before the cut does.
    const read = valueAt(store, ...r);
    expect(read).toBe(val(AIR));
    for (let k = 0; k < 20 && valueAt(store, ...r) === read; k++) t.clock.advance(50);
    const came = valueAt(store, ...r);
    expect(fluidType(came & 0xFF), 'water within 1 s').toBe(FLUID_WATER);
    // The ticks of its coming run out, so what is pending after the cut is the cut's.
    t.clock.advance(1000);
    expect([valueAt(store, ...r), t.sim.pendingCount()]).toEqual([came, 0]);
    t.send(edits({ ...set(...r, val(AIR), read), still: true, tool: true }));
    const cut = t.got.at(-1) as EditedMsg;
    expect([cut.refused, [...cut.prev], [...cut.next]]).toEqual([null, [came], [val(AIR)]]);
    expect(valueAt(store, ...r)).toBe(val(AIR));
    expect(t.sim.pendingCount()).toBeGreaterThan(0);
    t.handler.stop();
    putBack(r, before);
  });

  test('an edit wakes what its drop search reaches, across the column\'s border too, and both columns are saved; pasted, the same edit wakes the same (SP7f spec §7.4; SP7e spec §6.1)', async () => {
    // High over C, at y 300: permanent water without bit 7 round lx 12, lz 8, its 113 voxels within 7 blocks, on a stone
    // floor at y 299, all laid through a handler that never resumes. The edit opens the floor at lx 13, two blocks inside
    // the border (lx 15).
    const Y = 300;
    const at = (lx: number, y: number, lz: number): [number, number, number] => [16 * C[0] + lx, y, 16 * C[1] + lz];
    const waters: Array<[number, number, number]> = [];
    const floor: Array<[number, number, number]> = [];
    const lay: unknown[] = [];
    for (let lz = 1; lz <= 15; lz++) {
      for (let lx = 5; lx <= 19; lx++) {
        const m = Math.abs(lx - 12) + Math.abs(lz - 8);
        if (m > 7) continue;
        floor.push(at(lx, Y - 1, lz));
        waters.push(at(lx, Y, lz));
        lay.push(set(...at(lx, Y - 1, lz), val(STONE), val(AIR)), set(...at(lx, Y, lz), val(AIR, packFluid(FLUID_WATER, m)), val(AIR)));
      }
    }
    expect(waters).toHaveLength(113);
    const layer = createMemorySimHandler();
    expect(call(layer, { type: 'attach', handles: store.handles(), thread: 15 }).msg).toEqual({ type: 'attached' });
    expect((call(layer, edits(...lay)).msg as EditedMsg).refused).toBeNull();
    layer.drain();
    const hole = at(13, Y - 1, 8);
    const east: [number, number] = [C[0] + 1, C[1]];
    // Pasted (`still`) in an engine of its own, which runs no tick; then the floor is closed again.
    const p = fresh();
    p.send(edits({ ...set(...hole, val(AIR), val(STONE)), still: true }));
    expect((p.got.at(-1) as EditedMsg).refused).toBeNull();
    const pasted = [p.sim.ticksOf(...C), p.sim.ticksOf(...east)];
    p.handler.stop();
    putBack(hole, val(STONE));

    const kv = createMemoryKV();
    const t = fresh(kv);
    t.send(loadMsg(1, 'ww1', { flushSeq: 0 }));
    await vi.waitFor(() => expect(t.got.map((m) => m.type)).toEqual(['loaded']), { timeout: 2000 });
    t.send(resume);
    // Clicked: the hole and its 6 neighbours, 7; the 41 voxels of water within 4 blocks of it are all wet, so their sides
    // are the 61 within 5 blocks, one of them the voxel over the hole. Of those, x ≥ 16 (3 blocks and more east) holds
    // 5 + 3 + 1 = 9.
    t.send(edits({ ...set(...hole, val(AIR), val(STONE)), looseFluid: true }));
    expect((t.got.at(-1) as EditedMsg).refused).toBeNull();
    expect([t.sim.pendingCount(), t.sim.ticksOf(...C).length, t.sim.ticksOf(...east).length]).toEqual([7 + 61 - 1, 58, 9]);
    expect(pasted, 'pasted, the same voxels').toEqual([t.sim.ticksOf(...C), t.sim.ticksOf(...east)]);
    // Saved before any tick, both columns go, the eastern one with its ticks alone.
    t.send({ type: 'flush', id: 2, state: { ...stateOf('ww1'), flushSeq: 0 }, history: null });
    await vi.waitFor(() => expect(t.got.at(-1)!.type).toBe('flushed'), { timeout: 2000 });
    const stored = new Map((kv.dump('diffs') as Array<[readonly [string, number], Uint8Array]>).map(([k, b]) => [k[1], decodeColumnDiff(b, todayStateTable().length)]));
    expect(sortedKeys(stored.keys())).toEqual(sortedKeys([colKey(...C), colKey(...east)]));
    expect([stored.get(colKey(...C))!.ticks.length, stored.get(colKey(...east))!.ticks.length]).toEqual([58, 9]);
    expect(stored.get(colKey(...east))!.diff.sy).toHaveLength(0);
    t.handler.stop();
    restore(...waters, ...floor);
  });

  test('water let into a corridor takes its torch out, and the light goes with it (SP7e spec §6.5)', () => {
    // Three voxels of a corridor in rock, the torch at the east end.
    const [x, y, z] = rock();
    const cells = [-1, 0, 1].map((dx): [number, number, number] => [x + dx, y, z]);
    const was = cells.map((c) => valueAt(store, ...c));
    const layer = createMemorySimHandler();
    expect(call(layer, { type: 'attach', handles: store.handles(), thread: 15 }).msg).toEqual({ type: 'attached' });
    const lay = (...es: unknown[]): void => { expect((call(layer, edits(...es)).msg as EditedMsg).refused).toBeNull(); };
    lay(...cells.map((c, i) => set(...c, val(i === 2 ? TORCH : AIR), was[i]!)));
    const torch = cells[2]!;
    const lit = store.lightAt(...torch);
    expect(lit & 15, 'the torch lights its voxel').toBe(14);
    const t = fresh();
    t.send(resume);
    t.send(edits({ ...set(...cells[0]!, val(AIR, WATER_SOURCE | FLUID_FINITE), val(AIR)), looseFluid: true }));
    expect((t.got[0] as EditedMsg).refused).toBeNull();
    expect(valueAt(store, ...torch)).toBe(val(TORCH));
    // Up to the tick at which the water comes, which its `ticked` carries.
    for (let k = 0; k < 40 && valueAt(store, ...torch) === val(TORCH); k++) {
      t.got.length = 0;
      t.clock.advance(50);
    }
    const came = valueAt(store, ...torch);
    expect([came >> 8, fluidType(came & 0xFF)], 'air with water').toEqual([AIR, FLUID_WATER]);
    expect(store.lightAt(...torch)).not.toBe(lit);
    t.clock.advance(SIM_POST_MS);
    expect(t.ticked().flatMap((m) => [...m.dirty])).toContain(colKey(...C));
    const problems: string[] = [];
    expect(freshLightMismatches(store, [colKey(...C)], (m) => problems.push(m), 'washed torch'), problems.slice(0, 5).join('\n')).toBe(0);
    t.handler.stop();
    lay(...cells.map((c, i) => set(...c, was[i]!, valueAt(store, ...c))));
    layer.drain();
  });

  test('water and lava pasted side by side turn to rock; the undo, the redo, and a cut with its undo are taken through the rock, and all of it comes to rest (SP7e spec §6.3, §10)', () => {
    // High over C, at y 300: a stone tray of 5 × 1 × 3 (lx 4 … 8, lz 7 … 9) inside a rim, laid by the engine's own edits.
    type Cell = readonly [x: number, y: number, z: number];
    const [x0, z0] = [16 * C[0], 16 * C[1]];
    const box = [x0 + 4, 300, z0 + 7, x0 + 9, 301, z0 + 10] as const;
    const tray: Cell[] = [...voxels(box)];
    const stone: Cell[] = [...voxels([x0 + 3, 299, z0 + 6, x0 + 10, 301, z0 + 11])].filter((c) => !tray.some((p) => p.join() === c.join()));
    const lava = tray.filter(([x]) => x === x0 + 5);
    const water = tray.filter(([x]) => x === x0 + 6);
    const six = [...lava, ...water];
    const read = (cells: readonly Cell[]): number[] => cells.map((c) => valueAt(store, ...c));
    const contacts = (): number => contactsLeft({ value: (x, y, z) => valueAt(store, x, y, z) }, box);
    const kinds = (): number[] => read(six).map((v) => fluidType(v & 0xFF));
    const BOTH = [FLUID_LAVA, FLUID_LAVA, FLUID_LAVA, FLUID_WATER, FLUID_WATER, FLUID_WATER];
    const t = fresh();
    t.send(resume);
    const send = (...es: unknown[]): EditedMsg => {
      const n = t.got.length;
      t.send(edits(...es));
      const r = t.got.slice(n).find((m) => m.type === 'edited') as EditedMsg;
      expect(r.refused).toBeNull();
      return r;
    };
    /** The tray's eighths of `type`. */
    const eighths = (type: number): number => read(tray).reduce((n, v) => n + (fluidType(v & 0xFF) === type ? volumeOf(v & 0xFF) : 0), 0);
    /** What the engine counts as gone: water absorbed, evaporated or turned to stone; lava absorbed. */
    const gone = (): number[] => [t.sim.absorbed, t.sim.evaporated, t.sim.waterPetrified, t.sim.absorbedLava];
    /**
     * Runs to rest, where nothing can react and rock is there; rock and water do not wake each other for ever. The water
     * is what it was, and `hardened` eighths of lava, all there was, turned to rock.
     */
    const settle = (rock: boolean, hardened: number): void => {
      const from = t.sim.simTick;
      const [water0, hardened0, gone0] = [eighths(FLUID_WATER), t.sim.lavaHardened, gone()];
      expect(eighths(FLUID_LAVA)).toBe(hardened);
      while (t.sim.pendingCount() > 0 && t.sim.simTick - from < 2000) t.clock.advance(50);
      expect(t.sim.simTick - from, 'ticks to rest').toBeLessThan(2000);
      expect(t.sim.parkedCount()).toBe(0);
      expect(contacts()).toBe(0);
      expect(read(tray).some((v) => v >> 8 === OBSIDIAN || v >> 8 === COBBLESTONE)).toBe(rock);
      expect([eighths(FLUID_WATER), eighths(FLUID_LAVA), t.sim.lavaHardened - hardened0, gone()], 'water, lava, rock').toEqual([water0, 0, hardened, gone0]);
    };
    /** A tool's step as the page keeps it, and the edits of its undo or redo (`blockHistory.ts`' `editsOf`). */
    interface Step { readonly cells: readonly Cell[]; readonly prev: Uint32Array; readonly next: Uint32Array }
    const back = (cells: readonly Cell[], from: Uint32Array, to: Uint32Array): unknown[] => cells.map(([x, y, z], k) => ({
      x, y, z, ...(to[k] === NO_ENTRY ? { op: 'revert', value: 0 } : { op: 'set', value: to[k] }),
      ...(from[k] === NO_ENTRY ? { expect: 0, generatedExpect: true } : { expect: from[k] }), tool: true,
    }));
    const undo = (s: Step): EditedMsg => send(...back(s.cells, s.next, s.prev).reverse());
    const redo = (s: Step): EditedMsg => send(...back(s.cells, s.prev, s.next));
    const tool = (cells: readonly Cell[], value: (k: number) => number): Step => {
      const now = read(cells);
      const r = send(...cells.map((c, k) => ({ ...set(...c, value(k), now[k]!), still: true, tool: true })));
      return { cells, prev: r.prev, next: r.next };
    };
    const cut = (): Step => tool(tray, () => val(AIR));

    send(...stone.map((c) => ({ ...set(...c, val(STONE), val(AIR)), still: true })));
    const empty = read(six);
    const paste = tool(six, (k) => val(AIR, k < 3 ? LAVA_SOURCE : WATER_SOURCE));
    const pasted = read(six);
    expect([kinds(), contacts()]).toEqual([BOTH, 3]);
    settle(true, 24);
    undo(paste);
    expect(read(six)).toEqual(empty);
    redo(paste);
    expect(read(six), 'the fluids are there again').toEqual(pasted);
    settle(true, 24);

    // The tray cut at rest, its rock and the water left; then the cut undone.
    const rested = read(tray);
    const first = cut();
    expect(read(tray)).toEqual(tray.map(() => val(AIR)));
    settle(false, 0);
    undo(first);
    expect(read(tray)).toEqual(rested);
    settle(true, 0);

    // Cut with the two fluids side by side, before they react: the undo brings both back, and they turn again.
    cut();
    settle(false, 0);
    tool(six, (k) => val(AIR, k < 3 ? LAVA_SOURCE : WATER_SOURCE));
    const second = cut();
    settle(false, 0);
    undo(second);
    expect([read(six), contacts()]).toEqual([pasted, 3]);
    settle(true, 24);
    const problems: string[] = [];
    expect(freshLightMismatches(store, [colKey(...C)], (m) => problems.push(m), 'rock'), problems.slice(0, 5).join('\n')).toBe(0);
    t.handler.stop();
    restore(...[...tray, ...stone].map(([x, y, z]): [number, number, number] => [x, y, z]));
  });

  test('an edit before the first `simResume` is scheduled at once and runs after it', () => {
    const t = fresh();
    const p = spot(8, 8);
    place(t, p);
    expect(t.sim.pendingCount(), 'the voxel and its 6 neighbours').toBe(7);
    for (const k of t.sim.ticksOf(C[0], C[1])) expect(k.dueOffset).toBe(5);
    t.clock.advance(1000);
    expect(valueAt(store, ...p), 'no tick before the first simResume').toBe(UNFED);
    t.send(resume);
    t.clock.advance(249);
    expect(valueAt(store, ...p)).toBe(UNFED);
    t.clock.advance(1);
    expect(valueAt(store, ...p), 'the water recedes at its tick, 5 ticks after the resume').toBe(val(AIR));
    t.handler.stop();
  });

  test('a tick empties column C\'s entries, then an edit refills C: hasEntries(C) true after both messages are handled (§5.1, Spec correction 11)', async () => {
    // The real handler and client in process (`inProcessSimWorker`, messages delivered on the next macrotask), the
    // ticks on the fake clock: §12.5 adds no live-worker sim test to `check`.
    const clock = createFakeClock();
    const handler = createSimHandler({ openKV: async () => createMemoryKV(), clock, searchBudget: Infinity });
    const order: string[] = [];
    const failures: Error[] = [];
    const keys = (a: Float64Array): string => [...a].map((k) => (k === colKey(...C) ? 'C' : k === colKey(...D) ? 'D' : String(k))).sort().join(',');
    const client = createSimClient(() => inProcessSimWorker(handler, () => 0), {
      onFailure: (e) => { failures.push(e); },
      onTicked: (m) => { order.push(`ticked +[${keys(m.entryAdded)}] -[${keys(m.entryRemoved)}]`); },
    });
    const w1 = spot(8, 8, D);
    const w2 = spot(0, 8);
    const stone = spot(8, 8);
    await client.attach(store.handles());
    expect([client.hasEntries(...C), client.hasEntries(...D)], 'both columns entry-free').toEqual([false, false]);
    client.simResume('42', params);
    const placed = async (p: [number, number, number]) => {
      const r = await client.edits([set(...p, UNFED, val(AIR)) as Edit]);
      expect(r.refused).toBeNull();
      order.push(`edited +[${keys(r.entryAdded)}] -[${keys(r.entryRemoved)}]`);
    };
    const sim = vi.mocked(createFluidSim).mock.results.at(-1)!.value as FluidSim;
    await placed(w1);
    // w1 recedes at 250 ms (its grid tick 5) and its ticked is posted at once; w2, placed then and brought to tick 6
    // (an explicit delay: rulings R59 puts an edit's first evaluation on the next grid tick), recedes at 300 ms, within
    // SIM_POST_MS of that post, so its ticked waits: the client still holds C.
    clock.advance(250);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(valueAt(store, ...w1)).toBe(val(AIR));
    expect(order.at(-1)).toBe('ticked +[] -[D]');
    await placed(w2);
    sim.schedule(...w2, 1);
    clock.advance(60);
    expect(valueAt(store, ...w2)).toBe(val(AIR));
    expect(order).toHaveLength(3);
    expect(client.hasEntries(...C), 'the recede not posted yet').toBe(true);
    // A stone edit in C arrives before the window ends: the sim posts the pending ticked first, then the reply.
    const r = await client.edits([set(...stone, val(STONE), val(AIR)) as Edit]);
    order.push(`edited +[${keys(r.entryAdded)}] -[${keys(r.entryRemoved)}]`);
    expect(order).toEqual(['edited +[D] -[]', 'ticked +[] -[D]', 'edited +[C] -[]', 'ticked +[] -[C]', 'edited +[C] -[]']);
    expect(client.hasEntries(...C)).toBe(true);
    expect(client.hasEntries(...D)).toBe(false);
    // And it stays so once everything queued has run (nothing removes C later).
    clock.advance(1000);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(order.slice(5).filter((l) => l.includes('-[C]')), 'no later ticked removes C').toEqual([]);
    expect(client.hasEntries(...C)).toBe(true);
    expect(failures).toEqual([]);
    client.dispose();
    expect(clock.pending, 'the handler stopped with the client').toBe(0);
    restore(stone);
  });

  describe('the step-staged commit at the handler (SP7c §4.2, §5.5; rulings R59, the cases of task 45h)', () => {
    /**
     * An 8/8 finite voxel placed at p on C's floor (spot (8, 8)), under the cap 2: it and its 6 neighbours are due at the
     * grid tick 5 and pop in key order (below, −z, −x, p, +x, +z, above) over ticks 5 … 8, one step; p's own pop (tick 6)
     * shares eighths to its sides (toward the nearest room below, `nearestRoomDirs`), staged until the step's commit at
     * tick 8. Each case stops at 300 ms, after tick 6, the step open.
     */
    const FULL = val(AIR, WATER_SOURCE | FLUID_FINITE);
    /** The values of the 9 × 9 × 9 box around p, and their return through a handler that never resumes (differing ones). */
    const boxAround = (p: readonly [number, number, number]): Array<readonly [number, number, number, number]> => {
      const out: Array<readonly [number, number, number, number]> = [];
      for (let y = p[1] - 4; y <= p[1] + 4; y++) for (let z = p[2] - 4; z <= p[2] + 4; z++) for (let x = p[0] - 4; x <= p[0] + 4; x++) out.push([x, y, z, valueAt(store, x, y, z)]);
      return out;
    };
    const putBack = (box: ReadonlyArray<readonly [number, number, number, number]>): void => {
      const changed = box.filter(([x, y, z, v]) => valueAt(store, x, y, z) !== v);
      if (changed.length === 0) return;
      const h = createMemorySimHandler();
      expect(call(h, { type: 'attach', handles: store.handles(), thread: 15 }).msg).toEqual({ type: 'attached' });
      expect((call(h, edits(...changed.map(([x, y, z, v]) => set(x, y, z, v, valueAt(store, x, y, z))))).msg as EditedMsg).refused).toBeNull();
      for (const [x, y, z, v] of box) expect(valueAt(store, x, y, z)).toBe(v);
      h.drain();
    };
    /** p and its 4 sides on C's floor (spot (8, 8)), each side dry. */
    const cellsAt = (): Array<[number, number, number]> => {
      const p = spot(8, 8);
      const cells: Array<[number, number, number]> = [p, [p[0] - 1, p[1], p[2]], [p[0] + 1, p[1], p[2]], [p[0], p[1], p[2] - 1], [p[0], p[1], p[2] + 1]];
      for (const c of cells.slice(1)) expect(valueAt(store, ...c), 'a dry side').toBe(val(AIR));
      return cells;
    };
    const opened = () => {
      const t = fresh(createMemoryKV(), Infinity, 2);
      const cells = cellsAt();
      const p = cells[0]!;
      const box = boxAround(p);
      t.send(resume);
      t.send(edits(set(...p, FULL, val(AIR))));
      expect((t.got[0] as EditedMsg).refused).toBeNull();
      t.got.length = 0;
      t.clock.advance(300);
      expect([t.sim.simTick, t.sim.stepOpen], 'the step open after tick 6').toEqual([6, true]);
      expect(cells.map((c) => valueAt(store, ...c)), 'staged: the store holds the step\'s start').toEqual([FULL, val(AIR), val(AIR), val(AIR), val(AIR)]);
      expect(t.got, 'nothing posted while the step is open').toEqual([]);
      return { t, p, cells, box };
    };
    /** The finite eighths the store holds at `cells`. */
    const eighths = (cells: ReadonlyArray<readonly [number, number, number]>): number => cells.reduce((n, c) => n + volumeOf(store.fluidAt(...c)), 0);

    test('(a) an edit batch while a step is open commits the step first: the step\'s commit is posted before `edited`, and no later commit overwrites the edit', () => {
      const { t, p, cells, box } = opened();
      // A click at p as the page saw it (8/8): `looseFluid`, so the voxel's fluid having moved since is accepted (D8).
      t.send(edits({ ...set(...p, val(STONE), FULL), looseFluid: true }));
      expect(t.got.map((m) => m.type)).toEqual(['ticked', 'edited']);
      expect((t.got[1] as EditedMsg).refused).toBeNull();
      expect(t.sim.stepOpen).toBe(false);
      // The step's shares reached the store before the stone (p's own eighths went with the click); the stone stays
      // past tick 8, where the open step would have committed its staged value at p over it, and on.
      expect(eighths(cells.slice(1)), 'the step\'s shares committed').toBeGreaterThan(0);
      t.clock.advance(1000);
      expect(valueAt(store, ...p), 'not overwritten by a later commit').toBe(val(STONE));
      t.handler.stop();
      putBack(box);
    });

    test('(b) a flush while a step is open commits the step first: the saved records hold its writes, their eighths the placed 8, and they match the store', async () => {
      const cells = cellsAt();
      const box = boxAround(cells[0]!);
      const kv = createMemoryKV();
      // A loaded world (the flush needs one), then the steps of `opened`.
      const u = fresh(kv, Infinity, 2);
      u.send(loadMsg(++id, 'ws1', { flushSeq: 0 }));
      await vi.waitFor(() => expect(u.got.map((m) => m.type)).toEqual(['loaded']), { timeout: 2000 });
      u.got.length = 0;
      u.send(resume);
      u.send(edits(set(...cells[0]!, FULL, val(AIR))));
      u.got.length = 0;
      u.clock.advance(300);
      expect([u.sim.simTick, u.sim.stepOpen]).toEqual([6, true]);
      const fid = ++id;
      u.send({ type: 'flush', id: fid, state: { ...stateOf('ws1'), flushSeq: 0 }, history: null });
      expect(u.sim.stepOpen, 'closed by the flush').toBe(false);
      await vi.waitFor(() => expect(u.got.some((m) => m.type === 'flushed')).toBe(true), { timeout: 2000 });
      expect(u.got.map((m) => m.type)).toEqual(['ticked', 'flushed']);
      const b = (kv.dump('diffs') as Array<[readonly [string, number], Uint8Array]>).find(([k]) => k[0] === 'ws1' && k[1] === colKey(...C));
      const d = decodeColumnDiff(b![1], todayStateTable().length);
      const saved = entriesOf(d.diff);
      expect(saved.length, 'p and the sides its pop shared into').toBeGreaterThanOrEqual(2);
      let sum = 0;
      for (const [sy, idx, value] of saved) {
        const x = 16 * C[0] + (idx! & 15);
        const y = 16 * sy! - 64 + (idx! >> 8);
        const z = 16 * C[1] + ((idx! >> 4) & 15);
        expect(value, `(${x}, ${y}, ${z})`).toBe(valueAt(store, x, y, z));
        sum += volumeOf(value! & 0xFF);
      }
      expect(sum, 'the eighths conserved across the save').toBe(8);
      expect(eighths(cells)).toBe(8);
      // The ticks saved with them: the step's rest, due at the next tick, and the shares' next evaluations on the grid.
      expect(d.ticks.length).toBeGreaterThan(0);
      u.handler.stop();
      putBack(box);
    });

    test('(c) a `view` while a step is open waits for the step\'s commit (Task 45h\'s review I1): `viewed` follows it at tick 8, the disc set then, while the old disc\'s holds keep its columns', () => {
      const { t, cells, box } = opened();
      const setDisc = vi.spyOn(t.sim, 'setDisc');
      t.send({ type: 'view', seq: 9, cx: C[0] + 40, cz: C[1], simDistance: 2 });
      expect(t.got, 'not answered while the step is open').toEqual([]);
      expect([t.sim.stepOpen, setDisc.mock.calls.length]).toEqual([true, 0]);
      expect(cells.map((c) => valueAt(store, ...c)), 'nothing committed by the view').toEqual([FULL, val(AIR), val(AIR), val(AIR), val(AIR)]);
      t.clock.advance(50);
      expect([t.sim.simTick, t.got.length], 'tick 7: the step still open').toEqual([7, 0]);
      t.clock.advance(50);
      expect(t.sim.simTick).toBe(8);
      expect(t.got.map((m) => m.type), 'the step\'s commit posted, then `viewed`').toEqual(['ticked', 'viewed']);
      expect(t.at.slice(-2)).toEqual([400, 400]);
      expect(t.got[1]).toEqual({ type: 'viewed', seq: 9 });
      expect(setDisc.mock.calls, 'the disc set after the commit').toEqual([[C[0] + 40, C[1], 2]]);
      expect(eighths(cells.slice(1)), 'the shares in the store when `viewed` goes').toBeGreaterThan(0);
      expect(eighths(cells)).toBe(8);
      // Every entry parked outside the new disc: nothing more is written.
      t.clock.advance(1000);
      expect(eighths(cells)).toBe(8);
      expect(t.sim.pendingCount()).toBe(0);
      setDisc.mockRestore();
      t.handler.stop();
      putBack(box);
    });

    test('(b) an autosave flush (`atStepEnd`) and a backup while a step is open wait for its commit (Task 45h\'s review I1): the saves hold whole steps, `flushed` and `backedUp` follow the commit', async () => {
      const cells = cellsAt();
      const box = boxAround(cells[0]!);
      const kv = createMemoryKV();
      const u = fresh(kv, Infinity, 2);
      u.send(loadMsg(++id, 'ws2', { flushSeq: 0 }));
      await vi.waitFor(() => expect(u.got.map((m) => m.type)).toEqual(['loaded']), { timeout: 2000 });
      u.got.length = 0;
      u.send(resume);
      u.send(edits(set(...cells[0]!, FULL, val(AIR))));
      u.got.length = 0;
      u.clock.advance(300);
      expect([u.sim.simTick, u.sim.stepOpen]).toEqual([6, true]);
      const fid = ++id;
      const bid = ++id;
      u.send({ type: 'flush', id: fid, state: { ...stateOf('ws2'), flushSeq: 0 }, history: null, atStepEnd: true });
      u.send({
        type: 'backup', id: bid, newWorld: { ...recordOf('ws2'), id: 'ws2c', name: 'copy', backupOf: 'ws2' }, newId: 'ws2c',
        state: { ...stateOf('ws2'), flushSeq: 0 }, history: historyOf('ws2'),
      });
      expect([u.sim.stepOpen, u.got.length, kv.dump('diffs').length], 'both wait: nothing committed, nothing written').toEqual([true, 0, 0]);
      expect(cells.map((c) => valueAt(store, ...c))).toEqual([FULL, val(AIR), val(AIR), val(AIR), val(AIR)]);
      u.clock.advance(100);
      expect([u.sim.simTick, u.sim.stepOpen], 'the step committed at tick 8').toEqual([8, false]);
      await vi.waitFor(() => expect(u.got.map((m) => m.type)).toEqual(['ticked', 'flushed', 'backedUp']), { timeout: 2000 });
      expect([(u.got[1] as FlushedMsg).ok, (u.got[2] as BackedUpMsg).ok]).toEqual([true, true]);
      for (const w of ['ws2', 'ws2c']) {
        const b = (kv.dump('diffs') as Array<[readonly [string, number], Uint8Array]>).find(([k]) => k[0] === w && k[1] === colKey(...C));
        const d = decodeColumnDiff(b![1], todayStateTable().length);
        let sum = 0;
        for (const [sy, idx, value] of entriesOf(d.diff)) {
          const x = 16 * C[0] + (idx! & 15);
          const y = 16 * sy! - 64 + (idx! >> 8);
          const z = 16 * C[1] + ((idx! >> 4) & 15);
          expect(value, `${w} (${x}, ${y}, ${z}) as the store holds it`).toBe(valueAt(store, x, y, z));
          sum += volumeOf(value! & 0xFF);
        }
        expect(sum, `${w}: the whole step's eighths`).toBe(8);
      }
      u.handler.stop();
      putBack(box);
    });

    test('flushes (`atStepEnd`) and `view`s at every tick leave the run as without them (Task 45h\'s review I1): the box equal tick by tick, so the store changes only at the step\'s commit', async () => {
      const cells = cellsAt();
      const box = boxAround(cells[0]!);
      /** The box's values after each tick from 300 ms to 1,500 ms, with or without the messages after each. */
      const trace = async (messages: boolean): Promise<number[][]> => {
        const u = fresh(createMemoryKV(), Infinity, 2);
        u.send(loadMsg(++id, 'ws3', { flushSeq: 0 }));
        await vi.waitFor(() => expect(u.got.map((m) => m.type)).toEqual(['loaded']), { timeout: 2000 });
        u.send(resume);
        u.send({ type: 'view', seq: 0, cx: C[0], cz: C[1], simDistance: 2 });
        u.send(edits(set(...cells[0]!, FULL, val(AIR))));
        u.clock.advance(250);
        const out: number[][] = [];
        let seq = 0;
        for (let k = 0; k < 25; k++) {
          u.clock.advance(50);
          out.push(box.map(([x, y, z]) => valueAt(store, x, y, z)));
          if (messages) {
            u.send({ type: 'flush', id: ++id, state: { ...stateOf('ws3'), flushSeq: 0 }, history: null, atStepEnd: true });
            u.send({ type: 'view', seq: ++seq, cx: C[0], cz: C[1], simDistance: 2 });
          }
        }
        // The last messages wait for the step open after the last tick (at most a step's ticks).
        u.clock.advance(50 * REVEAL_TICKS_WATER);
        if (messages) {
          await vi.waitFor(() => expect(u.got.filter((m) => m.type === 'flushed')).toHaveLength(25), { timeout: 2000 });
          expect(u.got.filter((m) => m.type === 'viewed'), 'every view answered').toHaveLength(26);
          expect(u.got.filter((m) => m.type === 'error')).toEqual([]);
        }
        u.handler.stop();
        putBack(box);
        return out;
      };
      const plain = await trace(false);
      const messaged = await trace(true);
      const pAt = box.findIndex(([x, y, z]) => x === cells[0]![0] && y === cells[0]![1] && z === cells[0]![2]);
      expect([plain[0]![pAt], plain[1]], 'ticks 6 and 7: the step open, the store as the edit left it').toEqual([FULL, plain[0]]);
      expect(plain[2], 'tick 8: the step committed').not.toEqual(plain[1]);
      for (let k = 0; k < plain.length; k++) expect(messaged[k], `after tick ${6 + k}`).toEqual(plain[k]);
    });

    test('water pasted beside a flood of lava (the review of SP7e, its finding 1): the autosave writes at every tick, and the sim goes on', async () => {
      // A floor of 48 × 48 at y 300, over C and the 8 columns round it, the ones that tick.
      const [X, Y, Z] = [16 * C[0] - 16, 300, 16 * C[1] - 16];
      const boxOf = ([x0, y0, z0]: readonly number[], [w, h, d]: readonly number[]): Array<[number, number, number]> => Array.from(
        { length: w! * h! * d! }, (_, i) => [x0! + (i % w!), y0! + Math.floor(i / (w! * d!)), z0! + (Math.floor(i / w!) % d!)],
      );
      const box = boxOf([X, Y, Z], [48, 14, 48]).map(([x, y, z]) => [x, y, z, valueAt(store, x, y, z)] as const);
      expect(box.every(([, , , v]) => v === val(AIR))).toBe(true);
      const u = fresh(createMemoryKV());
      u.send(loadMsg(++id, 'ws4', { flushSeq: 0 }));
      await vi.waitFor(() => expect(u.got.map((m) => m.type)).toEqual(['loaded']), { timeout: 2000 });
      u.send(resume);
      const paste = (ps: ReadonlyArray<[number, number, number]>, value: number): void => {
        u.send({ type: 'edits', id: ++id, packed: packEdits(ps.map(([x, y, z]): Edit => ({ x, y, z, op: 'set', value, expect: valueAt(store, x, y, z), still: true }))) });
        expect(u.got.at(-1)).toMatchObject({ type: 'edited', id, refused: null });
      };
      paste(boxOf([X, Y, Z], [48, 1, 48]), val(STONE));
      paste(boxOf([X + 1, Y + 1, Z + 8], [24, 4, 24]), val(AIR, packFluid(FLUID_LAVA, 0, false, false, true)));
      u.clock.advance(2000);
      paste(boxOf([X + 25, Y + 1, Z + 12], [16, 8, 16]), val(AIR, packFluid(FLUID_WATER, 0, false, false, true)));
      for (let k = 0; k < 20; k++) {
        u.clock.advance(50);
        u.send({ type: 'flush', id: ++id, state: { ...stateOf('ws4'), flushSeq: 0 }, history: null, atStepEnd: true });
      }
      u.clock.advance(50 * REVEAL_TICKS_WATER);
      expect(u.got.filter((m) => m.type === 'error')).toEqual([]);
      await vi.waitFor(() => expect(u.got.filter((m) => m.type === 'flushed')).toHaveLength(20), { timeout: 2000 });
      expect(u.got.filter((m) => m.type === 'flushed').every((m) => (m as FlushedMsg).ok)).toBe(true);
      paste([[X + 47, Y + 9, Z]], val(STONE));
      u.handler.stop();
      putBack(box);
    });

    test('an edit batch behind a waiting `view` commits the step first, then runs the `view`, then itself: `ticked`, `viewed`, `edited` in that order', () => {
      const { t, p, box } = opened();
      t.send({ type: 'view', seq: 3, cx: C[0], cz: C[1], simDistance: 2 });
      expect(t.got).toEqual([]);
      t.send(edits({ ...set(...p, val(STONE), FULL), looseFluid: true }));
      expect(t.got.map((m) => m.type)).toEqual(['ticked', 'viewed', 'edited']);
      expect((t.got[2] as EditedMsg).refused).toBeNull();
      expect(t.sim.stepOpen).toBe(false);
      t.handler.stop();
      putBack(box);
    });

    test('a step kept open past REVEAL_TICKS_WATER loop ticks (held ticks) is committed then, and the waiting `view` answered: no wait is longer', () => {
      const { t, cells, box } = opened();
      t.send({ type: 'view', seq: 5, cx: C[0], cz: C[1], simDistance: 2 });
      const held = vi.spyOn(t.sim, 'tick').mockImplementation(() => ({ updates: 0, deferred: 0, parked: 0, storeFullDefers: 0, changed: 0, staged: 4, held: true }));
      t.clock.advance(50 * (REVEAL_TICKS_WATER - 1));
      expect([held.mock.calls.length, t.got.length, t.sim.stepOpen]).toEqual([REVEAL_TICKS_WATER - 1, 0, true]);
      t.clock.advance(50);
      expect(held.mock.calls.length).toBe(REVEAL_TICKS_WATER);
      expect(t.got.map((m) => m.type), 'committed at the bound, then `viewed`').toEqual(['ticked', 'viewed']);
      expect(t.sim.stepOpen).toBe(false);
      expect(eighths(cells)).toBe(8);
      held.mockRestore();
      t.handler.stop();
      putBack(box);
    });

    test('a latch while messages wait answers them at once, and commits nothing: `viewed` with the disc unchanged, the store as at the step\'s start (Task 45h\'s review m1)', () => {
      const { t, cells, box } = opened();
      const setDisc = vi.spyOn(t.sim, 'setDisc');
      t.send({ type: 'view', seq: 6, cx: C[0] + 40, cz: C[1], simDistance: 2 });
      const tick = vi.spyOn(t.sim, 'tick').mockImplementation(() => { throw new Error('boom'); });
      t.clock.advance(50);
      expect(t.got.map((m) => m.type)).toEqual(['error', 'viewed']);
      expect(t.got[1]).toEqual({ type: 'viewed', seq: 6 });
      expect(setDisc).not.toHaveBeenCalled();
      // A later view after the latch: answered, no disc change (`setDisc` would commit the half-evaluated step).
      t.send({ type: 'view', seq: 7, cx: C[0] + 40, cz: C[1], simDistance: 2 });
      expect(t.got.at(-1)).toEqual({ type: 'viewed', seq: 7 });
      expect(setDisc).not.toHaveBeenCalled();
      expect(cells.map((c) => valueAt(store, ...c))).toEqual([FULL, val(AIR), val(AIR), val(AIR), val(AIR)]);
      tick.mockRestore();
      setDisc.mockRestore();
      t.handler.stop();
      putBack(box);
    });

    test('(e) a `simPause` while a step is open commits it, then nothing ticks; `stop()` while one is open writes nothing more (the staged writes go with the engine)', () => {
      const a = opened();
      a.t.send({ type: 'simPause' });
      expect(a.t.sim.stepOpen).toBe(false);
      expect(eighths(a.cells.slice(1)), 'committed at the pause').toBeGreaterThan(0);
      expect(eighths(a.cells)).toBe(8);
      const at = a.t.sim.simTick;
      a.t.clock.advance(1000);
      expect(a.t.sim.simTick, 'paused').toBe(at);
      a.t.handler.stop();
      putBack(a.box);
      const b = opened();
      b.t.handler.stop();
      b.t.clock.advance(1000);
      expect(b.cells.map((c) => valueAt(store, ...c)), 'the store as at the step\'s start').toEqual([FULL, val(AIR), val(AIR), val(AIR), val(AIR)]);
      expect(b.t.got).toEqual([]);
      putBack(b.box);
    });
  });

  describe('the simulation distance (SP7c §5.1, §5.2, §7, D9; Spec corrections 4, 11)', () => {
    test('after `view(far)` posted while ticks are pending, `viewed` is posted before the next tick, and the next tick writes nothing and parks every entry (`parked` = the pending count)', () => {
      const t = fresh();
      const p = spot(8, 8);
      t.send(resume);
      place(t, p);
      t.got.length = 0;
      // Two ticks run (50 and 100 ms); the water and its 6 neighbours, all in C, are due at the fifth.
      t.clock.advance(100);
      const pending = t.sim.pendingCount();
      expect([pending, t.sim.simTick]).toEqual([7, 2]);
      t.send({ type: 'view', seq: 1, cx: C[0] + 40, cz: C[1], simDistance: 2 });
      // Answered at once, no tick between: the sim re-parked by the new disc first (`setDisc`), every entry parked.
      expect(t.got).toEqual([{ type: 'viewed', seq: 1 }]);
      expect(t.sim.simTick).toBe(2);
      expect([t.sim.pendingCount(), t.sim.parkedCount()]).toEqual([0, pending]);
      expect(Array.from(t.sim.parkedColumns())).toEqual([colKey(...C)]);
      // The next tick (the loop's timer, armed before the view) writes nothing, and its post, empty, says that the queue is
      // empty too; then the loop sleeps.
      t.clock.advance(50);
      expect(t.sim.simTick).toBe(3);
      expect(valueAt(store, ...p)).toBe(UNFED);
      expect(t.got).toHaveLength(2);
      expect(t.ticked().map((m) => [m.dirty.length, m.pending, m.parked])).toEqual([[0, 0, pending]]);
      expect(t.sim.parkedCount()).toBe(pending);
      expect(t.clock.pending).toBe(0);
      t.handler.stop();
      restore(p);
    });

    test('a pending `ticked` goes before `viewed`', () => {
      const t = fresh();
      const a = spot(0, 8);
      const b = spot(15, 8);
      t.send(resume);
      place(t, a);
      t.got.length = 0;
      // a recedes at 250 ms and is posted at once; b (placed then, brought to tick 6 by `soon`) recedes at 300 ms,
      // within SIM_POST_MS of that post, so it waits.
      t.clock.advance(250);
      expect(t.ticked()).toHaveLength(1);
      place(t, b);
      soon(t, b);
      t.got.length = 0;
      t.clock.advance(50);
      expect(valueAt(store, ...b)).toBe(val(AIR));
      t.clock.advance(10);
      t.send({ type: 'view', seq: 4, cx: C[0], cz: C[1], simDistance: 2 });
      expect(t.got.map((m) => m.type)).toEqual(['ticked', 'viewed']);
      expect([...t.ticked()[0]!.dirty]).toContain(colKey(C[0] + 1, C[1]));
      expect(t.got[1]).toEqual({ type: 'viewed', seq: 4 });
      // Nothing more changes; the queue's end is posted, empty.
      t.clock.advance(1000);
      expect(t.got).toHaveLength(3);
      expect([t.ticked()[1]!.dirty.length, t.ticked()[1]!.pending]).toEqual([0, 0]);
      t.handler.stop();
    });

    test('with parked ticks inside the disc and an empty heap, the loop keeps waking until the column is Published, then the ticks resume at their remaining delay', () => {
      const t = fresh();
      const s = vi.mocked(attachStore).mock.results.at(-1)!.value as VoxelStore;
      const p = spot(8, 8);
      const E = [C[0] + 1, C[1]] as const;
      t.send(resume);
      place(t, p);
      t.got.length = 0;
      // Two ticks run: the 7 entries are due 3 ticks on, at the grid tick 5.
      t.clock.advance(100);
      // E, in C's 3 × 3, stops being Published (the store's view-free test, as the engine reads it).
      const publishedAt = s.publishedAt.bind(s);
      const spy = vi.spyOn(s, 'publishedAt').mockImplementation((bx, bz) => (bx >> 4 === E[0] && bz >> 4 === E[1] ? false : publishedAt(bx, bz)));
      // A view away parks the entries with their remaining 3 ticks; the view back brings C inside, where it may not tick:
      // they re-enter the heap at simTick + 3 (§7: a column entering the disc), run down and park at their pop at tick 5
      // with 0 (so a save and reload there resume them at the same tick, §8.1, §10). Their trailer offset counts from the
      // last multiple of 30, 0 (R-b): 5.
      t.send({ type: 'view', seq: 1, cx: C[0] + 40, cz: C[1], simDistance: 2 });
      t.send({ type: 'view', seq: 2, cx: C[0], cz: C[1], simDistance: 2 });
      expect(t.got).toEqual([{ type: 'viewed', seq: 1 }, { type: 'viewed', seq: 2 }]);
      expect([t.sim.pendingCount(), t.sim.parkedCount()]).toEqual([7, 0]);
      expect(t.sim.ticksOf(...C).map((k) => k.dueOffset)).toEqual(new Array(7).fill(5));
      t.clock.advance(150);
      expect([t.sim.simTick, t.sim.pendingCount(), t.sim.parkedCount()]).toEqual([5, 0, 7]);
      expect(t.sim.ticksOf(...C).map((k) => k.dueOffset)).toEqual(new Array(7).fill(0));
      expect(t.sim.nextDue(), 'a parked column inside the disc keeps the loop awake').toBe(t.sim.simTick + 1);
      // The heap empty, the loop keeps waking, one tick per 50 ms, while C waits for E.
      for (let i = 0; i < 10; i++) {
        t.clock.advance(50);
        expect(t.clock.pending, 'the loop\'s timer re-armed').toBe(1);
      }
      expect(t.sim.simTick).toBe(15);
      expect(valueAt(store, ...p)).toBe(UNFED);
      expect(t.sim.parkedCount()).toBe(7);
      // Nothing changed: the one post, empty, says that the queue is empty (its entries wait, parked).
      expect(t.ticked().map((m) => [m.dirty.length, m.pending, m.parked])).toEqual([[0, 0, 7]]);
      // E Published again: the next tick's start (§4.4: within one tick) re-queues C's entries at simTick + their
      // remaining 0, so the water recedes in that tick, 16.
      spy.mockRestore();
      t.clock.advance(50);
      expect([t.sim.simTick, t.sim.parkedCount()]).toEqual([16, 0]);
      expect(valueAt(store, ...p)).toBe(val(AIR));
      t.handler.stop();
    });

    test('with nothing parked inside the disc and an empty heap, the fake clock schedules no timer', () => {
      const t = fresh();
      const p = spot(8, 8);
      t.send(resume);
      t.send({ type: 'view', seq: 1, cx: C[0], cz: C[1], simDistance: 2 });
      expect(t.clock.pending, 'nothing pending or parked').toBe(0);
      place(t, p);
      expect(t.clock.pending).toBe(1);
      // Every entry parked outside the disc: the timer armed before the view runs one empty tick, then none is armed.
      t.send({ type: 'view', seq: 2, cx: C[0] + 40, cz: C[1], simDistance: 2 });
      t.clock.advance(50);
      expect([t.sim.pendingCount(), t.sim.parkedCount(), t.sim.nextDue()]).toEqual([0, 7, -1]);
      expect(t.clock.pending).toBe(0);
      t.clock.advance(1000);
      expect(t.clock.pending).toBe(0);
      expect(t.sim.simTick).toBe(1);
      // Another view that brings no parked column in arms nothing either.
      t.send({ type: 'view', seq: 3, cx: C[0] - 40, cz: C[1], simDistance: 2 });
      expect(t.clock.pending).toBe(0);
      // The empty tick posted, with no column in it, that the queue is empty.
      expect(t.got.map((m) => m.type)).toEqual(['viewed', 'edited', 'viewed', 'ticked', 'viewed']);
      expect(t.ticked().map((m) => [m.dirty.length, m.pending, m.parked])).toEqual([[0, 0, 7]]);
      expect(valueAt(store, ...p)).toBe(UNFED);
      t.handler.stop();
      restore(p);
    });

    /** A batch of exact sets: each voxel to `value(x, y, z)`, expecting its current value. */
    const setsTo = (ps: ReadonlyArray<readonly [number, number, number]>, value: (x: number, y: number, z: number) => number): Edit[] =>
      ps.map(([x, y, z]) => set(x, y, z, value(x, y, z), valueAt(store, x, y, z)) as Edit);
    /** Puts each voxel of `saved` back to its value through a handler that never resumes (no tick). */
    const putBackAll = (saved: ReadonlyArray<readonly [number, number, number, number]>): void => {
      const h = createMemorySimHandler();
      expect(call(h, { type: 'attach', handles: store.handles(), thread: 15 }).msg).toEqual({ type: 'attached' });
      const r = call(h, edits(...saved.map(([x, y, z, v]) => set(x, y, z, v, valueAt(store, x, y, z))))).msg as EditedMsg;
      expect(r.refused).toBeNull();
      for (const [x, y, z, v] of saved) expect(valueAt(store, x, y, z)).toBe(v);
      h.drain();
    };
    /** A solid voxel: a fluid-blocking block holding no fluid. */
    const solid = (x: number, y: number, z: number): boolean => {
      const b = store.blockAt(x, y, z);
      return b !== AIR && FLUID_MODE[b] === FLUID_MODE_BLOCK && store.fluidAt(x, y, z) === 0;
    };
    /** The in-process sim (the real client over the real handler on a fake clock) and what it posted unasked. */
    const inProcess = (onTicked: (m: TickedMsg) => void = () => {}) => {
      const clock = createFakeClock();
      const handler = createSimHandler({ openKV: async () => createMemoryKV(), clock, searchBudget: Infinity });
      const failures: Error[] = [];
      const client = createSimClient(() => inProcessSimWorker(handler, () => 0), { onFailure: (e) => { failures.push(e); }, onTicked });
      return { clock, client, failures };
    };
    const FINITE_FULL = val(AIR, WATER_SOURCE | FLUID_FINITE);

    test('at RD 4 with the simulation distance 2, a finite pool draining through its floor for 200 ticks writes only into Published columns', async () => {
      // A 6 × 6 × 2 pocket dug 4 blocks under C's surface, its floor's 1-voxel hole over a dug 1 × 1 × 6 shaft, all in
      // solid ground (the first such place in C, scanned). The page's sim distance at RD 4 is 2 (`effectiveSimDistance`).
      let found: { x0: number; z0: number; y0: number } | null = null;
      for (let lz = 1; lz <= 9 && found === null; lz++) {
        for (let lx = 1; lx <= 9 && found === null; lx++) {
          const x0 = 16 * C[0] + lx;
          const z0 = 16 * C[1] + lz;
          let top = Infinity;
          for (let z = z0 - 1; z <= z0 + 6; z++) for (let x = x0 - 1; x <= x0 + 6; x++) top = Math.min(top, store.heightAt('worldSurface', x, z)!);
          // The pocket's layers y0, y0 + 1; 4 blocks of ground over it (the surface block is top − 1); the hole y0 − 1,
          // the shaft y0 − 7 … y0 − 2, under (x0 + 2, z0 + 2).
          const y0 = top - 7;
          let ok = true;
          for (let y = y0 - 8; y <= y0 + 5 && ok; y++) {
            for (let z = z0 - 1; z <= z0 + 6 && ok; z++) for (let x = x0 - 1; x <= x0 + 6 && ok; x++) ok = solid(x, y, z);
          }
          if (ok) found = { x0, z0, y0 };
        }
      }
      expect(found, 'a solid place for the pocket in C').not.toBeNull();
      const { x0, z0, y0 } = found!;
      const pool: Array<[number, number, number]> = [];
      for (let y = y0; y <= y0 + 1; y++) for (let z = z0; z <= z0 + 5; z++) for (let x = x0; x <= x0 + 5; x++) pool.push([x, y, z]);
      const shaft: Array<[number, number, number]> = [];
      for (let y = y0 - 7; y <= y0 - 1; y++) shaft.push([x0 + 2, y, z0 + 2]);
      const dug = [...pool, ...shaft];
      const saved = dug.map(([x, y, z]) => [x, y, z, valueAt(store, x, y, z)] as const);
      const held = new Set(simHoldSet(C[0], C[1], 2));
      const wrong: string[] = [];
      let posts = 0;
      const { clock, client, failures } = inProcess((m) => {
        posts++;
        for (const k of m.dirty) {
          const [cx, cz] = [colKeyCx(k), colKeyCz(k)];
          if (!store.publishedAt(16 * cx, 16 * cz)) wrong.push(`(${cx}, ${cz}) not Published`);
          if (!held.has(k)) wrong.push(`(${cx}, ${cz}) outside the disc's 3 × 3`);
        }
      });
      await client.attach(store.handles());
      client.simResume('42', params);
      await client.view(C[0], C[1], 2);
      expect((await client.edits(setsTo(dug, () => val(AIR)))).refused).toBeNull();
      expect((await client.edits(setsTo(pool, () => FINITE_FULL))).refused, 'one exact batch of 72').toBeNull();
      clock.advance(200 * 50);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(failures, 'no latch').toEqual([]);
      expect(client.failed).toBe(false);
      expect(wrong).toEqual([]);
      expect(posts).toBeGreaterThan(0);
      // It drained: the shaft's bottom holds finite water.
      expect(store.fluidAt(x0 + 2, y0 - 7, z0 + 2) & FLUID_FINITE).toBe(FLUID_FINITE);
      client.dispose();
      putBackAll(saved);
    });

    test('Review Focus 5: ticks pending (a 20 × 20 × 2 finite block\'s 1,760), a view 40 columns away: the next tick parks every entry and writes nothing, `viewed` arrives after the re-park, and the page releases the old holds only after it', async () => {
      const { clock, client, failures } = inProcess();
      await client.attach(store.handles());
      const sim = vi.mocked(createFluidSim).mock.results.at(-1)!.value as FluidSim;
      client.simResume('42', params);
      // The page's disc over the client and a recording coordinator; each resolved view logged before the disc's release.
      const log: string[] = [];
      let atViewed: number[] = [];
      const disc = createSimDisc({
        sim: { view: (cx, cz, d) => client.view(cx, cz, d).then(() => { log.push(`viewed ${cx}`); atViewed = [sim.pendingCount(), sim.parkedCount()]; }) },
        coordinator: { simHold: (cx, cz) => { log.push(`+${colKey(cx, cz)}`); }, simUnhold: (cx, cz) => { log.push(`-${colKey(cx, cz)}`); } },
      });
      disc.update(C[0], C[1], 2);
      await vi.waitFor(() => expect(log).toContain(`viewed ${C[0]}`), { timeout: 2000 });
      expect(disc.held).toBe(45);
      // A 20 × 20 × 2 block 4 blocks under the lowest surface of its footprint, around C, dug and filled 8/8 finite by
      // exact batches: its voxels and their 6 neighbours pending, due 5 ticks on (the clock has not moved).
      const bx0 = 16 * C[0] - 2;
      const bz0 = 16 * C[1] - 2;
      let top = Infinity;
      for (let z = bz0; z < bz0 + 20; z++) for (let x = bx0; x < bx0 + 20; x++) top = Math.min(top, store.heightAt('worldSurface', x, z)!);
      const block: Array<[number, number, number]> = [];
      for (let y = top - 7; y <= top - 6; y++) for (let z = bz0; z < bz0 + 20; z++) for (let x = bx0; x < bx0 + 20; x++) block.push([x, y, z]);
      const saved = block.map(([x, y, z]) => [x, y, z, valueAt(store, x, y, z)] as const);
      expect((await client.edits(setsTo(block, () => val(AIR)))).refused).toBeNull();
      expect((await client.edits(setsTo(block, () => FINITE_FULL))).refused).toBeNull();
      const pending = sim.pendingCount();
      expect(pending, 'the block and its 6-neighbour shell').toBe(20 * 20 * 4 + 4 * 20 * 2);
      expect(sim.parkedCount()).toBe(0);
      // The teleport: the new set held first (the union until `viewed`), then the view.
      log.length = 0;
      disc.update(C[0] + 40, C[1], 2);
      expect(disc.held).toBe(90);
      expect(log.filter((l) => l.startsWith('+'))).toHaveLength(45);
      expect(log.some((l) => l.startsWith('-')), 'nothing released before viewed').toBe(false);
      await vi.waitFor(() => expect(log).toContain(`viewed ${C[0] + 40}`), { timeout: 2000 });
      // `viewed` came after the re-park: every entry parked, none pending; then the old 45 were released, and only then.
      expect(atViewed).toEqual([0, pending]);
      const at = log.indexOf(`viewed ${C[0] + 40}`);
      const released = log.filter((l) => l.startsWith('-'));
      expect(released.map((l) => Number(l.slice(1))).sort((a, b) => a - b)).toEqual([...simHoldSet(C[0], C[1], 2)]);
      expect(log.findIndex((l) => l.startsWith('-'))).toBeGreaterThan(at);
      expect(disc.held).toBe(45);
      // The next tick (the loop's timer, armed by the batches) writes nothing; the loop then sleeps.
      const ticks = sim.simTick;
      clock.advance(50);
      expect(sim.simTick).toBe(ticks + 1);
      clock.advance(1000);
      expect(sim.simTick).toBe(ticks + 1);
      expect(clock.pending).toBe(0);
      expect([sim.pendingCount(), sim.parkedCount()]).toEqual([0, pending]);
      for (const [x, y, z] of block) if (valueAt(store, x, y, z) !== FINITE_FULL) throw new Error(`(${x}, ${y}, ${z}) moved`);
      expect(failures).toEqual([]);
      client.dispose();
      putBackAll(saved);
    });
  });

  describe('saved ticks at load (SP7c §8.1, §10, D27; Spec correction 11)', () => {
    /** The column-local voxel index, the trailer's `packedPos`. */
    const packed = (x: number, y: number, z: number): number => ((y + 64) << 8) | ((z & 15) << 4) | (x & 15);
    const view = (seq: number) => ({ type: 'view', seq, cx: C[0], cz: C[1], simDistance: 2 });
    /** Posts `load` to `t` and waits for its `loaded`, which it returns (removed from `t.got`). */
    const load = async (t: ReturnType<typeof fresh>, worldId: string, o: Record<string, unknown> = {}): Promise<LoadedMsg> => {
      const n = t.got.length;
      t.send(loadMsg(++id, worldId, o));
      await vi.waitFor(() => expect(t.got.length).toBeGreaterThan(n), { timeout: 2000 });
      const m = t.got.splice(n, 1)[0]!;
      expect(m.type, JSON.stringify(m)).toBe('loaded');
      return m as LoadedMsg;
    };
    /** Posts a flush of `worldId` and waits for its `flushed`, which it returns (removed from `t.got`). */
    const flush = async (t: ReturnType<typeof fresh>, worldId: string): Promise<Extract<FlushedMsg, { ok: true }>> => {
      const fid = ++id;
      t.send({ type: 'flush', id: fid, state: { ...stateOf(worldId), flushSeq: 0 }, history: null });
      await vi.waitFor(() => expect(t.got.some((m) => m.type === 'flushed' && m.id === fid)).toBe(true), { timeout: 2000 });
      const at = t.got.findIndex((m) => m.type === 'flushed' && m.id === fid);
      const m = t.got.splice(at, 1)[0] as FlushedMsg;
      if (!m.ok) throw new Error(`the flush failed: ${JSON.stringify(m)}`);
      return m;
    };
    /** Column (cx, cz)'s stored record of `worldId`, decoded. */
    const storedCol = (kv: MemoryKV, worldId: string, cx: number, cz: number) => {
      const b = (kv.dump('diffs') as Array<[readonly [string, number], Uint8Array]>).find(([k]) => k[0] === worldId && k[1] === colKey(cx, cz));
      expect(b, `(${cx}, ${cz}) stored`).toBeDefined();
      return decodeColumnDiff(b![1], todayStateTable().length);
    };
    const NONE = diffOf([]);
    const ENTRY = diffOf([[4, 10, val(STONE)]]);
    /** 12 dry voxels of C over its floor, their saved offsets (an offset 0 is an entry parked at its pop). */
    const TWELVE = [[2, 2], [2, 6], [2, 10], [2, 13], [6, 2], [6, 6], [6, 10], [6, 13], [10, 2], [10, 6], [10, 10], [10, 13]] as const;
    const OFFSETS = [3, 0, 12, 1, 5, 1, 9, 2, 5, 7, 4, 5];

    test('a column saved with 12 ticks under today\'s genKey reloads with 12 parked ticks, which resume at their offsets after `view`', async () => {
      const ps = TWELVE.map(([lx, lz]) => spot(lx, lz));
      const was = ps.map((p) => valueAt(store, ...p));
      const ticks = ps.map((p, k) => ({ packedPos: packed(...p), dueOffset: OFFSETS[k]! })).sort((a, b) => a.packedPos - b.packedPos);
      const kv = createMemoryKV();
      await seedTicks(kv, 'wk1', [[...C, ENTRY, ticks, GEN]]);
      const t = fresh(kv);
      t.send(resume);
      const l = await load(t, 'wk1');
      expect([l.entries, [...l.entryCols]]).toEqual([1, [colKey(...C)]]);
      expect([t.sim.pendingCount(), t.sim.parkedCount(), [...t.sim.parkedColumns()]]).toEqual([0, 12, [colKey(...C)]]);
      expect(t.sim.ticksOf(...C)).toEqual(ticks);
      // The view: C may tick, so its parked ticks enter the heap at simTick (0) + their offsets; an offset 0, re-queued
      // since the last tick, runs at the next tick, which its trailer offset now reads (1, R-b).
      t.send(view(1));
      expect(t.got.map((m) => m.type)).toEqual(['viewed']);
      expect([t.sim.pendingCount(), t.sim.parkedCount()]).toEqual([12, 0]);
      expect(t.sim.ticksOf(...C)).toEqual(ticks.map((k) => ({ ...k, dueOffset: Math.max(k.dueOffset, 1) })));
      // Each runs at its offset (an offset 0 at the first tick): dry voxels, whose pops change and schedule nothing.
      for (let k = 1; k <= 12; k++) {
        t.clock.advance(50);
        expect(t.sim.simTick).toBe(k);
        expect(t.sim.pendingCount(), `pending after tick ${k}`).toBe(OFFSETS.filter((o) => o > k).length);
      }
      // The last ran at tick 12; the loop then sleeps.
      t.clock.advance(1000);
      expect([t.sim.simTick, t.clock.pending]).toEqual([12, 0]);
      expect(ps.map((p) => valueAt(store, ...p))).toEqual(was);
      t.handler.stop();
    });

    test('the same record under another genKey: the ticks and the entries stay', async () => {
      const ticks = TWELVE.map(([lx, lz], k) => ({ packedPos: packed(...spot(lx, lz)), dueOffset: OFFSETS[k]! })).sort((a, b) => a.packedPos - b.packedPos);
      const kv = createMemoryKV();
      await seedTicks(kv, 'wk2', [[...C, ENTRY, ticks, GEN_OLD]]);
      const t = fresh(kv);
      t.send(resume);
      const l = await load(t, 'wk2');
      expect([l.entries, [...l.entryCols]]).toEqual([1, [colKey(...C)]]);
      expect([t.sim.pendingCount() + t.sim.parkedCount(), [...t.sim.columnsWithTicks()]]).toEqual([12, [colKey(...C)]]);
      expect(t.sim.ticksOf(...C)).toEqual(ticks);
      t.send({ type: 'diff', id: ++id, cx: C[0], cz: C[1] });
      expect(entriesOf(t.got.at(-1) as DiffMsg)).toEqual(entriesOf(ENTRY));
      // A save that does not rewrite the column leaves its old genKey: the next open loads the 12 again.
      expect((await flush(t, 'wk2')).columns).toBe(0);
      expect(storedCol(kv, 'wk2', ...C).genKey).toEqual(GEN_OLD);
      t.handler.stop();
      const u = fresh(kv);
      u.send(resume);
      await load(u, 'wk2');
      expect([u.sim.pendingCount() + u.sim.parkedCount(), [...u.sim.columnsWithTicks()]]).toEqual([12, [colKey(...C)]]);
      u.handler.stop();
    });

    test('a tick-only column (no sections, 3 ticks) loads its ticks and adds nothing to the entry set', async () => {
      const ticks = TWELVE.slice(0, 3).map(([lx, lz], k) => ({ packedPos: packed(...spot(lx, lz)), dueOffset: OFFSETS[k]! })).sort((a, b) => a.packedPos - b.packedPos);
      const kv = createMemoryKV();
      await seedTicks(kv, 'wk3', [[...C, NONE, ticks, GEN], [...D, ENTRY, [], GEN]]);
      const t = fresh(kv);
      t.send(resume);
      const l = await load(t, 'wk3');
      expect([l.entries, [...l.entryCols]]).toEqual([1, [colKey(...D)]]);
      expect([t.sim.parkedCount(), [...t.sim.columnsWithTicks()]]).toEqual([3, [colKey(...C)]]);
      expect(t.sim.ticksOf(...C)).toEqual(ticks);
      t.send({ type: 'diff', id: ++id, cx: C[0], cz: C[1] });
      expect(entriesOf(t.got.at(-1) as DiffMsg)).toEqual([]);
      t.handler.stop();
    });

    test('a flush before the first `simResume` writes the loaded ticks of a column an edit dirtied', async () => {
      const loaded = [spot(4, 12), spot(12, 3)].map((p, k) => ({ packedPos: packed(...p), dueOffset: [3, 9][k]! })).sort((a, b) => a.packedPos - b.packedPos);
      const kv = createMemoryKV();
      await seedTicks(kv, 'wk4', [[...C, NONE, loaded, GEN]]);
      const t = fresh(kv);
      await load(t, 'wk4', { flushSeq: 0 });
      // An edit in C before any simResume: the voxel and its 6 neighbours are scheduled 5 ticks on (no tick runs).
      const p = spot(8, 8);
      place(t, p);
      expect(t.clock.pending, 'no timer before the first simResume').toBe(0);
      expect((await flush(t, 'wk4')).columns).toBe(1);
      const d = storedCol(kv, 'wk4', ...C);
      expect(entriesOf(d.diff)).toEqual([[sectionOf(p[1]), idxOf(...p), UNFED]]);
      const [x, y, z] = p;
      const edited = [[x, y, z], [x - 1, y, z], [x + 1, y, z], [x, y - 1, z], [x, y + 1, z], [x, y, z - 1], [x, y, z + 1]].map(([a, b, c]) => ({ packedPos: packed(a!, b!, c!), dueOffset: 5 }));
      expect(d.ticks).toEqual([...loaded, ...edited].sort((a, b) => a.packedPos - b.packedPos));
      t.handler.stop();
      restore(p);
    });

    test('a second flush a few ticks after the first rewrites a column whose pending ticks did not change, its offsets counted from the last multiple of 30 (Task 27 review; R-b)', async () => {
      const kv = createMemoryKV();
      const t = fresh(kv);
      await load(t, 'wk5', { flushSeq: 0 });
      t.send(resume);
      const p = spot(8, 8);
      place(t, p);
      // Tick 1, a flush: C's 7 ticks, due at the grid tick 5, at 5 from the last multiple of 30 (R-b). Ticks 2 and 3 pop and
      // push nothing in C, then a second flush: still C, still at 5 (an offset counts from the last multiple of 30, 0, so
      // it moves at the next one; a deferred tick's moves with each tick, so every pending column is encoded again).
      t.clock.advance(50);
      expect((await flush(t, 'wk5')).columns).toBe(1);
      expect(storedCol(kv, 'wk5', ...C).ticks.map((k) => k.dueOffset)).toEqual(new Array(7).fill(5));
      t.clock.advance(100);
      expect(t.sim.simTick).toBe(3);
      expect((await flush(t, 'wk5')).columns).toBe(1);
      expect(storedCol(kv, 'wk5', ...C).ticks.map((k) => k.dueOffset)).toEqual(new Array(7).fill(5));
      // With no tick run since, a flush rewrites nothing.
      expect((await flush(t, 'wk5')).columns).toBe(0);
      t.clock.advance(1000);
      expect(valueAt(store, ...p)).toBe(val(AIR));
      t.handler.stop();
    });

    test('the reload case (§10): a finite pool draining, a flush at tick 200 and a fresh handler over the same store loading it run on as an uninterrupted 400-tick run: the DiffStore hash and the pending ticks\' hash equal', async () => {
      // A 6 × 6 × 2 pocket of finite water 4 blocks under C's surface, its floor's 1-voxel hole over a dug 1 × 1 × 3
      // shaft into a dug 4 × 4 × 3 chamber, all in solid ground (the first such place in C, scanned).
      const solid = (x: number, y: number, z: number): boolean => {
        const b = store.blockAt(x, y, z);
        return b !== AIR && FLUID_MODE[b] === FLUID_MODE_BLOCK && store.fluidAt(x, y, z) === 0;
      };
      let found: { x0: number; z0: number; y0: number } | null = null;
      for (let lz = 1; lz <= 9 && found === null; lz++) {
        for (let lx = 1; lx <= 9 && found === null; lx++) {
          const x0 = 16 * C[0] + lx;
          const z0 = 16 * C[1] + lz;
          let top = Infinity;
          for (let z = z0 - 1; z <= z0 + 6; z++) for (let x = x0 - 1; x <= x0 + 6; x++) top = Math.min(top, store.heightAt('worldSurface', x, z)!);
          const y0 = top - 7;
          let ok = true;
          for (let y = y0 - 8; y <= y0 + 5 && ok; y++) {
            for (let z = z0 - 1; z <= z0 + 6 && ok; z++) for (let x = x0 - 1; x <= x0 + 6 && ok; x++) ok = solid(x, y, z);
          }
          if (ok) found = { x0, z0, y0 };
        }
      }
      expect(found, 'a solid place for the pocket in C').not.toBeNull();
      const { x0, z0, y0 } = found!;
      const pool: Array<[number, number, number]> = [];
      for (let y = y0; y <= y0 + 1; y++) for (let z = z0; z <= z0 + 5; z++) for (let x = x0; x <= x0 + 5; x++) pool.push([x, y, z]);
      const dug: Array<[number, number, number]> = [...pool];
      for (let y = y0 - 3; y <= y0 - 1; y++) dug.push([x0 + 2, y, z0 + 2]);
      for (let y = y0 - 6; y <= y0 - 4; y++) for (let z = z0 + 1; z <= z0 + 4; z++) for (let x = x0 + 1; x <= x0 + 4; x++) dug.push([x, y, z]);
      const saved = dug.map(([x, y, z]) => [x, y, z, valueAt(store, x, y, z)] as const);
      const FULL = val(AIR, WATER_SOURCE | FLUID_FINITE);
      /** A batch of exact sets: each voxel to `v`, expecting its current value. */
      const setsTo = (ps: ReadonlyArray<readonly [number, number, number]>, v: number) => edits(...ps.map(([x, y, z]) => set(x, y, z, v, valueAt(store, x, y, z))));
      /** Every voxel of `saved` back to its value, through a handler that never resumes. */
      const putBack = (): void => {
        const h = createMemorySimHandler();
        expect(call(h, { type: 'attach', handles: store.handles(), thread: 15 }).msg).toEqual({ type: 'attached' });
        expect((call(h, edits(...saved.map(([x, y, z, v]) => set(x, y, z, v, valueAt(store, x, y, z))))).msg as EditedMsg).refused).toBeNull();
        for (const [x, y, z, v] of saved) expect(valueAt(store, x, y, z)).toBe(v);
        h.drain();
      };
      /** A handler over `kv` with the world loaded, resumed and viewed (the page's open). */
      const open = async (kv: MemoryKV, flushSeq: number) => {
        const t = fresh(kv);
        t.send(resume);
        await load(t, 'wr', { flushSeq });
        t.send(view(++id));
        t.got.length = 0;
        return t;
      };
      /** The pool dug and filled 8/8 finite by two exact batches, both accepted. */
      const fill = (t: ReturnType<typeof fresh>): void => {
        t.send(setsTo(dug, val(AIR)));
        t.send(setsTo(pool, FULL));
        expect(t.got.map((m) => (m as EditedMsg).refused)).toEqual([null, null]);
        t.got.length = 0;
      };
      /** `ticks` ticks on the fake clock, exactly. */
      const run = (t: ReturnType<typeof fresh>, ticks: number): void => {
        const from = t.sim.simTick;
        t.clock.advance(ticks * 50);
        expect(t.sim.simTick).toBe(from + ticks);
      };
      /** The DiffStore's hash (every column of the 7 × 7, each its entries encoded) and the pending ticks' (every column's `ticksOf`). */
      const hashes = (t: ReturnType<typeof fresh>) => {
        const d = createFnv64();
        let entries = 0;
        for (let cz = C[1] - 3; cz <= C[1] + 3; cz++) {
          for (let cx = C[0] - 3; cx <= C[0] + 3; cx++) {
            const r = call(t.handler, { type: 'diff', id: ++id, cx, cz }).msg as DiffMsg;
            entries += r.sy.length;
            d.update(new Uint8Array(Float64Array.of(colKey(cx, cz)).buffer)).update(encodeColumnDiff({ sy: r.sy, idx: r.idx, value: r.value }, GEN));
          }
        }
        const k = createFnv64();
        let ticks = 0;
        for (const key of t.sim.columnsWithTicks()) {
          const ts = t.sim.ticksOf(colKeyCx(key), colKeyCz(key));
          ticks += ts.length;
          k.update(new Uint8Array(Float64Array.of(key, ...ts.flatMap((x) => [x.packedPos, x.dueOffset])).buffer));
        }
        return { entries, ticks, diffs: hex64(d.digest()), pending: hex64(k.digest()) };
      };
      // Interrupted: 200 ticks, a flush, the handler stopped; a fresh one over the same store and KV, 200 more.
      const kvB = createMemoryKV();
      const b1 = await open(kvB, 0);
      fill(b1);
      run(b1, 200);
      const at200 = hashes(b1);
      expect(at200.ticks, 'draining at tick 200').toBeGreaterThan(0);
      await flush(b1, 'wr');
      b1.handler.stop();
      b1.handler.drain();
      const b2 = await open(kvB, 1);
      expect(hashes(b2), 'the reload holds the flushed entries and ticks').toEqual(at200);
      run(b2, 200);
      const interrupted = hashes(b2);
      b2.handler.stop();
      putBack();
      // Uninterrupted: 400 ticks.
      const a = await open(createMemoryKV(), 0);
      fill(a);
      run(a, 400);
      const uninterrupted = hashes(a);
      a.handler.stop();
      putBack();
      expect(uninterrupted.ticks, 'still draining at tick 400').toBeGreaterThan(0);
      expect(interrupted).toEqual(uninterrupted);
    });
  });

  describe('a terrain Apply: `simPause`, then `simResume` (SP7c §8.3, D27, D29, D40; Spec correction 11)', () => {
    /** Posts `load` to `t` and waits for its `loaded`, which it returns (removed from `t.got`). */
    const load = async (t: ReturnType<typeof fresh>, worldId: string, o: Record<string, unknown> = {}): Promise<LoadedMsg> => {
      const n = t.got.length;
      t.send(loadMsg(++id, worldId, o));
      await vi.waitFor(() => expect(t.got.length).toBeGreaterThan(n), { timeout: 2000 });
      const m = t.got.splice(n, 1)[0]!;
      expect(m.type, JSON.stringify(m)).toBe('loaded');
      return m as LoadedMsg;
    };
    /** Posts a flush of `worldId` and waits for its `flushed`, which it returns (removed from `t.got`). */
    const flush = async (t: ReturnType<typeof fresh>, worldId: string): Promise<Extract<FlushedMsg, { ok: true }>> => {
      const fid = ++id;
      t.send({ type: 'flush', id: fid, state: { ...stateOf(worldId), flushSeq: 0 }, history: null });
      await vi.waitFor(() => expect(t.got.some((m) => m.type === 'flushed' && m.id === fid)).toBe(true), { timeout: 2000 });
      const m = t.got.splice(t.got.findIndex((x) => x.type === 'flushed' && x.id === fid), 1)[0] as FlushedMsg;
      if (!m.ok) throw new Error(`the flush failed: ${JSON.stringify(m)}`);
      return m;
    };
    /** `worldId`'s stored records, decoded, by colKey. */
    const stored = (kv: MemoryKV, worldId: string) => new Map((kv.dump('diffs') as Array<[readonly [string, number], Uint8Array]>)
      .filter(([k]) => k[0] === worldId).map(([k, b]) => [k[1], decodeColumnDiff(b, todayStateTable().length)] as const));
    const ascending = (...keys: number[]): number[] => keys.sort((a, b) => a - b);
    const ENTRY = diffOf([[4, 10, val(STONE)]]);
    /**
     * Two columns 10 east of C, outside the region (no proto), so their loaded ticks stay parked: F with an entry and 3
     * ticks, G with 2 ticks and no entry.
     */
    const F = (): [number, number] => [C[0] + 10, C[1]];
    const G = (): [number, number] => [C[0] + 10, C[1] + 1];
    const F_TICKS: FluidTick[] = [{ packedPos: 100, dueOffset: 3 }, { packedPos: 200, dueOffset: 7 }, { packedPos: 300, dueOffset: 1 }];
    const G_TICKS: FluidTick[] = [{ packedPos: 50, dueOffset: 2 }, { packedPos: 60, dueOffset: 4 }];
    const seedFG = (kv: KV, worldId: string): Promise<void> => seedTicks(kv, worldId, [[...F(), ENTRY, F_TICKS, GEN], [...G(), diffOf([]), G_TICKS, GEN]]);
    /**
     * The Apply's start: a world loaded with F's and G's 5 parked ticks and resumed, unfed water placed in C (its 7
     * ticks pending) and 2 ticks run, a flush (C written with its ticks; F and G, loaded, not dirty), then `simPause`,
     * which drops them all (SP7e spec §12.4).
     */
    const pausedWorld = async (worldId: string) => {
      const kv = createMemoryKV();
      await seedFG(kv, worldId);
      const t = fresh(kv);
      t.send(resume);
      await load(t, worldId, { flushSeq: 0 });
      const p = spot(8, 8);
      place(t, p);
      t.clock.advance(100);
      expect((await flush(t, worldId)).columns).toBe(1);
      expect(stored(kv, worldId).get(colKey(...C))!.ticks).toHaveLength(7);
      t.send({ type: 'simPause' });
      expect([t.sim.pendingCount(), t.sim.parkedCount()]).toEqual([0, 0]);
      t.got.length = 0;
      return { kv, t, p };
    };

    test('the pause drops every pending and parked tick and the class caches, and the next flush, after the resume, writes the columns that held ticks with empty trailers while their entries stay', async () => {
      const { kv, t, p } = await pausedWorld('wa1');
      // No class until the resume (p's generated voxel is dry: finite when classes are read).
      expect(t.perm.classOf(...p)).toBe(CLASS_MISSING);
      expect(t.perm.stats.columns, 'the class caches dropped').toBe(0);
      t.send(resume);
      expect(t.got, 'simResume has no reply').toEqual([]);
      expect([t.sim.pendingCount(), t.sim.parkedCount(), [...t.sim.columnsWithTicks()]]).toEqual([0, 0, []]);
      expect(t.perm.classOf(...p), 'classes read again').toBe(CLASS_FINITE);
      expect(valueAt(store, ...p), 'the water stays where it is').toBe(UNFED);
      // C, F and G were marked: C and F written with their entries and no tick, G (ticks only) deleted.
      expect((await flush(t, 'wa1')).columns).toBe(3);
      const s = stored(kv, 'wa1');
      expect([...s.keys()].sort((a, b) => a - b)).toEqual(ascending(colKey(...C), colKey(...F())));
      expect([entriesOf(s.get(colKey(...C))!.diff), s.get(colKey(...C))!.ticks]).toEqual([[[sectionOf(p[1]), idxOf(...p), UNFED]], []]);
      expect([entriesOf(s.get(colKey(...F()))!.diff), s.get(colKey(...F()))!.ticks]).toEqual([entriesOf(ENTRY), []]);
      t.handler.stop();
      restore(p);
    });

    test('restoring the old params with another pause and resume brings no tick back', async () => {
      const { kv, t, p } = await pausedWorld('wa2');
      // Applied to seed 43's world, then back to seed 42's (the old genKey's): a pause and a resume each.
      t.send({ ...resume, seedText: '43' });
      expect((await flush(t, 'wa2')).columns).toBe(3);
      t.send({ type: 'simPause' });
      t.send(resume);
      expect([t.sim.pendingCount(), t.sim.parkedCount()]).toEqual([0, 0]);
      expect((await flush(t, 'wa2')).columns, 'nothing left to rewrite').toBe(0);
      t.handler.stop();
      // Reopened under the old genKey (GEN, as every record's header): no stored column carries a tick to load.
      for (const [key, d] of stored(kv, 'wa2')) expect(d.ticks, `column ${key}`).toEqual([]);
      const t2 = fresh(kv);
      t2.send(resume);
      const l = await load(t2, 'wa2');
      expect([...l.entryCols]).toEqual(ascending(colKey(...C), colKey(...F())));
      expect([t2.sim.pendingCount(), t2.sim.parkedCount(), [...t2.sim.columnsWithTicks()]]).toEqual([0, 0, []]);
      t2.handler.stop();
      restore(p);
    });

    test('nothing ticks after the resume until an edit (no timer scheduled; no `ticked` over 2 s)', async () => {
      const { t, p } = await pausedWorld('wa3');
      const tick0 = t.sim.simTick;
      t.send(resume);
      expect(t.clock.pending, 'no timer scheduled').toBe(0);
      t.clock.advance(2000);
      expect([t.sim.simTick, t.ticked().length]).toEqual([tick0, 0]);
      expect(valueAt(store, ...p)).toBe(UNFED);
      // An edit wakes it: a stone set over the water schedules it, and the water (permanent, unfed) recedes at its
      // tick, a water step on (§3.3).
      const above: [number, number, number] = [p[0], p[1] + 1, p[2]];
      expect(valueAt(store, ...above), 'dry air over the water').toBe(val(AIR));
      t.send(edits(set(...above, val(STONE), val(AIR))));
      expect((t.got.at(-1) as EditedMsg).refused).toBeNull();
      t.clock.advance(REVEAL_TICKS_WATER * 50);
      expect(valueAt(store, ...p)).toBe(val(AIR));
      expect(t.ticked().length).toBeGreaterThan(0);
      t.handler.stop();
      restore(above);
    });

    test('the first `simResume` after a load keeps the loaded ticks', async () => {
      const kv = createMemoryKV();
      await seedFG(kv, 'wa4');
      const t = fresh(kv);
      await load(t, 'wa4');
      expect([t.sim.pendingCount(), t.sim.parkedCount()]).toEqual([0, 5]);
      t.send(resume);
      expect([t.sim.parkedCount(), t.sim.ticksOf(...F()), t.sim.ticksOf(...G())]).toEqual([5, F_TICKS, G_TICKS]);
      // A later `simResume` with no `simPause` before it rebuilds the context and drops nothing: no tick, no class.
      expect(t.perm.classOf(...spot(8, 8))).toBe(CLASS_FINITE);
      const classes = t.perm.stats.columns;
      t.send(resume);
      expect([t.sim.parkedCount(), t.perm.stats.columns]).toEqual([5, classes]);
      expect(t.got, 'simResume has no reply').toEqual([]);
      t.handler.stop();
    });

    test('a `simPause` between the load and the first `simResume` drops nothing: the loaded ticks are still parked after it, and after the resume (SP7e spec §12.4)', async () => {
      const kv = createMemoryKV();
      await seedFG(kv, 'wa5');
      const t = fresh(kv);
      await load(t, 'wa5');
      const loaded = (): unknown[] => [t.sim.pendingCount(), t.sim.parkedCount(), t.sim.ticksOf(...F()), t.sim.ticksOf(...G())];
      t.send({ type: 'simPause' });
      expect(loaded(), 'after the pause').toEqual([0, 5, F_TICKS, G_TICKS]);
      t.send(resume);
      expect(loaded(), 'after the resume').toEqual([0, 5, F_TICKS, G_TICKS]);
      expect((await flush(t, 'wa5')).columns, 'no column marked').toBe(0);
      t.handler.stop();
    });

    test('an edit beside water during the pause moves it after the resume (SP7e spec §12.4)', () => {
      const t = fresh();
      const r = besideWater();
      const before = valueAt(store, ...r);
      t.send(resume);
      t.send({ type: 'simPause' });
      t.send(edits({ ...set(...r, val(AIR), before), looseFluid: true }));
      expect((t.got.at(-1) as EditedMsg).refused).toBeNull();
      expect(t.sim.pendingCount(), 'scheduled in the pause').toBe(7);
      t.clock.advance(1000);
      expect(t.sim.simTick, 'nothing ticks yet').toBe(0);
      t.send(resume);
      expect(t.sim.pendingCount(), 'kept by the resume').toBe(7);
      t.clock.advance(REVEAL_TICKS_WATER * 50);
      expect(fluidType(store.fluidAt(...r)), 'the water came in').toBe(FLUID_WATER);
      t.handler.stop();
      putBack(r, before);
      // Nothing else moved: the columns the ticks wrote hold their generated values again.
      for (const key of new Set(t.ticked().flatMap((m) => [...m.dirty]))) {
        const [cx, cz] = [colKeyCx(key), colKeyCz(key)];
        const g = store.generated(cx, cz)!;
        const moved: string[] = [];
        for (let y = -64; y < 320; y++) {
          for (let z = 16 * cz; z < 16 * cz + 16; z++) {
            for (let x = 16 * cx; x < 16 * cx + 16; x++) if (valueAt(store, x, y, z) !== generatedAt(g, x, y, z)) moved.push(`(${x}, ${y}, ${z})`);
          }
        }
        expect(moved, `column (${cx}, ${cz})`).toEqual([]);
      }
    });

    test('a flush in the pause writes no old tick (SP7e spec §12.4)', async () => {
      const { kv, t, p } = await pausedWorld('wa6');
      expect((await flush(t, 'wa6')).columns).toBe(3);
      const s = stored(kv, 'wa6');
      expect([...s.keys()].sort((a, b) => a - b), 'G, ticks only, is gone').toEqual(ascending(colKey(...C), colKey(...F())));
      expect([entriesOf(s.get(colKey(...C))!.diff), s.get(colKey(...C))!.ticks]).toEqual([[[sectionOf(p[1]), idxOf(...p), UNFED]], []]);
      expect([entriesOf(s.get(colKey(...F()))!.diff), s.get(colKey(...F()))!.ticks]).toEqual([entriesOf(ENTRY), []]);
      t.send(resume);
      expect((await flush(t, 'wa6')).columns, 'nothing left to rewrite').toBe(0);
      t.handler.stop();
      restore(p);
    });

    /**
     * The lowest untouched voxel generated as `air` holding the source `byte`, for which `ok` holds: in column C, else in
     * the others of the 5 × 5 round it, the ones that take edits.
     */
    const standing = (byte: number, ok: (x: number, y: number, z: number) => boolean): [number, number, number] => {
      const cols = [-2, -1, 0, 1, 2].flatMap((dz) => [-2, -1, 0, 1, 2].map((dx) => [dx, dz] as const));
      for (const [dx, dz] of [[0, 0] as const, ...cols]) {
        const [cx, cz] = [C[0] + dx, C[1] + dz];
        const g = store.generated(cx, cz)!;
        for (let y = -64; y < 320; y++) {
          for (let z = 16 * cz; z < 16 * cz + 16; z++) {
            for (let x = 16 * cx; x < 16 * cx + 16; x++) {
              if (generatedAt(g, x, y, z) === val(AIR, byte) && valueAt(store, x, y, z) === val(AIR, byte) && ok(x, y, z)) return [x, y, z];
            }
          }
        }
      }
      throw new Error(`no such source of byte ${byte} round C`);
    };
    /** Whether (x, y, z) is no spring's own voxel and one of its 6 neighbours, for which `ok` holds, is a like source. */
    const besideLike = (x: number, y: number, z: number, ok: (x: number, y: number, z: number) => boolean = () => true): boolean => {
      const own = generatedAt(store.generated(x >> 4, z >> 4)!, x, y, z);
      const g = (vy: number): number => generatedAt(store.generated(x >> 4, z >> 4)!, x, vy, z);
      if ([y - 1, y + 1].every((vy) => vy < -64 || FLUID_MODE[g(vy) >>> 8] === FLUID_MODE_BLOCK)) return false;
      return ([[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]] as const)
        .some(([dx, dy, dz]) => y + dy >= -64 && generatedAt(store.generated((x + dx) >> 4, (z + dz) >> 4)!, x + dx, y + dy, z + dz) === own && ok(x + dx, y + dy, z + dz));
    };
    /** A click's edit through `t` that leaves `value` at p, accepted or refused as `refused` says. */
    const click = (t: ReturnType<typeof fresh>, p: [number, number, number], value: number, refused: string | null = null): EditedMsg => {
      t.send(edits({ ...set(...p, value, valueAt(store, ...p)), looseFluid: true }));
      const r = t.got.at(-1) as EditedMsg;
      expect(r.refused, JSON.stringify(r)).toBe(refused);
      return r;
    };

    test('a break beside generated lava in the Apply pause is refused regenerating, one far from lava is not', () => {
      const t = fresh();
      t.send(resume);
      const LAVA = val(AIR, LAVA_SOURCE);
      const p = standing(LAVA_SOURCE, besideLike);
      click(t, p, val(STONE));
      t.send({ type: 'simPause' });
      const r = click(t, p, val(AIR), 'regenerating');
      expect([[...r.prev], [...r.next], r.dirty.length, r.takenFluid, r.takenEighths]).toEqual([[val(STONE)], [val(STONE)], 0, 0, 0]);
      expect(valueAt(store, ...p), 'nothing written').toBe(val(STONE));
      // The ground at C's middle, far from any lava.
      const [x, y, z] = spot(8, 8);
      const ground: [number, number, number] = [x, y - 1, z];
      const was = valueAt(store, ...ground);
      click(t, ground, val(AIR));
      expect(valueAt(store, ...ground)).toBe(val(AIR));
      // The classes are read again after the resume: the same break is accepted.
      t.send(resume);
      click(t, p, val(AIR));
      expect([t.perm.classOf(...p), valueAt(store, ...p)], 'a small body\'s: nothing brings it back').toEqual([CLASS_FINITE, val(AIR)]);
      t.handler.stop();
      putBack(ground, was);
      putBack(p, LAVA);
    });

    test('a break of a permanent source that is no spring\'s own, after `simResume`: the sea and the endless lava beside it bring it back by the classifier\'s answer (SP7e spec §6.4)', () => {
      const t = fresh();
      t.send(resume);
      const permanent = (x: number, y: number, z: number): boolean => t.perm.classOf(x, y, z) === CLASS_PERMANENT;
      for (const byte of [WATER_SOURCE, LAVA_SOURCE]) {
        const p = standing(byte, (x, y, z) => permanent(x, y, z) && besideLike(x, y, z, permanent));
        click(t, p, val(STONE));
        const r = click(t, p, val(AIR));
        expect([valueAt(store, ...p), [...r.next]], `byte ${byte}`).toEqual([val(AIR, byte), [NO_ENTRY]]);
      }
      t.handler.stop();
    });

    test('an accepted take answers the fluid it took and its eighths (SP7e spec §7.7)', () => {
      const t = fresh();
      t.send(resume);
      const p = standing(WATER_SOURCE, (x, y, z) => t.perm.classOf(x, y, z) === CLASS_FINITE);
      t.send(edits({ ...set(...p, val(AIR), val(AIR, WATER_SOURCE)), looseFluid: true, bucket: 'take' }));
      const r = t.got.at(-1) as EditedMsg;
      expect([r.refused, r.takenFluid, r.takenEighths]).toEqual([null, FLUID_WATER, 8]);
      expect(valueAt(store, ...p)).toBe(val(AIR));
      t.handler.stop();
      putBack(p, val(AIR, WATER_SOURCE));
    });

    test('the empty bucket in the pause: a take on water joined to the sea and on a small body of water between `simPause` and `simResume` answers `permanent` and writes nothing (SP7e spec §12.4)', () => {
      const t = fresh();
      t.send(resume);
      const SOURCE = val(AIR, WATER_SOURCE);
      const source = (cls: number): [number, number, number] => standing(WATER_SOURCE, (x, y, z) => t.perm.classOf(x, y, z) === cls);
      // The region holds no open sea and no surface lake: W is cave water joined to the sea (permanent, as the sea), L a
      // flooded cave's own small body (finite, as a small lake: with its class read, its take is accepted).
      const W = source(CLASS_PERMANENT);
      const L = source(CLASS_FINITE);
      const versions = (): number[] => [-2, -1, 0, 1, 2].flatMap((dz) => [-2, -1, 0, 1, 2].map((dx) => blockVersion(store, C[0] + dx, C[1] + dz)));
      const vs = versions();
      t.send({ type: 'simPause' });
      for (const [name, p] of [['W', W], ['L', L]] as const) {
        t.send(edits({ ...set(...p, val(AIR), SOURCE), looseFluid: true, bucket: 'take' }));
        const r = t.got.at(-1) as EditedMsg;
        expect([r.refused, r.takenFluid, r.takenEighths], name).toEqual(['permanent', 1, 8]);
        expect([...r.next], name).toEqual([...r.prev]);
        expect(valueAt(store, ...p), name).toBe(SOURCE);
      }
      expect(versions(), 'nothing written').toEqual(vs);
      expect(t.sim.pendingCount(), 'nothing scheduled').toBe(0);
      t.send(resume);
      expect([t.perm.classOf(...W), t.perm.classOf(...L)], 'classes read again').toEqual([CLASS_PERMANENT, CLASS_FINITE]);
      t.handler.stop();
    });
  });

  describe('old saves and settled worlds reloaded (SP7c §8.2, D10, D38; Spec correction 11)', () => {
    const view = (seq: number) => ({ type: 'view', seq, cx: C[0], cz: C[1], simDistance: 2 });
    /** Posts `load` to `t` and waits for its `loaded`, which it returns (removed from `t.got`). */
    const load = async (t: ReturnType<typeof fresh>, worldId: string, o: Record<string, unknown>): Promise<LoadedMsg> => {
      const n = t.got.length;
      t.send(loadMsg(++id, worldId, o));
      await vi.waitFor(() => expect(t.got.length).toBeGreaterThan(n), { timeout: 2000 });
      const m = t.got.splice(n, 1)[0]!;
      expect(m.type, JSON.stringify(m)).toBe('loaded');
      return m as LoadedMsg;
    };
    /** Writes each voxel's value into the store through a handler that never resumes (no tick): the store as D builds it. */
    const write = (vs: ReadonlyArray<readonly [x: number, y: number, z: number, v: number]>): void => {
      const h = createMemorySimHandler();
      expect(call(h, { type: 'attach', handles: store.handles(), thread: 15 }).msg).toEqual({ type: 'attached' });
      const changed = vs.filter(([x, y, z, v]) => valueAt(store, x, y, z) !== v);
      if (changed.length > 0) expect((call(h, edits(...changed.map(([x, y, z, v]) => set(x, y, z, v, valueAt(store, x, y, z))))).msg as EditedMsg).refused).toBeNull();
      for (const [x, y, z, v] of vs) expect(valueAt(store, x, y, z)).toBe(v);
      h.drain();
    };
    /** Every voxel of the box [x0, x1] × [y0, y1] × [z0, z1] with its value now, to put back with `write`. */
    const snapshot = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
      const out: Array<[number, number, number, number]> = [];
      for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) out.push([x, y, z, valueAt(store, x, y, z)]);
      return out;
    };
    /** The water's eighths in a snapshot's box now. */
    const waterVolume = (box: ReadonlyArray<readonly [number, number, number, number]>): number => {
      let n = 0;
      for (const [x, y, z] of box) {
        const f = store.fluidAt(x, y, z);
        if (fluidType(f) === FLUID_WATER) n += volumeOf(f);
      }
      return n;
    };
    const solid = (x: number, y: number, z: number): boolean => {
      const b = store.blockAt(x, y, z);
      return b !== AIR && FLUID_MODE[b] === FLUID_MODE_BLOCK && store.fluidAt(x, y, z) === 0;
    };
    /** A level-3 water flow without bit 7 (5 eighths). */
    const FLOW = val(AIR, packFluid(FLUID_WATER, 3));
    /**
     * The dry voxel over C's floor at (8, 8) on a solid floor, no fluid within its 13 × 10 × 13 box (the box the water's
     * eighths are counted in), and the first of its 4 sides (then the voxel above) that is dry air: the stone's place.
     */
    const flowSpot = () => {
      const p = spot(8, 8);
      const [x, y, z] = p;
      expect(solid(x, y - 1, z), 'a solid floor').toBe(true);
      const box = snapshot(x - 6, x + 6, y - 8, y + 1, z - 6, z + 6);
      expect(box.filter(([, , , v]) => (v & 0x30) !== 0), 'no fluid near').toEqual([]);
      const sides: Array<[number, number, number]> = [[x + 1, y, z], [x - 1, y, z], [x, y, z + 1], [x, y, z - 1], [x, y + 1, z]];
      const q = sides.find((n) => valueAt(store, ...n) === val(AIR))!;
      return { p, q, box };
    };

    test('a saved world with `fluidSim: 1` whose entry is a level-3 water flow without bit 7 on a solid floor away from any source: after the load, `simResume`, `view` and a stone placed beside it, the voxel is air within 2 water steps', async () => {
      const { p, q, box } = flowSpot();
      const kv = createMemoryKV();
      // An SP7c save whose sea flow settled: the entry permanent (bit 7 clear), empty trailers.
      await seed(kv, 'wf1', [[...C, diffOf([[sectionOf(p[1]), idxOf(...p), FLOW]])]]);
      write([[...p, FLOW]]);
      const t = fresh(kv);
      await load(t, 'wf1', { fluidSim: true });
      t.send({ type: 'diff', id: ++id, cx: C[0], cz: C[1] });
      expect(entriesOf(t.got.pop() as DiffMsg), 'taken as it is').toEqual([[sectionOf(p[1]), idxOf(...p), FLOW]]);
      t.send(resume);
      t.send(view(++id));
      expect([t.sim.pendingCount(), t.sim.parkedCount()], 'nothing scheduled by the load').toEqual([0, 0]);
      t.send(edits(set(...q, val(STONE), val(AIR))));
      expect((t.got.at(-1) as EditedMsg).refused).toBeNull();
      // Still permanent across the reload: with nothing to feed it, it recedes when touched.
      t.clock.advance(2 * STEP_MS);
      expect(valueAt(store, ...p)).toBe(val(AIR));
      t.handler.stop();
      write(box);
    });

    test('the same save without `fluidSim`: the entry gains bit 7 and, touched, stays water (its 5 eighths shared or kept, the volume unchanged)', async () => {
      const { p, q, box } = flowSpot();
      const kv = createMemoryKV();
      await seed(kv, 'wf2', [[...C, diffOf([[sectionOf(p[1]), idxOf(...p), FLOW]])]]);
      // The store as D builds it from the loaded (migrated) entry.
      write([[...p, FLOW | FLUID_FINITE]]);
      const t = fresh(kv);
      await load(t, 'wf2', { fluidSim: false });
      t.send({ type: 'diff', id: ++id, cx: C[0], cz: C[1] });
      expect(entriesOf(t.got.pop() as DiffMsg), 'migrated').toEqual([[sectionOf(p[1]), idxOf(...p), FLOW | FLUID_FINITE]]);
      t.send(resume);
      t.send(view(++id));
      t.send(edits(set(...q, val(STONE), val(AIR))));
      expect((t.got.at(-1) as EditedMsg).refused).toBeNull();
      t.clock.advance(2 * STEP_MS);
      expect(fluidType(store.fluidAt(...p)), 'still water').toBe(FLUID_WATER);
      expect(store.fluidAt(...p) & FLUID_FINITE, 'finite').toBe(FLUID_FINITE);
      // Its 5 eighths shared or kept: none lost (2 water steps reach no farther than the box).
      expect(waterVolume(box), 'the volume after 2 water steps').toBe(5);
      t.handler.stop();
      write(box);
    });

    test('after it, 2 s of ticks write nothing', async () => {
      const p = spot(8, 8);
      const SMALL = val(AIR, LAVA_SOURCE | FLUID_FINITE);
      const kv = createMemoryKV();
      await seed(kv, 'wl4', [[...C, diffOf([[sectionOf(p[1]), idxOf(...p), val(AIR, LAVA_SOURCE)]])]]);
      // The store as D builds it from the loaded (migrated) entry.
      write([[...p, SMALL]]);
      const t = fresh(kv);
      t.send(resume);
      await load(t, 'wl4', { lavaSim: false });
      t.send({ type: 'diff', id: ++id, cx: C[0], cz: C[1] });
      expect(entriesOf(t.got.pop() as DiffMsg), 'migrated').toEqual([[sectionOf(p[1]), idxOf(...p), SMALL]]);
      t.send(view(++id));
      expect([t.sim.pendingCount(), t.sim.parkedCount()], 'no ticks at load').toEqual([0, 0]);
      const versions = (): number[] => [-1, 0, 1].flatMap((dz) => [-1, 0, 1].map((dx) => blockVersion(store, C[0] + dx, C[1] + dz)));
      const vs = versions();
      t.got.length = 0;
      t.clock.advance(2000);
      expect(t.ticked(), 'no ticked over 2 s').toEqual([]);
      expect(versions(), 'nothing written').toEqual(vs);
      expect(valueAt(store, ...p)).toBe(SMALL);
      t.handler.stop();
      write([[...p, val(AIR)]]);
    });

    test('dry until touched: an old save of a world with a dry pocket beside flooded cave water loads with no ticks and posts no `ticked` over 2 s of the fake clock; a block broken between them lets the water in: within 10 water steps a pocket voxel holds water', async () => {
      // The pocket: P dug 2 voxels from the cave's water W, N the solid block between them, each on a solid floor, P
      // with no water among its 6 neighbours (the first such place in C, scanned).
      const water = (x: number, y: number, z: number): boolean => fluidType(store.fluidAt(x, y, z)) === FLUID_WATER;
      let found: { w: [number, number, number]; n: [number, number, number]; p: [number, number, number] } | null = null;
      const x0 = 16 * C[0];
      const z0 = 16 * C[1];
      for (let y = -60; y < 60 && found === null; y++) {
        for (let z = z0 + 2; z <= z0 + 13 && found === null; z++) {
          for (let x = x0 + 2; x <= x0 + 13 && found === null; x++) {
            if (!water(x, y, z) || store.heightAt('worldSurface', x, z)! - y < 8) continue;
            for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
              const n: [number, number, number] = [x + dx, y, z + dz];
              const p: [number, number, number] = [x + 2 * dx, y, z + 2 * dz];
              if (!solid(...n) || !solid(...p) || !solid(n[0], y - 1, n[2]) || !solid(p[0], y - 1, p[2])) continue;
              const near = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([a, b, c]) => water(p[0] + a!, p[1] + b!, p[2] + c!));
              if (!near) {
                found = { w: [x, y, z], n, p };
                break;
              }
            }
          }
        }
      }
      expect(found, 'flooded cave water in C with a place for the pocket').not.toBeNull();
      const { w, n, p } = found!;
      const box = snapshot(w[0] - 12, w[0] + 12, w[1] - 6, w[1] + 6, w[2] - 12, w[2] + 12);
      // The old save (no `fluidSim`): the pocket dug, and a bucket's source at (2, 2) of C (bit 7 clear).
      const b = spot(2, 2);
      const kv = createMemoryKV();
      await seed(kv, 'wd1', [[...C, diffOf([[sectionOf(p[1]), idxOf(...p), val(AIR)], [sectionOf(b[1]), idxOf(...b), val(AIR, WATER_SOURCE)]])]]);
      write([[...p, val(AIR)], [...b, val(AIR, WATER_SOURCE | FLUID_FINITE)]]);
      const t = fresh(kv);
      t.send(resume);
      const l = await load(t, 'wd1', { fluidSim: false });
      expect(l.entries).toBe(2);
      t.send(view(++id));
      expect([t.sim.pendingCount(), t.sim.parkedCount()], 'no ticks at load').toEqual([0, 0]);
      t.got.length = 0;
      t.clock.advance(2000);
      expect(t.ticked(), 'no ticked over 2 s').toEqual([]);
      expect([t.sim.simTick, t.clock.pending]).toEqual([0, 0]);
      expect([valueAt(store, ...p), valueAt(store, ...b)], 'the pocket dry, the bucket\'s water still').toEqual([val(AIR), val(AIR, WATER_SOURCE | FLUID_FINITE)]);
      // A block broken between them: the water comes in.
      t.send(edits(set(...n, val(AIR), valueAt(store, ...n))));
      expect((t.got.at(-1) as EditedMsg).refused).toBeNull();
      let steps = 0;
      while (steps < 10 && !water(...p)) {
        t.clock.advance(STEP_MS);
        steps++;
      }
      expect(water(...p), `the pocket voxel holds water after ${steps} water steps`).toBe(true);
      expect(water(...n), 'and the broken block\'s voxel').toBe(true);
      t.handler.stop();
      write(box);
      write([[...b, val(AIR)]]);
    });
  });
});

describe('the sim handler before an attach', () => {
  test('`edits` before the attach is NOT_ATTACHED with its id; a `diff` reads the (empty) DiffStore', () => {
    const h = createMemorySimHandler();
    const m = call(h, { type: 'edits', id: 3, edits: [{ x: 0, y: 70, z: 0, op: 'set', value: val(STONE), expect: 0 }] }).msg as ErrorMsg;
    expect([m.type, m.jobId, m.code]).toEqual(['error', 3, 'NOT_ATTACHED']);
    const d = call(h, { type: 'diff', id: 4, cx: 0, cz: 0 }).msg as DiffMsg;
    expect([d.type, d.id, d.sy.length]).toEqual(['diff', 4, 0]);
    expect(h.drain()).toBe(0);
  });

  test('`copy` before the attach answers NOT_ATTACHED with its id (SP5c spec §3.3)', () => {
    const m = call(createMemorySimHandler(), { type: 'copy', id: 5, x0: 0, y0: 60, z0: 0, w: 2, h: 2, d: 2, gen: false }).msg as ErrorMsg;
    expect([m.type, m.jobId, m.code]).toEqual(['error', 5, 'NOT_ATTACHED']);
  });
});

describe('`load` (SP5b spec §2.3, §3.3, D18, D19, D22)', () => {
  const A = diffOf([[4, 10, val(STONE)], [4, 11, val(DIRT, 5)], [20, 4095, val(GLASS)]]);
  const B = diffOf([[0, 0, val(DIRT)]]);
  /** One dense section (fmt 1). */
  const D = diffOf(Array.from({ length: 2600 }, (_, k) => [3, k, val(STONE)] as const));

  test('`load` fills the DiffStore and answers the set, the entry count and 0 skipped', async () => {
    const kv = createMemoryKV();
    await seed(kv, 'w1', [[0, 0, A], [-7, 12, B], [300, -40, D]]);
    // Other worlds' columns, on both sides of w1's key range, stay out.
    await seed(kv, 'w0', [[1, 1, B]]);
    await seed(kv, 'w2', [[0, 0, B], [2, 2, A]]);
    const o = over(kv);
    o.send(loadMsg(1, 'w1'));
    await o.until(1);
    const m = loadedOf(o.got[0]!);
    expect(sortedKeys(m.entryCols)).toEqual(sortedKeys([colKey(0, 0), colKey(-7, 12), colKey(300, -40)]));
    expect([m.id, m.entries, m.unknownStates, m.skippedColumns]).toEqual([1, 3 + 1 + 2600, 0, 0]);
    expect(Number.isFinite(m.decodeMs) && m.decodeMs >= 0, `decodeMs ${m.decodeMs}`).toBe(true);
    expect(o.got[0]!.transfer).toEqual([m.entryCols.buffer]);
    for (const [cx, cz, d] of [[0, 0, A], [-7, 12, B], [300, -40, D], [1, 1, null], [2, 2, null]] as const) {
      const r = call(o.handler, { type: 'diff', id: 9, cx, cz }).msg as DiffMsg;
      expect(entriesOf(r), `(${cx}, ${cz})`).toEqual(d === null ? [] : entriesOf(d));
    }
    // A second `load` is refused, at once.
    const again = call(o.handler, loadMsg(2, 'w2')).msg as ErrorMsg;
    expect([again.type, again.jobId, again.code]).toEqual(['error', 2, 'BAD_MESSAGE']);
  });

  test('a corrupt record is skipped and counted, the others load', async () => {
    const kv = createMemoryKV();
    await seed(kv, 'w1', [[0, 0, A], [5, -5, B]]);
    await seedCorrupt(kv, 'w1', 1, 1);
    const o = over(kv);
    o.send(loadMsg(1, 'w1'));
    await o.until(1);
    const m = loadedOf(o.got[0]!);
    expect([m.entries, m.unknownStates, m.skippedColumns]).toEqual([4, 0, 1]);
    expect(sortedKeys(m.entryCols)).toEqual(sortedKeys([colKey(0, 0), colKey(5, -5)]));
    expect(entriesOf(call(o.handler, { type: 'diff', id: 3, cx: 1, cz: 1 }).msg as DiffMsg)).toEqual([]);
    expect(entriesOf(call(o.handler, { type: 'diff', id: 4, cx: 5, cz: -5 }).msg as DiffMsg)).toEqual(entriesOf(B));
    // Without a rewrite nothing is written: the corrupt record stays.
    expect(kv.dump('diffs')).toHaveLength(3);
  });

  test('a `diff` posted right after `load` waits and returns the loaded entries (with a 50 ms read delay)', async () => {
    const kv = createMemoryKV({ readDelayMs: 50 });
    await seed(kv, 'w1', [[0, 0, A]]);
    const o = over(kv);
    const t0 = performance.now();
    o.send(loadMsg(1, 'w1'));
    o.send({ type: 'diff', id: 2, cx: 0, cz: 0 });
    expect(o.got).toEqual([]);
    await o.until(2);
    expect(performance.now() - t0).toBeGreaterThanOrEqual(45);
    expect(o.got.map((r) => r.msg.type)).toEqual(['loaded', 'diff']);
    expect(entriesOf(o.got[1]!.msg as DiffMsg)).toEqual(entriesOf(A));
  });

  test('a permuted stored table: the entries load under today\'s ids, `unknownStates` counts the unknown key\'s voxels', async () => {
    const N = todayStateTable().length;
    const kv = createMemoryKV();
    // Stored ids: STONE and DIRT through the reversed table, and three voxels of the unknown key (id N), one with fluid.
    const stored = diffOf([[4, 10, val(storedId(STONE))], [4, 11, val(storedId(DIRT), 5)], [5, 0, val(N)], [5, 1, val(N, 3)], [5, 2, val(N)]]);
    await seed(kv, 'w1', [[0, 0, stored], [5, -5, diffOf([[0, 0, val(storedId(GLASS))]])]]);
    const before = kv.dump('diffs');
    const o = over(kv);
    o.send(loadMsg(1, 'w1', { stateTable: permuted() }));
    await o.until(1);
    const m = loadedOf(o.got[0]!);
    expect([m.entries, m.unknownStates, m.skippedColumns]).toEqual([6, 3, 0]);
    // Unknown → air (state 0, fluid 0); a known state keeps its fluid byte.
    expect(entriesOf(call(o.handler, { type: 'diff', id: 2, cx: 0, cz: 0 }).msg as DiffMsg))
      .toEqual([[4, 10, val(STONE)], [4, 11, val(DIRT, 5)], [5, 0, 0], [5, 1, 0], [5, 2, 0]]);
    expect(entriesOf(call(o.handler, { type: 'diff', id: 3, cx: 5, cz: -5 }).msg as DiffMsg)).toEqual([[0, 0, val(GLASS)]]);
    // No `rewrite`: nothing written.
    expect(kv.dump('diffs')).toEqual(before);
  });

  test('`rewrite` with a prefix table writes `worlds` only; with a non-prefix one writes every column re-encoded and the history, in one write, before `loaded`', async () => {
    const today = todayStateTable();
    // A prefix: today's table less its last state (ids are append-only).
    expect(Math.max(STONE, DIRT, GLASS)).toBeLessThan(today.length - 1);
    const kv = createMemoryKV();
    await seed(kv, 'w1', [[0, 0, A], [5, -5, B]], GEN_OLD);
    const diffsBefore = kv.dump('diffs');
    const write = vi.spyOn(kv, 'write');
    const atReply: Record<string, unknown> = {};
    const snapshot = (k: MemoryKV) => () => {
      for (const s of ['worlds', 'diffs', 'history', 'historySteps'] as const) atReply[s] = k.dump(s);
    };
    const prefix = over(kv);
    prefix.send(loadMsg(1, 'w1', { stateTable: today.slice(0, -1), rewrite: { world: recordOf('w1'), history: historyOf('w1') } }), snapshot(kv));
    await prefix.until(1);
    expect(loadedOf(prefix.got[0]!).entries).toBe(4);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0]![0]).toEqual([{ op: 'put', store: 'worlds', key: 'w1', value: recordOf('w1') }]);
    expect(atReply).toEqual({ worlds: [['w1', recordOf('w1')]], diffs: diffsBefore, history: [], historySteps: [] });

    // A non-prefix table: every column under today's ids, each keeping its header genKey, and the history, in one write.
    const N = today.length;
    const kv2 = createMemoryKV();
    const s0 = diffOf([[4, 10, val(storedId(STONE))], [5, 0, val(N)]]);
    const s1 = diffOf([[0, 0, val(storedId(DIRT), 5)]]);
    await seed(kv2, 'w1', [[0, 0, s0], [5, -5, s1]], GEN_OLD);
    const write2 = vi.spyOn(kv2, 'write');
    const other = over(kv2);
    other.send(loadMsg(1, 'w1', { stateTable: permuted(), rewrite: { world: recordOf('w1'), history: historyOf('w1') } }), snapshot(kv2));
    await other.until(1);
    expect(loadedOf(other.got[0]!).unknownStates).toBe(1);
    expect(write2).toHaveBeenCalledTimes(1);
    const ops = write2.mock.calls[0]![0];
    expect(ops.map((op) => [op.op, op.store])).toEqual([['put', 'worlds'], ['put', 'diffs'], ['put', 'diffs'], ['put', 'historySteps'], ['deleteRange', 'historySteps'], ['put', 'history']]);
    expect(atReply['worlds']).toEqual([['w1', recordOf('w1')]]);
    expect(atReply['history']).toEqual([['w1', { worldId: 'w1', done: [0], undone: [] }]]);
    expect(atReply['historySteps']).toEqual([[['w1', 0], { edits: historyOf('w1').steps[0]!.edits }]]);
    const diffsAt = atReply['diffs'] as Array<[readonly [string, number], Uint8Array]>;
    expect(diffsAt.map(([k]) => k)).toEqual([['w1', colKey(0, 0)], ['w1', colKey(5, -5)]]);
    const decoded = diffsAt.map(([, b]) => decodeColumnDiff(b, N));
    expect(decoded.map((d) => entriesOf(d.diff))).toEqual([[[4, 10, val(STONE)], [5, 0, 0]], [[0, 0, val(DIRT, 5)]]]);
    expect(decoded.map((d) => d.genKey)).toEqual([GEN_OLD, GEN_OLD]);
  });

  test('a stateTable rewrite re-encodes each column with its ticks, under the world\'s genKey or another (SP7c §8.1; SP7f §9)', async () => {
    const N = todayStateTable().length;
    const kv = createMemoryKV();
    const s0 = diffOf([[4, 10, val(storedId(STONE))]]);
    const s1 = diffOf([[0, 0, val(storedId(DIRT), 5)]]);
    const t0: FluidTick[] = [{ packedPos: 5, dueOffset: 1 }, { packedPos: 70_000, dueOffset: 4 }, { packedPos: 98_303, dueOffset: 0 }];
    const t1: FluidTick[] = [{ packedPos: 9, dueOffset: 2 }];
    // A tick-only column under the world's genKey: re-encoded with 0 sections and its ticks.
    const t2: FluidTick[] = [{ packedPos: 300, dueOffset: 5 }];
    await seedTicks(kv, 'w1', [[0, 0, s0, t0, GEN], [5, -5, s1, t1, GEN_OLD], [6, -5, diffOf([]), t2, GEN]]);
    const o = over(kv);
    o.send(loadMsg(1, 'w1', { stateTable: permuted(), rewrite: { world: recordOf('w1'), history: null } }));
    await o.until(1);
    expect(loadedOf(o.got[0]!).entries).toBe(2);
    const stored = (kv.dump('diffs') as Array<[readonly [string, number], Uint8Array]>).filter(([k]) => k[0] === 'w1');
    expect(stored.map(([k]) => k[1])).toEqual(sortedKeys([colKey(0, 0), colKey(5, -5), colKey(6, -5)]));
    const byKey = new Map(stored.map(([k, b]) => [k[1], b]));
    expect(byKey.get(colKey(0, 0))).toEqual(encodeColumnDiff(diffOf([[4, 10, val(STONE)]]), GEN, t0));
    expect(byKey.get(colKey(5, -5))).toEqual(encodeColumnDiff(diffOf([[0, 0, val(DIRT, 5)]]), GEN_OLD, t1));
    expect(byKey.get(colKey(6, -5))).toEqual(encodeColumnDiff(diffOf([]), GEN, t2));
    expect(decodeColumnDiff(byKey.get(colKey(0, 0))!, N).ticks).toEqual(t0);
  });

  test('a permuted table with one undecodable column: after `load`, that key is gone and the others are re-encoded', async () => {
    const N = todayStateTable().length;
    const kv = createMemoryKV();
    await seed(kv, 'w1', [[0, 0, diffOf([[4, 10, val(storedId(STONE))]])], [5, -5, diffOf([[0, 0, val(storedId(GLASS))]])]]);
    await seedCorrupt(kv, 'w1', 1, 1);
    const o = over(kv);
    o.send(loadMsg(1, 'w1', { stateTable: permuted(), rewrite: { world: recordOf('w1'), history: null } }));
    await o.until(1);
    expect(loadedOf(o.got[0]!).skippedColumns).toBe(1);
    const diffs = kv.dump('diffs') as Array<[readonly [string, number], Uint8Array]>;
    expect(diffs.map(([k]) => k)).toEqual([['w1', colKey(0, 0)], ['w1', colKey(5, -5)]]);
    expect(diffs.map(([, b]) => entriesOf(decodeColumnDiff(b, N).diff))).toEqual([[[4, 10, val(STONE)]], [[0, 0, val(GLASS)]]]);
    // A null history writes none.
    expect([kv.dump('history'), kv.dump('historySteps')]).toEqual([[], []]);
  });

  test('a permuted-table rewrite whose write is failAt(0)-aborted answers error, and every key in the KV is as it was (ruling P3)', async () => {
    const kv = createMemoryKV();
    await seed(kv, 'w1', [[0, 0, diffOf([[4, 10, val(storedId(STONE))]])]]);
    const dumps = () => (['worlds', 'state', 'history', 'diffs', 'meta', 'historySteps'] as const).map((s) => kv.dump(s));
    const before = dumps();
    kv.failAt(0);
    const o = over(kv);
    o.send(loadMsg(1, 'w1', { stateTable: permuted(), rewrite: { world: recordOf('w1'), history: historyOf('w1') } }));
    await o.until(1);
    const e = o.got[0]!.msg as ErrorMsg;
    expect([e.type, e.jobId, e.code]).toEqual(['error', 1, 'INTERNAL']);
    expect(e.message).toContain('abort');
    expect(e.message).toContain('AbortError');
    expect(dumps()).toEqual(before);
    // Nothing reached the DiffStore either.
    expect(entriesOf(call(o.handler, { type: 'diff', id: 2, cx: 0, cz: 0 }).msg as DiffMsg)).toEqual([]);
  });

  test('a KV open failure → an `error` reply', async () => {
    const o = over(() => Promise.reject(new Error('IndexedDB is not available')));
    o.send(loadMsg(1, 'w1'));
    o.send({ type: 'diff', id: 2, cx: 0, cz: 0 });
    await o.until(2);
    const e = o.got[0]!.msg as ErrorMsg;
    expect([e.type, e.jobId, e.code, e.message]).toEqual(['error', 1, 'INTERNAL', 'IndexedDB is not available']);
    expect(o.got[1]!.msg.type).toBe('diff');
    // A read failure too: a closed connection's read rejects.
    const kv = createMemoryKV();
    kv.closeNow();
    const r = over(kv);
    r.send(loadMsg(3, 'w1'));
    await r.until(1);
    expect([(r.got[0]!.msg as ErrorMsg).jobId, (r.got[0]!.msg as ErrorMsg).code]).toEqual([3, 'INTERNAL']);
  });
});

describe('old saves at `load` (SP7c §8.2, D38)', () => {
  const WATER = val(AIR, WATER_SOURCE);
  const OLD = diffOf([[4, 10, WATER], [4, 11, val(AIR, 0x93)], [4, 12, val(AIR, LAVA_SOURCE)], [5, 0, val(STONE)], [6, 7, val(AIR, packFluid(FLUID_WATER, 3))]]);
  const MIGRATED = diffOf([[4, 10, val(AIR, 0x90)], [4, 11, val(AIR, 0x93)], [4, 12, val(AIR, LAVA_SOURCE)], [5, 0, val(STONE)], [6, 7, val(AIR, 0x93)]]);
  const LAVA = diffOf([[4, 10, val(AIR, LAVA_SOURCE)], [4, 11, val(STONE)]]);
  const flushMsg = (id: number, worldId: string) => ({ type: 'flush', id, state: { ...stateOf(worldId), flushSeq: 0 }, history: null });
  const stored = (kv: MemoryKV, worldId: string) => new Map((kv.dump('diffs') as Array<[readonly [string, number], Uint8Array]>)
    .filter(([k]) => k[0] === worldId).map(([k, b]) => [k[1], b]));
  const entriesAt = (h: SimHandler, cx: number, cz: number) => entriesOf(call(h, { type: 'diff', id: 9, cx, cz }).msg as DiffMsg);
  /** A flush of `worldId` through `o`; its `flushed`. */
  const flushed = async (o: ReturnType<typeof over>, id: number, worldId: string): Promise<FlushedMsg> => {
    const n = o.got.length;
    o.send(flushMsg(id, worldId));
    await o.until(n + 1);
    return o.got[n]!.msg as FlushedMsg;
  };

  test('a load with `fluidSim` false turns every water entry without bit 7 into one with it, leaves lava entries, and marks those columns dirty (the next flush encodes `0x90`)', async () => {
    const kv = createMemoryKV();
    await seed(kv, 'wo1', [[0, 0, OLD], [1, 0, LAVA], [2, 0, diffOf([[0, 0, val(DIRT)]])]]);
    const before = stored(kv, 'wo1');
    const o = over(kv);
    o.send(loadMsg(1, 'wo1', { fluidSim: false }));
    await o.until(1);
    expect(loadedOf(o.got[0]!).entries).toBe(5 + 2 + 1);
    expect(entriesAt(o.handler, 0, 0)).toEqual(entriesOf(MIGRATED));
    expect(entriesAt(o.handler, 1, 0)).toEqual(entriesOf(LAVA));
    // Only the migrated column is dirty: the flush writes it, its water with bit 7, and leaves the others' bytes.
    expect(await flushed(o, 2, 'wo1')).toMatchObject({ ok: true, columns: 1 });
    const after = stored(kv, 'wo1');
    expect(entriesOf(decodeColumnDiff(after.get(colKey(0, 0))!, todayStateTable().length).diff)).toEqual(entriesOf(MIGRATED));
    expect(entriesOf(decodeColumnDiff(after.get(colKey(0, 0))!, todayStateTable().length).diff)[0]![2]! & 0xff).toBe(0x90);
    expect(after.get(colKey(1, 0))).toEqual(before.get(colKey(1, 0)));
    expect(after.get(colKey(2, 0))).toEqual(before.get(colKey(2, 0)));
  });

  test('with `fluidSim` true nothing changes and nothing is dirty', async () => {
    const kv = createMemoryKV();
    await seed(kv, 'wo2', [[0, 0, OLD], [1, 0, LAVA]]);
    const before = stored(kv, 'wo2');
    const o = over(kv);
    o.send(loadMsg(1, 'wo2', { fluidSim: true }));
    await o.until(1);
    expect(entriesAt(o.handler, 0, 0)).toEqual(entriesOf(OLD));
    expect(await flushed(o, 2, 'wo2')).toMatchObject({ ok: true, columns: 0 });
    expect(stored(kv, 'wo2')).toEqual(before);
  });

  test('loading the migrated save again with `fluidSim` true changes nothing more', async () => {
    const kv = createMemoryKV();
    await seed(kv, 'wo3', [[0, 0, OLD]]);
    const first = over(kv);
    first.send(loadMsg(1, 'wo3', { fluidSim: false }));
    await first.until(1);
    expect(await flushed(first, 2, 'wo3')).toMatchObject({ ok: true, columns: 1 });
    const migrated = stored(kv, 'wo3');
    const again = over(kv);
    again.send(loadMsg(1, 'wo3', { fluidSim: true }));
    await again.until(1);
    expect(entriesAt(again.handler, 0, 0)).toEqual(entriesOf(MIGRATED));
    expect(await flushed(again, 2, 'wo3')).toMatchObject({ ok: true, columns: 0 });
    expect(stored(kv, 'wo3')).toEqual(migrated);
    // Even read as an old save again (a session that ended before the record's write), nothing changes: idempotent.
    const twice = over(kv);
    twice.send(loadMsg(1, 'wo3', { fluidSim: false }));
    await twice.until(1);
    expect(entriesAt(twice.handler, 0, 0)).toEqual(entriesOf(MIGRATED));
    expect(await flushed(twice, 2, 'wo3')).toMatchObject({ ok: true, columns: 0 });
  });

  const SMALL_LAVA = val(AIR, LAVA_SOURCE | FLUID_FINITE);
  /** `d` (`OLD` or `LAVA`) with its endless lava small. */
  const lavaMigrated = (d: ColumnDiff): ColumnDiff => ({ ...d, value: d.value.map((v) => (v === val(AIR, LAVA_SOURCE) ? SMALL_LAVA : v)) });

  test('a load with lavaSim false turns every lava entry without bit 7 into small lava, leaves water, and marks those columns dirty', async () => {
    const kv = createMemoryKV();
    const already = diffOf([[4, 10, SMALL_LAVA]]);
    await seed(kv, 'wl1', [[0, 0, OLD], [1, 0, LAVA], [2, 0, diffOf([[0, 0, WATER]])], [3, 0, already]]);
    const before = stored(kv, 'wl1');
    const o = over(kv);
    o.send(loadMsg(1, 'wl1', { lavaSim: false }));
    await o.until(1);
    expect(loadedOf(o.got[0]!).entries).toBe(5 + 2 + 1 + 1);
    expect(entriesAt(o.handler, 0, 0)).toEqual(entriesOf(lavaMigrated(OLD)));
    expect(entriesAt(o.handler, 1, 0)).toEqual([[4, 10, SMALL_LAVA], [4, 11, val(STONE)]]);
    expect(entriesAt(o.handler, 2, 0)).toEqual([[0, 0, WATER]]);
    expect(await flushed(o, 2, 'wl1')).toMatchObject({ ok: true, columns: 2 });
    const after = stored(kv, 'wl1');
    expect(entriesOf(decodeColumnDiff(after.get(colKey(0, 0))!, todayStateTable().length).diff)).toEqual(entriesOf(lavaMigrated(OLD)));
    expect(entriesOf(decodeColumnDiff(after.get(colKey(1, 0))!, todayStateTable().length).diff)).toEqual(entriesOf(lavaMigrated(LAVA)));
    for (const cx of [2, 3]) expect(after.get(colKey(cx, 0))).toEqual(before.get(colKey(cx, 0)));
  });

  test('with lavaSim true nothing changes and nothing is dirty', async () => {
    const kv = createMemoryKV();
    await seed(kv, 'wl2', [[0, 0, OLD], [1, 0, LAVA]]);
    const before = stored(kv, 'wl2');
    const o = over(kv);
    o.send(loadMsg(1, 'wl2', { lavaSim: true }));
    await o.until(1);
    expect(entriesAt(o.handler, 0, 0)).toEqual(entriesOf(OLD));
    expect(entriesAt(o.handler, 1, 0)).toEqual(entriesOf(LAVA));
    expect(await flushed(o, 2, 'wl2')).toMatchObject({ ok: true, columns: 0 });
    expect(stored(kv, 'wl2')).toEqual(before);
  });

  test('a load with neither field runs both steps', async () => {
    const kv = createMemoryKV();
    await seed(kv, 'wl3', [[0, 0, OLD], [1, 0, LAVA], [2, 0, diffOf([[0, 0, val(DIRT)]])]]);
    const o = over(kv);
    o.send(loadMsg(1, 'wl3', { fluidSim: false, lavaSim: false }));
    await o.until(1);
    expect(entriesAt(o.handler, 0, 0)).toEqual(entriesOf(lavaMigrated(MIGRATED)));
    expect(entriesAt(o.handler, 1, 0)).toEqual(entriesOf(lavaMigrated(LAVA)));
    expect(await flushed(o, 2, 'wl3')).toMatchObject({ ok: true, columns: 2 });
  });

  test('a non-prefix rewrite of an old save re-encodes its columns migrated, in the transaction that writes the record', async () => {
    const kv = createMemoryKV();
    const at = (s: number, f = 0) => val(storedId(s), f);
    const w = await kv.write(flushOps('wo4', [{ key: colKey(0, 0), bytes: encodeColumnDiff(diffOf([[4, 10, at(AIR, WATER_SOURCE)], [4, 11, at(STONE)]]), GEN) }], stateOf('wo4'), null, null));
    expect(w.status).toBe('complete');
    const o = over(kv);
    const world = { ...recordOf('wo4'), fluidSim: 1 as const };
    o.send(loadMsg(1, 'wo4', { stateTable: permuted(), fluidSim: false, rewrite: { world, history: null } }));
    await o.until(1);
    expect(entriesAt(o.handler, 0, 0)).toEqual([[4, 10, val(AIR, 0x90)], [4, 11, val(STONE)]]);
    expect(entriesOf(decodeColumnDiff(stored(kv, 'wo4').get(colKey(0, 0))!, todayStateTable().length).diff)).toEqual([[4, 10, val(AIR, 0x90)], [4, 11, val(STONE)]]);
    expect(kv.dump('worlds').find(([k]) => k === 'wo4')?.[1]).toEqual(world);
  });
});

describe('S1: an SP7c save with a big lake partly drained (SP7d §9.5)', () => {
  /**
   * The lake's column: seed '42', default profile, the nearest column to the spawn's (0, 0) whose lake's top layer covers
   * it whole (Task 23's scan, 58 × 58 columns around the spawn): the 126,633-voxel lake at y 102 … 120 (its top layer at
   * y 120), more than `PERMANENT_BODY_VOXELS` and past every window's footprint.
   */
  const S1_LAKE_COLUMN = [-14, 4] as const;
  const [CX, CZ] = S1_LAKE_COLUMN;
  const params = resolveProfile('default');
  /** The patch, the lake's top layer inside the column: x X0 … X0 + 15, z Z0 … Z0 + 15 at y `top`. */
  const X0 = 16 * CX;
  const Z0 = 16 * CZ;
  /** The residue the drain left: 2/8 finite (level 6, bit 7), on the patch's west edge. */
  const RESIDUE = val(AIR, packFluid(FLUID_WATER, 6) | FLUID_FINITE);
  let store: VoxelStore;
  let top = 0;
  const genAt = (x: number, y: number, z: number): number => generatedAt(store.generated(x >> 4, z >> 4)!, x, y, z);
  const inPatch = (x: number, z: number): boolean => x >= X0 && x < X0 + 16 && z >= Z0 && z < Z0 + 16;
  /** The horizontal Manhattan distance from (x, z) to the patch. */
  const toPatch = (x: number, z: number): number => Math.max(X0 - x, 0, x - X0 - 15) + Math.max(Z0 - z, 0, z - Z0 - 15);
  /** A generated top-layer source outside the patch (the save left it undrained). */
  const undrainedSource = (x: number, z: number): boolean => !inPatch(x, z) && genAt(x, top, z) === val(AIR, WATER_SOURCE);

  beforeAll(async () => {
    store = (await genRegion({ seed: '42', params, cx0: CX - 3, cz0: CZ - 3, w: 7, h: 7, upTo: 'L', order: 'spiral', threads: 1, shared: true })).view.store;
    expect(store.shared).toBe(true);
    // The top layer: the highest generated water over the column's middle, lake water (sources) at every (lx, lz).
    top = 319;
    while (top > -64 && fluidType(genAt(X0 + 8, top, Z0 + 8) & 0xFF) !== FLUID_WATER) top--;
    for (let z = Z0; z < Z0 + 16; z++) for (let x = X0; x < X0 + 16; x++) expect(genAt(x, top, z), `(${x}, ${top}, ${z})`).toBe(val(AIR, WATER_SOURCE));
  }, 180_000);

  test('an SP7c save with a big lake partly drained opens under SP7d: untouched voxels read permanent; the residue is finite; once touched, the drained patch refills to its generated water at rest and nothing farther than 12 blocks changes (S1)', async () => {
    expect(top, 'the scan\'s top layer').toBe(120);
    // The save: the patch drained (air entries), its residue at (0, 8) and the touched voxel at (15, 8), each with an
    // undrained source beside it outside the patch; an SP7c save (its record's `fluidSim: 1`, `load`'s `fluidSim` true).
    const residue: [number, number, number] = [X0, top, Z0 + 8];
    const touched: [number, number, number] = [X0 + 15, top, Z0 + 8];
    expect([undrainedSource(X0 - 1, Z0 + 8), undrainedSource(X0 + 16, Z0 + 8)], 'lake water beside both').toEqual([true, true]);
    const saved: Array<[number, number, number, number]> = [];
    for (let z = Z0; z < Z0 + 16; z++) for (let x = X0; x < X0 + 16; x++) saved.push([x, top, z, x === residue[0] && z === residue[2] ? RESIDUE : val(AIR)]);
    const kv = createMemoryKV();
    await seed(kv, 's1', [[CX, CZ, diffOf(saved.map(([x, y, z, v]) => [sectionOf(y), idxOf(x, y, z), v]))]]);
    // The store as D builds it from those entries, written through a handler that never resumes (no tick).
    const h = createMemorySimHandler();
    expect(call(h, { type: 'attach', handles: store.handles(), thread: 15 }).msg).toEqual({ type: 'attached' });
    const r = call(h, { type: 'edits', id: 1, edits: saved.map(([x, y, z, v]) => ({ x, y, z, op: 'set', value: v, expect: valueAt(store, x, y, z) })) }).msg as EditedMsg;
    expect(r.refused).toBeNull();
    h.drain();
    // The real client over the real handler in process, on the fake clock.
    const clock = createFakeClock();
    const handler = createSimHandler({ openKV: async () => kv, clock, searchBudget: Infinity });
    const failures: Error[] = [];
    const client = createSimClient(() => inProcessSimWorker(handler, () => 0), { onFailure: (e) => { failures.push(e); } });
    await client.attach(store.handles());
    const sim = vi.mocked(createFluidSim).mock.results.at(-1)!.value as FluidSim;
    const perm = vi.mocked(createPermanence).mock.results.at(-1)!.value as Permanence;
    const { type: _type, id: _id, ...load } = loadMsg(0, 's1', { fluidSim: true });
    expect((await client.load(load)).entries).toBe(256);
    client.simResume('42', params);
    await client.view(CX, CZ, 4);
    expect([sim.pendingCount(), sim.parkedCount()], 'nothing scheduled by the load').toEqual([0, 0]);
    /** The class the engine reads at (x, y, z) now (`voxelClass` over the store's value and the generated one). */
    const classOf = (x: number, y: number, z: number): number => voxelClass(valueAt(store, x, y, z), genAt(x, y, z), perm.classOf, x, y, z);
    // Untouched voxels read permanent: the lake's second layer under the patch, and the top layer beside it.
    for (let z = Z0; z < Z0 + 16; z++) for (let x = X0; x < X0 + 16; x++) expect(classOf(x, top - 1, z), `(${x}, ${top - 1}, ${z})`).toBe(CLASS_PERMANENT);
    expect(classOf(X0 - 1, top, Z0 + 8)).toBe(CLASS_PERMANENT);
    // The residue is finite (bit 7).
    expect(classOf(...residue)).toBe(CLASS_FINITE);
    // Touched: a stone placed and broken on the dry voxel, as clicks (`looseFluid`); then one water step at a time.
    const click = (value: number, expectV: number) => client.edits([{ x: touched[0], y: touched[1], z: touched[2], op: 'set', value, expect: expectV, looseFluid: true } as Edit]);
    expect((await click(val(STONE), val(AIR))).refused).toBeNull();
    expect((await click(val(AIR), val(STONE))).refused).toBeNull();
    for (let steps = 0; steps < 400 && sim.pendingCount() > 0; steps++) clock.advance(STEP_MS);
    expect(sim.pendingCount(), 'at rest within 400 water steps').toBe(0);
    expect(failures, 'no latch').toEqual([]);
    // Bounded: every voxel changed since the load lies within 12 of the patch (farther out, the store at the load held
    // the generated values: the save's entries are the patch's), over the whole region at full height.
    const far: string[] = [];
    for (let z = 16 * (CZ - 3); z < 16 * (CZ + 4); z++) {
      for (let x = 16 * (CX - 3); x < 16 * (CX + 4); x++) {
        if (toPatch(x, z) <= 12) continue;
        const g = store.generated(x >> 4, z >> 4)!;
        for (let y = -64; y < 320; y++) if (valueAt(store, x, y, z) !== generatedAt(g, x, y, z)) far.push(`(${x}, ${y}, ${z})`);
      }
    }
    expect(far, 'changed voxels farther than 12 from the patch').toEqual([]);
    // Refilled (SP7d §9.5, R31): the touch restores the generated source it broke, and a dry voxel between two standing
    // sources becomes a source again (the new-source rule over permanent lake water), so the drained patch and its
    // residue come back to their generated water.
    const unhealed: string[] = [];
    for (const [x, y, z] of saved) if (valueAt(store, x, y, z) !== genAt(x, y, z)) unhealed.push(`(${x}, ${y}, ${z})`);
    expect(unhealed, 'patch voxels not back at their generated value at rest').toEqual([]);
    client.dispose();
  });
});

describe('`flushSyncPart` (SP5b spec §6.2: the `persist.flush` bench row times the sim\'s own synchronous part)', () => {
  test('`flushSyncPart` of 64 marked keys returns their ops, the keys as `taken` and the batch\'s bytes; the dirty set is empty after it', () => {
    const diffs = createDiffStore();
    /** One full dense section (fmt 1) at sy 2. */
    const dense: ColumnDiff = { sy: new Uint8Array(4096).fill(2), idx: Uint16Array.from({ length: 4096 }, (_, k) => k), value: new Uint32Array(4096).fill(val(STONE)) };
    const keys: number[] = [];
    const cols: Array<{ key: number; bytes: Uint8Array | null }> = [];
    let bytes = 0;
    for (let i = 0; i < 64; i++) {
      const cx = (i & 7) - 4;
      const cz = (i >> 3) - 4;
      const key = colKey(cx, cz);
      keys.push(key);
      // Every eighth column holds no entry (its key is deleted); the others a few entries, one a dense section.
      if (i % 8 === 7) {
        cols.push({ key, bytes: null });
        continue;
      }
      const d = i === 0 ? dense : diffOf([[i % 24, i, val(STONE)], [(i + 5) % 24, 4095 - i, val(DIRT, 3)]]);
      diffs.setColumn(cx, cz, d);
      const b = encodeColumnDiff(d, GEN);
      bytes += b.byteLength;
      cols.push({ key, bytes: b });
    }
    // `setColumn` marks nothing: the 64 keys are marked as edits would mark them.
    expect(diffs.takeDirty()).toHaveLength(0);
    diffs.markDirty(keys);
    const state = { ...stateOf('wp'), flushSeq: 5 };
    const history = historyOf('wp');
    const world = recordOf('wp');
    const r = flushSyncPart(diffs, 'wp', GEN, state, history, world);
    expect(r.ops).toEqual(flushOps('wp', cols, state, history, world));
    expect([...r.taken]).toEqual(keys);
    expect(r.bytes).toBe(bytes);
    expect(r.ops).toHaveLength(64 + 1 + 3 + 1);
    expect(diffs.takeDirty()).toHaveLength(0);
    // Nothing marked: a batch of the state alone.
    const empty = flushSyncPart(diffs, 'wp', GEN, state, null, null);
    expect([empty.ops, [...empty.taken], empty.bytes]).toEqual([[{ op: 'put', store: 'state', key: 'wp', value: state }], [], 0]);
  });

  /** A `TickSource` holding `ticks` by colKey (unsorted, as the engine need not give them), none elsewhere. */
  const ticksFrom = (ticks: ReadonlyMap<number, readonly FluidTick[]>): TickSource => ({
    ticksOf: (cx, cz) => ticks.get(colKey(cx, cz)) ?? [],
    trailerOver: () => 0,
    columnsWithTicks: () => [...ticks.keys()].sort((a, b) => a - b),
  });

  test('flushSyncPart writes a tick-only column and deletes a column with neither (SP7c §5.5)', () => {
    const diffs = createDiffStore();
    const T = [{ packedPos: 900, dueOffset: 3 }, { packedPos: 12, dueOffset: 5 }, { packedPos: 4100, dueOffset: 1 }];
    const tickOnly = colKey(2, -3);
    const neither = colKey(-4, 1);
    diffs.markDirty([tickOnly, neither]);
    const state = { ...stateOf('wp'), flushSeq: 6 };
    const r = flushSyncPart(diffs, 'wp', GEN, state, null, null, ticksFrom(new Map([[tickOnly, T]])));
    const bytes = encodeColumnSections(null, GEN, T);
    expect(r.ops).toEqual(flushOps('wp', [{ key: tickOnly, bytes }, { key: neither, bytes: null }], state, null, null));
    expect(r.bytes).toBe(10 + 2 + 3 * 6);
    const d = decodeColumnDiff((r.ops[0] as { value: Uint8Array }).value, 1);
    expect([d.diff.sy.length, d.ticks]).toEqual([0, [T[1], T[0], T[2]]]);
    // With no source (the bench's call) the same two keys are both deleted.
    diffs.markDirty([tickOnly, neither]);
    expect(flushSyncPart(diffs, 'wp', GEN, state, null, null).ops).toEqual(flushOps('wp', [{ key: tickOnly, bytes: null }, { key: neither, bytes: null }], state, null, null));
  });

  test('a column with entries and ticks encodes both (SP7c §8.1)', () => {
    const diffs = createDiffStore();
    const d = diffOf([[3, 9, val(STONE)], [17, 4000, val(DIRT, 3)]]);
    diffs.setColumn(5, 5, d);
    const key = colKey(5, 5);
    diffs.markDirty([key]);
    const T = [{ packedPos: 70_000, dueOffset: 2 }, { packedPos: 7, dueOffset: 0 }];
    const state = { ...stateOf('wp'), flushSeq: 7 };
    const r = flushSyncPart(diffs, 'wp', GEN, state, null, null, ticksFrom(new Map([[key, T]])));
    const want = encodeColumnDiff(d, GEN, T);
    expect(r.ops).toEqual(flushOps('wp', [{ key, bytes: want }], state, null, null));
    expect(r.bytes).toBe(want.byteLength);
    const got = decodeColumnDiff((r.ops[0] as { value: Uint8Array }).value, todayStateTable().length);
    expect(entriesOf(got.diff)).toEqual(entriesOf(d));
    expect(got.ticks).toEqual([T[1], T[0]]);
  });
});
