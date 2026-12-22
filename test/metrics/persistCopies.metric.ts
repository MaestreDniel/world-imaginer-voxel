import { expect, test } from 'vitest';
import { colKey, colKeyCx, colKeyCz } from '../../src/core/coords';
import { parseHex64 } from '../../src/core/hash';
import { canonicalJSON } from '../../src/core/params/canonical';
import { applyPatch } from '../../src/core/params/kit';
import { resolveProfile } from '../../src/core/params/profiles';
import { SCHEMA } from '../../src/core/params/schema';
import { decodeColumnDiff, encodeColumnDiff } from '../../src/persist/diffCodec';
import { STORES, type WriteOp } from '../../src/persist/kv';
import { createMemoryKV, type MemoryKV } from '../../src/persist/memory';
import {
  createSaves, loadParams, NO_VALUE, olderGenerator, todayStateTable, type HistoryRecord, type StateRecord, type WorldDump, type WorldRecord,
} from '../../src/persist/saves';
import { OLDER_GENERATOR_NOTICE } from '../../src/ui/world/worldPage';
import { NO_FLUID } from '../../src/world/blocks/fluid';
import { AIR, GLASS, STONE, TORCH } from '../../src/world/blocks/index';
import type { ColumnDiff } from '../../src/world/store/api';
import { currentTier, metricTest } from '../harness/metric';
import {
  createWorld, type Edited, editMix, flush, hexOf, now, percentile, place, player, problemList, PROBLEMS, RD,
  recordValues, round3, sameJson, sleep, slots, staleVoxels, stateDiffs, stateParts, storedCols, storedState,
  storedWorld, surfaceAt, syncMs, val, valueAt, vkey,
} from '../harness/persistCases';
import { openPersistWorld } from '../harness/persistWorld';
import { genRegion } from '../harness/region';
import { testRng } from '../harness/stats';

/**
 * E6 and E7 (SP5b spec §6.1, D28; master §6.4): a saved world beside its copies and its neighbours, every part `max 0`
 * from SP5b, exact. Split off `persist.metric.ts` (SP7f §10), where the setup is described; the helpers both files share are
 * in `test/harness/persistCases.ts`.
 *
 * - **E6** (redefined): with the mode on and no edits, a terrain change ('T') makes no copy; then edits (one placing the
 *   next terrain's own value where today's is air), a flush, and the next 'T' change makes exactly one copy whose record
 *   (but its id, name and `backupOf`), parameters, genKey, state (but `worldId` and `updated`, its `flushSeq` the
 *   original's of the same write), history and diff keys and bytes equal the original's just before the change, while
 *   the original continues under its id with the new parameters and genKey (after the next flush), every block at its
 *   coordinates, the one equal to the new terrain's value included and stored (`backupMissing`). A second change in that
 *   mode session, a change with the mode off, and `beforeApply` of 'L', 'MESH' and an adopt in a new mode session make
 *   no copy; the copy posted before the draft returned to the applied one is made and kept (`backupSpurious`). A change
 *   made with the mode on and the mode switched off before it applies makes exactly one copy first (`backupMissing`). Then the
 *   stored genKey is made an older one and a column holding an entry equal to today's generated value is added under it:
 *   the open is flagged older with D8's notice once, today's terrain with every edit at its coordinates and that entry
 *   read and kept, no copy, and the next flush writes today's genKey, so the flag no longer holds (`olderGeneratorWrong`).
 * - **E7**: two worlds with the same genKey, each with its own pose, time, hotbar (distinct slots, none a default) and
 *   places and its own edits.
 *   `crossWorldLeaks`: an edit of one read in the other (live, after a reopen) or stored in the other's `diffs` range,
 *   or a world's own edit not read back. `perWorldStateWrong`: the pose, time, hotbar, history or places of a world not
 *   as it saved them (the other's restored instead). `deleteLeftovers`: a key of the deleted world in any store, or a
 *   record of the other world gone. `remapMismatches`: copies of the first world stored under today's table reversed
 *   plus an unknown key (one entry under it) and under a strict prefix of today's table, each opened with every voxel
 *   equal by state key, the unknown entry air and counted, the history equal and today's table stored, its columns
 *   re-encoded under today's ids, byte for byte (their pending ticks with them, SP7c §8.1); then an edit with a state
 *   outside the stored table (the last of today's), a flush and a reopen: voxels and history equal, today's table
 *   stored.
 * - **Recorded, not gated** (`.out/persistCopies.json`): `flushSyncP95Ms` over the committed flushes of these two parts'
 *   worlds.
 */
