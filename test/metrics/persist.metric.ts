import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { colKey, colKeyCx, colKeyCz, WINDOW_HALF } from '../../src/core/coords';
import { parseHex64, type Hash64 } from '../../src/core/hash';
import { canonicalJSON } from '../../src/core/params/canonical';
import { resolveProfile } from '../../src/core/params/profiles';
import { seedFromInput } from '../../src/core/seed';
import { findSpawn } from '../../src/gen/column/spawn';
import { createGenContext } from '../../src/gen/context';
import { decodeColumnDiff, DiffDecodeError, encodeColumnDiff, encodedSize, type FluidTick } from '../../src/persist/diffCodec';
import { STORES, type WriteOp } from '../../src/persist/kv';
import { createMemoryKV, type MemoryKV } from '../../src/persist/memory';
import {
  assembleHistory, createSaves, DEFAULT_SPEED, DEFAULT_T, HISTORY_STEPS, loadParams, MAX_NAME, MAX_PLACES, newState, NO_VALUE,
  todayStateTable, wholeWrite, writeRecord, type HistoryRecord, type HistoryWrite, type PlayerRecord, type StateRecord, type WorldDump, type WorldRecord,
} from '../../src/persist/saves';
import { readWiworld, wiworldHash, writeWiworld } from '../../src/persist/wiworld';
import { createDiffStore } from '../../src/sim/diffStore';
import { STATE_BOUNDS } from '../../src/ui/world/stateBounds';
import type { DiffMsg, Edit, EditedMsg, FlushedMsg, FromSim } from '../../src/workers/protocol';
import { createSimHandler, type SimHandler } from '../../src/workers/simHandler';
import { AIR, GLASS, ICE, REGISTRY, STONE, TORCH } from '../../src/world/blocks/index';
import type { ColumnDiff } from '../../src/world/store/api';
import { freshLightMismatches } from '../harness/lightCheck';
import { currentTier, metricTest } from '../harness/metric';
import {
  bytesOf, createWorld, type Edited, editMix, flush, hexOf, MIX, now, percentile, pickVoxel, place, player, problemList,
  PROBLEMS, RD, recordValues, round3, sameJson, sleep, slots, staleVoxels, stateDiffs, storedCols, storedState, storedWorld,
  surfaceAt, syncMs, val, valueAt, vkey,
} from '../harness/persistCases';
import { openPersistWorld } from '../harness/persistWorld';
import { genRegion } from '../harness/region';
import { testRng } from '../harness/stats';

/**
 * E1-E4 and E5's flush part (SP5b spec §6.1, D28; master §6.4), every part `max 0` from SP5b, exact. E6 and E7 are in
 * `persistCopies.metric.ts` (split off by SP7f §10: whole, the file held one worker of a CI job for 291 s), and the
 * helpers both files share in `test/harness/persistCases.ts`. Seeded with `testRng`; every problem names its seed and
 * case. The worlds are opened in process on the real stack through `openPersistWorld` (`test/harness/persistWorld.ts`:
 * §3.4's open, the page's edit path, block history, hotbar, places, apply control with the modification mode, and
 * autosave, over a `MemoryKV`), at RD 4, with seed 42's spawn column (0, 0) as the centre.
 *
 * - **E1** (the codec, no world): 10,000 random columns (1,000 on the fast tier), each holding 1-3 sections at random
 *   `sy` (every `sy` 0-23 drawn over the run), each section's count from {1, 2559, 2560, 4096}, state ids ≥ 256, fluid 0
 *   and 127, trailers of 0, 1 and 40 ticks with `packedPos` near 2^32 − 1. `roundTripFailures`: decode(encode(d)) ≠ d
 *   (entries, genKey, ticks), or, on every 10th column, a DiffStore rebuilt from the decoded column (`setColumn`) reading
 *   differently from one filled entry by entry. `canonicalFailures`: encode(decode(b)) ≠ b; the bytes of the same column
 *   in a shuffled order (entries and ticks) ≠ b; the size ≠ `encodedSize` (the format's arithmetic); not every `sy`
 *   drawn; a case of the committed fixture `test/fixtures/columnDiffV1.json` not encoding to its hex. `rejectFailures`:
 *   one malformed case of §2.2 per column, the cases in turn (a bad `v` or `fmt`, more than 24 sections, `sy` ≥ 24,
 *   sections out of order, n = 0, a sparse n ≥ 2560, a dense popcount ≠ n, a dense n < 2560, a non-zero unmasked voxel,
 *   `idx` ≥ 4096, entries or ticks out of order, a state ≥ the stored table's length, a fluid byte of 255 or 128, a
 *   short or an over-long buffer; a case the column cannot carry passes to the next), decoded without a
 *   `DiffDecodeError`.
 * - **E2** (`.wiworld`): an amplified world with 20 edits of every kind, one of them undone (history on both sides),
 *   two places and a walking player is exported from its last committed save (`readAll`, `writeWiworld`) and imported
 *   into another KV under a new id (`readWiworld`, `writeAll`, as the menu's Import). `roundTripMismatches`: any saved
 *   part different except `id` and `updated` (the record, the state, the history, every column's bytes), `wiworldHash`
 *   different; a file with an undecodable column not imported with it skipped and counted; a D15 reject (not gzip, a bad
 *   magic, another `format`, version 3, a record past the end) not refused with its reason, or writing anything; and
 *   each `state` and `history` field §2.1's normaliser handles (an out-of-range speed, a bad mode, `t`, `speedIndex`, a
 *   pose at x −`WINDOW_HALF`, past `?at`'s bound (kept), a pose with x or z outside the world window or y outside the
 *   camera's range (no player), the hotbar through `normalizeHotbar` (an unknown type, a malformed and a missing slot,
 *   an active slot past 8), a place's colour and position, a long name, 300 places, a step outside the world, one with
 *   an unknown state, 120 steps on each side) not read as its rule says. `regionHashMismatches`: `genRegion`'s upTo 'L' 7 × 7 window around the world's centre with the
 *   imported columns as its `diff` (`litRegionHash`) against the source world's window.
 * - **E3** (reload): a world opened with a walking player at `t` 0.3, its own hotbar (no slot a default, slot 3 active)
 *   and two places; 50
 *   edits of `test/integration/edit.test.ts`'s mix (stone, glass, ice, torch, wall torch, ladder, waterlogged ladder,
 *   water, lava, breaks; every 4th on a column border); `flushNow`; disposed (coordinator, pool and sim); reopened from
 *   the same KV. `reloadHashMismatches`: the 7 × 7 window's `litRegionHash` against before, and each edited voxel against
 *   its latest value. `reloadStateMismatches`: the opened world not at its stored pose, time, hotbar, slot and places; the pose,
 *   mode, speed, time, hotbar, slot, history and places after the reload against before. Then the second case: the last
 *   step's voxel edited again with its reply delayed 40 ms past a flush posted at once (the hide trigger's), the world
 *   reopened, and every step undone: exactly one "the blocks changed" refusal (the stale step dropped, D32) and 49
 *   undone, every older step's voxel back to its value before the step, the stale voxel at its newest value.
 * - **E4** (aborted flush; KV-level reopens, at the sim's level): the sim handler attached to a seed-42 `genRegion`
 *   region (10 × 10 columns at the spawn, upTo 'L', a shared store); 64 columns (the inner 8 × 8) edited, 4 of them with
 *   a dense section, flushed; all 64 edited again, a `record` and a history sent; then for every op index k of that
 *   flush (64 columns, the state, the history, the record) and at `'commit'`, `failAt(k)` and a flush.
 *   `abortedFlushInconsistent`: an abort answered ok, a KV not equal to the committed snapshot, a fresh handler's `load`
 *   whose DiffStore differs from it. `lostAfterRetry`: the next flush not committing the union with `flushSeq` + 1, or
 *   the aborted batch's history or record missing from it; an edit handled between a flush's encode and its completion
 *   missing from the next flush (after a completed flush and after an aborted one); a column whose entries were all
 *   reverted to the generated value keeping an entry (its key deleted, or, from SP7c, holding only the reverts' pending
 *   ticks, its spec §5.5: this sim never resumes). `crashedFlushInconsistent`: after `crashNext()` and a flush that
 *   never settles, a fresh handler's `load` differing from the last committed snapshot, or the stored `flushSeq` moved.
 * - **E5's flush part** (`.out/E5.flush.json`): rounds (2 on the fast tier, 3 otherwise) of batches of 1-3 voxels, a
 *   completed flush, more batches, a flush posted and one more batch after it, the KV writing in 25 ms; the session torn
 *   down at a seeded point within that flush's window (half the rounds with the write crashed: it never commits), then
 *   reopened from the KV's committed state. `flushStale`: a voxel not at the value the committed flush holds (an edit
 *   before it not at its latest value, an edit after it present, a batch half applied). `flushLightMismatches`: each
 *   edited column's 3 × 3 against a fresh `lightRegion`.
 * - **Recorded, not gated** (`.out/persist.json`): `flushSyncP95Ms` over the committed flushes of E2's, E3's and E5's
 *   worlds (`flushesOf`; E6's and E7's are in `.out/persistCopies.json`), the frames to the first fill with an
 *   empty and a heavy save on `MemoryKV` (every column of the RD 4 + 3 disc with 64 sparse entries, 16 of them with a
 *   dense section), the heavy save's `decodeMs`, its backup's time, the DiffStore's heap estimate with it (D19, D26),
 *   and E1's own time. Since SP8b1 (its spec §8) two of them do not compare with older records, see the last test.
 */
