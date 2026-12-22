import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalJSON } from '../../src/core/params/canonical';
import type { ProfileId } from '../../src/core/params/profiles';
import type { MemoryKV } from '../../src/persist/memory';
import { createSaves, newState, type HistoryRecord, type Place, type PlayerRecord, type StateRecord, type WorldRecord } from '../../src/persist/saves';
import { DEFAULT_MAP_STATE, openMapSession } from '../../src/ui/map/mapState';
import { STATE_BOUNDS } from '../../src/ui/world/stateBounds';
import { newWorldRecord } from '../../src/ui/world/worldPage';
import { LAVA_SOURCE, NO_FLUID, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, GLASS, ICE, REGISTRY, STONE, TORCH } from '../../src/world/blocks/index';
import type { VoxelStore } from '../../src/world/store/store';
import type { PersistWorld } from './persistWorld';

/**
 * What `persist.metric.ts` (E1-E4, E5's flush part) and `persistCopies.metric.ts` (E6, E7) share (SP7f §10 split the
 * file): the worlds as the menu's Create writes them, seeded edits, the reads and the saved records compared, the problem
 * lists and the recorded values. The open world itself is `persistWorld.ts`'.
 */

export const RD = 4;
/** The problems listed per part. */
export const PROBLEMS = 20;
const OUT_DIR = fileURLToPath(new URL('../metrics/.out/', import.meta.url));

export const now = (): number => performance.now();
export const val = (state: number, fluid = NO_FLUID): number => ((state << 8) | fluid) >>> 0;
const facings = (type: string): number[] => ['north', 'south', 'east', 'west'].map((f) => REGISTRY.parseStateKey(`${type}[facing=${f}]`));
const WALL_TORCHES = facings('wall_torch');
const LADDERS = facings('ladder');
export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
export const round3 = (x: number): number => Math.round(x * 1000) / 1000;

/** `syncMs` of every committed flush the importing file's worlds posted (vitest gives each test file its own copy). */
export const syncMs: number[] = [];

export function percentile(xs: readonly number[], p: number): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]!;
}

export interface Problems {
  readonly list: string[];
  add(s: string): void;
}
/** A part's problems, the first `PROBLEMS` kept. */
export function problemList(): Problems {
  const list: string[] = [];
  return { list, add: (s) => { if (list.length < PROBLEMS) list.push(s); } };
}

// ---------------------------------------------------------------- worlds

export interface WorldInit {
  readonly profile?: ProfileId;
  readonly player?: PlayerRecord | null;
  readonly time?: { t: number; speedIndex: number };
  readonly active?: number;
  /** The hotbar's nine slots (`slots(…)`); the defaults when absent. */
  readonly slots?: readonly unknown[];
  readonly places?: Place[];
}

/** A new world in `kv` as the menu's Create writes it (§1.2), seed '42': its record and its state, in one write. */
export async function createWorld(kv: MemoryKV, id: string, init: WorldInit = {}): Promise<{ world: WorldRecord; state: StateRecord }> {
  const session = openMapSession({ ...DEFAULT_MAP_STATE, seed: '42', profile: init.profile ?? 'default' }, () => [1, 2]);
  const world = newWorldRecord(id, `World ${id}`, session.state, 1_700_000_000_000);
  const base = newState(id, STATE_BOUNDS);
  const state: StateRecord = {
    ...base,
    player: init.player ?? null,
    time: init.time ?? base.time,
    hotbar: { ...base.hotbar, active: init.active ?? base.hotbar.active, slots: init.slots ?? base.hotbar.slots },
    places: init.places ?? [],
  };
  if (!sameJson(STATE_BOUNDS.normalizeHotbar(state.hotbar), state.hotbar)) throw new Error(`createWorld ${id}: a slot normalizeHotbar would replace`);
  const w = await createSaves(kv).create(world, state);
  if (w.status !== 'complete') throw new Error(`createWorld ${id}: ${w.status}`);
  return { world, state };
}