const TIER = currentTier();
/** E7's states: few and low, so a strict prefix of today's table holds them. */
const LOW: ReadonlyArray<(n: number) => number> = [() => val(STONE), () => val(GLASS), () => val(TORCH), () => val(AIR)];

// ---------------------------------------------------------------- E6

async function measureE6(): Promise<{ values: Record<string, number>; problems: string[] }> {
  const t0 = now();
  const problems = problemList();
  let olderGeneratorWrong = 0;
  let backupMissing = 0;
  let backupSpurious = 0;
  const kv = createMemoryKV();
  await createWorld(kv, 'e6', { player: player('fly', 0, 12) });
  const edited = new Map<string, Edited>();
  const copiesOf = (): WorldRecord[] => kv.dump('worlds').map(([, v]) => v as WorldRecord).filter((w) => w.backupOf === 'e6');
  const AMP = 4.0;
  let generated: { x: number; y: number; z: number; value: number };
  let backupMs = 0;
  let p = await openPersistWorld({ kv, worldId: 'e6', rd: RD });
  try {
    p.modify(true);
    // 1. A terrain change with no edits: no copy, the latch left clear.
    const r1 = await p.change({ density: { detailAmpHi: 2.0 } });
    if (r1.from !== 'T' || r1.backedUp || p.backups.length !== 0) {
      backupSpurious++;
      problems.add(`E6: a terrain change with no edits: from ${r1.from}, ${p.backups.length} copies`);
    }
    // 2. Edits, one of them the next terrain's own value where today's is air; flushed.
    await editMix(p, 8, testRng(0xe6), edited, problems, 'E6 seed 0xe6');
    const nextParams = applyPatch(SCHEMA, resolveProfile('default'), { density: { detailAmpHi: AMP } });
    if (!nextParams.ok) throw new Error('E6: the next params');
    const ref = await genRegion({ seed: '42', params: nextParams.value, cx0: p.centre.cx, cz0: p.centre.cz, w: 1, h: 1, upTo: 'D', order: 'spiral', threads: 1 });
    let special: Edited | null = null;
    for (let i = 0; i < 256 && special === null; i++) {
      const x = 16 * p.centre.cx + ((7 * i + 3) & 15);
      const z = 16 * p.centre.cz + (((7 * i + 3) >> 4) & 15);
      if (edited.has(vkey(x, surfaceAt(p.store, x, z), z))) continue;
      for (let y = surfaceAt(p.store, x, z); y < 319 && special === null; y++) {
        const want = val(ref.view.block(x, y, z), ref.view.fluid(x, y, z));
        if (want === val(AIR) || ref.view.fluid(x, y, z) !== NO_FLUID || valueAt(p.store, x, y, z) !== val(AIR)) continue;
        const out = await p.edit([{ x, y, z, op: 'set', value: want, expect: val(AIR) }]);
        if (out.ok) special = { x, y, z, before: val(AIR), value: want };
      }
    }
    if (special === null) problems.add('E6: no voxel where the next terrain is solid and today\'s is air');
    else edited.set(vkey(special.x, special.y, special.z), special);
    await flush(p, problems, 'E6');
    const pre = { kept: p.kept(), saved: p.build(), cols: storedCols(kv, 'e6'), updated: storedState(kv, 'e6')!.updated };

    // 3. The next terrain change makes exactly one copy of the world as it was just before it.
    const tb = now();
    const r2 = await p.change({ density: { detailAmpHi: AMP } });
    backupMs = now() - tb;
    const copies = copiesOf();
    if (r2.from !== 'T' || !r2.backedUp || p.backups.length !== 1 || copies.length !== 1) {
      backupMissing++;
      problems.add(`E6: the first change with edits: from ${r2.from}, backed up ${r2.backedUp}, ${copies.length} copies`);
    }
    const copy = copies.length === 1 ? await createSaves(kv).readAll(copies[0]!.id) : null;
    if (copy !== null) {
      const origSeq = storedState(kv, 'e6')!.flushSeq;
      const checks: Array<[string, boolean]> = [
        ['its record, parameters and genKey', sameJson({ ...copy.world, id: 0, name: 0, backupOf: 0 }, { ...pre.kept, id: 0, name: 0, backupOf: 0 })],
        ['its name and backupOf', copy.world.name === `${pre.kept.name} (before the change)` && copy.world.backupOf === 'e6'],
        ['its state', sameJson({ ...copy.state, worldId: 0, updated: 0, flushSeq: 0 }, { ...pre.saved.state, worldId: 0, updated: 0, flushSeq: 0 })],
        ['its flushSeq and updated', copy.state.flushSeq === origSeq && copy.state.updated === pre.updated],
        ['its history', sameJson({ ...copy.history, worldId: 0 }, { ...pre.saved.history, worldId: 0 })],
        ['its diff keys and bytes', sameJson(copy.cols.map((c) => [c.key, hexOf(c.bytes)]), [...pre.cols].map(([k, b]) => [k, hexOf(b)]))],
      ];
      for (const [what, ok] of checks) {
        if (ok) continue;
        backupMissing++;
        problems.add(`E6: the copy's ${what} ≠ the original's just before the change`);
      }
    }
    // The original continues under its id with the new parameters, every block at its coordinates.
    await flush(p, problems, 'E6 after the change');
    const stored = storedWorld(kv, 'e6')!;
    const sp = loadParams(stored);
    if (!sp.ok || sp.value.density.detailAmpHi !== AMP || stored.genKey !== p.kept().genKey || stored.genKey === pre.kept.genKey) {
      backupMissing++;
      problems.add('E6: the original\'s stored record does not hold the new parameters and genKey');
    }
    backupMissing += staleVoxels(p.store, edited.values(), problems, 'E6 after the change');
    if (special !== null) {
      const b = storedCols(kv, 'e6').get(colKey(special.x >> 4, special.z >> 4));
      const d = b === undefined ? null : decodeColumnDiff(b, stored.stateTable.length).diff;
      const idx = (((special.y + 64) & 15) << 8) | ((special.z & 15) << 4) | (special.x & 15);
      const k = d === null ? -1 : [...d.sy].findIndex((sy, i) => sy === (special!.y + 64) >> 4 && d.idx[i] === idx);
      if (d === null || k < 0 || d.value[k] !== special.value) {
        backupMissing++;
        problems.add('E6: the entry equal to the new terrain\'s value is not stored');
      }
    }

    // 4. No copy for a second change in the session, with the mode off, or for 'L', 'MESH' and an adopt.
    const r3 = await p.change({ density: { detailAmpHi: 3.0 } });
    if (r3.from !== 'T' || r3.backedUp || p.backups.length !== 1) {
      backupSpurious++;
      problems.add(`E6: a second change in one mode session: from ${r3.from}, ${p.backups.length} copies`);
    }
    p.modify(false);
    const r4 = await p.change({ density: { detailAmpHi: 2.5 } });
    if (r4.from !== null || r4.backedUp || p.backups.length !== 1) {
      backupSpurious++;
      problems.add(`E6: a change with the mode off: from ${r4.from}, ${p.backups.length} copies`);
    }
    // A new mode session: the draft returns to the applied one while the copy is written; the copy is kept.
    p.modify(true);
    const r5 = await p.change({ density: { detailAmpHi: 2.5 } }, { revertBeforeCommit: true });
    if (r5.from !== null || !r5.backedUp || p.backups.length !== 2 || copiesOf().length !== 2) {
      backupSpurious++;
      problems.add(`E6: the revert while the copy is written: from ${r5.from}, backed up ${r5.backedUp}, ${copiesOf().length} copies (an adopt and the copy kept expected)`);
    }
    p.modify(false);
    p.modify(true);
    for (const from of ['L', 'MESH', null] as const) {
      if (!p.beforeApply(from)) {
        backupSpurious++;
        problems.add(`E6: beforeApply(${from}) held the change`);
      }
    }
    await p.settle(sleep(50), 'E6: after the beforeApply calls');
    if (p.backups.length !== 2 || copiesOf().length !== 2) {
      backupSpurious++;
      problems.add(`E6: ${copiesOf().length} copies after 'L', 'MESH' and an adopt (2 expected)`);
    }
    // A change made with the mode on and the mode switched off before it applies: still exactly one copy first (D11).
    const r6 = await p.change({ density: { detailAmpHi: 2.5 } }, { offBeforeApply: true });
    if (r6.from !== 'T' || !r6.backedUp || p.backups.length !== 3 || copiesOf().length !== 3) {
      backupMissing++;
      problems.add(`E6: a change made on and applied off: from ${r6.from}, backed up ${r6.backedUp}, ${copiesOf().length} copies (3 expected)`);
    }
    // A voxel with no entry, read now: today's generated value, the older generator's entry below.
    const gx = 16 * (p.centre.cx + 3) + 4;
    const gz = 16 * p.centre.cz + 4;
    const gy = surfaceAt(p.store, gx, gz) - 5;
    if (p.simClient.hasEntries(gx >> 4, gz >> 4)) problems.add('E6: the generated voxel\'s column holds entries');
    generated = { x: gx, y: gy, z: gz, value: valueAt(p.store, gx, gy, gz) };
    await flush(p, problems, 'E6 before the older generator');
  } finally {
    p.dispose();
  }

  // 5. An older generator: the stored genKey changed, a column with an entry equal to today's generated value added.
  const today = storedWorld(kv, 'e6')!;
  const OLD = today.genKey === 'f00df00df00df00d' ? '0123456789abcdef' : 'f00df00df00df00d';
  const gIdx = (((generated.y + 64) & 15) << 8) | ((generated.z & 15) << 4) | (generated.x & 15);
  const gKey = colKey(generated.x >> 4, generated.z >> 4);
  const ops: WriteOp[] = [
    { op: 'put', store: 'worlds', key: 'e6', value: { ...today, genKey: OLD, generatorVersion: 4 } },
    { op: 'put', store: 'diffs', key: ['e6', gKey], value: encodeColumnDiff({ sy: Uint8Array.of((generated.y + 64) >> 4), idx: Uint16Array.of(gIdx), value: Uint32Array.of(generated.value) }, parseHex64(OLD)) },
  ];
  expect((await kv.write(ops)).status).toBe('complete');
  const worldsBefore = kv.dump('worlds').length;
  const copiesBefore = copiesOf().length;
  p = await openPersistWorld({ kv, worldId: 'e6', rd: RD });
  try {
    const shown = p.notices.filter((t) => t === OLDER_GENERATOR_NOTICE).length;
    const checks: Array<[string, boolean]> = [
      ['the open flagged older, the notice once', p.opened.older && shown === 1],
      ['the entry equal to today\'s generated value read and kept', valueAt(p.store, generated.x, generated.y, generated.z) === generated.value && p.simClient.hasEntries(generated.x >> 4, generated.z >> 4)],
    ];
    olderGeneratorWrong += staleVoxels(p.store, edited.values(), problems, 'E6 older generator');
    await flush(p, problems, 'E6 older generator');
    const rec = storedWorld(kv, 'e6')!;
    const rp = loadParams(rec);
    const b = storedCols(kv, 'e6').get(gKey);
    const d = b === undefined ? null : decodeColumnDiff(b, rec.stateTable.length).diff;
    checks.push(
      ['no copy', p.backups.length === 0 && kv.dump('worlds').length === worldsBefore && copiesOf().length === copiesBefore],
      ['the flush wrote today\'s genKey, so the flag no longer holds', rec.genKey === p.kept().genKey && rec.genKey !== OLD && rp.ok && !olderGenerator(rec, rp.value)],
      ['the entry\'s key still stored after the flush', d !== null && d.value.length === 1 && d.value[0] === generated.value],
    );
    for (const [what, ok] of checks) {
      if (ok) continue;
      olderGeneratorWrong++;
      problems.add(`E6 older generator: ${what}`);
    }
  } finally {
    p.dispose();
  }
  return { values: { olderGeneratorWrong, backupMissing, backupSpurious, edits: edited.size, backupChangeMs: round3(backupMs), seconds: round3((now() - t0) / 1000) }, problems: problems.list };
}

