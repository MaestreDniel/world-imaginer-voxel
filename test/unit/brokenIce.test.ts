/**
 * Broken ice (SP8b1 spec §4.6): for the simulation the generated value under ice is the water it froze, for the saves it
 * is the ice. `underIce` itself; `SimAccess`, the drain map's bits, `standingProto` and the rest audit on the frozen sea
 * of seed 42 with one voxel broken; the bucket's class in the sim worker's handler, on a small frozen pond; and what the
 * edits write there (`applyEdits`), over ticks and a save and load: a click's break leaves the water, the selection tool's
 * cut, clear and move leave dry air (the user's answer, 2027-01-01), each with its undo and redo; a small pond drains into
 * a hole, the sea does not, and the player's own ice breaks as before.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import { colKey } from '../../src/core/coords';
import { resolveProfile } from '../../src/core/params/profiles';
import { seedFromInput } from '../../src/core/seed';
import { createGenContext } from '../../src/gen/context';
import { createMemoryKV } from '../../src/persist/memory';
import { NO_ENTRY } from '../../src/sim/diffStore';
import { drainCell } from '../../src/sim/drainMap';
import { applyEdits, createEditScratch, generatedAt, readVolume, SUB_BATCH, type Edit, type EditResult } from '../../src/sim/edits';
import { CLASS_FINITE, CLASS_PERMANENT, createPermanence, createSimSampler } from '../../src/sim/permanence';
import { standingProto } from '../../src/sim/simReader';
import { underIce } from '../../src/sim/underIce';
import { cutBatch, moveBatch, type Box, type Refusal } from '../../src/ui/world/pasteBatch';
import { packEdits, unpackEdits, type EditedMsg, type FromSim } from '../../src/workers/protocol';
import { createSimHandler } from '../../src/workers/simHandler';
import { FLUID_WATER, fluidType, NO_FLUID, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, ICE, STONE } from '../../src/world/blocks/index';
import type { ColumnDiff } from '../../src/world/store/api';
import type { VoxelStore } from '../../src/world/store/store';
import { createFakeClock } from '../harness/fakeClock';
import { genRegion } from '../harness/region';
import { auditRest, wakePermanent, type RestAudit } from '../harness/restState';
import { storeSimRunOf, type StoreSimRun } from '../harness/simScenarios';

const W = (AIR << 8) | WATER_SOURCE;
const FROZEN = ICE << 8;
const DRY = (AIR << 8) | NO_FLUID;

const valueAt = (s: VoxelStore, x: number, y: number, z: number): number => (s.blockAt(x, y, z) << 8) | s.fluidAt(x, y, z);
const generatedOf = (s: VoxelStore, x: number, y: number, z: number): number => generatedAt(s.generated(x >> 4, z >> 4)!, x, y, z);

/** The region of w × w columns round (cx, cz), with ice; `diff` the saved entries it is loaded with. */
const iceRun = (seed: string, cx: number, cz: number, w: number, diff?: ReadonlyMap<number, ColumnDiff>): Promise<StoreSimRun> =>
  storeSimRunOf({
    seed, profile: 'default', cx0: cx - (w >> 1), cz0: cz - (w >> 1), w, h: w, workerDir: 'brokenIceWorker', disc: null, threads: 1, cache: false,
    ...(diff === undefined ? {} : { diff }),
  });
/** The entry of voxel (x, y, z). */
const entryOf = (run: StoreSimRun, x: number, y: number, z: number): number =>
  run.diffs.get(x >> 4, z >> 4, (y + 64) >> 4, (((y + 64) & 15) << 8) | ((z & 15) << 4) | (x & 15));
/** Whether the voxel holds water, of any level. */
const wet = (s: VoxelStore, [x, y, z]: Voxel): boolean => fluidType(s.fluidAt(x, y, z)) === FLUID_WATER;
/** Ticks until nothing is pending, at most `most`. */
const restWithin = (run: StoreSimRun, most: number): void => {
  for (let t = 0; t < most && run.sim.pendingCount() > 0; t++) run.tick();
  expect([run.sim.pendingCount(), run.sim.parkedCount()], `at rest within ${most} ticks`).toEqual([0, 0]);
};

type Voxel = readonly [x: number, y: number, z: number];
/** A click that takes the voxel to `state` (a break: `AIR`). */
const click = (s: VoxelStore, [x, y, z]: Voxel, state: number): Edit =>
  ({ x, y, z, op: 'set', value: state << 8, expect: valueAt(s, x, y, z), looseFluid: true });