const TIER = currentTier();
const FAST = TIER === 'fast';
const E1_COLUMNS = FAST ? 1000 : 10_000;
const E1_SEED = 0xe1;
const E5_ROUNDS = FAST ? 2 : 3;
const E5_WRITE_MS = 25;

/** E1's own time (spec §7: 1-3 s). */
let e1Seconds = 0;
/** The frames to the first fill of E5's world at its first open: an empty save (none when E5 did not run). */
let fillFramesEmpty: number | null = null;

const colsOf = (edited: Iterable<Edited>): Set<number> => new Set([...edited].map((e) => colKey(e.x >> 4, e.z >> 4)));

/** Every store of `kv` as canonical JSON, bytes as hex: one string to compare a snapshot with. */
function kvSnapshot(kv: MemoryKV): string {
  return canonicalJSON(Object.fromEntries(STORES.map((s) => [s, kv.dump(s).map(([k, v]) => [k, v instanceof Uint8Array ? hexOf(v) : v])])));
}

/** The world's history as stored (SP5c spec §5: its index and its `historySteps` records), assembled into one record. */
const storedHistory = (kv: MemoryKV, id: string): HistoryRecord | null => assembleHistory(
  kv.dump('history').find(([k]) => k === id)?.[1],
  new Map(kv.dump('historySteps').flatMap(([k, v]) => (Array.isArray(k) && k[0] === id ? [[k[1] as number, v]] : []))),
);

// ---------------------------------------------------------------- E1

interface Column {
  readonly diff: ColumnDiff;
  readonly genKey: Hash64;
  readonly ticks: readonly FluidTick[];
}
const COUNTS = [1, 2559, 2560, 4096] as const;
const TICK_COUNTS = [0, 1, 40] as const;
/** Every u16 state id decodes (the stored table's length; E1 has no world). */
const STATE_COUNT = 65536;

/** `k` distinct values of 0 … n − 1, ascending (a partial Fisher-Yates). */
function distinct(next: () => number, n: number, k: number): Uint16Array {
  const a = new Uint16Array(n);
  for (let i = 0; i < n; i++) a[i] = i;
  for (let i = 0; i < k; i++) {
    const j = i + (next() % (n - i));
    const t = a[i]!;
    a[i] = a[j]!;
    a[j] = t;
  }
  return a.slice(0, k).sort();
}

/** A random column in canonical order (spec §6.1 E1's shape); `sys` collects the drawn `sy`. */
function randomColumn(next: () => number, sys: Set<number>): Column {
  const secs = distinct(next, 24, 1 + (next() % 3));
  const counts = Array.from(secs, () => COUNTS[next() % COUNTS.length]!);
  const total = counts.reduce((a, b) => a + b, 0);
  const sy = new Uint8Array(total);
  const idx = new Uint16Array(total);
  const value = new Uint32Array(total);
  let k = 0;
  for (let s = 0; s < secs.length; s++) {
    sys.add(secs[s]!);
    for (const i of distinct(next, 4096, counts[s]!)) {
      sy[k] = secs[s]!;
      idx[k] = i;
      // One draw per entry: the state from its low bits, the fluid from its top bit.
      const r = next();
      value[k++] = ((256 + (r % (STATE_COUNT - 256))) << 8 | (r >>> 31 === 1 ? 127 : 0)) >>> 0;
    }
  }
  const pos = distinct(next, 1000, TICK_COUNTS[next() % TICK_COUNTS.length]!);
  return { diff: { sy, idx, value }, genKey: [next(), next()], ticks: Array.from(pos, (q) => ({ packedPos: 2 ** 32 - 1000 + q, dueOffset: next() & 0xFFFF })) };
}

/** The column's entries in a shuffled order (Fisher-Yates). */
function shuffledDiff(next: () => number, d: ColumnDiff): ColumnDiff {
  const n = d.sy.length;
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  for (let i = n - 1; i > 0; i--) {
    const j = next() % (i + 1);
    const t = order[i]!;
    order[i] = order[j]!;
    order[j] = t;
  }
  const sy = new Uint8Array(n);
  const idx = new Uint16Array(n);
  const value = new Uint32Array(n);
  for (let k = 0; k < n; k++) {
    sy[k] = d.sy[order[k]!]!;
    idx[k] = d.idx[order[k]!]!;
    value[k] = d.value[order[k]!]!;
  }
  return { sy, idx, value };
}

const sameArray = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};
const sameDiff = (a: ColumnDiff, b: ColumnDiff): boolean => sameArray(a.sy, b.sy) && sameArray(a.idx, b.idx) && sameArray(a.value, b.value);

/** The sections of an encoded column (each one's offset, `sy`, `fmt` and `n`) and the trailer's offset. */
function layout(b: Uint8Array): { secs: Array<{ at: number; sy: number; fmt: number; n: number }>; trailer: number } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const secs: Array<{ at: number; sy: number; fmt: number; n: number }> = [];
  let at = 10;
  for (let s = 0; s < b[9]!; s++) {
    const n = v.getUint16(at + 2, true);
    secs.push({ at, sy: b[at]!, fmt: b[at + 1]!, n });
    at += 4 + (n < 2560 ? 5 * n : 12800);
  }
  return { secs, trailer: at };
}

type Bad = { bytes: Uint8Array; stateCount: number } | null;
/** A copy of `b` changed by `f`, decoded against `stateCount`. */
const mutated = (b: Uint8Array, f: (x: Uint8Array) => void, stateCount = STATE_COUNT): Bad => {
  const x = b.slice();
  f(x);
  return { bytes: x, stateCount };
};
/** The first voxel of a dense section at `at` that its mask holds (`masked`) or not. */
const maskedVoxel = (b: Uint8Array, at: number, masked: boolean): number => {
  let i = 0;
  while (((b[at + 4 + (i >> 3)]! & (1 << (i & 7))) !== 0) !== masked) i++;
  return i;
};

/**
 * The malformed cases of §2.2 (spec §6.1 E1 `rejectFailures`), each made from a valid encoded column, or null when the
 * column cannot carry it.
 */