// ---------------------------------------------------------------- E7

/** World `from`'s save copied to `id` under `table` (`to(v)` maps a today's value to its stored id); `extra` added. */
async function copyUnderTable(
  kv: MemoryKV, from: WorldDump, id: string, table: string[], to: (v: number) => number, extra: { key: number; diff: ColumnDiff } | null,
): Promise<void> {
  const mapDiff = (d: ColumnDiff): ColumnDiff => ({ sy: d.sy, idx: d.idx, value: Uint32Array.from(d.value, to) });
  const cols = from.cols.map((c) => {
    const dec = decodeColumnDiff(c.bytes, from.world.stateTable.length);
    return { key: c.key, bytes: encodeColumnDiff(mapDiff(dec.diff), dec.genKey, dec.ticks) };
  });
  if (extra !== null) cols.push({ key: extra.key, bytes: encodeColumnDiff(extra.diff, parseHex64(from.world.genKey)) });
  cols.sort((a, b) => a.key - b.key);
  const mapStep = (s: { edits: HistoryRecord['done'][number]['edits'] }) => ({ edits: s.edits.map((e) => ({ ...e, before: e.before === NO_VALUE ? NO_VALUE : to(e.before), after: e.after === NO_VALUE ? NO_VALUE : to(e.after) })) });
  const w = await createSaves(kv).writeAll({
    world: { ...from.world, id, name: `World ${id}`, stateTable: table },
    state: { ...from.state, worldId: id },
    history: from.history === null ? null : { worldId: id, done: from.history.done.map(mapStep), undone: from.history.undone.map(mapStep) },
    cols,
  });
  if (w.status !== 'complete') throw new Error(`E7: the copy ${id}: ${w.status}`);
}