/** `set` to `value` exactly, as an undo or a redo writes it. */
const exact = (s: VoxelStore, [x, y, z]: Voxel, value: number): Edit => ({ x, y, z, op: 'set', value, expect: valueAt(s, x, y, z) });
const revert = (s: VoxelStore, [x, y, z]: Voxel): Edit => ({ x, y, z, op: 'revert', value: 0, expect: valueAt(s, x, y, z) });
/** The selection tool's marks: a cut's or a move's edit. */
const tool = (e: Edit): Edit => ({ ...e, still: true, tool: true });

const scratch = createEditScratch();
/** One batch as `StoreSimRun.edit` applies it, with its result. */
const applied = (run: StoreSimRun, edits: readonly Edit[]): EditResult => {
  run.sim.closeStep();
  const r = applyEdits(run.view.store, run.diffs, scratch, edits, () => performance.now(), {
    written: (b) => { run.sim.editedBatch(b, new Set()); }, standingClass: run.perm.classOf,
  });
  expect(r.refused).toBeNull();
  return r;
};

/** What a tool's batch function made, which refused nothing. */
const batch = (b: Edit[] | Refusal): Edit[] => {
  if (!Array.isArray(b)) throw new Error(`refused: ${b.why}`);
  return b;
};
/** The box's values and generated values, as the page's `copy` reads them. */
const readBox = (s: VoxelStore, b: Box): { now: Uint32Array; gen: Uint32Array } => {
  const r = readVolume(s, b.x0, b.y0, b.z0, b.w, b.h, b.d, true);
  return { now: r.values!, gen: r.generated! };
};
/** The selection tool's cut (and clear) of the box. */
const cut = (s: VoxelStore, b: Box): Edit[] => {
  const { now, gen } = readBox(s, b);
  return batch(cutBatch(b, now, gen));
};
/** A tool's step taken back or made again, as `createBlockHistory` posts it: each voxel from entry `from` to entry `to`. */
const travel = (edits: readonly Edit[], from: Uint32Array, to: Uint32Array): Edit[] => edits.map(({ x, y, z }, i) => ({
  x, y, z, ...(to[i] === NO_ENTRY ? { op: 'revert', value: 0 } : { op: 'set', value: to[i]! }), tool: true,
  ...(from[i] === NO_ENTRY ? { expect: 0, generatedExpect: true } : { expect: from[i]! }),
}));
/** Every voxel's value and entry, over the boxes. */
const stateOf = (run: StoreSimRun, ...boxes: Box[]): number[][] => {
  const out: number[][] = [];
  for (const b of boxes) {
    for (let i = 0; i < b.w * b.h * b.d; i++) {
      const v: Voxel = [b.x0 + (i % b.w), b.y0 + Math.floor(i / (b.w * b.d)), b.z0 + (Math.floor(i / b.w) % b.d)];
      out.push([valueAt(run.view.store, ...v), entryOf(run, ...v)]);
    }
  }
  return out;
};
/** A tool's batch as the simulation gets it: packed by the client, unpacked by the worker. */
const posted = (edits: readonly Edit[]): Edit[] => unpackEdits(packEdits(edits));
/** The step, then its undo and redo, each `posted`: both give back every value and entry of `boxes`. Leaves the step made. */
const thereAndBack = (run: StoreSimRun, edits: readonly Edit[], ...boxes: Box[]): void => {
  const before = stateOf(run, ...boxes);
  const { prev, next } = applied(run, posted(edits));
  const after = stateOf(run, ...boxes);
  applied(run, posted(travel(edits, next, prev)));
  expect(stateOf(run, ...boxes), 'undone').toEqual(before);
  applied(run, posted(travel(edits, prev, next)));
  expect(stateOf(run, ...boxes), 'redone').toEqual(after);
};
/** The entries of the 3 × 3 columns round (cx, cz), as a save keeps them. */
const savedDiff = (run: StoreSimRun, cx: number, cz: number): Map<number, ColumnDiff> => {
  const diff = new Map<number, ColumnDiff>();
  for (let c = cx - 1; c <= cx + 1; c++) {
    for (let d = cz - 1; d <= cz + 1; d++) {
      const e = run.diffs.columnDiff(c, d);
      if (e !== null) diff.set(colKey(c, d), e);
    }
  }
  return diff;
};

/** The rest audit of column (cx, cz) alone: the region's edge has no protos to class its water by. */
const auditColumn = (run: Pick<StoreSimRun, 'view' | 'perm'>, cx: number, cz: number): RestAudit =>
  auditRest(run, { x0: 16 * cx, z0: 16 * cz, x1: 16 * cx + 16, z1: 16 * cz + 16 });
const NO_FAULT = { stoppedShort: 0, behindSmall: 0, weaker: 0, sourceless: 0, underSmallWater: 0 };