const REJECTS: ReadonlyArray<{ readonly name: string; make(b: Uint8Array, c: Column): Bad }> = [
  { name: 'v 2', make: (b) => mutated(b, (x) => { x[0] = 2; }) },
  { name: 'fmt 2', make: (b) => mutated(b, (x) => { x[11] = 2; }) },
  { name: 'more than 24 sections', make: (b) => mutated(b, (x) => { x[9] = 25; }) },
  { name: 'sy 24', make: (b) => mutated(b, (x) => { x[layout(b).secs.at(-1)!.at] = 24; }) },
  {
    name: 'sections out of order',
    make: (b) => {
      const { secs } = layout(b);
      return secs.length < 2 ? null : mutated(b, (x) => { x[secs[1]!.at] = secs[0]!.sy; });
    },
  },
  { name: 'n 0', make: (b) => mutated(b, (x) => { x[12] = 0; x[13] = 0; }) },
  {
    name: 'a sparse section with n ≥ 2560',
    make: (b) => {
      const s = layout(b).secs.find((q) => q.fmt === 1);
      return s === undefined ? null : mutated(b, (x) => { x[s.at + 1] = 0; });
    },
  },
  {
    name: 'a dense mask popcount ≠ n',
    make: (b) => {
      const s = layout(b).secs.find((q) => q.fmt === 1);
      return s === undefined ? null : mutated(b, (x) => { x[s.at + 4] = x[s.at + 4]! ^ 0x01; });
    },
  },
  {
    name: 'a dense section with n < 2560',
    make: (b) => {
      const s = layout(b).secs.find((q) => q.fmt === 0);
      return s === undefined ? null : mutated(b, (x) => { x[s.at + 1] = 1; });
    },
  },
  {
    name: 'a non-zero unmasked voxel',
    make: (b) => {
      const s = layout(b).secs.find((q) => q.fmt === 1 && q.n < 4096);
      return s === undefined ? null : mutated(b, (x) => { x[s.at + 4 + 512 + 2 * maskedVoxel(b, s.at, false)] = 1; });
    },
  },
  {
    name: 'idx ≥ 4096',
    make: (b) => {
      const s = layout(b).secs.find((q) => q.fmt === 0);
      return s === undefined ? null : mutated(b, (x) => { x[s.at + 4 + 5 * (s.n - 1)] = 0x00; x[s.at + 4 + 5 * (s.n - 1) + 1] = 0x10; });
    },
  },
  {
    name: 'entries out of order',
    make: (b) => {
      const s = layout(b).secs.find((q) => q.fmt === 0 && q.n >= 2);
      return s === undefined ? null : mutated(b, (x) => { x.copyWithin(s.at + 4 + 5, s.at + 4, s.at + 6); });
    },
  },
  {
    name: 'ticks out of order',
    make: (b, c) => {
      const t = layout(b).trailer + 2;
      return c.ticks.length < 2 ? null : mutated(b, (x) => { x.copyWithin(t + 6, t, t + 4); });
    },
  },
  {
    name: 'a state ≥ the stored table\'s length',
    make: (b, c) => {
      let max = 0;
      for (const v of c.diff.value) max = Math.max(max, v >>> 8);
      return { bytes: b, stateCount: max };
    },
  },
  {
    name: 'fluid 255',
    make: (b) => {
      const s = layout(b).secs[0]!;
      return mutated(b, (x) => {
        if (s.fmt === 0) x[s.at + 4 + 4] = 255;
        else x[s.at + 4 + 512 + 8192 + maskedVoxel(b, s.at, true)] = 255;
      });
    },
  },
  {
    name: 'fluid 128',
    make: (b) => {
      const s = layout(b).secs[0]!;
      return s.fmt !== 0 ? null : mutated(b, (x) => { x[s.at + 4 + 4] = 128; });
    },
  },
  { name: 'short', make: (b, c) => ({ bytes: b.slice(0, (c.genKey[0] >>> 0) % b.length), stateCount: STATE_COUNT }) },
  { name: 'over-long', make: (b) => { const x = new Uint8Array(b.length + 1); x.set(b); return { bytes: x, stateCount: STATE_COUNT }; } },
];

interface FixtureCase {
  readonly name: string;
  readonly sy: number[];
  readonly idx: number[];
  readonly value: number[];
  readonly genKey: [number, number];
  readonly ticks: FluidTick[];
  readonly hex: string;
}

function measureE1(): { values: Record<string, number>; problems: string[] } {
  const t0 = now();
  const next = testRng(E1_SEED);
  const problems = problemList();
  const sys = new Set<number>();
  let roundTripFailures = 0;
  let canonicalFailures = 0;
  let rejectFailures = 0;
  let rebuilds = 0;
  let entries = 0;
  const rejectsTried = new Set<string>();
  for (let c = 0; c < E1_COLUMNS; c++) {
    const col = randomColumn(next, sys);
    const what = `E1 seed 0x${E1_SEED.toString(16)} column ${c}`;
    entries += col.diff.sy.length;
    const b = encodeColumnDiff(col.diff, col.genKey, col.ticks);
    const dec = decodeColumnDiff(b, STATE_COUNT);
    const ticksSame = dec.ticks.length === col.ticks.length && dec.ticks.every((t, i) => t.packedPos === col.ticks[i]!.packedPos && t.dueOffset === col.ticks[i]!.dueOffset);
    if (!sameDiff(dec.diff, col.diff) || dec.genKey[0] !== col.genKey[0] || dec.genKey[1] !== col.genKey[1] || !ticksSame) {
      roundTripFailures++;
      problems.add(`${what}: decode(encode(d)) ≠ d`);
    }
    if (c % 10 === 0) {
      rebuilds++;
      const filled = createDiffStore();
      for (let i = 0; i < col.diff.sy.length; i++) filled.set(0, 0, col.diff.sy[i]!, col.diff.idx[i]!, col.diff.value[i]!);
      const rebuilt = createDiffStore();
      rebuilt.setColumn(0, 0, dec.diff);
      const r = rebuilt.columnDiff(0, 0);
      let same = r !== null && sameDiff(filled.columnDiff(0, 0)!, r);
      for (let i = 0; same && i < col.diff.sy.length; i++) same = rebuilt.get(0, 0, col.diff.sy[i]!, col.diff.idx[i]!) === col.diff.value[i];
      for (let sy = 0; same && sy < 24; sy++) same = rebuilt.get(0, 0, sy, (sy * 151) % 4096) === filled.get(0, 0, sy, (sy * 151) % 4096);
      if (!same) {
        roundTripFailures++;
        problems.add(`${what}: a DiffStore rebuilt from the decoded column reads differently`);
      }
    }
    if (!bytesOf(encodeColumnDiff(dec.diff, dec.genKey, dec.ticks)).equals(bytesOf(b))) {
      canonicalFailures++;
      problems.add(`${what}: encode(decode(b)) ≠ b`);
    }
    if (!bytesOf(encodeColumnDiff(shuffledDiff(next, col.diff), col.genKey, [...col.ticks].reverse())).equals(bytesOf(b))) {
      canonicalFailures++;
      problems.add(`${what}: a shuffled input order changed the bytes`);
    }
    if (b.byteLength !== encodedSize(col.diff, col.ticks.length) || b.buffer.byteLength !== b.byteLength) {
      canonicalFailures++;
      problems.add(`${what}: ${b.byteLength} B ≠ encodedSize ${encodedSize(col.diff, col.ticks.length)}`);
    }
    for (let t = 0; t < REJECTS.length; t++) {
      const r = REJECTS[(c + t) % REJECTS.length]!;
      const bad = r.make(b, col);
      if (bad === null) continue;
      rejectsTried.add(r.name);
      try {
        decodeColumnDiff(bad.bytes, bad.stateCount);
        rejectFailures++;
        problems.add(`${what}: '${r.name}' decoded`);
      } catch (e) {
        if (!(e instanceof DiffDecodeError)) {
          rejectFailures++;
          problems.add(`${what}: '${r.name}' threw ${String(e)}, not a DiffDecodeError`);
        }
      }
      break;
    }
  }
  if (sys.size !== 24) {
    canonicalFailures++;
    problems.add(`E1: ${sys.size} of the 24 sy drawn`);
  }
  if (rejectsTried.size !== REJECTS.length) {
    rejectFailures++;
    problems.add(`E1: ${rejectsTried.size} of the ${REJECTS.length} reject cases tried`);
  }
  const fixture = JSON.parse(readFileSync(new URL('../fixtures/columnDiffV1.json', import.meta.url), 'utf8')) as { cases: FixtureCase[] };
  for (const f of fixture.cases) {
    const b = encodeColumnDiff({ sy: Uint8Array.from(f.sy), idx: Uint16Array.from(f.idx), value: Uint32Array.from(f.value) }, f.genKey, f.ticks);
    if (hexOf(b) !== f.hex) {
      canonicalFailures++;
      problems.add(`E1: the fixture's '${f.name}' does not encode to its hex`);
    }
  }
  e1Seconds = round3((now() - t0) / 1000);
  return { values: { roundTripFailures, canonicalFailures, rejectFailures, columns: E1_COLUMNS, entries, rebuilds, seconds: e1Seconds }, problems: problems.list };
}