async function measureE7(): Promise<{ values: Record<string, number>; problems: string[] }> {
  const t0 = now();
  const problems = problemList();
  let crossWorldLeaks = 0;
  let deleteLeftovers = 0;
  let perWorldStateWrong = 0;
  let remapMismatches = 0;
  const kv = createMemoryKV();
  const a = await createWorld(kv, 'e7a', {
    player: player('walk', 10, 20), time: { t: 0.4, speedIndex: 1 }, active: 2,
    slots: slots('torch', 'glass', 'stone', 'ice', 'oak_planks', 'water', 'dirt', 'oak_log', 'empty'), places: [place('a1', 'A', 1, 5)],
  });
  const b = await createWorld(kv, 'e7b', {
    player: player('fly', 200, 40), time: { t: 0.8, speedIndex: 3 }, active: 7,
    slots: slots('ice', 'lava', 'oak_log', 'glass', 'torch', 'stone', 'empty', 'grass_block', 'dirt'), places: [place('b1', 'B', 5, -9), place('b2', 'B2', 3, 100)],
  });
  if (a.world.genKey !== b.world.genKey) problems.add('E7: the two worlds\' genKeys differ');
  const editsA = new Map<string, Edited>();
  const editsB = new Map<string, Edited>();
  const empty = (id: string): HistoryRecord => ({ worldId: id, done: [], undone: [] });
  let savedA: { state: StateRecord; history: HistoryRecord };
  /** The voxel of the remap's extra entry under the unknown key: underground in a column e7a does not edit, in the window. */
  const ux = 16 * 3 + 6;
  const uz = 16 * -3 + 6;
  let uy = 0;
  let uGenerated = val(AIR);
  let p = await openPersistWorld({ kv, worldId: 'e7a', rd: RD });
  try {
    uy = surfaceAt(p.store, ux, uz) - 8;
    uGenerated = valueAt(p.store, ux, uy, uz);
    if (uGenerated === val(AIR)) problems.add(`E7: the unknown entry's voxel (${ux}, ${uy}, ${uz}) is air already`);
    perWorldStateWrong += stateDiffs(p.build(), { state: a.state, history: empty('e7a') }, problems, 'E7 e7a opened');
    await editMix(p, 10, testRng(0xe7a), editsA, problems, 'E7 seed 0xe7a', { kinds: LOW });
    await flush(p, problems, 'E7 e7a');
    savedA = p.build();
  } finally {
    p.dispose();
  }
  p = await openPersistWorld({ kv, worldId: 'e7b', rd: RD });
  let savedB: { state: StateRecord; history: HistoryRecord };
  try {
    perWorldStateWrong += stateDiffs(p.build(), { state: b.state, history: empty('e7b') }, problems, 'E7 e7b opened');
    crossWorldLeaks += staleVoxels(p.store, editsA.values(), problems, 'E7: e7a\'s edit in e7b', (e) => e.before);
    await editMix(p, 10, testRng(0xe7b), editsB, problems, 'E7 seed 0xe7b', { kinds: LOW, taken: new Set(editsA.keys()) });
    await flush(p, problems, 'E7 e7b');
    savedB = p.build();
  } finally {
    p.dispose();
  }
  p = await openPersistWorld({ kv, worldId: 'e7a', rd: RD });
  try {
    crossWorldLeaks += staleVoxels(p.store, editsB.values(), problems, 'E7: e7b\'s edit in e7a', (e) => e.before);
    crossWorldLeaks += staleVoxels(p.store, editsA.values(), problems, 'E7: e7a\'s own edit after its reopen');
    perWorldStateWrong += stateDiffs(p.build(), savedA, problems, 'E7 e7a reopened');
  } finally {
    p.dispose();
  }
  if (sameJson(stateParts(savedA.state), stateParts(savedB.state))) problems.add('E7: the two worlds saved the same state');
  // The stored ranges: each world's entries are its own edits only.
  for (const [id, own, other] of [['e7a', editsA, editsB], ['e7b', editsB, editsA]] as const) {
    const stored = new Map<string, number>();
    for (const [k, bytes] of storedCols(kv, id)) {
      const d = decodeColumnDiff(bytes, todayStateTable().length).diff;
      for (let i = 0; i < d.sy.length; i++) {
        stored.set(vkey(16 * colKeyCx(k) + (d.idx[i]! & 15), 16 * d.sy[i]! - 64 + (d.idx[i]! >> 8), 16 * colKeyCz(k) + ((d.idx[i]! >> 4) & 15)), d.value[i]!);
      }
    }
    for (const [k, v] of stored) {
      if (own.get(k)?.value === v && !other.has(k)) continue;
      crossWorldLeaks++;
      problems.add(`E7: ${id}'s stored entry at (${k}) is not its own edit`);
    }
    if (stored.size !== own.size) {
      crossWorldLeaks++;
      problems.add(`E7: ${id} stores ${stored.size} entries for its ${own.size} edits`);
    }
  }

  // The remap: copies of e7a under another table.
  const dumpA = (await createSaves(kv).readAll('e7a'))!;
  const today = todayStateTable();
  const N = today.length;
  const last = val(N - 1);
  const remapCase = async (id: string, table: string[], to: (v: number) => number, unknown: boolean): Promise<void> => {
    const what = `E7 ${id} (${unknown ? 'today\'s table reversed plus an unknown key' : `a prefix of ${table.length} keys`})`;
    const extra = unknown ? { key: colKey(ux >> 4, uz >> 4), diff: { sy: Uint8Array.of((uy + 64) >> 4), idx: Uint16Array.of((((uy + 64) & 15) << 8) | ((uz & 15) << 4) | (ux & 15)), value: Uint32Array.of(val(N)) } } : null;
    await copyUnderTable(kv, dumpA, id, table, to, extra);
    const added: Edited[] = [];
    let history: HistoryRecord;
    let q = await openPersistWorld({ kv, worldId: id, rd: RD });
    try {
      remapMismatches += staleVoxels(q.store, editsA.values(), problems, `${what} opened`);
      if (q.opened.loaded.unknownStates !== (unknown ? 1 : 0) || (unknown && valueAt(q.store, ux, uy, uz) !== val(AIR))) {
        remapMismatches++;
        problems.add(`${what}: ${q.opened.loaded.unknownStates} unknown states counted, the unknown entry reads ${valueAt(q.store, ux, uy, uz)}`);
      }
      if (!sameJson([q.build().history.done, q.build().history.undone], [savedA.history.done, savedA.history.undone])) {
        remapMismatches++;
        problems.add(`${what}: the opened history ≠ e7a's`);
      }
      const rec = storedWorld(kv, id)!;
      const reencoded = [...storedCols(kv, id)].every(([k, bytes]) => {
        const own = dumpA.cols.find((c) => c.key === k);
        // Byte equal: the copies and the open's rewrite carry e7a's pending ticks under its genKey (SP7c §8.1).
        return own === undefined ? unknown && k === extra!.key : hexOf(own.bytes) === hexOf(bytes);
      });
      if (!sameJson(rec.stateTable, today) || !reencoded) {
        remapMismatches++;
        problems.add(`${what}: after the open the stored table is ${sameJson(rec.stateTable, today) ? '' : 'not '}today's and the columns are ${reencoded ? '' : 'not '}under today's ids`);
      }
      // An edit with a state outside the stored table (the last of today's), then a flush and a reopen.
      const x = 16 * q.centre.cx + 12;
      const z = 16 * q.centre.cz + 3;
      const y = surfaceAt(q.store, x, z);
      const was = valueAt(q.store, x, y, z);
      const out = await q.edit([{ x, y, z, op: 'set', value: last, expect: was }]);
      if (!out.ok) problems.add(`${what}: the edit with state ${N - 1} was refused`);
      else added.push({ x, y, z, before: was, value: last });
      await flush(q, problems, what);
      history = q.build().history;
    } finally {
      q.dispose();
    }
    q = await openPersistWorld({ kv, worldId: id, rd: RD });
    try {
      remapMismatches += staleVoxels(q.store, [...editsA.values(), ...added], problems, `${what} reopened`);
      if (unknown && valueAt(q.store, ux, uy, uz) !== val(AIR)) {
        remapMismatches++;
        problems.add(`${what} reopened: the unknown entry is not air`);
      }
      if (!sameJson([q.build().history.done, q.build().history.undone], [history.done, history.undone]) || history.done.length !== savedA.history.done.length + 1) {
        remapMismatches++;
        problems.add(`${what} reopened: the history ≠ the flushed one`);
      }
      if (!sameJson(storedWorld(kv, id)!.stateTable, today)) {
        remapMismatches++;
        problems.add(`${what} reopened: the stored table is not today's`);
      }
    } finally {
      q.dispose();
    }
  };
  await remapCase('e7p', [...today].reverse().concat(['nope[x=1]']), (v) => val(N - 1 - (v >>> 8), v & 0xFF), true);
  let maxId = 0;
  for (const e of editsA.values()) maxId = Math.max(maxId, e.value >>> 8, e.before >>> 8);
  for (const s of savedA.history.done) for (const e of s.edits) for (const v of [e.before, e.after]) if (v !== NO_VALUE) maxId = Math.max(maxId, v >>> 8);
  if (maxId + 1 >= N) problems.add(`E7: no strict prefix holds e7a's states (the largest id ${maxId})`);
  else await remapCase('e7q', today.slice(0, maxId + 1), (v) => v, false);

  // Delete removes every key of the world, and nothing of the other.
  const before = canonicalJSON(storedWorld(kv, 'e7a'));
  const w = await createSaves(kv).remove('e7b');
  if (w.status !== 'complete') problems.add(`E7: the delete: ${w.status}`);
  for (const s of STORES) {
    for (const [k] of kv.dump(s)) {
      if (k !== 'e7b' && !(Array.isArray(k) && k[0] === 'e7b')) continue;
      deleteLeftovers++;
      problems.add(`E7: ${s} keeps ${JSON.stringify(k)} after the delete`);
    }
  }
  if (canonicalJSON(storedWorld(kv, 'e7a')) !== before || storedCols(kv, 'e7a').size === 0 || storedState(kv, 'e7a') === undefined) {
    deleteLeftovers++;
    problems.add('E7: the delete of e7b changed e7a');
  }
  return { values: { crossWorldLeaks, deleteLeftovers, perWorldStateWrong, remapMismatches, seconds: round3((now() - t0) / 1000) }, problems: problems.list };
}

// ---------------------------------------------------------------- the metrics

metricTest('E6', ['olderGeneratorWrong', 'backupMissing', 'backupSpurious'], async () => {
  const m = await measureE6();
  expect.soft(m.problems, `E6 (tier ${TIER}): first ${PROBLEMS} problems`).toEqual([]);
  return m.values;
});

metricTest('E7', ['crossWorldLeaks', 'deleteLeftovers', 'perWorldStateWrong', 'remapMismatches'], async () => {
  const m = await measureE7();
  expect.soft(m.problems, `E7 (tier ${TIER}): first ${PROBLEMS} problems`).toEqual([]);
  return m.values;
});

/**
 * Recorded, not gated (spec §6.2's last paragraph): `flushSyncP95Ms` over the committed flushes of E6's and E7's worlds
 * (they run above, in file order), in `.out/persistCopies.json`.
 */
test('persistCopies: the recorded values (not gated)', () => {
  recordValues('persistCopies', 'E6, E7', { flushSyncP95Ms: round3(percentile(syncMs, 0.95)), flushes: syncMs.length });
});