test('underIce: the water in air where the generated block is ice over fluid; every other value as it is', () => {
  expect(underIce(ICE << 8, WATER_SOURCE)).toBe(W);
  expect(underIce(ICE << 8, NO_FLUID)).toBe(ICE << 8);
  expect(underIce(STONE << 8, WATER_SOURCE)).toBe(STONE << 8);
  expect(underIce(W, WATER_SOURCE)).toBe(W);
  expect(underIce(-1, WATER_SOURCE)).toBe(-1);
  // No proto: the ice stays.
  expect(underIce(ICE << 8, -1)).toBe(ICE << 8);
});

describe('the frozen sea (seed 42, column (170, −185))', () => {
  const [CX, CZ] = [170, -185];
  const [X, Z] = [16 * CX + 8, 16 * CZ + 8];
  let run: StoreSimRun;
  let store: VoxelStore;
  /** The ice's layer. */
  let y = 0;
  /** The entry of voxel (x, y, z). */
  const entry = (x: number, z: number): number => entryOf(run, x, y, z);
  /** Sets ice of the middle column to `value`, exactly. */
  const put = (x: number, z: number, value: number): void => run.edit([{ x, y, z, op: 'set', value, expect: FROZEN }]);
  /** Ticks until nothing is pending. */
  const rest = (): void => restWithin(run, 400);
  const expectNoFault = (): void => expect(auditColumn(run, CX, CZ)).toMatchObject(NO_FAULT);

  beforeAll(async () => {
    run = await iceRun('42', CX, CZ, 5);
    store = run.view.store;
    y = store.heightAt('motionBlocking', X, Z)! - 1;
  }, 60_000);

  test('the simulation reads the water, the store the ice', () => {
    const { access } = run;
    expect(valueAt(store, X, y, Z)).toBe(FROZEN);
    expect(generatedOf(store, X, y, Z)).toBe(FROZEN);
    expect(access.generated(X, y, Z)).toBe(W);
    // The ice's layer, and the two round it, voxel by voxel: ice over T's water reads as that water, all else as stored.
    const layer = new Int32Array(258).fill(-7);
    let ice = 0;
    for (const vy of [y - 1, y, y + 1]) {
      access.generatedLayer!(CX, CZ, vy, layer, 1);
      expect([layer[0], layer[257]]).toEqual([-7, -7]);
      const want: number[] = [];
      const alone: number[] = [];
      for (let i = 0; i < 256; i++) {
        const [x, z] = [16 * CX + (i & 15), 16 * CZ + (i >> 4)];
        const raw = generatedOf(store, x, vy, z);
        if (raw === FROZEN) ice++;
        want.push(raw === FROZEN ? W : raw);
        alone.push(access.generated(x, vy, z));
      }
      expect([...layer.subarray(1, 257)], `layer y ${vy}`).toEqual(want);
      expect(alone, `voxels of y ${vy}`).toEqual(want);
    }
    expect(ice, 'the whole layer froze').toBe(256);
    access.beginTick!();
  });

  test('broken ice has the drain map bits of water that never froze', () => {
    const none = (): boolean => false;
    // Over the raw ice it would read as endless water, which no search may cross.
    expect(drainCell(W, ICE << 8, none, 0, 0, 0)).not.toBe(drainCell(W, W, none, 0, 0, 0));
    expect(drainCell(W, underIce(ICE << 8, WATER_SOURCE), none, 0, 0, 0)).toBe(drainCell(W, W, none, 0, 0, 0));
  });

  test('one voxel broken: its entry is the water, its source stands, and the rest audit finds no fault', () => {
    const { access } = run;
    expect(standingProto(access, FROZEN, X, y, Z), 'under whole ice nothing stands').toBe(NO_FLUID);
    expect(entry(X, Z)).toBe(NO_ENTRY);
    put(X, Z, W);
    expect(valueAt(store, X, y, Z)).toBe(W);
    expect(entry(X, Z)).toBe(W);
    expect(standingProto(access, access.value(X, y, Z), X, y, Z)).toBe(WATER_SOURCE);
    access.beginTick!();
    expect(run.perm.classOf(X, y, Z)).toBe(CLASS_PERMANENT);
    expectNoFault();
    rest();
    expect([valueAt(store, X, y, Z), entry(X, Z)], 'still full, still an edit').toEqual([W, W]);
    expectNoFault();
  });

  test('broken ice feeds the dry voxels beside it as the sea does, and what the ticks write there keeps its entry', () => {
    const x = X - 6;
    put(x, Z, W);
    put(x + 2, Z, W);
    // Dry between the two sources, and beside one of them alone.
    put(x + 1, Z, DRY);
    put(x, Z + 1, DRY);
    rest();
    const flow = (AIR << 8) | packFluid(FLUID_WATER, 1);
    expect([valueAt(store, x + 1, y, Z), valueAt(store, x, y, Z + 1)]).toEqual([W, flow]);
    // The new source is what the simulation reads as generated there, but the store holds ice: without an entry it would
    // be ice again after a reload.
    expect([entry(x + 1, Z), entry(x, Z + 1)]).toEqual([W, flow]);
    expectNoFault();
  });

  /** What a batch of one edit did to its voxel: the value it left, the entry before it and the entry after it. */
  const did = (v: Voxel, e: Edit): { value: number; prev: number; next: number } => {
    const r = applied(run, [e]);
    expect(entryOf(run, ...v)).toBe(r.next[0]);
    return { value: valueAt(store, ...v), prev: r.prev[0]!, next: r.next[0]! };
  };

  test('a cut takes the ice and leaves dry air; its undo gives the ice back with no entry, its redo the dry air', () => {
    const v: Voxel = [X, y, Z + 4];
    expect(did(v, tool(exact(store, v, DRY)))).toEqual({ value: DRY, prev: NO_ENTRY, next: DRY });
    expect(did(v, { ...revert(store, v), tool: true })).toEqual({ value: FROZEN, prev: DRY, next: NO_ENTRY });
    expect(did(v, { ...exact(store, v, DRY), tool: true })).toEqual({ value: DRY, prev: NO_ENTRY, next: DRY });
  });

  test('a click\'s break: undo gives the ice back and leaves no entry, redo the water', () => {
    const v: Voxel = [X + 2, y, Z + 4];
    expect(did(v, click(store, v, AIR))).toEqual({ value: W, prev: NO_ENTRY, next: W });
    expect(did(v, revert(store, v))).toEqual({ value: FROZEN, prev: W, next: NO_ENTRY });
    expect(did(v, exact(store, v, W))).toEqual({ value: W, prev: NO_ENTRY, next: W });
  });

  test('ice put in a dry hole, undone, is exactly the dry hole', () => {
    const v: Voxel = [X + 4, y, Z + 4];
    did(v, click(store, v, AIR));
    expect(did(v, tool(exact(store, v, DRY)))).toEqual({ value: DRY, prev: W, next: DRY });
    // The generated value again, so no entry.
    expect(did(v, click(store, v, ICE))).toEqual({ value: FROZEN, prev: DRY, next: NO_ENTRY });
    expect(did(v, exact(store, v, DRY))).toEqual({ value: DRY, prev: NO_ENTRY, next: DRY });
  });

  test('a revert over broken ice gives the ice, with no entry', () => {
    const v: Voxel = [X + 6, y, Z + 4];
    did(v, click(store, v, AIR));
    expect(did(v, revert(store, v))).toEqual({ value: FROZEN, prev: W, next: NO_ENTRY });
  });

  test('a move of ice and the water under it leaves its source dry, and the ice is the player\'s own where it lands', () => {
    const src: Box = { x0: X - 3, y0: y - 1, z0: Z + 3, w: 2, h: 2, d: 2 };
    const at: Box = { ...src, y0: y + 10 };
    const { now, gen } = readBox(store, src);
    expect([...now]).toEqual([W, W, W, W, FROZEN, FROZEN, FROZEN, FROZEN]);
    const edits = batch(moveBatch(0, src, now, gen, at, readBox(store, at).now));
    thereAndBack(run, edits, src, at);
    expect(stateOf(run, src)).toEqual(Array.from({ length: 8 }, () => [DRY, DRY]));
    expect(stateOf(run, at).slice(4)).toEqual(Array.from({ length: 4 }, () => [FROZEN, FROZEN]));
    // Broken there, it leaves no water.
    const v: Voxel = [at.x0, at.y0 + 1, at.z0];
    expect(did(v, click(store, v, AIR))).toEqual({ value: DRY, prev: FROZEN, next: NO_ENTRY });
  });

  test('a move of stone put where ice was broken leaves a dry voxel, as over a sea that never froze: the ticks fill it from the water beside it', () => {
    const v: Voxel = [X - 4, y, Z + 6];
    did(v, click(store, v, AIR));
    did(v, click(store, v, STONE));
    const move = { value: DRY, prev: STONE << 8, next: DRY };
    expect(did(v, tool(revert(store, v)))).toEqual(move);
    expect(did(v, { ...exact(store, v, STONE << 8), tool: true })).toEqual({ value: STONE << 8, prev: DRY, next: STONE << 8 });
    for (const x of [X - 5, X - 3]) did([x, y, Z + 6], click(store, [x, y, Z + 6], AIR));
    expect(did(v, tool(revert(store, v)))).toEqual(move);
    rest();
    expect([valueAt(store, ...v), entryOf(run, ...v)]).toEqual([W, W]);
  });

  test('stone put where ice was broken, then broken: the sea comes back in the edit itself', () => {
    const v: Voxel = [X - 6, y, Z + 4];
    did(v, click(store, v, AIR));
    did(v, click(store, v, STONE));
    expect(did(v, click(store, v, AIR))).toEqual({ value: W, prev: STONE << 8, next: W });
  });

  test('a hole beside broken ice, 5 × 5 × 5: at rest every broken voxel still holds water', () => {
    // No shore is near: the hole is a box of the sea emptied whole, the broken ice along its side.
    const [hx, hz] = [X - 2, Z - 7];
    const broken: Voxel[] = [];
    for (let dz = 0; dz < 5; dz++) broken.push([hx - 1, y, hz + dz], [hx - 2, y, hz + dz]);
    applied(run, broken.map((v) => click(store, v, AIR)));
    const hole: Voxel[] = [];
    for (let i = 0; i < 125; i++) hole.push([hx + (i % 5), y - ((i / 25) | 0), hz + (((i / 5) | 0) % 5)]);
    applied(run, hole.map((v) => exact(store, v, DRY)));
    expect([broken.filter((v) => wet(store, v)).length, hole.filter((v) => wet(store, v)).length]).toEqual([10, 0]);
    restWithin(run, 4000);
    expect(broken.map((v) => valueAt(store, ...v))).toEqual(broken.map(() => W));
    expectNoFault();
  });

  test('a clear of the ice of three columns, more than one sub-batch: all dry, its undo and redo exact', () => {
    const b: Box = { x0: 16 * (CX - 1), y0: y, z0: 16 * (CZ + 1), w: 48, h: 1, d: 16 };
    expect(stateOf(run, b)).toEqual(Array.from({ length: 768 }, () => [FROZEN, NO_ENTRY]));
    const edits = cut(store, b);
    expect(edits.length).toBe(768);
    expect(edits.length).toBeGreaterThan(SUB_BATCH);
    thereAndBack(run, edits, b);
    expect(stateOf(run, b)).toEqual(Array.from({ length: 768 }, () => [DRY, DRY]));
  });

  test('a turned move over its own source: dry where the source is left, ice as generated where ice lands on ice, its undo and redo exact', () => {
    const src: Box = { x0: X - 3, y0: y - 1, z0: 16 * CZ - 10, w: 4, h: 2, d: 3 };
    const at: Box = { x0: src.x0 + 1, y0: y - 1, z0: src.z0 + 1, w: 3, h: 2, d: 4 };
    const all: Box = { ...src, d: 5 };
    /** Both boxes, the water's layer and then the ice's: a row a z. */
    const drawn = (): string[] => {
      const kind = ([value, entry]: number[]): string => {
        if (entry === NO_ENTRY) return value === FROZEN ? 'i' : value === W ? 'w' : '?';
        if (entry !== value) return '?';
        return value === DRY ? '.' : value === STONE << 8 ? 's' : '?';
      };
      const cells = stateOf(run, all).map(kind).join('');
      return Array.from({ length: 10 }, (_, i) => cells.slice(4 * i, 4 * i + 4));
    };
    // Stone at the source's corner and a hole in its middle, to see the turn.
    applied(run, [exact(store, [src.x0, y, src.z0], STONE << 8), tool(exact(store, [src.x0 + 1, y, src.z0 + 1], DRY))]);
    expect(drawn()).toEqual(['wwww', 'wwww', 'wwww', 'wwww', 'wwww', 'siii', 'i.ii', 'iiii', 'iiii', 'iiii']);
    const { now, gen } = readBox(store, src);
    thereAndBack(run, batch(moveBatch(1, src, now, gen, at, readBox(store, at).now)), all);
    expect(drawn()).toEqual(['....', '.www', '.www', 'wwww', 'wwww', '....', '.iis', '.i.i', 'iiii', 'iiii']);
  });
});