// ---------------------------------------------------------------- E2

async function gunzip(b: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([b as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
async function gzip(b: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([b as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
}

/** The menu's Import (D15): the file read, and written in one `writeAll` only when accepted. */
async function importInto(kv: MemoryKV, file: Uint8Array | Blob, newId: string): Promise<Awaited<ReturnType<typeof readWiworld>>> {
  const r = await readWiworld(file, STATE_BOUNDS, newId, Date.now());
  if (r.ok) {
    const w = await createSaves(kv).writeAll(r.dump);
    if (w.status !== 'complete') throw new Error(`E2: the import's write: ${w.status}`);
  }
  return r;
}

async function measureE2(): Promise<{ values: Record<string, number>; problems: string[] }> {
  const t0 = now();
  const problems = problemList();
  let roundTripMismatches = 0;
  let regionHashMismatches = 0;
  const kv = createMemoryKV();
  await createWorld(kv, 'e2', {
    profile: 'amplified', player: player('walk', 47.5, 31), time: { t: 0.62, speedIndex: 2 }, active: 5,
    places: [place('pa', 'A lake', 4, 30.5), place('pb', 'The peak', 0, -70)],
  });
  const p = await openPersistWorld({ kv, worldId: 'e2', rd: RD });
  let sourceHash: string;
  let centre: { cx: number; cz: number };
  try {
    await editMix(p, 20, testRng(0xe2), new Map(), problems, 'E2 seed 0xe2');
    // One step undone: the history holds both sides.
    p.history.undo();
    await p.until(() => p.history.redoSize === 1, 'E2: the undo');
    await flush(p, problems, 'E2');
    sourceHash = p.windowHash(3);
    centre = p.centre;
  } finally {
    p.dispose();
  }
  const source = (await createSaves(kv).readAll('e2'))!;
  const file = await writeWiworld(source);
  const target = createMemoryKV();
  const read = await importInto(target, file, 'e2-imported');
  if (!read.ok) return { values: { roundTripMismatches: 1, regionHashMismatches: 1 }, problems: [`E2: the export was refused: ${read.reason}`] };
  const imported = (await createSaves(target).readAll('e2-imported'))!;
  const parts: Array<[string, unknown, unknown]> = [
    ['the world record', { ...imported.world, id: null }, { ...source.world, id: null }],
    ['the state', { ...imported.state, worldId: null, updated: null }, { ...source.state, worldId: null, updated: null }],
    ['the history', { ...imported.history, worldId: null }, { ...source.history, worldId: null }],
    ['the columns', imported.cols.map((c) => [c.key, hexOf(c.bytes)]), source.cols.map((c) => [c.key, hexOf(c.bytes)])],
  ];
  for (const [what, a, b] of parts) {
    if (sameJson(a, b)) continue;
    roundTripMismatches++;
    problems.add(`E2: ${what} differs after export → import`);
  }
  if (source.history === null || source.history.done.length !== 19 || source.history.undone.length !== 1 || source.state.player?.mode !== 'walk') {
    roundTripMismatches++;
    problems.add('E2: the source world is not saved walking with 19 done and 1 undone steps');
  }
  if (wiworldHash(imported) !== wiworldHash(source)) {
    roundTripMismatches++;
    problems.add(`E2: wiworldHash ${wiworldHash(imported)} ≠ ${wiworldHash(source)}`);
  }
  // The region: genRegion's window with the imported entries as its diff, against the source world's live window.
  const params = loadParams(imported.world);
  if (!params.ok) {
    regionHashMismatches++;
    problems.add('E2: the imported params do not load');
  } else {
    const diff = new Map<number, ColumnDiff>(imported.cols.map((c) => [c.key, decodeColumnDiff(c.bytes, imported.world.stateTable.length).diff]));
    const ref = await genRegion({ seed: imported.world.seedText, params: params.value, cx0: centre.cx - 3, cz0: centre.cz - 3, w: 7, h: 7, upTo: 'L', order: 'spiral', threads: 1, diff });
    if (ref.view.litHash() !== sourceHash) {
      regionHashMismatches++;
      problems.add(`E2: the imported region's hash ${ref.view.litHash()} ≠ the source's ${sourceHash}`);
    }
  }

  // An undecodable column: skipped and counted on import, as on open.
  {
    const bad: WorldDump = { ...source, cols: [...source.cols, { key: colKey(9, 9), bytes: Uint8Array.of(9, 9, 9) }].sort((a, b) => a.key - b.key) };
    const r = await importInto(createMemoryKV(), await writeWiworld(bad), 'e2-bad');
    if (!r.ok || r.skippedColumns !== 1 || r.dump.cols.length !== source.cols.length || r.dump.cols.some((c) => c.key === colKey(9, 9))) {
      roundTripMismatches++;
      problems.add(`E2: a file with one undecodable column: ${r.ok ? `${r.skippedColumns} skipped, ${r.dump.cols.length} columns` : r.reason}`);
    }
  }

  // D15's rejects, each writing nothing.
  const raw = await gunzip(new Uint8Array(await file.arrayBuffer()));
  const headerLen = new DataView(raw.buffer, raw.byteOffset).getUint32(8, true);
  const header = JSON.parse(new TextDecoder().decode(raw.subarray(12, 12 + headerLen))) as Record<string, unknown>;
  /** The file with another header (`headerLen` rewritten), its records kept. */
  const reheader = (h: Record<string, unknown>): Uint8Array => {
    const text = new TextEncoder().encode(JSON.stringify(h));
    const out = new Uint8Array(12 + text.length + raw.length - 12 - headerLen);
    out.set(raw.subarray(0, 12));
    new DataView(out.buffer).setUint32(8, text.length, true);
    out.set(text, 12);
    out.set(raw.subarray(12 + headerLen), 12 + text.length);
    return out;
  };
  const cases: Array<[string, Uint8Array, string]> = [
    ['not gzip', raw, 'Not a .wiworld file'],
    ['a bad magic', await gzip(mutated(raw, (x) => { x[0] = 0x58; })!.bytes), 'Not a .wiworld file'],
    ['another format', await gzip(reheader({ ...header, format: 'wi9-world' })), 'Not a .wiworld file'],
    ['version 3', await gzip(mutated(raw, (x) => { new DataView(x.buffer).setUint32(4, 3, true); })!.bytes), 'Made by a newer version of world-imaginer-voxel'],
    ['a record past the end', await gzip(raw.subarray(0, raw.length - 3)), 'The file is damaged'],
  ];
  const refusing = createMemoryKV();
  for (const [what, bytes, reason] of cases) {
    const before = refusing.opCount;
    const r = await importInto(refusing, bytes, `e2-${what}`);
    if (r.ok || r.reason !== reason || refusing.opCount !== before || refusing.dump('worlds').length !== 0) {
      roundTripMismatches++;
      problems.add(`E2: ${what}: ${r.ok ? 'imported' : `'${r.reason}'`}${refusing.opCount !== before ? ', written' : ''}`);
    }
  }

  // §2.1's normaliser on each state and history field the file carries.
  const step = (y: number, after: number) => ({ edits: [{ x: 1, y, z: 2, before: NO_VALUE, after }] });
  const odd: WorldDump = {
    ...source,
    state: {
      ...source.state,
      // At the window's edge, past `?at`'s 500,000: flight has no horizontal limit, so the pose is kept.
      player: { ...source.state.player!, x: -WINDOW_HALF, mode: 'swim' as 'walk', speed: 500 },
      time: { t: 1.5, speedIndex: 99 },
      // An unknown type name, a placeable one and a malformed slot; the rest missing; an active slot past 8.
      hotbar: { v: 1, active: 99, slots: [{ type: 'nope', pinned: {} }, { type: 'glass', pinned: {} }, 42] },
      places: Array.from({ length: 300 }, (_, i) => {
        const at = place(`n${i}`, i === 1 ? 'x'.repeat(100) : `P${i}`, i === 0 ? 9 : i % 8, i);
        return i === 2 ? { ...at, z: WINDOW_HALF } : i === 3 ? { ...at, y: STATE_BOUNDS.yMax + 1 } : at;
      }),
    },
    history: {
      worldId: 'e2',
      done: [step(400, val(STONE)), step(70, val(REGISTRY.stateCount + 3)), ...Array.from({ length: 120 }, (_, i) => step(i - 60, val(STONE)))],
      undone: [step(-70, val(GLASS)), ...Array.from({ length: 120 }, (_, i) => step(i - 50, val(GLASS)))],
    },
  };
  const r = await importInto(createMemoryKV(), await writeWiworld(odd), 'e2-odd');
  const defaults = STATE_BOUNDS.normalizeHotbar(null).slots;
  const hotbar = { v: 1, active: 0, slots: defaults.map((d, i) => (i === 1 ? { type: 'glass', pinned: {} } : d)) };
  const checks: Array<[string, boolean]> = r.ok ? [
    ['a pose at x −WINDOW_HALF is kept', r.dump.state.player?.x === -WINDOW_HALF],
    ['a speed outside 1-96 takes 12', r.dump.state.player?.speed === DEFAULT_SPEED],
    ['a mode other than walk or fly is fly', r.dump.state.player?.mode === 'fly'],
    ['a t outside [0, 1) takes 08:00', r.dump.state.time.t === DEFAULT_T],
    ['a speedIndex not a time speed\'s index is 0', r.dump.state.time.speedIndex === 0],
    ['the hotbar through normalizeHotbar (an unknown, malformed or missing slot its default, an active past 8 is 0)', sameJson(r.dump.state.hotbar, hotbar)],
    ['a colour outside 0-7 or a position outside the bounds drops its place, and 256 are kept', r.dump.state.places.length === MAX_PLACES
      && sameJson(r.dump.state.places.slice(0, 3).map((q) => q.id), ['n1', 'n4', 'n5'])],
    ['a long name is cut to 64 characters', [...r.dump.state.places[0]!.name].length === MAX_NAME],
    ['a step outside the world or with an unknown state is dropped, the newest 100 kept', r.dump.history?.done.length === HISTORY_STEPS && r.dump.history.done[0]!.edits[0]!.y === -40],
    ['an undone step outside the world is dropped, the newest 100 kept', r.dump.history?.undone.length === HISTORY_STEPS && r.dump.history.undone[0]!.edits[0]!.y === -30],
  ] : [['the file imports', false]];
  // A pose outside the bounds (x, z in the world window, y in the camera's range) is no player: the spawn.
  const poses: Array<[string, Partial<PlayerRecord>]> = [
    ['x at WINDOW_HALF', { x: WINDOW_HALF }], ['z below −WINDOW_HALF', { z: -WINDOW_HALF - 1 }],
    ['y above the camera\'s range', { y: STATE_BOUNDS.yMax + 0.5 }], ['y below it', { y: STATE_BOUNDS.yMin - 0.5 }],
  ];
  for (const [what, at] of poses) {
    const q = await importInto(createMemoryKV(), await writeWiworld({ ...source, state: { ...source.state, player: { ...source.state.player!, ...at } } }), 'e2-pose');
    checks.push([`a pose with ${what} is no player`, q.ok && q.dump.state.player === null]);
  }
  for (const [what, ok] of checks) {
    if (ok) continue;
    roundTripMismatches++;
    problems.add(`E2: the normaliser on import: ${what}`);
  }
  return { values: { roundTripMismatches, regionHashMismatches, columns: source.cols.length, fileBytes: file.size, seconds: round3((now() - t0) / 1000) }, problems: problems.list };
}

// ---------------------------------------------------------------- E3

async function measureE3(): Promise<{ values: Record<string, number>; problems: string[] }> {
  const t0 = now();
  const problems = problemList();
  let reloadHashMismatches = 0;
  let reloadStateMismatches = 0;
  const kv = createMemoryKV();
  /** The sim's reply delay while set (the second case's late reply). */
  let forced: number | null = null;
  const delayMs = (): number => forced ?? 0;
  const e3 = await createWorld(kv, 'e3', {
    player: player('walk', 123.5, 18), time: { t: 0.3, speedIndex: 1 }, active: 3,
    slots: slots('glass', 'ice', 'torch', 'stone', 'lava', 'dirt', 'empty', 'oak_log', 'oak_planks'),
    places: [place('p1', 'Home', 2, 12.5), place('p2', 'Mine', 6, -30)],
  });
  const edited = new Map<string, Edited>();
  let p = await openPersistWorld({ kv, worldId: 'e3', rd: RD, delayMs });
  let before: { hash: string; saved: { state: StateRecord; history: HistoryRecord } };
  try {
    const opened = p.state();
    if (opened.player?.mode !== 'walk' || opened.player.yaw !== 123.5 || opened.time.t !== 0.3 || opened.hotbar.active !== 3
      || !sameJson(opened.hotbar.slots, e3.state.hotbar.slots) || opened.places.length !== 2) {
      reloadStateMismatches++;
      problems.add('E3: the world did not open at its stored pose, mode, time, hotbar, slot and places');
    }
    await editMix(p, 50, testRng(0xe3), edited, problems, 'E3 seed 0xe3');
    if (edited.size !== 50 || p.history.size !== 50) problems.add(`E3: ${edited.size} edits accepted, ${p.history.size} steps (50 expected)`);
    await flush(p, problems, 'E3');
    before = { hash: p.windowHash(3), saved: p.build() };
  } finally {
    p.dispose();
  }
  const ordered = [...edited.values()];
  // The second case's voxel: the last step's (the 50th edit).
  const stale = ordered.at(-1)!;
  p = await openPersistWorld({ kv, worldId: 'e3', rd: RD, delayMs });
  try {
    const hash = p.windowHash(3);
    if (hash !== before.hash) {
      reloadHashMismatches++;
      problems.add(`E3: the window's hash after the reload ${hash} ≠ ${before.hash}`);
    }
    reloadHashMismatches += staleVoxels(p.store, ordered, problems, 'E3 after the reload');
    reloadStateMismatches += stateDiffs(p.build(), before.saved, problems, 'E3 after the reload');

    // The second case: the last step's voxel edited again, its reply 40 ms late, past a flush posted at once.
    const newer = stale.value === val(GLASS) ? val(STONE) : val(GLASS);
    forced = 40;
    const late = p.edit([{ x: stale.x, y: stale.y, z: stale.z, op: 'set', value: newer, expect: stale.value }]);
    forced = null;
    const hide = p.flushNow();
    const [out, f] = await Promise.all([late, hide]);
    if (!out.ok || !f.ok) problems.add(`E3: the late edit ${out.ok ? 'accepted' : out.why}, the flush ${f.ok ? 'committed' : 'refused'}`);
    else syncMs.push(f.syncMs);
    stale.value = newer;
  } finally {
    p.dispose();
  }
  p = await openPersistWorld({ kv, worldId: 'e3', rd: RD, delayMs });
  try {
    if (p.history.size !== 50) {
      reloadStateMismatches++;
      problems.add(`E3: the reopened history holds ${p.history.size} steps, not the 50 flushed`);
    }
    const shown = p.notices.length;
    for (let i = 0; i < 60 && p.history.size > 0; i++) {
      const size = p.history.size;
      p.history.undo();
      await p.until(() => p.history.size < size, `E3: undo ${i}`);
    }
    const said = p.notices.slice(shown);
    const changed = said.filter((t) => t === 'Can\'t undo there: the blocks changed').length;
    const undone = said.filter((t) => t === 'Undo · blocks').length;
    if (changed !== 1 || undone !== 49 || p.history.redoSize !== 49) {
      reloadStateMismatches++;
      problems.add(`E3: undoing every step: ${changed} "the blocks changed", ${undone} undone, ${p.history.redoSize} to redo (1, 49 and 49 expected)`);
    }
    reloadStateMismatches += staleVoxels(p.store, ordered, problems, 'E3 after the undos', (e) => (e === stale ? e.value : e.before));
  } finally {
    p.dispose();
  }
  return { values: { reloadHashMismatches, reloadStateMismatches, edits: edited.size, seconds: round3((now() - t0) / 1000) }, problems: problems.list };
}

// ---------------------------------------------------------------- E4

/** A handler's one reply to `m`: posted at once, or when its transaction settles. */
const call = (h: SimHandler, m: unknown): Promise<FromSim> => new Promise((resolve) => h.handle(m, (r) => resolve(r.msg)));

async function measureE4(): Promise<{ values: Record<string, number>; problems: string[] }> {
  const t0 = now();
  const problems = problemList();
  let abortedFlushInconsistent = 0;
  let crashedFlushInconsistent = 0;
  let lostAfterRetry = 0;
  const params = resolveProfile('default');
  const sp = findSpawn(createGenContext(seedFromInput('42'), params));
  const C: [number, number] = [sp.x >> 4, sp.z >> 4];
  const region = await genRegion({ seed: '42', params, cx0: C[0] - 5, cz0: C[1] - 5, w: 10, h: 10, upTo: 'L', order: 'spiral', threads: 1, shared: true });
  const store = region.view.store;
  const kv = createMemoryKV();
  const { world } = await createWorld(kv, 'e4');
  const stateCount = world.stateTable.length;
  let id = 1;
  const loadOf = (flushSeq: number) => ({ type: 'load', id: id++, db: 'wi10', worldId: 'e4', flushSeq, genKey: world.genKey, updated: 0, stateTable: world.stateTable, rewrite: null, fluidSim: true, lavaSim: true });
  const h = createSimHandler({ openKV: async () => kv });
  expect((await call(h, { type: 'attach', handles: store.handles(), thread: 15 })).type).toBe('attached');
  expect((await call(h, loadOf(0))).type).toBe('loaded');
  const stateAt = (t: number): StateRecord => ({ ...newState('e4', STATE_BOUNDS), time: { t, speedIndex: 0 } });
  const historyOf = (n: number): HistoryWrite => wholeWrite({
    worldId: 'e4', done: Array.from({ length: n }, (_, i) => ({ edits: [{ x: 16 * C[0] + i, y: 100, z: 16 * C[1], before: NO_VALUE, after: val(STONE) }] })), undone: [],
  });
  const flushMsg = (t: number, history: HistoryWrite | null) => ({ type: 'flush', id: id++, state: stateAt(t), history });
  const edits = async (list: Edit[], what: string): Promise<void> => {
    const r = await call(h, { type: 'edits', id: id++, edits: list });
    if (r.type !== 'edited' || (r as EditedMsg).refused !== null) problems.add(`E4: ${what}: ${r.type === 'edited' ? `refused '${(r as EditedMsg).refused}'` : r.type}`);
  };
  const at = (x: number, y: number, z: number, value: number): Edit => ({ x, y, z, op: 'set', value, expect: valueAt(store, x, y, z) });

  // The 64 columns (the inner 8 × 8), 4 with a dense section in the sky (sy 22).
  const cols = Array.from({ length: 64 }, (_, i): [number, number] => [C[0] - 4 + (i & 7), C[1] - 4 + (i >> 3)]);
  const DENSE: ReadonlyMap<number, number> = new Map([[0, 2560], [21, 3000], [42, 3600], [63, 4096]]);
  for (let i = 0; i < 64; i++) {
    const [cx, cz] = cols[i]!;
    const n = DENSE.get(i);
    if (n !== undefined) {
      await edits(Array.from({ length: n }, (_, k) => at(16 * cx + (k & 15), 288 + (k >> 8), 16 * cz + ((k >> 4) & 15), val(GLASS))), `the dense column ${i}`);
    } else {
      const list: Edit[] = [];
      for (let j = 0; j <= i % 3; j++) list.push(at(16 * cx + 1 + 4 * j, 300, 16 * cz + 5, val(STONE)));
      await edits(list, `column ${i}`);
    }
  }
  const committedA = await call(h, flushMsg(0.1, historyOf(1)));
  if (committedA.type !== 'flushed' || !(committedA as FlushedMsg).ok) problems.add('E4: the first flush did not commit');
  const snapA = kvSnapshot(kv);
  const colsA = storedCols(kv, 'e4');

  /** A fresh handler's `load` on the same KV: its DiffStore against `stored` (the committed columns), over `keys`. */
  const reopenMismatches = async (stored: ReadonlyMap<number, Uint8Array>, keys: Iterable<number>, flushSeq: number, what: string): Promise<number> => {
    const fresh = createSimHandler({ openKV: async () => kv });
    const loaded = await call(fresh, loadOf(flushSeq));
    if (loaded.type !== 'loaded') {
      problems.add(`E4: ${what}: the reopen answered ${loaded.type}`);
      return 1;
    }
    let n = 0;
    for (const k of new Set([...keys, ...stored.keys()])) {
      const d = (await call(fresh, { type: 'diff', id: id++, cx: colKeyCx(k), cz: colKeyCz(k) })) as DiffMsg;
      const bytes = stored.get(k);
      const want: ColumnDiff = bytes === undefined ? { sy: new Uint8Array(0), idx: new Uint16Array(0), value: new Uint32Array(0) } : decodeColumnDiff(bytes, stateCount).diff;
      if (sameDiff(d, want)) continue;
      n++;
      problems.add(`E4: ${what}: the reopened column (${colKeyCx(k)}, ${colKeyCz(k)}) differs from the committed one`);
    }
    return n;
  };
  const allKeys = cols.map(([cx, cz]) => colKey(cx, cz));
  /** The live DiffStore's column `k` (the handler's own `diff`). */
  const live = async (k: number): Promise<ColumnDiff> => (await call(h, { type: 'diff', id: id++, cx: colKeyCx(k), cz: colKeyCz(k) })) as DiffMsg;
  /** The stored columns of `keys` against the live DiffStore (absent when it holds none). */
  const storedAsLive = async (keys: Iterable<number>, what: string): Promise<number> => {
    const stored = storedCols(kv, 'e4');
    let n = 0;
    for (const k of keys) {
      const d = await live(k);
      const b = stored.get(k);
      if (d.sy.length === 0 ? b === undefined : b !== undefined && sameDiff(decodeColumnDiff(b, stateCount).diff, d)) continue;
      n++;
      problems.add(`E4: ${what}: the stored column (${colKeyCx(k)}, ${colKeyCz(k)}) is not the DiffStore's`);
    }
    return n;
  };

  // All 64 columns edited again (the dense ones in their dense section), a record and a history: then an abort at
  // every op. Each edit off its column's edge, so its neighbours' ticks (SP7c §5.5) dirty no other column.
  for (let i = 0; i < 64; i++) {
    const [cx, cz] = cols[i]!;
    await edits([DENSE.has(i) ? at(16 * cx + 1, 288, 16 * cz + 1, val(STONE)) : at(16 * cx + 2, 301, 16 * cz + 9, val(GLASS))], `column ${i} again`);
  }
  const record: WorldRecord = { ...world, name: 'E4 renamed' };
  h.handle({ type: 'record', world: record }, (r) => problems.add(`E4: the record answered ${r.msg.type}`));
  const historyB = historyOf(3);
  const OPS = 64 + 3;
  const faults: Array<number | 'commit'> = [...Array.from({ length: OPS }, (_, k) => k), 'commit'];
  for (const k of faults) {
    kv.failAt(k);
    const r = await call(h, flushMsg(0.2, k === 0 ? historyB : null));
    if (r.type !== 'flushed' || (r as FlushedMsg).ok) {
      abortedFlushInconsistent++;
      problems.add(`E4: failAt(${k}): the flush answered ${r.type === 'flushed' ? 'ok' : r.type}`);
    }
    if (kvSnapshot(kv) !== snapA) {
      abortedFlushInconsistent++;
      problems.add(`E4: failAt(${k}): the KV is not the committed snapshot`);
    }
    abortedFlushInconsistent += await reopenMismatches(colsA, allKeys, 1, `failAt(${k})`);
    if (storedState(kv, 'e4')?.flushSeq !== 1) {
      abortedFlushInconsistent++;
      problems.add(`E4: failAt(${k}): the stored flushSeq moved`);
    }
  }
  // The retry commits the union, the aborted batch's history and record, with flushSeq + 1.
  const retry = await call(h, flushMsg(0.3, null)) as FlushedMsg;
  if (!retry.ok || retry.flushSeq !== 2 || retry.columns !== 64) {
    lostAfterRetry++;
    problems.add(`E4: the retry: ${retry.ok ? `flushSeq ${retry.flushSeq}, ${retry.columns} columns` : 'not committed'} (2 and 64 expected)`);
  }
  lostAfterRetry += await storedAsLive(allKeys, 'the retry');
  if (storedState(kv, 'e4')?.flushSeq !== 2 || !sameJson(storedHistory(kv, 'e4'), writeRecord(historyB)) || !sameJson(storedWorld(kv, 'e4'), record)) {
    lostAfterRetry++;
    problems.add('E4: the retry did not write the aborted batch\'s flushSeq + 1, history or record');
  }

  // An edit handled between a flush's encode and its completion: in the next flush, after a commit and after an abort.
  for (const fault of [false, true]) {
    const k = allKeys[fault ? 9 : 5]!;
    if (fault) kv.failAt(0);
    const pending = call(h, flushMsg(0.4, null));
    await edits([at(16 * colKeyCx(k) + 7, 302, 16 * colKeyCz(k) + 7, val(TORCH))], `the edit during a ${fault ? 'failing' : 'committing'} flush`);
    const first = (await pending) as FlushedMsg;
    if (first.ok === fault) problems.add(`E4: the flush around the edit ${first.ok ? 'committed' : 'aborted'}`);
    const next = (await call(h, flushMsg(0.5, null))) as FlushedMsg;
    if (!next.ok) problems.add('E4: the flush after the edit did not commit');
    lostAfterRetry += await storedAsLive([k], `the edit during a ${fault ? 'failing' : 'committing'} flush`);
  }

  // A column whose entries are all reverted to the generated value keeps no entry: its key is deleted, or, with the
  // reverts' ticks pending (this sim never resumes), it holds them only (SP7c §5.5).
  {
    const k = allKeys[10]!;
    const d = await live(k);
    const list: Edit[] = [];
    for (let i = 0; i < d.sy.length; i++) {
      const x = 16 * colKeyCx(k) + (d.idx[i]! & 15);
      const y = 16 * d.sy[i]! - 64 + (d.idx[i]! >> 8);
      const z = 16 * colKeyCz(k) + ((d.idx[i]! >> 4) & 15);
      list.push({ x, y, z, op: 'revert', value: 0, expect: d.value[i]! });
    }
    await edits(list, 'the reverts');
    const f = (await call(h, flushMsg(0.6, null))) as FlushedMsg;
    const kept = storedCols(kv, 'e4').get(k);
    const ticksOnly = kept === undefined || ((dec) => dec.diff.sy.length === 0 && dec.ticks.length > 0)(decodeColumnDiff(kept, todayStateTable().length));
    if (!f.ok || !ticksOnly || (await live(k)).sy.length !== 0) {
      lostAfterRetry++;
      problems.add('E4: a column reverted to its generated value kept an entry');
    }
  }

  // crashNext: the write never settles; a fresh handler on the same KV reads the last committed snapshot.
  const committed = storedCols(kv, 'e4');
  const seq = storedState(kv, 'e4')!.flushSeq;
  await edits([at(16 * cols[3]![0] + 3, 303, 16 * cols[3]![1] + 3, val(ICE))], 'the edit before the crash');
  kv.crashNext();
  h.handle(flushMsg(0.9, historyOf(5)), () => problems.add('E4: the crashed flush answered'));
  crashedFlushInconsistent += await reopenMismatches(committed, allKeys, seq, 'after crashNext');
  if (storedState(kv, 'e4')?.flushSeq !== seq) {
    crashedFlushInconsistent++;
    problems.add('E4: the stored flushSeq moved after crashNext');
  }
  return { values: { abortedFlushInconsistent, crashedFlushInconsistent, lostAfterRetry, faults: faults.length, seconds: round3((now() - t0) / 1000) }, problems: problems.list };
}

// ---------------------------------------------------------------- E5's flush part

async function measureE5Flush(): Promise<{ values: Record<string, number>; problems: string[] }> {
  const t0 = now();
  const problems = problemList();
  let flushStale = 0;
  let flushLightMismatches = 0;
  const kv = createMemoryKV({ writeDelayMs: E5_WRITE_MS });
  await createWorld(kv, 'e5', { player: player('fly', 10, 12) });
  const next = testRng(0xe5f);
  const edited = new Map<string, Edited>();
  let crashes = 0;
  let inflightCommitted = 0;
  let p = await openPersistWorld({ kv, worldId: 'e5', rd: RD });
  fillFramesEmpty = p.opened.fillFrames;
  /** A batch of 1-3 voxels in one column near the centre, posted; its voxels tracked (`before` at their first edit). */
  const batch = (n: number): { edits: Edit[]; done: Promise<void> } => {
    const value = MIX[n % MIX.length]!(n);
    const list: Edit[] = [];
    const seen = new Set<string>();
    const first = pickVoxel(p, next, n, value, 2);
    for (let k = 0; k < 1 + (next() % 3); k++) {
      const x = (first.x & ~15) + ((first.x + 5 * k) & 15);
      const z = first.z;
      const s = surfaceAt(p.store, x, z);
      const y = value === val(AIR) ? s - 1 : s;
      if (seen.has(vkey(x, y, z))) continue;
      seen.add(vkey(x, y, z));
      const was = valueAt(p.store, x, y, z);
      if (was === value) continue;
      list.push({ x, y, z, op: 'set', value, expect: was });
      if (!edited.has(vkey(x, y, z))) edited.set(vkey(x, y, z), { x, y, z, before: was, value: was });
    }
    const done = p.edit(list).then((out) => {
      if (!out.ok) return;
      for (const e of list) edited.get(vkey(e.x, e.y, e.z))!.value = e.value;
    });
    return { edits: list, done };
  };
  const snapshot = (): Map<string, number> => new Map([...edited].map(([k, e]) => [k, e.value]));
  try {
    for (let round = 0, n = 0; round < E5_ROUNDS; round++) {
      const what = `E5.flush seed 0xe5f round ${round}`;
      for (let i = 0; i < 3; i++) await batch(n++).done;
      const seq = await flush(p, problems, what);
      const atCommitted = snapshot();
      for (let i = 0; i < 3; i++) await batch(n++).done;
      const atInflight = snapshot();
      const crash = next() % 2 === 0;
      if (crash) {
        crashes++;
        kv.crashNext();
      }
      // The flush in the window, and a batch posted after it (never in it); the session torn down at a seeded point.
      const inflight = p.flushNow().catch(() => null);
      const after = batch(n++).done.catch(() => {});
      await sleep(next() % (E5_WRITE_MS + 10));
      p.dispose();
      await Promise.all([inflight, after]);
      await sleep(3 * E5_WRITE_MS);
      const stored = storedState(kv, 'e5')?.flushSeq;
      const holds = stored === seq + 1 && !crash ? atInflight : stored === seq ? atCommitted : null;
      if (holds === null) {
        flushStale++;
        problems.add(`${what}: the stored flushSeq ${stored} is neither the completed flush's ${seq} nor the next${crash ? ' (crashed)' : ''}`);
      }
      if (holds === atInflight) inflightCommitted++;
      p = await openPersistWorld({ kv, worldId: 'e5', rd: RD });
      flushStale += staleVoxels(p.store, edited.values(), problems, `${what} after the reopen`, (e) => holds?.get(vkey(e.x, e.y, e.z)) ?? e.before);
      flushLightMismatches += freshLightMismatches(p.store, colsOf(edited.values()), problems.add, `${what} after the reopen`);
      // The reopened world is the truth from here.
      for (const e of edited.values()) e.value = valueAt(p.store, e.x, e.y, e.z);
    }
  } finally {
    p.dispose();
  }
  return {
    values: { flushStale, flushLightMismatches, rounds: E5_ROUNDS, crashes, inflightCommitted, voxels: edited.size, seconds: round3((now() - t0) / 1000) },
    problems: problems.list,
  };
}

// ---------------------------------------------------------------- the metrics

metricTest('E1', ['roundTripFailures', 'canonicalFailures', 'rejectFailures'], () => {
  const m = measureE1();
  expect.soft(m.problems, `E1 (tier ${TIER}): first ${PROBLEMS} problems`).toEqual([]);
  return m.values;
});

metricTest('E2', ['roundTripMismatches', 'regionHashMismatches'], async () => {
  const m = await measureE2();
  expect.soft(m.problems, `E2 (tier ${TIER}): first ${PROBLEMS} problems`).toEqual([]);
  return m.values;
});

metricTest('E3', ['reloadHashMismatches', 'reloadStateMismatches'], async () => {
  const m = await measureE3();
  expect.soft(m.problems, `E3 (tier ${TIER}): first ${PROBLEMS} problems`).toEqual([]);
  return m.values;
});

metricTest('E4', ['abortedFlushInconsistent', 'crashedFlushInconsistent', 'lostAfterRetry'], async () => {
  const m = await measureE4();
  expect.soft(m.problems, `E4 (tier ${TIER}): first ${PROBLEMS} problems`).toEqual([]);
  return m.values;
});

metricTest('E5', ['flushStale', 'flushLightMismatches'], async () => {
  const m = await measureE5Flush();
  expect.soft(m.problems, `E5's flush part (tier ${TIER}): first ${PROBLEMS} problems`).toEqual([]);
  return m.values;
}, 600_000, { outName: 'E5.flush' });

/**
 * Recorded, not gated (spec §6.2's last paragraph, D19, D26): the frames to the first fill with an empty and a heavy
 * save, the heavy save's decode, its backup's time and the DiffStore's heap estimate, `flushSyncP95Ms` over the committed
 * flushes of E2's, E3's and E5's worlds (they run above, in file order) and E1's time, in `.out/persist.json`.
 *
 * Not to compare with records older than SP8b1's shared terrain (`terrainMemo.ts`): `fillFramesEmpty` and
 * `fillFramesHeavy` count first fills that take most of their T columns from the file's earlier opens. Nor is
 * `heavyDiffStoreMB` exact: it is a difference of two `heapUsed` with no collection forced, so one in between can make it
 * negative (4.2 before that change, -59.3 and 4.2 in two runs after it).
 */
test('persist: the recorded values (not gated)', async () => {
  const kv = createMemoryKV();
  if (fillFramesEmpty === null) {
    await createWorld(kv, 'empty', { player: player('fly', 0, 12) });
    const empty = await openPersistWorld({ kv, worldId: 'empty', rd: RD });
    fillFramesEmpty = empty.opened.fillFrames;
    empty.dispose();
  }
  // The heavy save: every column of the RD 4 + 3 disc with 64 sparse entries (sy 23), 16 of them with a dense section (sy 22).
  const { world } = await createWorld(kv, 'heavy', { player: player('fly', 0, 12) });
  const genKey = parseHex64(world.genKey);
  const next = testRng(0x4ea);
  const R = RD + 3;
  const disc: number[] = [];
  for (let cz = -R; cz <= R; cz++) for (let cx = -R; cx <= R; cx++) if (cx * cx + cz * cz <= R * R) disc.push(colKey(cx, cz));
  const dense = new Set<number>();
  while (dense.size < 16) dense.add(disc[next() % disc.length]!);
  const diffs = new Map<number, ColumnDiff>();
  let entries = 0;
  for (const k of disc) {
    const sy: number[] = [];
    const idx: number[] = [];
    const value: number[] = [];
    if (dense.has(k)) for (let i = 0; i < 4096; i++) { sy.push(22); idx.push(i); value.push(val(GLASS)); }
    for (let i = 0; i < 64; i++) { sy.push(23); idx.push(64 * i + (next() % 64)); value.push(val(STONE)); }
    diffs.set(k, { sy: Uint8Array.from(sy), idx: Uint16Array.from(idx), value: Uint32Array.from(value) });
    entries += sy.length;
  }
  expect((await kv.write([...diffs].map(([k, d]): WriteOp => ({ op: 'put', store: 'diffs', key: ['heavy', k], value: encodeColumnDiff(d, genKey) })))).status).toBe('complete');
  const heap0 = process.memoryUsage().heapUsed;
  const store = createDiffStore();
  for (const [k, d] of diffs) store.setColumn(colKeyCx(k), colKeyCz(k), d);
  const diffStoreMB = (process.memoryUsage().heapUsed - heap0) / (1 << 20);
  const heavy = await openPersistWorld({ kv, worldId: 'heavy', rd: RD });
  let backupMs = 0;
  try {
    const t = now();
    const built = heavy.build();
    const r = await heavy.settle(heavy.simClient.backup({
      newWorld: { ...heavy.kept(), id: 'heavy-copy', name: 'Heavy copy', backupOf: 'heavy' }, newId: 'heavy-copy', state: built.state, history: built.write,
    }), 'the heavy backup');
    backupMs = now() - t;
    expect(r.ok, 'the heavy backup committed').toBe(true);
    expect(heavy.opened.loaded.entries).toBe(entries);
  } finally {
    heavy.dispose();
  }
  const values = {
    flushSyncP95Ms: round3(percentile(syncMs, 0.95)),
    flushes: syncMs.length,
    fillFramesEmpty,
    fillFramesHeavy: heavy.opened.fillFrames,
    heavyColumns: disc.length,
    heavyEntries: entries,
    heavyDecodeMs: round3(heavy.opened.loaded.decodeMs),
    heavyBackupMs: round3(backupMs),
    heavyDiffStoreMB: round3(diffStoreMB),
    e1Seconds,
  };
  recordValues('persist', 'E2, E3, E5', values);
}, 600_000);
