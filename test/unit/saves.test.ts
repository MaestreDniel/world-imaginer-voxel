/**
 * `saves.ts`' pure part (SP5b spec §2.1-§2.3, D22, D33): the saved params load over the profile and the committed
 * SP5b-era fixture, the `stateTable` relation and remap, the `worlds` record's shape check, the state and history
 * normaliser (one test per field of §2.1) and the older-generator check; and the records over the KV (§1.2, §1.3, §2.4,
 * D2, D11, D15, E7): the list, create, rename, delete, the export and import batches, the sim's batch builders and the
 * proposed names.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { WINDOW_HALF } from '../../src/core/coords';
import { fnv1a64, hex64, type Seed64 } from '../../src/core/hash';
import { canonicalJSON } from '../../src/core/params/canonical';
import { checkParams, diffParams } from '../../src/core/params/kit';
import { migrate, type JsonObject } from '../../src/core/params/migrate';
import { resolveProfile } from '../../src/core/params/profiles';
import { SCHEMA, type Params } from '../../src/core/params/schema';
import { seedFromInput } from '../../src/core/seed';
import { genKey, stageHashes } from '../../src/core/stage/hash';
import { TIME_SPEEDS } from '../../src/daynight/dayNight';
import { WorldSession } from '../../src/engine/session';
import { worldRange, type KV, type ReadRequest } from '../../src/persist/kv';
import { CLIPBOARD_KEY, clipboardOps, encodeClipboard } from '../../src/persist/clipboard';
import { createMemoryKV } from '../../src/persist/memory';
import {
  assembleHistory, backupName, copyOps, createSaves, createStepIds, currentSchema, DEFAULT_SPEED, DEFAULT_T, exportFileName, flushOps, HISTORY_STEPS, historyOps,
  loadParams, MAX_HISTORY_EDITS, MAX_NAME, MAX_PLACES, migrateFluidValue, migrateHistoryFluid, newState, newWorldName, NO_VALUE, normalizeHistory, normalizeState, olderGenerator, openSaves,
  parseWorldRecord, remapDiff, remapOf, remapValue, STEP_ID_LIMIT, tableRelation, todayStateTable, wholeWrite, writeRecord, type HistoryEdit, type HistoryRecord,
  type StateBounds, type StateRecord, type WorldRecord,
} from '../../src/persist/saves';
import { SPEED_MAX, SPEED_MIN } from '../../src/player/fly';
import { normalizeHotbar } from '../../src/player/hotbar';
import { NO_ENTRY } from '../../src/sim/diffStore';
import { Y_MAX, Y_MIN } from '../../src/ui/world/query';
import { REGISTRY } from '../../src/world/blocks';
import { FLUID_FINITE, FLUID_LAVA, LAVA_SOURCE, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';
import { gv8DensityTrees, gv8SurfaceTrees, type Gv8DensityKind } from '../harness/gv8Trees';
import { gv9SurfaceTrees } from '../harness/gv9Trees';
import { sp5cTrees, type Sp5cKind } from '../harness/sp5cTrees';
import { sp6aTrees, type Sp6aKind } from '../harness/sp6aTrees';

const FIXTURE = new URL('../fixtures/sp5bWorldParams.json', import.meta.url);
const fixture = (): { schemaVersion: number; profile: 'default'; params: JsonObject } =>
  JSON.parse(readFileSync(FIXTURE, 'utf8')) as { schemaVersion: number; profile: 'default'; params: JsonObject };

/** The document without `density.defs` (a leaf a later SP adds, as the 1 → 2 migration assumes). */
const withoutDefs = (params: JsonObject): JsonObject => {
  const density = { ...(params['density'] as JsonObject) };
  delete density['defs'];
  return { ...params, density };
};

/** The UI's bounds (Task 10's `STATE_BOUNDS`), built here from the same sources. */
const BOUNDS: StateBounds = {
  normalizeHotbar: (r) => ({ v: 1, ...normalizeHotbar(r) }),
  timeSpeedCount: TIME_SPEEDS.length,
  speedMin: SPEED_MIN,
  speedMax: SPEED_MAX,
  xzLimit: WINDOW_HALF,
  yMin: Y_MIN,
  yMax: Y_MAX,
};

const WORLD = 'w1';
const stone = REGISTRY.parseStateKey('stone');
const goodPlayer = { x: 10.5, y: 80, z: -20.25, yaw: 90, pitch: -10, mode: 'walk', speed: 30 };
const goodPlace = (i: number): Record<string, unknown> => ({ id: `p${i}`, name: `Place ${i}`, colour: i % 8, x: i, y: 70, z: -i, yaw: 0, pitch: 0 });
const goodState = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  worldId: WORLD, flushSeq: 4, updated: 1_800_000_000_000, player: goodPlayer, time: { t: 0.4, speedIndex: 2 },
  hotbar: { v: 1, active: 3, slots: [] }, places: [goodPlace(1)], ...over,
});
const withPlayer = (over: Record<string, unknown>) => goodState({ player: { ...goodPlayer, ...over } });

const edit = (over: Partial<HistoryEdit> = {}): HistoryEdit => ({ x: 1, y: 64, z: 2, before: NO_VALUE, after: stone << 8, ...over });
const step = (over: Partial<HistoryEdit> = {}) => ({ edits: [edit(over)] });

/** Today's genKey for seed [1, 2] and the fixture's params. */
const key = (() => {
  const p = loadParams(fixture());
  if (!p.ok) throw new Error('fixture');
  return hex64(genKey([1, 2], stageHashes(p.value)));
})();
/** A full `worlds` record over the fixture's params (schema 2). */
const world = (id: string, over: Partial<WorldRecord> = {}): WorldRecord => ({
  id, name: `World ${id}`, seedText: 'hello', seed: [1, 2], profile: 'default', params: fixture().params, schemaVersion: 2,
  paramsHash: '0123456789abcdef', generatorVersion: 5, genKey: key, stateTable: todayStateTable(), created: 1_000, backupOf: null,
  ...over,
});