describe('broken ice over ticks, a save and a load', () => {
  test.each([['a frozen sea', '42', 170, -185, CLASS_PERMANENT], ['a frozen lake', '7', 143, -219, null]] as const)('%s', async (_name, seed, cx, cz, cls) => {
    const run = await iceRun(seed, cx, cz, 5);
    const { store } = run.view;
    const x = 16 * cx + 8;
    let z = 16 * cz + 8;
    let y = store.heightAt('motionBlocking', x, z)! - 1;
    while (store.blockAt(x, y, z) !== ICE) y = store.heightAt('motionBlocking', x, ++z)! - 1;
    const at = (r: StoreSimRun, dx: number): number => valueAt(r.view.store, x + dx, y, z);
    const put = (r: StoreSimRun, dx: number, state: number): void => r.edit([click(r.view.store, [x + dx, y, z], state)]);
    expect([at(run, 0), at(run, -1), at(run, 1)]).toEqual([FROZEN, FROZEN, FROZEN]);
    expect(store.proto(cx, z >> 4)!.fluid(8, y, z & 15)).toBe(WATER_SOURCE);
    const lakeClass = run.perm.classOf(x, y, z);
    if (cls !== null) expect(lakeClass).toBe(cls);
    // Broken by hand: water, kept as an edit equal to the proto's value and unlike the generated one.
    put(run, 0, AIR);
    expect(at(run, 0)).toBe(W);
    expect(entryOf(run, x, y, z)).toBe(W);
    restWithin(run, 400);
    expect(at(run, 0)).toBe(W);
    // Its neighbour: stone where the ice was.
    put(run, 1, AIR);
    put(run, 1, STONE);
    restWithin(run, 400);
    expect([at(run, 0), at(run, 1)]).toEqual([W, STONE << 8]);
    // The third taken by a paste of air: no phantom source in it.
    run.edit([tool(exact(store, [x - 1, y, z], DRY))]);
    expect(at(run, -1)).toBe(DRY);
    // Save, load.
    const loaded = await iceRun(seed, cx, cz, 5, savedDiff(run, cx, cz));
    expect([at(loaded, 0), at(loaded, 1), at(loaded, -1)]).toEqual([W, STONE << 8, DRY]);
    restWithin(loaded, 400);
    expect([at(loaded, 0), at(loaded, 1)]).toEqual([W, STONE << 8]);
    // The stone broken: the water comes back where it touches endless water.
    put(loaded, 1, AIR);
    restWithin(loaded, 400);
    if (lakeClass !== CLASS_FINITE) expect(at(loaded, 1)).toBe(W);
    // Ice put back is the generated value: no entry.
    loaded.edit([exact(loaded.view.store, [x, y, z], FROZEN)]);
    expect(entryOf(loaded, x, y, z)).toBe(NO_ENTRY);
  }, 60_000);

  test('a hole cut in the ice of a frozen sea: closed, it stays dry to rest and over a save and a load; beside ice broken by a click, it fills', async () => {
    const [cx, cz] = [170, -185];
    const run = await iceRun('42', cx, cz, 5);
    const { store } = run.view;
    const [x, z] = [16 * cx + 4, 16 * cz + 4];
    const y = store.heightAt('motionBlocking', x, z)! - 1;
    const column = { x0: 16 * cx, z0: 16 * cz, x1: 16 * cx + 16, z1: 16 * cz + 16 };
    /** At rest with all the column's endless water woken, and no fault in it. */
    const settled = (r: StoreSimRun): void => {
      expect(wakePermanent(r, column)).toBeGreaterThan(0);
      restWithin(r, 400);
      expect(auditColumn(r, cx, cz)).toMatchObject(NO_FAULT);
    };
    const dry = (n: number): number[][] => Array.from({ length: n }, () => [DRY, DRY]);
    // The ice alone; and the ice with the water under it, which runs back in below and does not rise.
    const ice: Box = { x0: x, y0: y, z0: z, w: 3, h: 1, d: 3 };
    const deep: Box = { x0: x + 5, y0: y - 1, z0: z, w: 3, h: 2, d: 3 };
    const deepIce: Box = { ...deep, y0: y, h: 1 };
    thereAndBack(run, cut(store, ice), ice);
    thereAndBack(run, cut(store, deep), deep);
    expect([stateOf(run, ice), stateOf(run, deep)]).toEqual([dry(9), dry(18)]);
    const check = (r: StoreSimRun): void => {
      settled(r);
      expect(stateOf(r, ice, deepIce)).toEqual(dry(18));
      expect(stateOf(r, { ...deep, h: 1 }).filter(([v]) => fluidType(v! & 0xFF) !== FLUID_WATER)).toEqual([]);
    };
    check(run);
    const loaded = await iceRun('42', cx, cz, 5, savedDiff(run, cx, cz));
    check(loaded);
    // One voxel of the ice beside the first hole, broken by a click: its water runs in.
    const open: Voxel = [x - 1, y, z + 1];
    loaded.edit([click(loaded.view.store, open, AIR)]);
    restWithin(loaded, 400);
    expect(valueAt(loaded.view.store, ...open)).toBe(W);
    expect(stateOf(loaded, ice).filter(([v]) => fluidType(v! & 0xFF) !== FLUID_WATER)).toEqual([]);
    expect(stateOf(loaded, deepIce)).toEqual(dry(9));
    expect(auditColumn(loaded, cx, cz)).toMatchObject(NO_FAULT);
  }, 60_000);
});

