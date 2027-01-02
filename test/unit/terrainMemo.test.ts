/**
 * `withTerrainMemo` (SP8b1 spec §8): a first fill's T column is answered from the columns an earlier open kept, equal to
 * the generated one; one hit in `CHECK_EVERY` is generated again and compared; nothing else is answered from them.
 */
import { expect, test } from 'vitest';
import { regionHash } from '../../src/metrics/region';
import { createTaskHandler, type TaskHandler } from '../../src/workers/taskHandler';
import { createStore } from '../../src/world/store/store';
import { paramsWith } from '../harness/gen';
import { CHECK_EVERY, withTerrainMemo, type TerrainMemo } from '../harness/terrainMemo';

const MiB = 1 << 20;

/** An open's worker over its own store: the wrapped handler, and how many T jobs reached the real one. */
function opened(memo: TerrainMemo, seedText = '42', take?: boolean) {
  const store = createStore({ shared: true, maxBlockBytes: 32 * MiB, maxByteBytes: 32 * MiB });
  const real = createTaskHandler();
  const counted = { ran: 0, sharing: true };
  const h: TaskHandler = withTerrainMemo({
    drain: () => real.drain(),
    handle(raw) {
      if ((raw as { type: string }).type === 'terrain') counted.ran++;
      return real.handle(raw);
    },
  }, { store, memo, sharing: () => counted.sharing, ...(take === undefined ? {} : { take }) });
  expect(h.handle({ type: 'attach', handles: store.handles(), thread: 1 }).msg.type).toBe('attached');
  expect(h.handle({ type: 'configure', epoch: 3, seedText, params: paramsWith({}), epochs: store.epochs.cells.buffer }).msg.type).toBe('ready');
  const scope = Atomics.load(store.epochs.cells, 0);
  let jobId = 0;
  const terrain = (cx: number, cz: number, over: object = {}) => h.handle({ type: 'terrain', jobId: jobId++, epoch: 3, scope, cx, cz, ...over }).msg;
  const hash = (cx: number, cz: number) => regionHash(store, cx, cz, 1, 1);
  return { store, counted, terrain, hash };
}

test('a later open of the same world takes each T column from the first, equal to the generated one, but for one in CHECK_EVERY', () => {
  const memo: TerrainMemo = new Map();
  const a = opened(memo);
  const b = opened(memo);
  const columns = Array.from({ length: CHECK_EVERY + 2 }, (_, i) => [i % 5, (i / 5) | 0] as const);
  for (const [cx, cz] of columns) expect(a.terrain(cx, cz)).toMatchObject({ type: 'columnDone', job: 'terrain', cx, cz, versions: null });
  expect([a.counted.ran, memo.size]).toEqual([columns.length, columns.length]);
  for (const [cx, cz] of columns) {
    expect(b.terrain(cx, cz)).toMatchObject({ type: 'columnDone', job: 'terrain', epoch: 3, cx, cz, versions: null });
    expect(b.hash(cx, cz)).toEqual(a.hash(cx, cz));
    expect(b.store.table.epoch(b.store.table.find(cx, cz))).toBe(3);
  }
  // The first hit and the one CHECK_EVERY later.
  expect(b.counted.ran).toBe(2);
});

test('a kept column that the generator no longer makes throws', () => {
  const memo: TerrainMemo = new Map();
  opened(memo).terrain(0, 0);
  const [[key, kept]] = [...memo] as [[string, NonNullable<ReturnType<TerrainMemo['get']>>]];
  const sy = kept.blocks.findIndex((b) => b !== null);
  const blocks = kept.blocks.slice();
  blocks[sy] = Uint8Array.from(blocks[sy]!, (v, i) => (i === 0 ? v ^ 1 : v));
  memo.set(key, { ...kept, blocks });
  expect(() => opened(memo).terrain(0, 0)).toThrow('terrainMemo: column (0, 0) generated again differs');
});

test('another world, a superseded scope, another epoch and every job after the first fill go to the handler', () => {
  const memo: TerrainMemo = new Map();
  opened(memo).terrain(0, 0);
  opened(memo).terrain(1, 0);
  const other = opened(memo, '43');
  other.terrain(0, 0);
  expect([other.counted.ran, memo.size]).toEqual([1, 3]);

  const w = opened(memo);
  w.terrain(0, 0);
  expect(w.terrain(1, 0, { scope: Atomics.load(w.store.epochs.cells, 0) + 1 })).toMatchObject({ type: 'error', code: 'ABORTED' });
  expect(w.terrain(1, 0, { epoch: 4 })).toMatchObject({ type: 'error', code: 'STALE_EPOCH' });
  const ran = w.counted.ran;
  w.terrain(1, 0);
  expect(w.counted.ran).toBe(ran);
  w.store.freeColumn(1, 0);
  w.counted.sharing = false;
  expect(w.terrain(1, 0)).toMatchObject({ type: 'columnDone' });
  expect(w.counted.ran).toBe(ran + 1);
});

test('a column taken where others stood holds what T would leave there, its versions among them; one still held goes to the handler', () => {
  const memo: TerrainMemo = new Map();
  const columns = [[0, 0], [64, 0], [0, 0], [64, 0]] as const; // one record of the 64 × 64 torus
  const walk = (w: ReturnType<typeof opened>) => columns.map(([cx, cz]) => {
    expect(w.terrain(cx, cz)).toMatchObject({ type: 'columnDone', cx, cz });
    const base = w.store.table.find(cx, cz);
    const seen = [w.hash(cx, cz), w.store.table.blockVersion(base), w.store.table.lightVersion(base), w.store.table.status(base)];
    w.store.freeColumn(cx, cz);
    return seen;
  });
  // `take` false: each column generated, the repeated ones compared with the kept.
  const a = opened(memo, '42', false);
  const want = walk(a);
  expect([a.counted.ran, memo.size]).toEqual([4, 2]);
  expect(want.map((w) => w[1])).toEqual([1, 2, 3, 4]);
  const b = opened(memo);
  expect(walk(b)).toEqual(want);
  expect(b.counted.ran).toBe(1); // the first hit, checked

  b.terrain(0, 0);
  const ran = b.counted.ran;
  expect(b.terrain(64, 0)).toMatchObject({ type: 'error' });
  expect(b.counted.ran).toBe(ran + 1);
});

test('with `take` false a generated column that differs from the kept one throws', () => {
  const memo: TerrainMemo = new Map();
  opened(memo).terrain(0, 0);
  const [[key, kept]] = [...memo] as [[string, NonNullable<ReturnType<TerrainMemo['get']>>]];
  memo.set(key, { ...kept, aux: Uint8Array.from(kept.aux, (v, i) => (i === 0 ? v ^ 1 : v)) });
  expect(() => opened(memo, '42', false).terrain(0, 0)).toThrow('terrainMemo: column (0, 0) generated again differs');
});