describe('loadParams (D33)', () => {
  test('the committed SP5b-era fixture `sp5bWorldParams.json` (a complete default-profile document, `schemaVersion` 2) loads, and equals `resolveProfile(\'default\')`', () => {
    const f = fixture();
    expect(f.schemaVersion).toBe(2);
    const r = loadParams(f);
    expect(r.ok, r.ok ? '' : JSON.stringify(r.issues)).toBe(true);
    if (r.ok) expect(canonicalJSON(r.value)).toBe(canonicalJSON(resolveProfile('default')));
  });

  test('the fixture with `density.defs` removed loads with the profile\'s `density.defs` (a leaf a later SP adds), where `checkParams` refuses it with `MISSING_KEY`', () => {
    const params = withoutDefs(fixture().params);
    const checked = checkParams(SCHEMA, params);
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(checked.issues).toContainEqual(expect.objectContaining({ path: 'density.defs', code: 'MISSING_KEY' }));
    const r = loadParams({ params, schemaVersion: 2, profile: 'default' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(canonicalJSON(r.value.density.defs)).toBe(canonicalJSON(resolveProfile('default').density.defs));
      expect(canonicalJSON(r.value)).toBe(canonicalJSON(resolveProfile('default')));
    }
  });

  test('an amplified world missing a leaf takes amplified\'s value, not the default\'s', () => {
    const amplified = resolveProfile('amplified');
    const params = withoutDefs(JSON.parse(canonicalJSON(amplified)) as JsonObject);
    const r = loadParams({ params, schemaVersion: 2, profile: 'amplified' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(canonicalJSON(r.value.density.defs)).toBe(canonicalJSON(amplified.density.defs));
      expect(canonicalJSON(r.value.density.defs)).not.toBe(canonicalJSON(resolveProfile('default').density.defs));
    }
  });

  test('currentSchema: at 9 the same object; an older record through migrate, numbered 9', () => {
    const at9 = world('a', { schemaVersion: 9 });
    expect(currentSchema(at9)).toBe(at9);
    // An edited tree at schema 3: the 3 → 4 step writes noodles.thickness 0.11 and maxY 64.
    const doc = { density: { defs: {} } };
    const old = world('b', { schemaVersion: 3, params: doc });
    const out = currentSchema(old);
    const m = migrate(doc, 3);
    expect(m.ok && out.params).toEqual(m.ok && m.value);
    expect(out.params).not.toEqual(doc);
    expect(out).toEqual({ ...old, params: out.params, schemaVersion: 9 });
    // A record SP7e saved, and one SP8a saved: 7 → 8 and 8 → 9 change nothing but the number (SP8a, SP8b1).
    for (const schemaVersion of [7, 8]) {
      const saved = world('d', { schemaVersion, params: doc });
      const raised = currentSchema(saved);
      expect(raised).toEqual({ ...saved, schemaVersion: 9 });
      expect(raised.params).toBe(saved.params);
    }
    // A record `migrate` refuses is itself: a 9 never stands over parameters that were not migrated.
    const newer = world('c', { schemaVersion: 10 });
    expect(currentSchema(newer)).toBe(newer);
  });

  test('`schemaVersion` 10 → a `MIGRATION_FAILED` issue', () => {
    const r = loadParams({ ...fixture(), schemaVersion: 10 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.map((i) => i.code)).toContain('MIGRATION_FAILED');
  });

  test('an unknown profile → an issue; cave_heavy loads over its own values (ready from SP6b, its spec §14.1)', () => {
    const r = loadParams({ ...fixture(), profile: 'nope' as 'default' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]!.path).toBe('profile');
    const heavy = loadParams({ ...fixture(), profile: 'cave_heavy' as 'default', params: {} });
    expect(heavy.ok && heavy.value.caves.cheese.offset).toBe(resolveProfile('cave_heavy').caves.cheese.offset);
  });
});

describe('the stateTable remap (D22, §2.3)', () => {
  const today = todayStateTable();
  const permuted = [...today].reverse();
  const withUnknown = [...permuted.slice(0, 10), 'nope[x=1]', ...permuted.slice(10)];

  test('today\'s table is `stateKey(s)` for every state', () => {
    expect(today.length).toBe(REGISTRY.stateCount);
    today.forEach((k, s) => expect(REGISTRY.parseStateKey(k)).toBe(s));
  });

  test('`tableRelation`: today\'s table `\'equal\'`, its first 55 keys `\'prefix\'`, a permutation `\'other\'`', () => {
    expect(tableRelation(today)).toBe('equal');
    expect(tableRelation(today.slice(0, 55))).toBe('prefix');
    expect(tableRelation(permuted)).toBe('other');
    expect(tableRelation([...today, 'nope[x=1]'])).toBe('other');
  });

  test('`remapOf` of a permuted table with one unknown key `nope[x=1]`: every known key maps to its id, the unknown to −1, `unknownKeys` 1', () => {
    const { to, unknownKeys } = remapOf(withUnknown);
    expect(to.length).toBe(withUnknown.length);
    expect(unknownKeys).toBe(1);
    withUnknown.forEach((k, i) => expect(to[i], k).toBe(k === 'nope[x=1]' ? -1 : REGISTRY.parseStateKey(k)));
  });

  test('`remapValue(5 << 8 | 3, to)` keeps the fluid byte; an unknown → 0 with `unknown` true; `NO_VALUE` kept', () => {
    const { to } = remapOf(withUnknown);
    expect(remapValue(5 << 8 | 3, to)).toEqual({ value: (to[5]! << 8 | 3) >>> 0, unknown: false });
    expect(to[5]).toBe(REGISTRY.parseStateKey(withUnknown[5]!));
    expect(remapValue(10 << 8 | 7, to)).toEqual({ value: 0, unknown: true });
    expect(remapValue(NO_VALUE, to)).toEqual({ value: NO_VALUE, unknown: false });
    expect(NO_VALUE).toBe(NO_ENTRY);
  });

  test('`remapDiff` remaps every value, keeps `sy` and `idx`, and counts the unknowns', () => {
    const { to } = remapOf(withUnknown);
    const d = { sy: Uint8Array.of(0, 0, 5), idx: Uint16Array.of(1, 9, 4095), value: Uint32Array.of(2 << 8, 10 << 8 | 1, 3 << 8 | 127) };
    const r = remapDiff(d, to);
    expect([...r.diff.sy]).toEqual([0, 0, 5]);
    expect([...r.diff.idx]).toEqual([1, 9, 4095]);
    expect([...r.diff.value]).toEqual([to[2]! << 8, 0, to[3]! << 8 | 127]);
    expect(r.unknown).toBe(1);
    expect(r.diff.value).not.toBe(d.value);
  });
});

describe('normalizeState (§2.1)', () => {
  const norm = (raw: unknown) => normalizeState(raw, WORLD, BOUNDS);

  test('a well-formed record passes unchanged, its hotbar through the bounds\' `normalizeHotbar`', () => {
    const { state, reset } = norm(goodState());
    expect(reset).toBe(false);
    expect(state).toEqual({ ...goodState(), hotbar: BOUNDS.normalizeHotbar({ v: 1, active: 3, slots: [] }) });
    expect(state.hotbar.active).toBe(3);
  });

  test('a `NaN` x → `player: null`', () => {
    expect(norm(withPlayer({ x: Number.NaN })).state.player).toBeNull();
  });

  test('a y outside [yMin, yMax] → `player: null`; at the bounds kept', () => {
    expect(norm(withPlayer({ y: Y_MAX + 1 })).state.player).toBeNull();
    expect(norm(withPlayer({ y: Y_MIN - 0.5 })).state.player).toBeNull();
    expect(norm(withPlayer({ y: Y_MAX })).state.player?.y).toBe(Y_MAX);
    expect(norm(withPlayer({ y: Y_MIN })).state.player?.y).toBe(Y_MIN);
  });

  test('a player at x 510,000 (beyond `AT_LIMIT`, inside `WINDOW_HALF`) kept, one at x 2^19 → `player: null`', () => {
    expect(norm(withPlayer({ x: 510_000 })).state.player?.x).toBe(510_000);
    expect(norm(withPlayer({ z: -510_000 })).state.player?.z).toBe(-510_000);
    expect(norm(withPlayer({ x: 2 ** 19 })).state.player).toBeNull();
    expect(norm(withPlayer({ z: 2 ** 19 })).state.player).toBeNull();
  });

  test('yaw and pitch any finite value; a non-finite one → `player: null`', () => {
    expect(norm(withPlayer({ yaw: 1234.5, pitch: -300 })).state.player).toMatchObject({ yaw: 1234.5, pitch: -300 });
    expect(norm(withPlayer({ yaw: Infinity })).state.player).toBeNull();
    expect(norm(withPlayer({ pitch: '3' })).state.player).toBeNull();
  });

  test('`speed` 0 and 97 → 12', () => {
    expect(DEFAULT_SPEED).toBe(12);
    expect(norm(withPlayer({ speed: 0 })).state.player?.speed).toBe(12);
    expect(norm(withPlayer({ speed: 97 })).state.player?.speed).toBe(12);
    expect(norm(withPlayer({ speed: Number.NaN })).state.player?.speed).toBe(12);
    expect(norm(withPlayer({ speed: 1.5625 })).state.player?.speed).toBe(1.5625);
  });

  test('`mode: \'swim\'` → `\'fly\'`', () => {
    expect(norm(withPlayer({ mode: 'swim' })).state.player?.mode).toBe('fly');
    expect(norm(withPlayer({ mode: 'walk' })).state.player?.mode).toBe('walk');
  });

  test('a player that is not a record → null', () => {
    expect(norm(goodState({ player: 'here' })).state.player).toBeNull();
    expect(norm(goodState({ player: null })).state.player).toBeNull();
  });

  test('`t` 1 → 1/12', () => {
    expect(DEFAULT_T).toBe(1 / 12);
    expect(norm(goodState({ time: { t: 1, speedIndex: 2 } })).state.time).toEqual({ t: 1 / 12, speedIndex: 2 });
    expect(norm(goodState({ time: { t: -0.1, speedIndex: 2 } })).state.time.t).toBe(1 / 12);
    expect(norm(goodState({ time: { t: 0, speedIndex: 2 } })).state.time.t).toBe(0);
  });

  test('`speedIndex` 4 → 0', () => {
    expect(norm(goodState({ time: { t: 0.4, speedIndex: 4 } })).state.time).toEqual({ t: 0.4, speedIndex: 0 });
    expect(norm(goodState({ time: { t: 0.4, speedIndex: 1.5 } })).state.time.speedIndex).toBe(0);
    expect(norm(goodState({ time: { t: 0.4, speedIndex: 3 } })).state.time.speedIndex).toBe(3);
  });

  test('`flushSeq` a non-negative integer, else 0; `updated` a finite non-negative number, else 0', () => {
    expect(norm(goodState({ flushSeq: -1 })).state.flushSeq).toBe(0);
    expect(norm(goodState({ flushSeq: 2.5 })).state.flushSeq).toBe(0);
    expect(norm(goodState({ flushSeq: 9 })).state.flushSeq).toBe(9);
    expect(norm(goodState({ updated: Number.NaN })).state.updated).toBe(0);
  });

  test('`pitch: -0` → 0 and the record passes `canonicalJSON`', () => {
    const { state } = norm(goodState({
      player: { ...goodPlayer, pitch: -0, yaw: -0 }, time: { t: -0, speedIndex: 0 }, flushSeq: -0, updated: -0,
      places: [{ ...goodPlace(1), x: -0, yaw: -0, pitch: -0 }],
    }));
    expect(Object.is(state.player!.pitch, 0)).toBe(true);
    expect(Object.is(state.player!.yaw, 0)).toBe(true);
    expect(Object.is(state.time.t, 0)).toBe(true);
    expect(Object.is(state.places[0]!.x, 0)).toBe(true);
    expect(() => canonicalJSON(state)).not.toThrow();
  });

  test('300 places → 256', () => {
    expect(MAX_PLACES).toBe(256);
    const places = Array.from({ length: 300 }, (_, i) => goodPlace(i));
    const kept = norm(goodState({ places })).state.places;
    expect(kept.length).toBe(256);
    expect(kept[255]!.id).toBe('p255');
  });

  test('a colour 8 dropped', () => {
    const places = [goodPlace(1), { ...goodPlace(2), colour: 8 }, { ...goodPlace(3), colour: 1.5 }, goodPlace(4)];
    expect(norm(goodState({ places })).state.places.map((p) => p.id)).toEqual(['p1', 'p4']);
  });

  test('a 70-character name cut to 64', () => {
    expect(MAX_NAME).toBe(64);
    const name = 'n'.repeat(70);
    expect(norm(goodState({ places: [{ ...goodPlace(1), name }] })).state.places[0]!.name).toBe('n'.repeat(64));
  });

  test('a place with a bad coordinate (the player\'s bounds) dropped, as is one that is not a place', () => {
    const places = [
      { ...goodPlace(1), x: 2 ** 19 }, { ...goodPlace(2), y: Y_MAX + 1 }, { ...goodPlace(3), z: Number.NaN },
      { ...goodPlace(4), id: 4 }, { ...goodPlace(5), name: null }, 'p6', { ...goodPlace(7), x: 510_000 },
    ];
    expect(norm(goodState({ places })).state.places.map((p) => p.id)).toEqual(['p7']);
  });

  test('a string record → defaults with `reset` true', () => {
    const r = norm('{"worldId":"w1"}');
    expect(r.reset).toBe(true);
    expect(r.state).toEqual(newState(WORLD, BOUNDS));
  });

  test('the record\'s own `worldId` is replaced by the one it is read for', () => {
    expect(norm(goodState({ worldId: 'other' })).state.worldId).toBe(WORLD);
  });

  test('`newState`: no player, 08:00 at ×1, the default hotbar, no places, `flushSeq` 0, `updated` 0', () => {
    expect(newState(WORLD, BOUNDS)).toEqual({
      worldId: WORLD, flushSeq: 0, updated: 0, player: null, time: { t: 1 / 12, speedIndex: 0 },
      hotbar: BOUNDS.normalizeHotbar(null), places: [],
    });
  });
});

describe('normalizeHistory (§2.1)', () => {
  const history = (done: unknown[], undone: unknown[] = []) => ({ worldId: WORLD, done, undone });

  test('a well-formed history passes unchanged', () => {
    const raw = history([step(), step({ before: stone << 8 | 3, after: NO_VALUE })], [step({ x: -5 })]);
    const r = normalizeHistory(raw, WORLD, null);
    expect(r).toMatchObject({ history: raw, reset: false, dropped: 0 });
  });

  test('a step with `y` 320, one with `x` 2^19, one with a state 4095 dropped and counted', () => {
    expect(REGISTRY.stateCount).toBeLessThan(4095);
    const raw = history([step(), step({ y: 320 }), step({ x: 2 ** 19 }), step({ after: 4095 << 8 }), step({ y: -65 }), step({ z: 1.5 })], [step({ before: 4095 << 8 })]);
    const r = normalizeHistory(raw, WORLD, null);
    expect(r.history.done).toEqual([step()]);
    expect(r.history.undone).toEqual([]);
    expect(r.dropped).toBe(6);
    expect(r.reset).toBe(false);
  });

  test('a value whose fluid byte has bit 7 on no water or lava drops its step, counted, as the sim\'s `editOk` and the codec refuse it (PER-1; SP7c D37)', () => {
    const raw = history([step(), step({ after: (1 << 8) | 0x80 })], [step({ before: (stone << 8 | 0xFF) >>> 0 })]);
    const r = normalizeHistory(raw, WORLD, null);
    expect(r.history).toEqual({ worldId: WORLD, done: [step()], undone: [] });
    expect(r.dropped).toBe(2);
  });

  test('the history accepts bit 7 on water and lava (SP7c D37, SP7e §9.5)', () => {
    const air = REGISTRY.parseStateKey('air');
    const water = step({ before: air << 8 | 0x93 });
    const lava = step({ before: air << 8 | 0xA0 });
    const r = normalizeHistory(history([water, lava]), WORLD, null);
    expect(r.history).toEqual({ worldId: WORLD, done: [water, lava], undone: [] });
    expect(r.dropped).toBe(0);
  });

  test('a step with any bad edit is dropped whole', () => {
    const raw = history([{ edits: [edit(), edit({ y: 320 })] }, { edits: 'x' }, { edits: [] }, 7]);
    const r = normalizeHistory(raw, WORLD, null);
    expect(r.history.done).toEqual([]);
    expect(r.dropped).toBe(4);
  });

  test('120 done steps → the newest 100', () => {
    expect(HISTORY_STEPS).toBe(100);
    const done = Array.from({ length: 120 }, (_, i) => step({ x: i }));
    const r = normalizeHistory(history(done, done), WORLD, null);
    expect(r.history.done.length).toBe(100);
    expect(r.history.done[0]).toEqual(step({ x: 20 }));
    expect(r.history.done[99]).toEqual(step({ x: 119 }));
    expect(r.history.undone.length).toBe(100);
    expect(r.dropped).toBe(40);
  });

  test('each value is remapped through `to` when given: an unknown state becomes air, a state past the stored table drops the step', () => {
    const stored = [...todayStateTable()].reverse();
    stored.push('nope[x=1]');
    const { to } = remapOf(stored);
    const unknownId = stored.length - 1;
    const raw = history([step({ before: 2 << 8 | 1, after: NO_VALUE }), step({ after: unknownId << 8 }), step({ after: stored.length << 8 })]);
    const r = normalizeHistory(raw, WORLD, to);
    expect(r.history.done).toEqual([step({ before: (to[2]! << 8 | 1) >>> 0, after: NO_VALUE }), step({ after: 0 })]);
    expect(r.dropped).toBe(1);
  });

  test('−0 coordinates become 0', () => {
    const r = normalizeHistory(history([step({ x: -0, z: -0 })]), WORLD, null);
    expect(Object.is(r.history.done[0]!.edits[0]!.x, 0)).toBe(true);
    expect(() => canonicalJSON(r.history)).not.toThrow();
  });

  test('`MAX_HISTORY_EDITS` (SP5c spec §5, D14): a step over `MAX_STEP_EDITS` dropped, then while over 65,536 edits the oldest undo step, then `undone[0]`, each counted in `dropped`', () => {
    expect(MAX_HISTORY_EDITS).toBe(65_536);
    /** A step of `n` edits, tagged by its `x`. */
    const big = (n: number, x: number) => ({ edits: new Array(n).fill(edit({ x })) });
    const shape = (steps: readonly { edits: HistoryEdit[] }[]) => steps.map((s) => [s.edits.length, s.edits[0]!.x]);
    // A 32,769-edit step is dropped, on either side; the others are kept.
    let r = normalizeHistory(history([big(32_769, 1), big(1, 2)], [big(2, 3)]), WORLD, null);
    expect(shape(r.history.done)).toEqual([[1, 2]]);
    expect(shape(r.history.undone)).toEqual([[2, 3]]);
    expect(r.dropped).toBe(1);
    // Undo 30,000 × 2 and a 30,000 redo step: the oldest undo step goes (60,000 left).
    r = normalizeHistory(history([big(30_000, 1), big(30_000, 2)], [big(30_000, 3)]), WORLD, null);
    expect(shape(r.history.done)).toEqual([[30_000, 2]]);
    expect(shape(r.history.undone)).toEqual([[30_000, 3]]);
    expect(r.dropped).toBe(1);
    // A 10,000 undo step and redo steps 30,000, 30,000, 10,000: the undo step, then `undone[0]` (40,000 left).
    r = normalizeHistory(history([big(10_000, 1)], [big(30_000, 2), big(30_000, 3), big(10_000, 4)]), WORLD, null);
    expect(shape(r.history.done)).toEqual([]);
    expect(shape(r.history.undone)).toEqual([[30_000, 3], [10_000, 4]]);
    expect(r.dropped).toBe(2);
    expect(r.reset).toBe(false);
  });

  test('`normalizeHistory(undefined, …)` → empty with `reset` false; `normalizeHistory(7, …)` → empty with `reset` true', () => {
    expect(normalizeHistory(undefined, WORLD, null)).toMatchObject({ history: { worldId: WORLD, done: [], undone: [] }, reset: false, dropped: 0 });
    expect(normalizeHistory(7, WORLD, null)).toMatchObject({ history: { worldId: WORLD, done: [], undone: [] }, reset: true, dropped: 0 });
  });
});

describe('parseWorldRecord', () => {
  const good = (): WorldRecord => {
    const f = fixture();
    const params = loadParams(f);
    if (!params.ok) throw new Error('fixture');
    return {
      id: 'w1', name: 'My world', seedText: 'hello', seed: [1, 2], profile: 'default', params: f.params, schemaVersion: 2,
      paramsHash: '0123456789abcdef', generatorVersion: 5, genKey: hex64(genKey([1, 2], stageHashes(params.value))),
      stateTable: todayStateTable(), created: 1_800_000_000_000, backupOf: null,
    };
  };

  test('a well-formed record → ok, with `backupOf` a string or null', () => {
    const r = parseWorldRecord(good());
    expect(r).toEqual({ ok: true, world: good() });
    expect(parseWorldRecord({ ...good(), backupOf: 'w0' }).ok).toBe(true);
  });

  test('a value that is not a record → not ok', () => {
    expect(parseWorldRecord('w1').ok).toBe(false);
    expect(parseWorldRecord(null).ok).toBe(false);
  });

  test('`parseWorldRecord` keeps `fluidSim: 1`, drops `fluidSim: 2` and `\'1\'` (SP7c §8.2, D38)', () => {
    expect(parseWorldRecord({ ...good(), fluidSim: 1 })).toEqual({ ok: true, world: { ...good(), fluidSim: 1 } });
    // Any other value reads as an old save (the plan: the migration is idempotent); the record still parses.
    for (const v of [2, '1']) {
      const r = parseWorldRecord({ ...good(), fluidSim: v });
      expect(r, JSON.stringify(v)).toEqual({ ok: true, world: good() });
      expect(r.ok && 'fluidSim' in r.world).toBe(false);
    }
  });

  test('`parseWorldRecord` keeps `lavaSim: 1`, drops `lavaSim: 2` and `\'1\'` (SP7e §12.2)', () => {
    expect(parseWorldRecord({ ...good(), fluidSim: 1, lavaSim: 1 })).toEqual({ ok: true, world: { ...good(), fluidSim: 1, lavaSim: 1 } });
    for (const v of [2, '1']) {
      const r = parseWorldRecord({ ...good(), fluidSim: 1, lavaSim: v });
      expect(r, JSON.stringify(v)).toEqual({ ok: true, world: { ...good(), fluidSim: 1 } });
      expect(r.ok && 'lavaSim' in r.world).toBe(false);
    }
  });

  const wrong: [field: keyof WorldRecord, value: unknown][] = [
    ['id', 7], ['name', null], ['seedText', 1], ['seed', [1]], ['seed', [1, 2 ** 32]], ['seed', [1.5, 2]], ['profile', 'nope'],
    ['params', []], ['params', 'x'], ['schemaVersion', 1.5], ['paramsHash', '0123456789ABCDEF'], ['paramsHash', 'abc'],
    ['generatorVersion', '5'], ['genKey', '0123456789abcdeg'], ['stateTable', ['air', 1]], ['stateTable', 'air'],
    ['created', Number.NaN], ['backupOf', 3], ['backupOf', undefined],
  ];
  test.each(wrong)('a wrong `%s` (%j) → `{ok: false}` naming it', (field, value) => {
    const r = parseWorldRecord({ ...good(), [field]: value });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain(field);
  });
});

describe('migrateHistoryFluid (SP7c §6.5, §8.2, D38)', () => {
  test('`migrateHistoryFluid`: `before` `(AIR << 8) | 0x10` becomes `0x90`, `0x93` stays, lava and `NO_VALUE` stay; the input is not mutated', () => {
    const steps = [
      { edits: [{ x: 1, y: 70, z: 2, before: (AIR << 8) | 0x10, after: STONE << 8 }, { x: 2, y: 70, z: 2, before: NO_VALUE, after: (AIR << 8) | 0x93 }] },
      { edits: [{ x: 3, y: 70, z: 2, before: NO_VALUE, after: (AIR << 8) | LAVA_SOURCE }, { x: 4, y: 70, z: 2, before: (AIR << 8) | 0x93, after: NO_VALUE }] },
    ];
    const before = structuredClone(steps);
    const out = migrateHistoryFluid(steps);
    expect(out).toEqual([
      { edits: [{ x: 1, y: 70, z: 2, before: (AIR << 8) | 0x90, after: STONE << 8 }, { x: 2, y: 70, z: 2, before: NO_VALUE, after: (AIR << 8) | 0x93 }] },
      steps[1],
    ]);
    expect(steps, 'the input is not mutated').toEqual(before);
    expect(out[0], 'a changed step is a new step').not.toBe(steps[0]);
    expect(out[1], 'a step with nothing to migrate is returned as it is').toBe(steps[1]);
    // Idempotent: a second pass changes nothing.
    expect(migrateHistoryFluid(out)).toEqual(out);
  });
});

describe('lava placed in older worlds (SP7e §12.3)', () => {
  test('migrateFluidValue on lava: bit 7 is added once, and only to lava (S §12.3)', () => {
    const lava = LAVA_SOURCE;                                  // AIR << 8 is 0
    expect(migrateFluidValue(lava, FLUID_LAVA)).toBe(lava | FLUID_FINITE);
    expect(migrateFluidValue(lava | FLUID_FINITE, FLUID_LAVA)).toBe(lava | FLUID_FINITE);
    for (const v of [NO_VALUE, WATER_SOURCE, STONE << 8]) expect(migrateFluidValue(v, FLUID_LAVA)).toBe(v);
    expect(migrateFluidValue(lava)).toBe(lava);                // water's pass leaves lava alone
  });

  test('`migrateHistoryFluid` on lava changes `before` and `after`, keeps `tool`, and returns an untouched step as the same object', () => {
    const small = LAVA_SOURCE | FLUID_FINITE;
    const cut = { edits: [edit({ before: LAVA_SOURCE, after: AIR << 8 })], tool: 'cut' as const };
    const placed = { edits: [edit({ after: LAVA_SOURCE })] };
    const water = { edits: [edit({ before: WATER_SOURCE, after: small })], tool: 'paste' as const };
    const steps = [cut, placed, water];
    const before = structuredClone(steps);
    const out = migrateHistoryFluid(steps, FLUID_LAVA);
    expect(out).toStrictEqual([{ edits: [edit({ before: small, after: AIR << 8 })], tool: 'cut' }, { edits: [edit({ after: small })] }, water]);
    expect(out[2]).toBe(water);
    expect(steps, 'the input is not mutated').toEqual(before);
  });
});

describe('olderGenerator (D8)', () => {
  const seed: Seed64 = [0x1234, 0x5678];
  const record = (key: string): WorldRecord => ({
    id: 'w1', name: 'n', seedText: 's', seed: [seed[0], seed[1]], profile: 'default', params: fixture().params, schemaVersion: 2,
    paramsHash: '0123456789abcdef', generatorVersion: 5, genKey: key, stateTable: todayStateTable(), created: 1, backupOf: null,
  });

  test('`olderGenerator` false for a record written by today\'s code, true for one whose `genKey` came from `GENERATOR_VERSION` 4\'s formula', () => {
    const p = loadParams(fixture());
    if (!p.ok) throw new Error('fixture');
    const h = stageHashes(p.value);
    expect(olderGenerator(record(hex64(genKey(seed, h))), p.value)).toBe(false);
    const v4 = hex64(fnv1a64(`4|${seed[0]}|${seed[1]}|${hex64(h.decorate!)}`));
    expect(olderGenerator(record(v4), p.value)).toBe(true);
  });

  test('(D33/§1.3) the badge and the page agree on the fixture missing `density.defs`: `olderGenerator` uses `loadParams`\' params, and their genKey equals the session\'s', () => {
    const f = fixture();
    const p = loadParams({ params: withoutDefs(f.params), schemaVersion: 2, profile: 'default' });
    if (!p.ok) throw new Error('fixture');
    const session = new WorldSession(() => [9, 9], { seedText: 'hello', profile: 'default', patch: diffParams(SCHEMA, resolveProfile('default'), p.value) });
    const s = session.state;
    const pageKey = hex64(genKey(s.seed, stageHashes(s.params)));
    const w = { ...record(pageKey), seedText: 'hello', seed: [s.seed[0], s.seed[1]] as [number, number], params: withoutDefs(f.params) };
    expect(hex64(genKey(w.seed, stageHashes(p.value)))).toBe(pageKey);
    expect(olderGenerator(w, p.value)).toBe(false);
  });
});

describe('GV5 worlds open with today\'s built-in trees (SP6a D36, spec §12.4)', () => {
  const KINDS: readonly Sp5cKind[] = ['default', 'amplified', 'floating_islands'];
  /** The seed of seed text 's', so the page's session (which derives its seed from the text) agrees with the record. */
  const seed: Seed64 = seedFromInput('s');
  /** A GV5 world record of `profile`: schema 2, its profile's params with `density.defs` = `defs`, the genKey a GV5 build stored. */
  const gv5 = (profile: Sp5cKind, defs: unknown): WorldRecord => {
    const params = JSON.parse(canonicalJSON(resolveProfile(profile))) as Record<string, any>;
    params['density'].defs = defs;
    const key = hex64(genKey(seed, stageHashes(params as unknown as Params)));
    return {
      id: `w-${profile}`, name: profile, seedText: 's', seed: [seed[0], seed[1]], profile, params: params as JsonObject, schemaVersion: 2,
      paramsHash: '0123456789abcdef', generatorVersion: 5, genKey: key, stateTable: todayStateTable(), created: 1, backupOf: null,
    };
  };
  /** The genKey the world page computes for `p` (a session over the profile with `p`'s patch). */
  const pageKey = (w: WorldRecord, p: Params): string => {
    const session = new WorldSession(() => [w.seed[0], w.seed[1]], { seedText: w.seedText, profile: w.profile, patch: diffParams(SCHEMA, resolveProfile(w.profile), p) });
    return hex64(genKey(session.state.seed, stageHashes(session.state.params)));
  };

  test.each(KINDS)('the %s world holding the SP5c tree opens with today\'s tree; the badge and the page agree; olderGenerator is true', (kind) => {
    const w = gv5(kind, sp5cTrees()[kind]);
    const p = loadParams(w);
    if (!p.ok) throw new Error(JSON.stringify(p.issues));
    expect(p.value.density.defs).toBe(resolveProfile(kind).density.defs);
    expect(canonicalJSON(p.value)).toBe(canonicalJSON(resolveProfile(kind)));
    expect(hex64(genKey(w.seed, stageHashes(p.value)))).toBe(pageKey(w, p.value));
    expect(olderGenerator(w, p.value)).toBe(true);
  });

  test.each(KINDS)('the %s world holding an edited tree keeps it', (kind) => {
    const tree = sp5cTrees()[kind] as { root: { b: { x: Record<string, any> } } };
    if (kind === 'floating_islands') tree.root.b.x['x'].lo = 0.3;
    else tree.root.b.x['v'] = -10;
    const w = gv5(kind, tree);
    const p = loadParams(w);
    if (!p.ok) throw new Error(JSON.stringify(p.issues));
    expect(canonicalJSON(p.value.density.defs)).toBe(canonicalJSON(tree));
    expect(hex64(genKey(w.seed, stageHashes(p.value)))).toBe(pageKey(w, p.value));
    // Today's genKey of the same params is the stored one while GENERATOR_VERSION is 5 (Task 6 bumps it).
    expect(olderGenerator(w, p.value)).toBe(false);
  });
});

describe('GV7 worlds (schema 3) and the user\'s check\'s migration (R31, R32; SP6a spec §12.4; Task 58)', () => {
  const KINDS: readonly Sp6aKind[] = ['default', 'amplified', 'floating_islands'];
  /** SP6a's noodle group (its defaults at the exit, before the threshold leaf). */
  const SP6A_NOODLES = { thickness: 0.11, ridgeMul: 1.5, regional: 0.1, minY: -60, maxY: 64 };
  /**
   * A GV7 world record as SP6a's Create, Apply and backup wrote it (`createdRecord`, `appliedRecord`, `newWorldRecord`):
   * the full params, so both noodle leaves are stored, `density.defs` = `defs`, and no threshold leaf; schema 3.
   */
  const gv7 = (profile: Sp6aKind, defs: unknown): WorldRecord => {
    const params = JSON.parse(canonicalJSON(resolveProfile(profile))) as Record<string, any>;
    params['density'].defs = defs;
    params['caves'].noodles = { ...SP6A_NOODLES };
    return {
      id: `w-${profile}`, name: profile, seedText: 's', seed: [1, 2], profile, params: params as JsonObject, schemaVersion: 3,
      paramsHash: '0123456789abcdef', generatorVersion: 7, genKey: '0123456789abcdef', stateTable: todayStateTable(), created: 1, backupOf: null,
    };
  };

  test.each(KINDS)('the %s world holding SP6a\'s built-in tree opens with today\'s tree and today\'s noodles (0.22, 48, threshold 1)', (kind) => {
    const p = loadParams(gv7(kind, sp6aTrees()[kind]));
    if (!p.ok) throw new Error(JSON.stringify(p.issues));
    // SP6b ruling R10 (Task 19): the stored noodle minY −60 stays (no remap in 4 → 5); it generates the same world as
    // today's −55, which the rock floor shadows.
    const want = JSON.parse(canonicalJSON(resolveProfile(kind))) as Record<string, any>;
    want['caves'].noodles.minY = -60;
    expect(canonicalJSON(p.value)).toBe(canonicalJSON(want));
  });

  test.each(KINDS)('the %s world holding an edited tree keeps it and its stored SP6a noodles (0.11, 64), the threshold the profile\'s 1', (kind) => {
    const tree = sp6aTrees()[kind] as { root: { b: { x: Record<string, any> } } };
    if (kind === 'floating_islands') tree.root.b.x['x'].lo = 0.3;
    else tree.root.b.x['v'] = -10;
    const p = loadParams(gv7(kind, tree));
    if (!p.ok) throw new Error(JSON.stringify(p.issues));
    expect(canonicalJSON(p.value.density.defs)).toBe(canonicalJSON(tree));
    expect(p.value.caves.noodles).toEqual({ ...SP6A_NOODLES, threshold: 1 });
  });

  test('a GV5 world record (schema 2, SP5c\'s params: no caves group) holding an edited tree gets SP6a\'s 0.11 and 64, as SP6a opened it', () => {
    const params = JSON.parse(canonicalJSON(resolveProfile('default'))) as Record<string, any>;
    const tree = sp5cTrees().default as { root: { b: { x: Record<string, any> } } };
    tree.root.b.x['v'] = -10;
    params['density'].defs = tree;
    delete params['caves'];
    const p = loadParams({ params: params as JsonObject, schemaVersion: 2, profile: 'default' });
    if (!p.ok) throw new Error(JSON.stringify(p.issues));
    expect(p.value.caves.noodles).toEqual({ ...resolveProfile('default').caves.noodles, thickness: 0.11, maxY: 64 });
  });
});

describe('GV8 worlds (schema 4) and SP6b\'s migration (D29, spec §14.4)', () => {
  const KINDS: readonly Gv8DensityKind[] = ['default', 'amplified', 'floating_islands'];
  const seed: Seed64 = seedFromInput('s');
  /**
   * A GV8 world record as SP6a's builds wrote it: schema 4, the full params of `profile` with both built-in trees as
   * GV8 stored them (`test/fixtures/gv8-*-trees.json`), and the genKey `key` (by default that of the stored params).
   */
  const gv8 = (profile: Gv8DensityKind, key?: string): WorldRecord => {
    const params = JSON.parse(canonicalJSON(resolveProfile(profile))) as Record<string, any>;
    params['density'].defs = gv8DensityTrees()[profile];
    params['surface'].rules = gv8SurfaceTrees()[profile === 'floating_islands' ? 'floating_islands' : 'default'];
    return {
      id: `w-${profile}`, name: profile, seedText: 's', seed: [seed[0], seed[1]], profile, params: params as JsonObject, schemaVersion: 4,
      paramsHash: '0123456789abcdef', generatorVersion: 8, genKey: key ?? hex64(genKey(seed, stageHashes(params as unknown as Params))), stateTable: todayStateTable(), created: 1, backupOf: null,
    };
  };

  test.each(KINDS)('the %s world opens through loadParams with the live trees (toBe) and its profile\'s params', (kind) => {
    const p = loadParams(gv8(kind));
    if (!p.ok) throw new Error(JSON.stringify(p.issues));
    expect(p.value.density.defs).toBe(resolveProfile(kind).density.defs);
    expect(p.value.surface.rules).toBe(resolveProfile(kind).surface.rules);
    expect(canonicalJSON(p.value)).toBe(canonicalJSON(resolveProfile(kind)));
  });

  test.each(KINDS)('the %s world\'s olderGenerator is computed as today: today\'s genKey of the loaded params against the stored one', (kind) => {
    for (const key of [undefined, '0123456789abcdef']) {
      const w = gv8(kind, key);
      const p = loadParams(w);
      if (!p.ok) throw new Error(JSON.stringify(p.issues));
      expect(olderGenerator(w, p.value)).toBe(hex64(genKey(w.seed, stageHashes(p.value))) !== w.genKey);
    }
    const foreign = gv8(kind, '0123456789abcdef');
    const p = loadParams(foreign);
    expect(p.ok && olderGenerator(foreign, p.value)).toBe(true);
  });
});

describe('GV9 worlds (schema 5) and SP7a\'s migration (D34, spec §15.4)', () => {
  const KINDS = ['default', 'amplified', 'floating_islands'] as const;
  const seed: Seed64 = seedFromInput('s');
  /**
   * A GV9 world record as SP6b's builds wrote it: schema 5, the full params of `profile` (its density tree a copy of the
   * built-in one, which SP7a leaves untouched, D24) with the surface tree as GV9 stored it
   * (`test/fixtures/gv9-surface-trees.json`), and the genKey `key` (by default that of the stored params).
   */
  const gv9 = (profile: (typeof KINDS)[number], key?: string): WorldRecord => {
    const params = JSON.parse(canonicalJSON(resolveProfile(profile))) as Record<string, any>;
    params['surface'].rules = gv9SurfaceTrees()[profile === 'floating_islands' ? 'floating_islands' : 'default'];
    return {
      id: `w-${profile}`, name: profile, seedText: 's', seed: [seed[0], seed[1]], profile, params: params as JsonObject, schemaVersion: 5,
      paramsHash: '0123456789abcdef', generatorVersion: 9, genKey: key ?? hex64(genKey(seed, stageHashes(params as unknown as Params))), stateTable: todayStateTable(), created: 1, backupOf: null,
    };
  };

  test.each(KINDS)('the %s world opens through loadParams with the live surface tree (toBe) and its profile\'s params', (kind) => {
    const p = loadParams(gv9(kind));
    if (!p.ok) throw new Error(JSON.stringify(p.issues));
    expect(p.value.surface.rules).toBe(resolveProfile(kind).surface.rules);
    expect(canonicalJSON(p.value)).toBe(canonicalJSON(resolveProfile(kind)));
  });

  test.each(KINDS)('the %s world\'s olderGenerator is computed as today: today\'s genKey of the loaded params against the stored one', (kind) => {
    for (const key of [undefined, '0123456789abcdef']) {
      const w = gv9(kind, key);
      const p = loadParams(w);
      if (!p.ok) throw new Error(JSON.stringify(p.issues));
      expect(olderGenerator(w, p.value)).toBe(hex64(genKey(w.seed, stageHashes(p.value))) !== w.genKey);
    }
    const foreign = gv9(kind, '0123456789abcdef');
    const p = loadParams(foreign);
    expect(p.ok && olderGenerator(foreign, p.value)).toBe(true);
  });
});

describe('saves over the KV (§1.2, §1.3, §2.4, E7)', () => {
  const state = (id: string, over: Partial<StateRecord> = {}): StateRecord => ({ ...newState(id, BOUNDS), ...over });
  const history = (id: string): HistoryRecord => ({ worldId: id, done: [step()], undone: [] });
  const bytes = (...b: number[]) => new Uint8Array(b);
  const COMPLETE = { status: 'complete', errorName: null };

  /** Two worlds, each with its three records and three columns, written through `copyOps` (`writeAll`). */
  async function twoWorlds() {
    const kv = createMemoryKV();
    const saves = createSaves(kv);
    for (const id of ['a', 'b']) {
      const cols = [3, 1, 2 ** 32 - 1].map((k) => ({ key: k, bytes: bytes(k & 0xFF, id.charCodeAt(0)) }));
      expect(await saves.writeAll({ world: world(id), state: state(id, { updated: 5_000 }), history: history(id), cols })).toEqual(COMPLETE);
    }
    return { kv, saves };
  }

  /** The KV with every `read`'s requests recorded. */
  const spyReads = (kv: KV) => {
    const reads: (readonly ReadRequest[])[] = [];
    const spy: KV = { read: (reqs) => (reads.push(reqs), kv.read(reqs)), write: kv.write, onEvent: kv.onEvent, close: kv.close };
    return { spy, reads };
  };

  /** Every key of the KV, by store. */
  const allKeys = (kv: ReturnType<typeof createMemoryKV>) =>
    (['worlds', 'state', 'history', 'diffs', 'meta', 'historySteps'] as const).map((s) => [s, kv.dump(s).map(([k]) => k)]);

  test('`list` orders by `updated` descending, a never-saved world by `created` (its row\'s `updated` is `created`); ties by id', async () => {
    const kv = createMemoryKV();
    const saves = createSaves(kv);
    await saves.create(world('old', { created: 1_000 }), state('old', { updated: 2_000 }));
    await saves.create(world('new', { created: 3_000 }), state('new'));
    await saves.create(world('tie2', { created: 1 }), state('tie2', { updated: 2_500 }));
    await saves.create(world('tie1', { created: 2 }), state('tie1', { updated: 2_500, places: [goodPlace(1), goodPlace(2)] as unknown as StateRecord['places'] }));
    const rows = await saves.list();
    expect(rows.map((r) => (r.broken ? r.id : r.world.id))).toEqual(['new', 'tie1', 'tie2', 'old']);
    expect(rows[0]).toEqual({ broken: false, world: world('new', { created: 3_000 }), updated: 3_000, places: 0 });
    expect(rows[1]).toMatchObject({ broken: false, updated: 2_500, places: 2 });
  });

  test('`list` makes one `read` and never touches `diffs` or `history` (a spy KV)', async () => {
    const { kv } = await twoWorlds();
    const { spy, reads } = spyReads(kv);
    const rows = await createSaves(spy).list();
    expect(rows).toHaveLength(2);
    expect(reads).toHaveLength(1);
    expect(reads[0]!.map((r) => r.store).sort()).toEqual(['state', 'worlds']);
    expect(reads[0]!.every((r) => r.op === 'getAll' && r.range === null)).toBe(true);
  });

  test('a `worlds` record with a non-string `name` is listed as a broken row with `parseWorldRecord`\'s reason', async () => {
    const kv = createMemoryKV();
    const saves = createSaves(kv);
    await saves.create(world('good'), state('good'));
    await kv.write([{ op: 'put', store: 'worlds', key: 'bad', value: { ...world('bad'), name: 7 } }]);
    const rows = await saves.list();
    const reason = parseWorldRecord({ ...world('bad'), name: 7 });
    expect(reason.ok).toBe(false);
    expect(rows).toContainEqual({ broken: true, id: 'bad', reason: reason.ok ? '' : reason.reason });
    expect(rows).toContainEqual(expect.objectContaining({ broken: false, world: world('good') }));
  });

  test('`create` then `readOpen` returns both records; `history` undefined', async () => {
    const kv = createMemoryKV();
    const saves = createSaves(kv);
    expect(await saves.create(world('w'), state('w'))).toEqual(COMPLETE);
    expect(kv.opCount).toBe(2);
    expect(await saves.readOpen('w')).toEqual({ world: world('w'), state: state('w'), history: undefined, steps: new Map() });
    expect(await saves.readOpen('nope')).toEqual({ world: undefined, state: undefined, history: undefined, steps: new Map() });
  });

  test('rename trims and cuts to 64; an empty name is refused', async () => {
    const kv = createMemoryKV();
    const saves = createSaves(kv);
    await saves.create(world('w'), state('w'));
    expect(await saves.rename('w', `  ${'é'.repeat(70)}  `)).toEqual(COMPLETE);
    expect((await saves.readOpen('w')).world).toEqual(world('w', { name: 'é'.repeat(MAX_NAME) }));
    expect(await saves.rename('w', '  Home \t')).toEqual(COMPLETE);
    expect((await saves.readOpen('w')).world).toEqual(world('w', { name: 'Home' }));
    const ops = kv.opCount;
    expect(await saves.rename('w', ' \t ')).toEqual({ status: 'abort', errorName: 'EmptyName' });
    expect(kv.opCount).toBe(ops);
    expect((await saves.readOpen('w')).world).toEqual(world('w', { name: 'Home' }));
  });

  test('`remove` leaves no key of the world in any store, and another world\'s keys untouched (E7\'s `deleteLeftovers` in small)', async () => {
    const { kv, saves } = await twoWorlds();
    const before = allKeys(kv);
    expect(await saves.remove('a')).toEqual(COMPLETE);
    const after = allKeys(kv);
    const ofA = (k: unknown) => k === 'a' || (Array.isArray(k) && k[0] === 'a');
    expect(after).toEqual(before.map(([s, keys]) => [s, (keys as unknown[]).filter((k) => !ofA(k))]));
    expect(kv.dump('diffs')).toHaveLength(3);
    expect(await saves.readAll('b')).not.toBeNull();
  });

  test('a `failAt(2)` during `remove` leaves every key', async () => {
    const { kv, saves } = await twoWorlds();
    const before = allKeys(kv);
    kv.failAt(2);
    expect(await saves.remove('a')).toEqual({ status: 'abort', errorName: 'AbortError' });
    expect(allKeys(kv)).toEqual(before);
  });

  test('`Saves.remove` (Delete), an Import (`writeAll`) and a backup copy (`copyOps`) over a KV holding `meta[\'clipboard\']` leave it byte for byte (SP5c spec §4.2, §10.5)', async () => {
    const { kv, saves } = await twoWorlds();
    const values = new Uint32Array(4 * 3 * 2).map((_, i) => (i % 3 === 0 ? stone << 8 : i % 3 === 1 ? 0x0000_0008 : 0));
    expect(await kv.write(clipboardOps(encodeClipboard(4, 3, 2, values)))).toEqual(COMPLETE);
    const before = kv.dump('meta');
    expect(before.map(([k]) => k)).toEqual([CLIPBOARD_KEY]);
    const bytesOf = (dump: Array<[unknown, unknown]>) => dump.map(([k, v]) => {
      const c = v as { keys: string[]; states: Uint16Array; fluids: Uint8Array } & Record<string, unknown>;
      return [k, { ...c, states: [c.states.constructor.name, ...new Uint8Array(c.states.buffer, c.states.byteOffset, c.states.byteLength)], fluids: [c.fluids.constructor.name, ...c.fluids] }];
    });
    expect(await saves.remove('a')).toEqual(COMPLETE);
    expect(bytesOf(kv.dump('meta')), 'after Delete').toEqual(bytesOf(before));
    const imported = await saves.readAll('b');
    expect(imported).not.toBeNull();
    expect(await saves.writeAll({ ...imported!, world: world('imp') })).toEqual(COMPLETE);
    expect(bytesOf(kv.dump('meta')), 'after an Import').toEqual(bytesOf(before));
    expect(await kv.write(copyOps(world('copy', { backupOf: 'b' }), state('copy'), wholeWrite(history('copy')), imported!.cols))).toEqual(COMPLETE);
    expect(bytesOf(kv.dump('meta')), 'after a backup copy').toEqual(bytesOf(before));
    expect(kv.dump('meta')).toEqual(before);
  });

  test('`readAll` returns the diffs in colKey order', async () => {
    const { kv, saves } = await twoWorlds();
    const { spy, reads } = spyReads(kv);
    const d = await createSaves(spy).readAll('a');
    expect(reads).toHaveLength(1);
    expect(d).toEqual({
      world: world('a'), state: state('a', { updated: 5_000 }), history: history('a'),
      cols: [1, 3, 2 ** 32 - 1].map((k) => ({ key: k, bytes: bytes(k & 0xFF, 'a'.charCodeAt(0)) })),
    });
    expect(await saves.readAll('nope')).toBeNull();
    await saves.create(world('c'), state('c'));
    expect(await saves.readAll('c')).toEqual({ world: world('c'), state: state('c'), history: null, cols: [] });
  });

  test('`flushOps` with a null column deletes its key', async () => {
    const kv = createMemoryKV();
    await kv.write(flushOps('w', [{ key: 1, bytes: bytes(1) }, { key: 2, bytes: bytes(2) }], state('w', { flushSeq: 1 }), wholeWrite(history('w')), world('w')));
    const ops = flushOps('w', [{ key: 1, bytes: null }, { key: 3, bytes: bytes(3) }], state('w', { flushSeq: 2 }), null, null);
    expect(ops).toContainEqual({ op: 'delete', store: 'diffs', key: ['w', 1] });
    expect(ops.some((o) => o.store === 'history' || o.store === 'historySteps' || o.store === 'worlds')).toBe(false);
    expect(await kv.write(ops)).toEqual(COMPLETE);
    expect(kv.dump('diffs')).toEqual([[['w', 2], bytes(2)], [['w', 3], bytes(3)]]);
    expect(kv.dump('state')).toEqual([['w', state('w', { flushSeq: 2 })]]);
    expect(kv.dump('history')).toEqual([['w', { worldId: 'w', done: [0], undone: [] }]]);
    expect(kv.dump('historySteps')).toEqual([[['w', 0], history('w').done[0]]]);
    expect(kv.dump('worlds')).toEqual([['w', world('w')]]);
    expect(worldRange('w')).toEqual({ lower: ['w', 0], upper: ['w', 2 ** 32] });
  });

  test('`newWorldName` with "New world 1", "New world 3" taken → "New world 2"', () => {
    expect(newWorldName(['New world 1', 'New world 3'])).toBe('New world 2');
    expect(newWorldName([])).toBe('New world 1');
  });

  test('`backupName(\'My world\', [\'My world (before the change)\'])` → "My world (before the change 2)"', () => {
    expect(backupName('My world', ['My world (before the change)'])).toBe('My world (before the change 2)');
    expect(backupName('My world', [])).toBe('My world (before the change)');
    expect(backupName('My world', ['My world (before the change)', 'My world (before the change 2)'])).toBe('My world (before the change 3)');
  });

  test('a long name\'s copy is cut to `MAX_NAME` code points, its suffix kept, so a copy of a copy grows no longer (PER-2)', () => {
    const cp = (t: string): number => Array.from(t).length;
    const long = 'x'.repeat(MAX_NAME);
    const first = backupName(long, []);
    expect([cp(first), first]).toEqual([MAX_NAME, `${'x'.repeat(MAX_NAME - 20)} (before the change)`]);
    const second = backupName(long, [first]);
    expect([cp(second), second.endsWith(' (before the change 2)')]).toEqual([MAX_NAME, true]);
    // A copy of the copy: still 64 code points, and a name no world uses.
    const again = backupName(first, [long, first]);
    expect([cp(again), again]).toEqual([MAX_NAME, `${'x'.repeat(MAX_NAME - 22)} (before the change 2)`]);
    // Code points, not UTF-16 units: an astral character is never split.
    const astral = backupName('😀'.repeat(60), []);
    expect([cp(astral), astral.startsWith('😀'.repeat(MAX_NAME - 20)), astral.includes('\uFFFD')]).toEqual([MAX_NAME, true, false]);
    expect(backupName('My world', [])).toBe('My world (before the change)');
  });

  test('`exportFileName(\'a/b:c é\')` → `a_b_c é.wiworld` (letters include non-ASCII letters)', () => {
    expect(exportFileName('a/b:c é')).toBe('a_b_c é.wiworld');
    expect(exportFileName('My-world_2 ¿?')).toBe('My-world_2 __.wiworld');
  });
});

describe('the history step by step: `historySteps` (wi10 v2; SP5c spec §5, D28\'s lever 3)', () => {
  const big = (x: number, n: number) => ({ edits: Array.from({ length: n }, (_, i) => edit({ x, y: 64 + (i % 200), z: i % 7 })) });
  const COMPLETE = { status: 'complete', errorName: null };
  /** World `id`'s `historySteps` records in the KV, by id. */
  const stepsIn = (kv: ReturnType<typeof createMemoryKV>, id: string) =>
    new Map(kv.dump('historySteps').flatMap(([k, v]) => (Array.isArray(k) && k[0] === id ? [[k[1] as number, v]] : [])));

  test('a flush\'s ops put only the steps it carries, delete every id its index does not name, and put the index', async () => {
    const kv = createMemoryKV();
    const a = big(1, 3);
    const b = big(2, 2);
    const c = big(3, 1);
    const ids = createStepIds(null);
    const w1 = ids.write('w', [a, b], [], false);
    expect(await kv.write(historyOps('w', w1))).toEqual(COMPLETE);
    ids.committed(w1);
    expect([...stepsIn(kv, 'w').keys()]).toEqual([0, 1]);
    // An undo of b, then a new step c: recording clears the redo side, so b goes; a is not posted again.
    const w2 = ids.write('w', [a, c], [], false);
    expect(w2).toEqual({ worldId: 'w', done: [0, 2], undone: [], steps: [{ id: 2, edits: c.edits }] });
    const ops = historyOps('w', w2);
    expect(ops.filter((o) => o.op === 'put' && o.store === 'historySteps').map((o) => (o as { key: unknown }).key)).toEqual([['w', 2]]);
    expect(ops.at(-1)).toEqual({ op: 'put', store: 'history', key: 'w', value: { worldId: 'w', done: [0, 2], undone: [] } });
    expect(await kv.write(ops)).toEqual(COMPLETE);
    expect(stepsIn(kv, 'w')).toEqual(new Map([[0, { edits: a.edits }], [2, { edits: c.edits }]]));
    // Another world's steps are untouched by w's deletes.
    expect(await kv.write(historyOps('v', wholeWrite({ worldId: 'v', done: [b], undone: [] })))).toEqual(COMPLETE);
    expect(await kv.write(historyOps('w', ids.write('w', [], [], false)))).toEqual(COMPLETE);
    expect(stepsIn(kv, 'w')).toEqual(new Map());
    expect(stepsIn(kv, 'v')).toEqual(new Map([[0, { edits: b.edits }]]));
    expect(kv.dump('history')).toEqual([['v', { worldId: 'v', done: [0], undone: [] }], ['w', { worldId: 'w', done: [], undone: [] }]]);
  });

  test('a step put that its index does not name is deleted in the same write; ids up to 2^32 − 1 lie in the world\'s range', async () => {
    const kv = createMemoryKV();
    const last = STEP_ID_LIMIT - 1;
    const w = { worldId: 'w', done: [5, last], undone: [], steps: [{ id: 5, edits: [edit()] }, { id: 9, edits: [edit()] }, { id: last, edits: [edit()] }] };
    expect(await kv.write(historyOps('w', w))).toEqual(COMPLETE);
    expect([...stepsIn(kv, 'w').keys()]).toEqual([5, last]);
    expect(await kv.read([{ op: 'count', store: 'historySteps', range: worldRange('w') }])).toEqual([2]);
  });

  test('the open: an index\'s ids read from the steps by id, kept with their ids and known stored; an id with no record, or named twice, is dropped and counted', () => {
    const steps = new Map<number, unknown>([[3, step({ x: 3 })], [4, step({ x: 4 })], [8, step({ x: 8 })], [11, { edits: 'bad' }]]);
    const r = normalizeHistory({ worldId: WORLD, done: [3, 4, 6, 4], undone: [8, 11] }, WORLD, null, steps);
    expect(r.history).toEqual({ worldId: WORLD, done: [step({ x: 3 }), step({ x: 4 })], undone: [step({ x: 8 })] });
    expect([r.dropped, r.reset]).toEqual([3, false]);
    expect([...r.history.done, ...r.history.undone].map((s) => r.ids.of.get(s))).toEqual([3, 4, 8]);
    expect([...r.ids.stored].sort((x, y) => x - y)).toEqual([3, 4, 8]);
    // The next free id is past every stored record, also the dropped one's.
    expect(r.ids.next).toBe(12);
  });

  test('a v1 `history` record (its steps inline) still opens: each step gets a fresh id, none known stored, so the first flush writes them all', () => {
    const steps = new Map<number, unknown>([[2, step({ x: 9 })]]);
    const r = normalizeHistory({ worldId: WORLD, done: [step({ x: 1 }), step({ x: 2 })], undone: [step({ x: 3 })] }, WORLD, null, steps);
    expect(r.history.done).toEqual([step({ x: 1 }), step({ x: 2 })]);
    expect([...r.history.done, ...r.history.undone].map((s) => r.ids.of.get(s))).toEqual([3, 4, 5]);
    expect(r.ids.stored.size).toBe(0);
    const w = createStepIds(r.ids).write(WORLD, r.history.done, r.history.undone, false);
    expect(w.steps.map((s) => s.id)).toEqual([3, 4, 5]);
  });

  test('the caps apply to stored steps as to inline ones (D14): a step over MAX_STEP_EDITS and the oldest steps past MAX_HISTORY_EDITS are dropped', () => {
    const steps = new Map<number, unknown>([[0, big(1, 32_769)], [1, big(2, 30_000)], [2, big(3, 30_000)], [3, big(4, 30_000)]]);
    const r = normalizeHistory({ worldId: WORLD, done: [0, 1, 2], undone: [3] }, WORLD, null, steps);
    expect(r.history.done.map((s) => r.ids.of.get(s))).toEqual([2]);
    expect(r.history.undone.map((s) => r.ids.of.get(s))).toEqual([3]);
    expect(r.dropped).toBe(2);
    expect(MAX_HISTORY_EDITS).toBe(65_536);
  });

  test('`Saves`: `readOpen` reads the steps in the same read, `readAll` assembles them (Export\'s header unchanged), `writeAll` numbers them 0, 1, …', async () => {
    const kv = createMemoryKV();
    const saves = createSaves(kv);
    const h: HistoryRecord = { worldId: 'w', done: [step({ x: 1 }), step({ x: 2 })], undone: [step({ x: 3 })] };
    const ids = createStepIds(null);
    const w = ids.write('w', h.done, h.undone, true);
    expect(writeRecord(w)).toEqual(h);
    expect(await kv.write([{ op: 'put', store: 'state', key: 'w', value: newState('w', BOUNDS) }, ...historyOps('w', w)])).toEqual(COMPLETE);
    const read = await saves.readOpen('w');
    expect(read.history).toEqual({ worldId: 'w', done: [0, 1], undone: [2] });
    expect(read.steps).toEqual(new Map([[0, h.done[0]], [1, h.done[1]], [2, h.undone[0]]]));
    expect(assembleHistory(read.history, read.steps)).toEqual(h);
    // A v1 record assembles as it is; an id with no record is left out; no record at all is null.
    expect(assembleHistory(h, new Map())).toEqual(h);
    expect(assembleHistory({ worldId: 'w', done: [0, 7], undone: [] }, read.steps)).toEqual({ worldId: 'w', done: [h.done[0]], undone: [] });
    expect(assembleHistory(undefined, read.steps)).toBeNull();
  });
});

describe('a tool\'s step keeps its mark (SP7e spec §6.3)', () => {
  const COMPLETE = { status: 'complete', errorName: null };
  const cut = { ...step({ x: 1 }), tool: 'cut' as const };
  const plain = step({ x: 2 });
  const history = (done: unknown[], undone: unknown[] = []) => normalizeHistory({ worldId: WORLD, done, undone }, WORLD, null);

  test('`normalizeStep` keeps the mark; an unknown value drops the mark, not the step; a step with none has no key `tool`', () => {
    for (const tool of ['paste', 'cut', 'move'] as const) expect(history([{ ...plain, tool }]).history.done).toStrictEqual([{ ...plain, tool }]);
    for (const tool of ['fill', 'toString', '', 1, null, undefined]) {
      const r = history([{ ...plain, tool }]);
      expect(r.history.done, String(tool)).toStrictEqual([plain]);
      expect(r.dropped).toBe(0);
    }
    expect(Object.keys(history([plain]).history.done[0]!)).toEqual(['edits']);
  });

  test('`createStepIds` posts the mark of a step it opened with (its first records) and of a new one (`recordOf`)', () => {
    const r = history([cut, plain]);
    expect(createStepIds(r.ids).write(WORLD, r.history.done, [], true).steps).toStrictEqual([{ id: 0, ...cut }, { id: 1, ...plain }]);
    expect(createStepIds(null).write(WORLD, [cut], [plain], true).steps).toStrictEqual([{ id: 0, ...cut }, { id: 1, ...plain }]);
  });

  test('`writeRecord` gives the mark back', () => {
    const h: HistoryRecord = { worldId: WORLD, done: [cut, plain], undone: [{ ...plain, tool: 'move' }] };
    expect(writeRecord(wholeWrite(h))).toStrictEqual(h);
  });

  test('`historyOps` stores the mark in the step\'s record', () => {
    const puts = historyOps(WORLD, wholeWrite({ worldId: WORLD, done: [cut], undone: [plain] })).filter((o) => o.op === 'put' && o.store === 'historySteps');
    expect(puts.map((o) => (o as { value: unknown }).value)).toStrictEqual([cut, plain]);
  });

  test('`migrateHistoryFluid` keeps the mark, both when it changes the step and when it does not', () => {
    const water = { edits: [edit({ after: (AIR << 8) | 0x10 })] };
    const finite = { edits: [edit({ after: (AIR << 8) | 0x90 })] };
    expect(migrateHistoryFluid([{ ...water, tool: 'paste' }, cut, water, plain])).toStrictEqual([{ ...finite, tool: 'paste' }, cut, finite, plain]);
  });

  test('the whole trip: a flush, a reload, a flush of the reloaded history and a backup keep a marked and a plain step', async () => {
    const kv = createMemoryKV();
    const saves = createSaves(kv);
    expect(await saves.create(world(WORLD), newState(WORLD, BOUNDS))).toEqual(COMPLETE);
    expect(await kv.write(historyOps(WORLD, createStepIds(null).write(WORLD, [cut, plain], [], false)))).toEqual(COMPLETE);
    const open = async (id: string) => {
      const o = await saves.readOpen(id);
      return normalizeHistory(o.history, id, null, o.steps);
    };
    const first = await open(WORLD);
    expect(first.history).toStrictEqual({ worldId: WORLD, done: [cut, plain], undone: [] });
    // The plain step undone, a move added: only the move's record is new, and the stored ones stay.
    const move = { ...step({ x: 3 }), tool: 'move' as const };
    const w = createStepIds(first.ids).write(WORLD, [first.history.done[0]!, move], [first.history.done[1]!], false);
    expect(w.steps).toStrictEqual([{ id: 2, ...move }]);
    expect(await kv.write(historyOps(WORLD, w))).toEqual(COMPLETE);
    const second = await open(WORLD);
    expect(second.history).toStrictEqual({ worldId: WORLD, done: [cut, move], undone: [plain] });
    // The backup copy: every step, under the copy's id.
    const copy = createStepIds(second.ids).write('w2', second.history.done, second.history.undone, true);
    expect(await kv.write(copyOps(world('w2'), newState('w2', BOUNDS), copy, []))).toEqual(COMPLETE);
    expect((await open('w2')).history).toStrictEqual({ worldId: 'w2', done: [cut, move], undone: [plain] });
    expect((await saves.readAll('w2'))!.history).toStrictEqual({ worldId: 'w2', done: [cut, move], undone: [plain] });
  });
});

describe('openSaves (§3.8, D14; ruling P36)', () => {
  test('`openSaves` of a throwing or rejecting `open` → null; of a resolving one → a `Saves` over that KV', async () => {
    expect(await openSaves(() => { throw new ReferenceError('indexedDB is not defined'); })).toBeNull();
    expect(await openSaves(() => Promise.reject(new Error('blocked site data')))).toBeNull();
    const kv = createMemoryKV();
    const saves = await openSaves(() => Promise.resolve(kv));
    expect(saves).not.toBeNull();
    expect(saves!.kv).toBe(kv);
    expect(await saves!.list()).toEqual([]);
  });
});