test('the player\'s own ice on a sea that never froze (seed 42, column (−96, −96)): put, broken, cut and moved as before', async () => {
  const run = await iceRun('42', -96, -96, 3);
  const { store } = run.view;
  const [x, z] = [16 * -96 + 8, 16 * -96 + 8];
  const y = store.heightAt('motionBlocking', x, z)! - 1;
  const v: Voxel = [x, y, z];
  expect([valueAt(store, ...v), generatedOf(store, ...v)]).toEqual([W, W]);
  /** What a batch of one edit did: the entry before it, the entry after it and the value it left. */
  const did = (e: Edit): number[] => {
    const r = applied(run, [e]);
    return [r.prev[0]!, r.next[0]!, valueAt(store, ...v)];
  };
  // Pinned from a run before the edits knew of generated ice (Review Focus 1).
  expect(did(click(store, v, ICE)), 'ice put on the water').toEqual([NO_ENTRY, FROZEN, FROZEN]);
  expect(did(click(store, v, AIR)), 'broken: the sea comes back').toEqual([FROZEN, NO_ENTRY, W]);
  did(click(store, v, ICE));
  expect(did(tool(exact(store, v, DRY))), 'cut: dry, until a tick fills it').toEqual([FROZEN, DRY, DRY]);
  expect(did(revert(store, v)), 'reverted').toEqual([DRY, NO_ENTRY, W]);
  did(click(store, v, ICE));
  expect(did(tool(revert(store, v))), 'a move\'s source: dry, until a tick fills it').toEqual([FROZEN, DRY, DRY]);
}, 60_000);