/** Nine hotbar slots, each a block type by name, `water` or `lava` (a bucket) or `empty` (the empty bucket). */
export const slots = (...names: string[]): unknown[] =>
  names.map((n) => (n === 'water' || n === 'lava' ? { fluid: n } : n === 'empty' ? { tool: 'emptyBucket' } : { type: n, pinned: {} }));
/** A pose in seed 42's spawn column (0, 0), so a world's window is the same at every open. */
export const player = (mode: 'walk' | 'fly', yaw: number, speed: number): PlayerRecord => ({ x: 8.5, y: 120.25, z: 7.5, yaw, pitch: -12.5, mode, speed });
export const place = (id: string, name: string, colour: number, x: number): Place => ({ id, name, colour, x, y: 90, z: -40.5, yaw: 90, pitch: 0 });

export function valueAt(store: VoxelStore, x: number, y: number, z: number): number {
  store.enterRead();
  try {
    return val(store.blockAt(x, y, z), store.fluidAt(x, y, z));
  } finally {
    store.exitRead();
  }
}
export function surfaceAt(store: VoxelStore, x: number, z: number): number {
  store.enterRead();
  try {
    return store.heightAt('worldSurface', x, z)!;
  } finally {
    store.exitRead();
  }
}

/** One edited voxel: its value before the run first edited it, and its latest accepted value. */
export interface Edited {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly before: number;
  value: number;
}
export const vkey = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** `test/integration/edit.test.ts`'s mix (its `KINDS`). */
export const MIX: ReadonlyArray<(n: number) => number> = [
  () => val(STONE), () => val(GLASS), () => val(ICE), () => val(TORCH), (n) => val(WALL_TORCHES[n % 4]!),
  (n) => val(LADDERS[n % 4]!), (n) => val(LADDERS[(n + 1) % 4]!, WATER_SOURCE), () => val(AIR, WATER_SOURCE),
  () => val(AIR, LAVA_SOURCE), () => val(AIR),
];

/** A voxel for the next edit: into the first air above the surface (a break takes the surface block). */
export function pickVoxel(p: PersistWorld, next: () => number, n: number, value: number, spread: number): { x: number; y: number; z: number } {
  const BORDER = [0, 15];
  const cx = p.centre.cx - spread + (next() % (2 * spread + 1));
  const cz = p.centre.cz - spread + (next() % (2 * spread + 1));
  const lx = n % 4 === 0 ? BORDER[next() % 2]! : next() % 16;
  const lz = n % 8 === 0 ? BORDER[next() % 2]! : next() % 16;
  const x = 16 * cx + lx;
  const z = 16 * cz + lz;
  const s = surfaceAt(p.store, x, z);
  return { x, y: Math.min(319, value === val(AIR) ? s - 1 : s), z };
}

/**
 * `n` single-voxel edits around the centre column (± `spread` columns), one at a time, every 4th on a column border,
 * none at a voxel in `edited` or `taken`; the accepted ones are added to `edited`.
 */
export async function editMix(
  p: PersistWorld, n: number, next: () => number, edited: Map<string, Edited>, problems: Problems, what: string,
  o: { kinds?: ReadonlyArray<(n: number) => number>; taken?: ReadonlySet<string>; spread?: number } = {},
): Promise<void> {
  const kinds = o.kinds ?? MIX;
  for (let k = 0, posted = 0; posted < n && k < 50 * n; k++) {
    const value = kinds[posted % kinds.length]!(posted);
    const { x, y, z } = pickVoxel(p, next, posted, value, o.spread ?? 2);
    if (edited.has(vkey(x, y, z)) || o.taken?.has(vkey(x, y, z)) === true) continue;
    const was = valueAt(p.store, x, y, z);
    if (was === value) continue;
    posted++;
    const out = await p.edit([{ x, y, z, op: 'set', value, expect: was }]);
    if (!out.ok || out.next.length === 0) {
      problems.add(`${what}: the edit at (${x}, ${y}, ${z}) was refused (${out.ok ? 'nothing edited' : out.why})`);
      continue;
    }
    edited.set(vkey(x, y, z), { x, y, z, before: was, value });
  }
}

