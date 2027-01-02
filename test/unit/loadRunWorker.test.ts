/**
 * `loadRunWorker.ts` (SP8b1 spec §8): the worker of a run that shares its terrain carries each T column it generates back
 * in the job's reply, and a later run's worker, given those columns first, answers their T jobs from them.
 */
import { expect, test } from 'vitest';
import { regionHash } from '../../src/metrics/region';
import { createStore } from '../../src/world/store/store';
import { paramsWith } from '../harness/gen';
import { createTaskHandler, type KeptColumns, type KeptReply } from '../harness/loadRunWorker';

const MiB = 1 << 20;

/** A run's worker over the run's own store, given `columns` first, as `loadRun` posts them. */
function opened(columns: KeptColumns) {
  const store = createStore({ shared: true, maxBlockBytes: 32 * MiB, maxByteBytes: 32 * MiB });
  const h = createTaskHandler();
  expect(h.handle({ type: 'keep', columns })).toBeUndefined();
  expect(h.handle({ type: 'attach', handles: store.handles(), thread: 1 })!.msg.type).toBe('attached');
  expect(h.handle({ type: 'configure', epoch: 3, seedText: '42', params: paramsWith({}), epochs: store.epochs.cells.buffer })!.msg.type).toBe('ready');
  let jobId = 0;
  const terrain = (cx: number, cz: number) =>
    h.handle({ type: 'terrain', jobId: jobId++, epoch: 3, scope: Atomics.load(store.epochs.cells, 0), cx, cz })!.msg as { type: string } & KeptReply;
  return { terrain, hash: (cx: number) => regionHash(store, cx, 0, 1, 1) };
}

test('each generated column comes back with its reply, over shared memory, and a later run answers it from there, the same column', () => {
  const kept: KeptColumns = new Map();
  const a = opened(kept);
  for (const cx of [0, 1, 2]) {
    const r = a.terrain(cx, 0);
    expect(r.type).toBe('columnDone');
    expect(r.kept!.column).toMatchObject({ cx, cz: 0 });
    expect(r.kept!.column.dump.buffer).toBeInstanceOf(SharedArrayBuffer);
    kept.set(r.kept!.key, r.kept!.column);
  }
  expect(kept.size).toBe(3);
  const b = opened(kept);
  for (const cx of [0, 1, 2]) {
    const r = b.terrain(cx, 0);
    expect(r).toMatchObject({ type: 'columnDone', job: 'terrain', cx, cz: 0 });
    expect(r.kept).toBeUndefined();
    expect(b.hash(cx)).toEqual(a.hash(cx));
  }
  // Column 1's dump under column 2's key shows that the answer comes from the dump.
  const [k0, k1, k2] = [...kept.keys()] as [string, string, string];
  const c = opened(new Map([[k0, kept.get(k0)!], [k1, kept.get(k1)!], [k2, { ...kept.get(k1)!, cx: 2 }]]));
  c.terrain(0, 0);
  expect(() => c.terrain(2, 0)).toThrow('the dump kept for column (2, 0) does not read as that column');
  // A column nobody kept is generated and comes back.
  expect(c.terrain(3, 0).kept).toBeDefined();
});