describe('the small pond (seed 7, column (111, −301), 7 × 7 columns)', () => {
  const [CX, CZ] = [111, -301];
  /** The pond with its 13 ice voxels broken by clicks. */
  const brokenPond = async (): Promise<{ run: StoreSimRun; pond: Voxel[] }> => {
    const run = await iceRun('7', CX, CZ, 7);
    const { store } = run.view;
    const pond: Voxel[] = [];
    for (let z = 16 * CZ - 16; z < 16 * CZ + 32; z++) {
      for (let x = 16 * CX - 16; x < 16 * CX + 32; x++) {
        const y = store.heightAt('motionBlocking', x, z)! - 1;
        if (store.blockAt(x, y, z) === ICE && run.perm.classOf(x, y, z) === CLASS_FINITE) pond.push([x, y, z]);
      }
    }
    run.edit(pond.map((v) => click(store, v, AIR)));
    expect(pond.map((v) => valueAt(store, ...v))).toEqual(Array.from({ length: 13 }, () => W));
    return { run, pond };
  };
  /** Digs the 5 × 5 × 5 at the pond's shore, from its first voxel with rock on its +x side. */
  const digHole = (run: StoreSimRun, pond: readonly Voxel[]): void => {
    const { store } = run.view;
    const inside = new Set(pond.map(([x, , z]) => `${x},${z}`));
    const [sx, sy, sz] = pond.find(([x, y, z]) => !inside.has(`${x + 1},${z}`) && store.blockAt(x + 1, y, z) !== AIR)!;
    const dig: Voxel[] = [];
    for (let i = 0; i < 125; i++) {
      const v: Voxel = [sx + 1 + (i % 5), sy - ((i / 25) | 0), sz - 2 + (((i / 5) | 0) % 5)];
      const b = store.blockAt(...v);
      if (b !== AIR && b !== ICE) dig.push(v);
    }
    run.edit(dig.map((v) => click(store, v, AIR)));
  };

  test('a hole at the shore drains it: at rest, and 7 of the 13 hold water', async () => {
    const { run, pond } = await brokenPond();
    digHole(run, pond);
    restWithin(run, 4000);
    expect(pond.filter((v) => wet(run.view.store, v)).length).toBe(7);
  }, 60_000);

  test('a move makes no water: melted water moved away, and a dry hole in a moved box, leave the pond dry', async () => {
    const { run, pond } = await brokenPond();
    const { store } = run.view;
    const read = (): number[][] => pond.map((v) => [valueAt(store, ...v), entryOf(run, ...v)]);
    const dry = pond.map(() => [DRY, DRY]);
    applied(run, pond.map((v) => tool(revert(store, v))));
    expect(read(), 'melted water moved away').toEqual(dry);
    applied(run, pond.map((v) => tool(revert(store, v))));
    expect(read(), 'dry holes in a moved box').toEqual(dry);
    restWithin(run, 4000);
    expect(read(), 'at rest').toEqual(dry);
  }, 60_000);

  test('a clear of a box that spans ice, water and land leaves it all dry; undo gives every voxel back with no entry', async () => {
    const run = await iceRun('7', CX, CZ, 7);
    const { store } = run.view;
    // The first ice with water under it and land two voxels on.
    const b = ((): Box => {
      for (let z = 16 * CZ; z < 16 * CZ + 16; z++) {
        for (let x = 16 * CX - 16; x < 16 * CX + 30; x++) {
          const y = store.heightAt('motionBlocking', x, z)! - 1;
          const land = store.blockAt(x + 2, y, z);
          if (valueAt(store, x, y, z) === FROZEN && valueAt(store, x, y - 1, z) === W && land !== AIR && land !== ICE) return { x0: x, y0: y - 1, z0: z - 1, w: 3, h: 2, d: 3 };
        }
      }
      throw new Error('the terrain moved: no such shore');
    })();
    const before = stateOf(run, b);
    const kinds = (v: number): string => (v === FROZEN ? 'ice' : v === W ? 'water' : v === DRY ? 'air' : 'land');
    expect(new Set(before.map(([v]) => kinds(v!)))).toEqual(new Set(['ice', 'water', 'land']));
    expect(before.every(([, entry]) => entry === NO_ENTRY)).toBe(true);
    thereAndBack(run, cut(store, b), b);
    expect(stateOf(run, b)).toEqual(before.map(() => [DRY, DRY]));
  }, 60_000);

  test('endless water let in keeps it: at rest, and every voxel holds water', async () => {
    const { run, pond } = await brokenPond();
    const { store } = run.view;
    // Wet, not `W` each: what fills the pond may stand over stone as a full flow, not as a source.
    // One voxel of the big lake's ice, broken, and the rock between it and the pond, dug.
    const lake: Voxel = [1775, 92, -4812];
    const rock: Voxel = [1775, 92, -4811];
    expect([valueAt(store, ...lake), run.perm.classOf(...lake)]).toEqual([FROZEN, CLASS_PERMANENT]);
    expect(valueAt(store, ...rock) & 0xFF).toBe(NO_FLUID);
    run.edit([click(store, lake, AIR), click(store, rock, AIR)]);
    restWithin(run, 4000);
    expect(valueAt(store, ...lake)).toBe(W);
    expect(pond.filter((v) => !wet(store, v))).toEqual([]);
  }, 60_000);
});