/** The voxels of `edited` not at `want(e)` (default: the latest value) in `store`, each a problem. */
export function staleVoxels(store: VoxelStore, edited: Iterable<Edited>, problems: Problems, what: string, want: (e: Edited) => number = (e) => e.value): number {
  let n = 0;
  for (const e of edited) {
    const got = valueAt(store, e.x, e.y, e.z);
    const w = want(e);
    if (got === w) continue;
    n++;
    problems.add(`${what}: (${e.x}, ${e.y}, ${e.z}) reads ${got >> 8}/${got & 255} ≠ ${w >> 8}/${w & 255} (state/fluid)`);
  }
  return n;
}

export const bytesOf = (a: Uint8Array): Buffer => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
export const hexOf = (a: Uint8Array): string => bytesOf(a).toString('hex');

/** `flushNow`, its `syncMs` recorded when it committed; its `flushSeq`, or −1 (a problem) when it did not. */
export async function flush(p: PersistWorld, problems: Problems, what: string): Promise<number> {
  const r = await p.flushNow();
  if (!r.ok) {
    problems.add(`${what}: the flush did not commit (${r.status}, ${r.errorName})`);
    return -1;
  }
  syncMs.push(r.syncMs);
  return r.flushSeq;
}

export const sameJson = (a: unknown, b: unknown): boolean => canonicalJSON(a) === canonicalJSON(b);

/** The `state` record of `id` in `kv`, as stored. */
export const storedState = (kv: MemoryKV, id: string): StateRecord | undefined =>
  kv.dump('state').find(([k]) => k === id)?.[1] as StateRecord | undefined;
export const storedWorld = (kv: MemoryKV, id: string): WorldRecord | undefined =>
  kv.dump('worlds').find(([k]) => k === id)?.[1] as WorldRecord | undefined;
/** World `id`'s stored columns, by colKey. */
export function storedCols(kv: MemoryKV, id: string): Map<number, Uint8Array> {
  const out = new Map<number, Uint8Array>();
  for (const [k, v] of kv.dump('diffs')) if (Array.isArray(k) && k[0] === id) out.set(k[1] as number, v as Uint8Array);
  return out;
}

/** The state's restored parts, in the order spec §6.1 names them. */
export function stateParts(s: StateRecord): Record<string, unknown> {
  return {
    pose: s.player === null ? null : { x: s.player.x, y: s.player.y, z: s.player.z, yaw: s.player.yaw, pitch: s.player.pitch },
    mode: s.player?.mode ?? null,
    speed: s.player?.speed ?? null,
    time: s.time,
    hotbar: s.hotbar.slots,
    slot: s.hotbar.active,
    places: s.places,
  };
}
/** The restored parts and the history's sides of `got` that differ from `want`, each a problem. */
export function stateDiffs(
  got: { readonly state: StateRecord; readonly history: HistoryRecord }, want: { readonly state: StateRecord; readonly history: HistoryRecord },
  problems: Problems, what: string,
): number {
  let n = 0;
  const a = stateParts(got.state);
  const b = stateParts(want.state);
  for (const k of Object.keys(b)) {
    if (sameJson(a[k], b[k])) continue;
    n++;
    problems.add(`${what}: ${k} ${canonicalJSON(a[k]).slice(0, 100)} ≠ ${canonicalJSON(b[k]).slice(0, 100)}`);
  }
  if (!sameJson([got.history.done, got.history.undone], [want.history.done, want.history.undone])) {
    n++;
    problems.add(`${what}: the history (${got.history.done.length} done, ${got.history.undone.length} undone) ≠ (${want.history.done.length}, ${want.history.undone.length})`);
  }
  return n;
}

/** A file's recorded values, not gated, in `test/metrics/.out/<id>.json`; `flushesOf` names the parts whose flushes it pools. */
export function recordValues(id: string, flushesOf: string, values: Readonly<Record<string, number>>): void {
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, `${id}.json`), `${JSON.stringify({ id, tier: process.env.METRICS_TIER ?? null, flushesOf, values }, null, 2)}\n`);
}
