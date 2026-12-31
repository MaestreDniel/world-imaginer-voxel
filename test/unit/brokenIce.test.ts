/**
 * Broken ice (SP8b1 spec §4.6): for the simulation the generated value under ice is the water it froze, for the saves it
 * is the ice. `underIce` itself; `SimAccess`, the drain map's bits, `standingProto` and the rest audit on the frozen sea
 * of seed 42 with one voxel broken; and the bucket's class in the sim worker's handler, on a small frozen pond.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import { resolveProfile } from '../../src/core/params/profiles';
import { seedFromInput } from '../../src/core/seed';
import { createGenContext } from '../../src/gen/context';
import { createMemoryKV } from '../../src/persist/memory';
import { NO_ENTRY } from '../../src/sim/diffStore';
import { drainCell } from '../../src/sim/drainMap';
import { generatedAt } from '../../src/sim/edits';
import { CLASS_FINITE, CLASS_PERMANENT, createPermanence, createSimSampler } from '../../src/sim/permanence';
import { standingProto } from '../../src/sim/simReader';
import { underIce } from '../../src/sim/underIce';
import type { EditedMsg, FromSim } from '../../src/workers/protocol';
import { createSimHandler } from '../../src/workers/simHandler';
import { FLUID_WATER, NO_FLUID, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, ICE, STONE } from '../../src/world/blocks/index';
import type { VoxelStore } from '../../src/world/store/store';
import { createFakeClock } from '../harness/fakeClock';
import { genRegion } from '../harness/region';
import { auditRest, type RestAudit } from '../harness/restState';
import { storeSimRunOf, type StoreSimRun } from '../harness/simScenarios';

const W = (AIR << 8) | WATER_SOURCE;
const FROZEN = ICE << 8;
const DRY = (AIR << 8) | NO_FLUID;

const valueAt = (s: VoxelStore, x: number, y: number, z: number): number => (s.blockAt(x, y, z) << 8) | s.fluidAt(x, y, z);
const generatedOf = (s: VoxelStore, x: number, y: number, z: number): number => generatedAt(s.generated(x >> 4, z >> 4)!, x, y, z);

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
  /** The entry of voxel (x, y, z) of the middle column. */
  const entry = (x: number, z: number): number => run.diffs.get(CX, CZ, (y + 64) >> 4, (((y + 64) & 15) << 8) | ((z & 15) << 4) | (x & 15));
  /** Sets ice of the middle column to `value`, exactly. */
  const put = (x: number, z: number, value: number): void => run.edit([{ x, y, z, op: 'set', value, expect: FROZEN }]);
  /** Ticks until nothing is pending. */
  const rest = (): void => {
    for (let t = 0; t < 400 && run.sim.pendingCount() > 0; t++) run.tick();
    expect([run.sim.pendingCount(), run.sim.parkedCount()]).toEqual([0, 0]);
  };
  const expectNoFault = (): void => expect(auditColumn(run, CX, CZ)).toMatchObject(NO_FAULT);

  beforeAll(async () => {
    run = await storeSimRunOf({
      seed: '42', profile: 'default', cx0: CX - 2, cz0: CZ - 2, w: 5, h: 5, workerDir: 'brokenIceWorker', disc: null, threads: 1, cache: false,
      options: { ice: true },
    });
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
});

test('a small pond\'s broken ice (seed 7, column (111, −301)): the audit and the empty bucket read it as small water', async () => {
  const [CX, CZ] = [111, -301];
  const params = resolveProfile('default');
  const options = { ice: true };
  const { view } = await genRegion({
    seed: '7', params, options, cx0: CX - 1, cz0: CZ - 1, w: 3, h: 3, upTo: 'L', order: 'spiral', threads: 1, shared: true,
  });
  const { store } = view;
  // The first ice of each class, by a classifier as the handler's.
  const perm = createPermanence({
    proto: (cx, cz) => store.proto(cx, cz), hasProto: (cx, cz) => store.hasProto(cx, cz), generated: (cx, cz) => store.generated(cx, cz),
    decorated: (cx, cz) => store.hasFinal(cx, cz), sample: createSimSampler(createGenContext(seedFromInput('7'), params, options)),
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