test('a small pond\'s broken ice (seed 7, column (111, −301)): the audit and the empty bucket read it as small water', async () => {
  const [CX, CZ] = [111, -301];
  const params = resolveProfile('default');
  const { view } = await genRegion({
    seed: '7', params, cx0: CX - 1, cz0: CZ - 1, w: 3, h: 3, upTo: 'L', order: 'spiral', threads: 1, shared: true,
  });
  const { store } = view;
  // The first ice of each class, by a classifier as the handler's.
  const perm = createPermanence({
    proto: (cx, cz) => store.proto(cx, cz), hasProto: (cx, cz) => store.hasProto(cx, cz), generated: (cx, cz) => store.generated(cx, cz),
    decorated: (cx, cz) => store.hasFinal(cx, cz), sample: createSimSampler(createGenContext(seedFromInput('7'), params)),
  });
  const iceOf = (cls: number): [number, number, number] => {
    const g = store.generated(CX, CZ)!;
    for (let i = 0; i < 98_304; i++) {
      const [x, y, z] = [16 * CX + (i & 15), (i >> 8) - 64, 16 * CZ + ((i >> 4) & 15)];
      if (g.block(x & 15, y, z & 15) === ICE && perm.classOf(x, y, z) === cls) return [x, y, z];
    }
    throw new Error(`the terrain moved: no ice of class ${cls} in column (${CX}, ${CZ})`);
  };
  const handler = createSimHandler({ openKV: async () => createMemoryKV(), clock: createFakeClock(), searchBudget: Infinity });
  const got: FromSim[] = [];
  const send = (m: unknown): void => handler.handle(m, (r) => got.push(r.msg));
  let id = 0;
  const edit = (e: object): EditedMsg => {
    send({ type: 'edits', id: ++id, edits: [{ op: 'set', ...e }] });
    const m = got.at(-1)!;
    expect(m.type, JSON.stringify(m)).toBe('edited');
    return m as EditedMsg;
  };
  send({ type: 'attach', handles: store.handles(), thread: 15 });
  send({ type: 'simResume', seedText: '7', params });
  for (const [cls, refused, left] of [[CLASS_FINITE, null, DRY], [CLASS_PERMANENT, 'permanent', W]] as const) {
    const [x, y, z] = iceOf(cls);
    expect(edit({ x, y, z, value: W, expect: FROZEN }).refused).toBeNull();
    if (cls === CLASS_FINITE) {
      // The ice beside it dried: small water owes that voxel nothing, endless water would (`stoppedShort`).
      const [bx, bz] = ([[x + 1, z], [x, z + 1]] as const).find(([u, v]) => generatedOf(store, u, y, v) === FROZEN)!;
      expect(edit({ x: bx, y, z: bz, value: DRY, expect: FROZEN }).refused).toBeNull();
      expect(auditColumn({ view, perm }, CX, CZ)).toMatchObject(NO_FAULT);
    }
    const r = edit({ x, y, z, value: DRY, expect: W, looseFluid: true, bucket: 'take' });
    expect([r.refused, valueAt(store, x, y, z)], `class ${cls}`).toEqual([refused, left]);
  }
  handler.stop();
}, 60_000);
