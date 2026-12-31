import { readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { afterAll, describe, expect, test } from 'vitest';
import { colKey } from '../../src/core/coords';
import { hex64 } from '../../src/core/hash';
import { seedFromInput } from '../../src/core/seed';
import { genKey, stageHashes } from '../../src/core/stage/hash';
import { fillColumnD, fillColumnT, finalBlocksHash, finalFluidHash, genRegionInProcess, regionHash } from '../../src/metrics/region';
import { CARVER_CACHE_PATHS, CAVE_FILM_KIND, caveKindOf } from '../../src/core/constants';
import { carverCacheOf, setCarverCacheCapacity } from '../../src/gen/caves/carverCache';
import { caveTagAt } from '../../src/gen/caves/tags';
import { ambientGenOptions, GEN_OPTIONS_OFF, GEN_OPTIONS_ON } from '../../src/gen/context';
import { createDensityContext } from '../../src/gen/density/context';
import { probe } from '../../src/gen/density/probe';
import { DEEPSLATE_ORES, STONE_ORES } from '../../src/gen/features/ores';
import { createMeshScratch, MESH_PASS_XRAY, meshColumnPayload, payloadProblem, ROW_INTS, type ColumnMeshPayload } from '../../src/mesh/column';
import { AIR, DEEPSLATE, DIRT, FERN, GLASS, ICE, OAK_LEAVES, STONE, TORCH } from '../../src/world/blocks/index';
import { FLUID_WATER, LAVA_SOURCE, NO_FLUID, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST } from '../../src/world/blocks/kinds';
import type { ColumnDiff } from '../../src/world/store/api';
import { allocAux } from '../../src/world/store/aux';
import { finalAt, protoAt, REC_AUX_A, REC_AUX_B } from '../../src/world/store/columnTable';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import { regionCachePath, srcKey, type RegionCacheHeader } from '../harness/cache';
import { ctxFor, paramsWith } from '../harness/gen';
import { featuresOf, pick, SP8B1_GOLDENS } from '../harness/genOptions';
import { ask, buildNodeTaskWorker } from '../harness/nodeWorker';
import { bruteFaces, bruteXrayFaces, faceDiff, meshFaceCounts, PLANT_KEYS, plantKey } from '../harness/refs';
import {
  b5WorkerDir, caveDebugColumn, dt1SettleWorkerDir, dt1SimWorkerDir, dt1WorkerDir, genRegion, isolatedColumn, litRegionHash, regionColumns, regionDiff,
  regionView, type GenRegionOptions,
} from '../harness/region';

const MiB = 1 << 20;

const rowMajor = (cx0: number, cz0: number, w: number, h: number): string[] => {
  const out: string[] = [];
  for (let cz = cz0; cz < cz0 + h; cz++) for (let cx = cx0; cx < cx0 + w; cx++) out.push(`${cx},${cz}`);
  return out;
};
const keys = (cols: ReadonlyArray<readonly [number, number]>) => cols.map(([cx, cz]) => `${cx},${cz}`);

describe('regionColumns (§6.1)', () => {
  test('spiral: the centre (cx0 + ⌊w/2⌋, cz0 + ⌊h/2⌋), then square rings clockwise from their north-west corner', () => {
    expect(regionColumns('spiral', 0, 0, 3, 3)).toEqual([[1, 1], [0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]]);
    expect(regionColumns('spiral', 0, 0, 2, 2)).toEqual([[1, 1], [0, 0], [1, 0], [0, 1]]);
    expect(regionColumns('spiral', 5, -3, 1, 1)).toEqual([[5, -3]]);
    expect(regionColumns('spiral', 0, 0, 4, 1)).toEqual([[2, 0], [3, 0], [1, 0], [0, 0]]);
  });

  test.each([[8, 8], [5, 3], [1, 7], [64, 64], [13, 2]])('spiral %i × %i: every column once, rings never shrink', (w, h) => {
    const cols = regionColumns('spiral', -4, 9, w, h);
    expect([...keys(cols)].sort()).toEqual(rowMajor(-4, 9, w, h).sort());
    const c = [-4 + Math.floor(w / 2), 9 + Math.floor(h / 2)];
    const ring = cols.map(([cx, cz]) => Math.max(Math.abs(cx - c[0]!), Math.abs(cz - c[1]!)));
    for (let i = 1; i < ring.length; i++) expect(ring[i]).toBeGreaterThanOrEqual(ring[i - 1]!);
  });

  test('shuffled: a Fisher-Yates permutation of the row-major list from Xoshiro128(shuffleSeed ?? 1)', () => {
    const a = regionColumns('shuffled', 0, 0, 4, 4);
    expect([...keys(a)].sort()).toEqual(rowMajor(0, 0, 4, 4).sort());
    expect(keys(a)).not.toEqual(rowMajor(0, 0, 4, 4));
    expect(regionColumns('shuffled', 0, 0, 4, 4, 1)).toEqual(a);
    expect(regionColumns('shuffled', 0, 0, 4, 4, 2)).not.toEqual(a);
    expect(regionColumns('shuffled', 0, 0, 4, 4, 2)).toEqual(regionColumns('shuffled', 0, 0, 4, 4, 2));
    // Pinned: a change of the draw (direction, nextInt) shows here, not as an unexplained DT1 difference.
    expect(keys(a)).toEqual(SHUFFLED_4X4_SEED_1);
    // Shifting the region shifts the permutation.
    expect(regionColumns('shuffled', 10, -20, 4, 4)).toEqual(a.map(([cx, cz]) => [cx + 10, cz - 20]));
  });

  test('rejects regions outside 1 … 64 per side and unknown orders', () => {
    expect(() => regionColumns('spiral', 0, 0, 0, 1)).toThrow(RangeError);
    expect(() => regionColumns('spiral', 0, 0, 65, 1)).toThrow(RangeError);
    expect(() => regionColumns('shuffled', 0, 0, 2, 1.5)).toThrow(RangeError);
    expect(() => regionColumns('zigzag' as 'spiral', 0, 0, 2, 2)).toThrow(/order/);
  });
});

const SHUFFLED_4X4_SEED_1 = ['1,1', '2,0', '2,2', '1,2', '1,0', '3,2', '3,1', '2,3', '3,3', '0,0', '0,2', '2,1', '0,3', '3,0', '1,3', '0,1'];

describe('regionView (§6.1)', () => {
  const store = createStore({ shared: false, maxBlockBytes: 16 * MiB, maxByteBytes: 16 * MiB });
  genRegionInProcess(store, ctxFor('42'), -2, 3, 2, 2);
  const view = regionView(store, -2, 3, 2, 2);

  test('reads proto voxels, biome and the _WG heightmaps at world x, z through the store', () => {
    for (const [x, z] of [[-32, 48], [-1, 79], [-17, 60]] as const) {
      const v = store.proto(x >> 4, z >> 4)!;
      const lx = x & 15;
      const lz = z & 15;
      for (const y of [-64, -10, 40, 62, 63, 64, 100, 319]) {
        expect(view.block(x, y, z)).toBe(v.block(lx, y, lz));
        expect(view.fluid(x, y, z)).toBe(v.fluid(lx, y, lz));
      }
      const a = v.aux()!;
      expect(view.biome(x, z)).toBe(a.surfaceBiome[lz * 16 + lx]);
      expect(view.worldSurfaceWG(x, z)).toBe(a.worldSurfaceWG[lz * 16 + lx]);
      expect(view.oceanFloorWG(x, z)).toBe(a.oceanFloorWG[lz * 16 + lx]);
    }
  });

  test('descriptors(cx, cz): a copy of the 24 proto descriptors (blocks, fluid, cave per section; SP6a spec §3.3)', () => {
    const d = view.descriptors(-1, 4);
    expect(d.length).toBe(72);
    const base = store.table.find(-1, 4);
    for (let sy = 0; sy < 24; sy++) {
      expect([d[3 * sy], d[3 * sy + 1], d[3 * sy + 2]]).toEqual([...store.table.ints.subarray(protoAt(base, sy), protoAt(base, sy) + 3)]);
    }
    d[0] = 12345;
    expect(view.descriptors(-1, 4)[0]).not.toBe(12345);
    expect(store.table.ints[base + REC_AUX_A]).toBeGreaterThanOrEqual(0);
  });

  test('hash(): regionHash of the region or of a sub-window, as hex64', () => {
    expect(view.hash()).toBe(hex64(regionHash(store, -2, 3, 2, 2)));
    expect(view.hash(-1, 3, 1, 2)).toBe(hex64(regionHash(store, -1, 3, 1, 2)));
    expect(() => view.hash(-3, 3, 2, 2)).toThrow(RangeError);
    expect(() => view.hash(-2, 3, 3, 1)).toThrow(RangeError);
  });

  test('reads outside the region, or at y outside −64 … 319, throw', () => {
    expect(() => view.block(-33, 0, 48)).toThrow(RangeError);
    expect(() => view.block(0, 0, 48)).toThrow(RangeError);
    expect(() => view.fluid(-32, 0, 80)).toThrow(RangeError);
    expect(() => view.biome(-32, 47)).toThrow(RangeError);
    expect(() => view.block(-32, 320, 48)).toThrow(RangeError);
    expect(() => view.descriptors(0, 3)).toThrow(RangeError);
    expect(() => regionView(store, -2, 3, 3, 2)).toThrow(/no proto set/);
  });
});

describe('regionDiff (§6.1)', () => {
  const twin = () => {
    const s = createStore({ shared: false, maxBlockBytes: 16 * MiB, maxByteBytes: 16 * MiB });
    genRegionInProcess(s, ctxFor('42'), 0, 0, 2, 2);
    return regionView(s, 0, 0, 2, 2);
  };

  test('null for the same proto data; names the first column and section that differ', () => {
    const a = twin();
    const b = twin();
    expect(regionDiff(a, b)).toBeNull();
    const base = b.store.table.find(1, 1);
    const sy = [...Array(24).keys()].find((k) => b.store.table.ints[protoAt(base, k)]! >= 0)!;
    const words = b.store.blockPool.u16(b.store.table.ints[protoAt(base, sy)]!);
    words[100] = words[100]! ^ 1;
    expect(regionDiff(a, b)).toBe(`column (1, 1) section ${sy}: blocks differ`);
    words[100] = words[100]! ^ 1;
    expect(regionDiff(a, b)).toBeNull();
    const aux = b.store.proto(0, 1)!.aux()!;
    aux.tintTH[5] = 1;
    expect(regionDiff(a, b)).toBe('column (0, 1): aux A differs');
    aux.tintTH[5] = 0;
    expect(regionDiff(a, regionView(b.store, 0, 0, 2, 1))).toBe('the views cover other regions');
  });

  test('aux B: an absent slot equals a zero one; a differing byte is named (SP3b spec §7)', () => {
    const a = twin();
    const b = twin();
    // The T stage writes aux B: detach a's (1, 0) slot (it leaks; the store is thrown away) and give b's (1, 0) a fresh
    // zero-filled slot, as a column whose stage wrote only zero quarts holds.
    a.store.table.ints[a.store.table.find(1, 0) + REC_AUX_B] = -1;
    expect(a.store.proto(1, 0)!.auxB()).toBeNull();
    expect(regionDiff(a, b)).toBe('column (1, 0): aux B differs');
    const base = b.store.table.find(1, 0);
    b.store.table.ints[base + REC_AUX_B] = allocAux(b.store.bytePool);
    expect(b.store.proto(1, 0)!.auxB()).not.toBeNull();
    expect(regionDiff(a, b)).toBeNull();
    b.store.proto(1, 0)!.auxB()!.surfaceBiomeQ[3] = 4;
    expect(regionDiff(a, b)).toBe('column (1, 0): aux B differs');
    expect(regionDiff(b, a)).toBe('column (1, 0): aux B differs');
  });

  test('uniform sections compare by value; a uniform section never equals a dense one with the same values', () => {
    const one = (dense: boolean, state5 = 1) => {
      const s = createStore({ shared: false, maxBlockBytes: 8 * MiB, maxByteBytes: 8 * MiB });
      const w = s.claimColumn(0, 0, 0);
      for (let sy = 0; sy < 24; sy++) w.setProto(sy, new Uint16Array(4096).fill(sy === 5 ? state5 : 1), new Uint8Array(4096));
      w.commit(1);
      if (dense) {
        // Rewrite section 3's fluid as a dense slot holding all zeros (as a stale layout would).
        const base = s.table.find(0, 0);
        const slot = s.bytePool.alloc();
        s.bytePool.u8(slot).fill(0);
        s.table.ints[protoAt(base, 3) + 1] = slot;
      }
      return regionView(s, 0, 0, 1, 1);
    };
    expect(regionDiff(one(false), one(false))).toBeNull();
    expect(regionDiff(one(false), one(false, 2))).toBe('column (0, 0) section 5: blocks differ');
    expect(regionDiff(one(false), one(true))).toBe('column (0, 0) section 3: fluid differs');
  });

  test('the cave channel (SP6a spec §3.3): compared after the fluid, through sectionCave', () => {
    const one = (kind: number, at = 100) => {
      const s = createStore({ shared: false, maxBlockBytes: 8 * MiB, maxByteBytes: 8 * MiB });
      const w = s.claimColumn(0, 0, 0);
      const cave = new Uint8Array(4096);
      cave[at] = kind;
      for (let sy = 0; sy < 24; sy++) w.setProto(sy, new Uint16Array(4096).fill(1), new Uint8Array(4096), sy === 7 ? cave : undefined);
      w.commit(1);
      return regionView(s, 0, 0, 1, 1);
    };
    expect(regionDiff(one(4), one(4))).toBeNull();
    expect(regionDiff(one(4), one(5))).toBe('column (0, 0) section 7: cave differs');
    expect(regionDiff(one(4), one(4, 101))).toBe('column (0, 0) section 7: cave differs');
    // A dense section never equals a uniform one: kind 0 everywhere is uniform 0 (no slot).
    expect(regionDiff(one(0), one(4))).toBe('column (0, 0) section 7: cave differs');
  });
});

test('dt1WorkerDir: one worker directory per metrics tier, none shared with the default (SP3b spec §7)', () => {
  const dirs = (['fast', 'quick', 'full'] as const).map((t) => dt1WorkerDir(t));
  expect(new Set([...dirs, 'regionWorker']).size).toBe(4);
  expect(dt1WorkerDir('quick')).toBe(dt1WorkerDir('quick'));
  for (const d of dirs) expect(d).toMatch(/^[A-Za-z0-9-]+$/);
});

test('b5WorkerDir: B5\'s lake windows build apart from region.metric.ts\'s DT1 directory of every tier (SP7b rulings R14)', () => {
  const tiers = ['fast', 'quick', 'full'] as const;
  for (const t of tiers) expect(b5WorkerDir(t)).toBe(`dt1RegionWorker-${t}-b5`);
  const dirs = [...tiers.map((t) => dt1WorkerDir(t)), ...tiers.map((t) => b5WorkerDir(t)), 'regionWorker'];
  expect(new Set(dirs).size).toBe(7);
  for (const d of dirs) expect(d).toMatch(/^[A-Za-z0-9-]+$/);
});

test('dt1SimWorkerDir, dt1SettleWorkerDir: DT1\'s sim and settle parts build apart from region.metric.ts\'s and B5\'s directories of every tier (SP7c Task 41b, rulings R40; SP8b1 §8)', () => {
  const tiers = ['fast', 'quick', 'full'] as const;
  for (const t of tiers) expect([dt1SimWorkerDir(t), dt1SettleWorkerDir(t)]).toEqual([`dt1RegionWorker-${t}-sim`, `dt1RegionWorker-${t}-settle`]);
  const dirs = [...[dt1WorkerDir, b5WorkerDir, dt1SimWorkerDir, dt1SettleWorkerDir].flatMap((dir) => tiers.map((t) => dir(t))), 'regionWorker'];
  expect(new Set(dirs).size).toBe(13);
  for (const d of dirs) expect(d).toMatch(/^[A-Za-z0-9-]+$/);
});

describe('genRegion with 1 thread (§6.1)', () => {
  const base: GenRegionOptions = { seed: '42', params: paramsWith(), cx0: -2, cz0: -2, w: 4, h: 4, upTo: 'T', order: 'spiral', threads: 1 };

  test('spiral and shuffled give the in-process region; a plain ArrayBuffer store; per-column timings', async () => {
    const ref = createStore({ shared: false, maxBlockBytes: 16 * MiB, maxByteBytes: 16 * MiB });
    genRegionInProcess(ref, ctxFor('42'), -2, -2, 4, 4);
    const want = hex64(regionHash(ref, -2, -2, 4, 4));
    for (const order of ['spiral', 'shuffled'] as const) {
      const r = await genRegion({ ...base, order, shuffleSeed: 5 });
      expect(r.view.hash(), order).toBe(want);
      expect(r.cacheHit).toBe(false);
      expect(r.view.store.shared).toBe(false);
      expect(r.columnsPerThread).toEqual([16]);
      expect(r.timings.perColumnMs.length).toBe(16);
      for (const ms of r.timings.perColumnMs) expect(ms).toBeGreaterThan(0);
      expect(r.timings.totalMs).toBeGreaterThan(0);
      for (let cz = -2; cz < 2; cz++) {
        for (let cx = -2; cx < 2; cx++) expect(layout([...r.view.descriptors(cx, cz)])).toEqual(layout(descriptorsOf(ref, cx, cz)));
      }
    }
  });

  test('threads 1, shared true: a SharedArrayBuffer store, the same hash', async () => {
    const plain = await genRegion(base);
    const shared = await genRegion({ ...base, shared: true });
    expect(plain.view.store.shared).toBe(false);
    expect(shared.view.store.shared).toBe(true);
    expect(shared.view.store.handles().table).toBeInstanceOf(SharedArrayBuffer);
    expect(shared.columnsPerThread).toEqual([16]);
    expect(shared.view.hash()).toBe(plain.view.hash());
  });

  test('the profile params reach the stage', async () => {
    const a = await genRegion(base);
    const b = await genRegion({ ...base, params: paramsWith({ climate: { scaleMul: 4 } }) });
    expect(b.view.hash()).not.toBe(a.view.hash());
  });

  test('rejects bad options before generating', async () => {
    await expect(genRegion({ ...base, w: 0 })).rejects.toThrow(RangeError);
    await expect(genRegion({ ...base, h: 65 })).rejects.toThrow(RangeError);
    await expect(genRegion({ ...base, threads: 2 as 1 })).rejects.toThrow(/threads/);
    await expect(genRegion({ ...base, upTo: 'S' as 'T' })).rejects.toThrow(/upTo/);
    await expect(genRegion({ ...base, order: 'zigzag' as 'spiral' })).rejects.toThrow(/order/);
  });
});

describe('the carver path cache\'s capacity (SP6a spec §10.3, DT1.carverCache; ruling P28)', () => {
  const base: GenRegionOptions = {
    seed: '42', params: paramsWith(), cx0: 0, cz0: 0, w: 2, h: 2, upTo: 'T', order: 'shuffled', threads: 4,
    workerDir: 'regionHarnessWorker',
  };

  test('carverCacheCapacity reaches the 4 workers: at 1 each holds at most 1 path, at 1,024 more; both regions hash the same', async () => {
    const one = await genRegion({ ...base, carverCacheCapacity: 1 });
    const many = await genRegion({ ...base, carverCacheCapacity: 1024 });
    expect(one.carverCacheSizes.length).toBe(4);
    expect(Math.max(...one.carverCacheSizes)).toBe(1);
    expect(many.carverCacheSizes.length).toBe(4);
    expect(Math.max(...many.carverCacheSizes)).toBeGreaterThan(1);
    expect(Math.max(...many.carverCacheSizes)).toBeLessThanOrEqual(1024);
    expect(one.view.hash()).toBe(many.view.hash());
    expect(regionDiff(one.view, many.view)).toBeNull();
  });

  test('on 1 thread too, and the module\'s capacity is back at CARVER_CACHE_PATHS after the run', async () => {
    const one = await genRegion({ ...base, threads: 1, order: 'spiral', carverCacheCapacity: 1 });
    expect(one.carverCacheSizes).toEqual([1]);
    const dflt = await genRegion({ ...base, threads: 1, order: 'spiral' });
    expect(dflt.carverCacheSizes[0]).toBeGreaterThan(1);
    expect(one.view.hash()).toBe(dflt.view.hash());
    expect(carverCacheOf(ctxFor('42')).capacity).toBe(CARVER_CACHE_PATHS);
  });

  test('isolatedColumn: the column alone on a fresh store, its regionHash; equal to the column inside a region, at any capacity', async () => {
    const r = await genRegion({ ...base, threads: 1, order: 'spiral' });
    for (const [cx, cz] of [[0, 0], [1, 1]] as const) {
      const want = r.view.hash(cx, cz, 1, 1);
      expect(hex64(await isolatedColumn({ seed: '42', params: base.params, cx, cz })), `(${cx}, ${cz})`).toBe(want);
      expect(hex64(await isolatedColumn({ seed: '42', params: base.params, cx, cz, carverCacheCapacity: 1 })), `(${cx}, ${cz}) LRU 1`).toBe(want);
    }
    expect(carverCacheOf(ctxFor('42')).capacity).toBe(CARVER_CACHE_PATHS);
  });

  test('a capacity with the region cache, or outside the integers ≥ 1, throws', async () => {
    await expect(genRegion({ ...base, threads: 1, cache: true, carverCacheCapacity: 1 })).rejects.toThrow('genRegion: carverCacheCapacity needs no cache');
    expect(() => setCarverCacheCapacity(0)).toThrow(RangeError);
    expect(() => setCarverCacheCapacity(1.5)).toThrow(RangeError);
    expect(carverCacheOf(ctxFor('42')).capacity).toBe(CARVER_CACHE_PATHS);
  });
});

describe('the generator options of a region and of a worker (SP8b1 spec §4.11)', () => {
  const DIR = fileURLToPath(new URL('../.cache/regionHarnessOptions/', import.meta.url));
  const base: GenRegionOptions = {
    seed: '42', params: paramsWith(), cx0: 0, cz0: 0, w: 2, h: 2, upTo: 'T', order: 'spiral', threads: 1,
    workerDir: 'regionHarnessWorker',
  };
  const ORES: readonly number[] = [...STONE_ORES, ...DEEPSLATE_ORES];

  afterAll(() => rmSync(DIR, { recursive: true, force: true }));

  test('featuresOf: one bit an option; the ambient options are off, and all on under SP8B1=1', () => {
    expect(featuresOf(GEN_OPTIONS_OFF)).toBe(0);
    expect((['ores', 'lavaLakes', 'contacts', 'ice'] as const).map((k) => featuresOf({ ...GEN_OPTIONS_OFF, [k]: true }))).toEqual([1, 2, 4, 8]);
    expect(featuresOf(GEN_OPTIONS_ON)).toBe(15);
    expect(ambientGenOptions()).toEqual(pick(GEN_OPTIONS_OFF, GEN_OPTIONS_ON));
    expect(SP8B1_GOLDENS.length).toBe(8);
  });

  test('ambientGenOptions reads globalThis.wiGenOptions at each call, and a context made without options takes it', () => {
    const g = globalThis as { wiGenOptions?: unknown };
    const was = g.wiGenOptions;
    const ice = { ...GEN_OPTIONS_OFF, ice: true };
    try {
      g.wiGenOptions = ice;
      expect(ambientGenOptions()).toBe(ice);
      expect(ctxFor('42').options).toEqual(ice);
      expect(ctxFor('42', {}, {}).options).toEqual(GEN_OPTIONS_OFF);
      delete g.wiGenOptions;
      expect(ambientGenOptions()).toBe(GEN_OPTIONS_OFF);
    } finally {
      if (was === undefined) delete g.wiGenOptions; else g.wiGenOptions = was;
    }
  });

  test('options reach the context of one thread and of the workers: equal hashes with ores on, others than with {}', async () => {
    const one = await genRegion({ ...base, options: { ores: true } });
    const four = await genRegion({ ...base, options: { ores: true }, threads: 4 });
    const off = await genRegion({ ...base, options: {} });
    expect(four.view.hash()).toBe(one.view.hash());
    expect(regionDiff(four.view, one.view)).toBeNull();
    expect(off.view.hash()).not.toBe(one.view.hash());
    expect((await genRegion({ ...base, options: {}, threads: 4 })).view.hash()).toBe(off.view.hash());
  });

  test('isolatedColumn: `options` are its context\'s; up to D, `hash` picks the final fluid or the final blocks and fluid', async () => {
    // Column (170, −185) of seed 42 is frozen sea (`freeze.test.ts`).
    const at = { seed: '42', params: base.params, cx: 170, cz: -185 };
    const { view } = await genRegion({ ...base, cx0: at.cx, cz0: at.cz, w: 1, h: 1, upTo: 'D', options: { ice: true } });
    const alone = async (o: Partial<Parameters<typeof isolatedColumn>[0]>): Promise<string> => hex64(await isolatedColumn({ ...at, upTo: 'D', ...o }));
    const blocks = hex64(finalBlocksHash(view.store, at.cx, at.cz, 1, 1));
    expect(await alone({ options: { ice: true }, hash: 'blocks' })).toBe(blocks);
    expect(await alone({ options: {}, hash: 'blocks' })).not.toBe(blocks);
    expect(await alone({ options: { ice: true } })).toBe(hex64(finalFluidHash(view.store, at.cx, at.cz, 1, 1)));
    // T alone has no final blocks to hash.
    for (const upTo of [undefined, 'T'] as const) await expect(alone({ upTo, hash: 'blocks' })).rejects.toThrow("isolatedColumn: hash 'blocks' needs upTo 'D'");
  });

  test('a region with other options is another dump', async () => {
    rmSync(DIR, { recursive: true, force: true });
    const cached = { ...base, w: 1, h: 1, cache: true, cacheDir: DIR };
    const off = await genRegion({ ...cached, options: {} });
    const on = await genRegion({ ...cached, options: { ores: true } });
    expect([off.cacheHit, on.cacheHit]).toEqual([false, false]);
    expect(readdirSync(DIR).length).toBe(2);
    const hit = await genRegion({ ...cached, options: { ores: true } });
    expect(hit.cacheHit).toBe(true);
    expect(hit.view.hash()).toBe(on.view.hash());
    expect(hit.view.hash()).not.toBe(off.view.hash());
  });

  test('buildNodeTaskWorker: `options` are the ambient ones of the page\'s own handler; without them the worker follows SP8B1', async () => {
    const [on, plain] = await Promise.all([
      buildNodeTaskWorker('regionHarness-on', { options: GEN_OPTIONS_ON }), buildNodeTaskWorker('regionHarness-plain'),
    ]);
    // The lowest ore of column (0, 0): only a context with the ores on answers it.
    const { view } = await genRegion({ ...base, w: 1, h: 1, options: { ores: true } });
    let at: readonly [number, number, number] | null = null;
    for (let y = -63; y < 64 && at === null; y++) {
      for (let p = 0; p < 256 && at === null; p++) if (ORES.includes(view.block(p & 15, y, p >> 4))) at = [p & 15, y, p >> 4];
    }
    const [x, y, z] = at!;
    const probeIn = async (script: string): Promise<{ state: number; path: string[] }> => {
      const w = new Worker(script);
      try {
        expect(await ask(w, { type: 'configure', epoch: 0, seedText: '42', params: base.params, epochs: null })).toMatchObject({ type: 'ready' });
        return await ask(w, { type: 'surfaceProbe', jobId: 1, epoch: 0, scope: 0, x, y, z });
      } finally {
        await w.terminate();
      }
    };
    const ore = { type: 'surfaceProbeResult', state: view.block(x, y, z), path: [expect.stringMatching(/^ores\./)] };
    expect(await probeIn(on)).toMatchObject(ore);
    const rock = { type: 'surfaceProbeResult', state: (await genRegion({ ...base, w: 1, h: 1, options: {} })).view.block(x, y, z) };
    expect(await probeIn(plain)).toMatchObject(pick<object>(rock, ore));
  });
});

describe('the cave readings of a RegionView (SP6a spec §10.1, Spec correction 18)', () => {
  // Seed 42's (2, −8) 2 × 2 holds pillar rock (column (2, −7)) and land positions an entrance breaches at the top.
  const base: GenRegionOptions = { seed: '42', params: paramsWith(), cx0: 2, cz0: -8, w: 2, h: 2, upTo: 'T', order: 'spiral', threads: 1 };
  const dc = createDensityContext(ctxFor('42'));
  const threshold = paramsWith().caves.pillars.threshold;
  const run = (() => {
    let p: ReturnType<typeof genRegion> | null = null;
    return () => (p ??= genRegion({ ...base, debugTags: true }));
  })();

  test('tag(x, y, z) is the store\'s cave channel, the tag caveTagAt gives', async () => {
    const { view } = await run();
    const col = view.store.proto(2, -7)!;
    let tagged = 0;
    for (let y = -64; y <= 319; y++) {
      for (let lz = 0; lz < 16; lz++) {
        for (let lx = 0; lx < 16; lx++) {
          const t = view.tag(32 + lx, y, -112 + lz);
          expect(t).toBe(col.cave(lx, y, lz));
          if (t !== 0 && tagged++ % 97 === 0) expect(caveTagAt(dc, 32 + lx, y, -112 + lz)).toBe(caveKindOf(t));
        }
      }
    }
    expect(tagged).toBeGreaterThan(0);
    expect(() => view.tag(31, 0, -112)).toThrow(RangeError);
  });

  test('pillar(x, y, z): exactly the rock that keep holds where min(E, C, S3, S2) < 0 (column (2, −7))', async () => {
    const { view } = await run();
    let pillars = 0, keptOnly = 0;
    for (let y = -64; y <= 319; y++) {
      for (let z = -112; z < -96; z++) {
        for (let x = 32; x < 48; x++) {
          const got = view.pillar(x, y, z);
          if (y === -64 || view.block(x, y, z) === AIR || !(probe(dc, x, y, z, 'precave') > 0)) { expect(got).toBe(false); continue; }
          const pv = probe(dc, x, y, z, 'pillars');
          const keep = pv * 0.0625 < threshold ? -1e6 : pv;
          const low = Math.min(probe(dc, x, y, z, 'entrances'), probe(dc, x, y, z, 'cheese'), probe(dc, x, y, z, 'spag3d'), probe(dc, x, y, z, 'spag2d'));
          expect(got, `(${x}, ${y}, ${z})`).toBe(keep > 0 && low < 0);
          if (got) pillars++;
          else if (keep > 0) keptOnly++;
        }
      }
    }
    expect(pillars).toBeGreaterThan(0);
    expect(keptOnly).toBeGreaterThan(0);
  });

  test('terrainT(x, y, z) is the terrain tap\'s value (tapFn), voxel for voxel over column (2, −7)', async () => {
    const { view } = await run();
    for (let y = -64; y <= 319; y++) {
      for (let z = -112; z < -96; z++) for (let x = 32; x < 48; x++) expect(Object.is(view.terrainT(x, y, z), probe(dc, x, y, z, 'terrain'))).toBe(true);
    }
  });

  test('caveDebugColumn: the per-column buffers the view reads, in fillDensityColumn\'s index', () => {
    const d = caveDebugColumn(dc, threshold, 2, -7);
    expect(d.pillar.length).toBe(98304);
    expect(d.terrainT.length).toBe(98304);
    const i = ((100 + 64) * 16 + 5) * 16 + 3;
    expect(d.terrainT[i]).toBe(probe(dc, 35, 100, -107, 'terrain'));
    expect(caveDebugColumn(dc, threshold, 2, -7, d)).toBe(d);
  });

  test('preCaveTop(x, z): the true top where no cave breaches it, the breached voxel\'s height where one does', async () => {
    const { view } = await run();
    let breached = 0, kept = 0;
    for (let z = -128; z < -96; z++) {
      for (let x = 32; x < 64; x++) {
        let top = 319;
        while (view.block(x, top, z) === AIR) top--;
        let tagTop = 319;
        while (tagTop > -64 && view.tag(x, tagTop, z) === 0) tagTop--;
        const pre = view.preCaveTop(x, z);
        if (tagTop > top) {
          breached++;
          expect(pre).toBe(tagTop);
          expect(view.block(x, pre, z)).toBe(AIR);
        } else {
          kept++;
          expect(pre).toBe(top);
        }
      }
    }
    expect(breached).toBeGreaterThan(0);
    expect(kept).toBeGreaterThan(breached);
  });

  test('preCaveTop on a canned column: solid to y 60; a pocket below; an entrance from y 55 through 63', () => {
    const s = createStore({ shared: false, maxBlockBytes: 8 * MiB, maxByteBytes: 8 * MiB });
    const w = s.claimColumn(0, 0, 0);
    for (let sy = 0; sy < 24; sy++) {
      const blocks = new Uint16Array(4096);
      const cave = new Uint8Array(4096);
      for (let i = 0; i < 4096; i++) {
        const y = sy * 16 - 64 + (i >> 8);
        const lz = (i >> 4) & 15, lx = i & 15;
        blocks[i] = y <= 60 ? STONE : AIR;
        // (1, 1): a sealed pocket at y 30 … 35; (2, 2): an entrance from y 55 through the top to y 63.
        if (lx === 1 && lz === 1 && y >= 30 && y <= 35) { blocks[i] = AIR; cave[i] = 1; }
        if (lx === 2 && lz === 2 && y >= 55 && y <= 63) { blocks[i] = AIR; cave[i] = 5; }
      }
      w.setProto(sy, blocks, new Uint8Array(4096), cave);
    }
    w.commit(1);
    const v = regionView(s, 0, 0, 1, 1);
    expect(v.preCaveTop(0, 0)).toBe(60);
    expect(v.preCaveTop(1, 1)).toBe(60);
    expect(v.preCaveTop(2, 2)).toBe(63);
    expect(v.tag(2, 63, 2)).toBe(5);
    expect(() => v.pillar(0, 0, 0)).toThrow(/debugTags/);
    expect(() => v.terrainT(0, 0, 0)).toThrow(/debugTags/);
    expect(() => v.preCaveTop(16, 0)).toThrow(RangeError);
  });
});

/** Descriptors with every dense slot id replaced by 'dense': slot ids depend on the generation order. */
const layout = (d: number[]) => d.map((x) => (x >= 0 ? 'dense' : x));

/** The 24 proto descriptors of a column (blocks, fluid, cave per section), read from the record. */
function descriptorsOf(store: ReturnType<typeof createStore>, cx: number, cz: number): number[] {
  const base = store.table.find(cx, cz);
  return [...store.table.ints.subarray(protoAt(base, 0), protoAt(base, 0) + 72)];
}

describe('genRegion up to D, L and MESH (SP4a spec §9.2, ruling P31)', () => {
  const DIR = fileURLToPath(new URL('../.cache/regionHarnessUnit/', import.meta.url));
  const base: GenRegionOptions = { seed: '42', params: paramsWith(), cx0: 5, cz0: -3, w: 1, h: 1, upTo: 'T', order: 'spiral', threads: 1 };
  /** The status of (cx, cz) in `store`, or −1 when no record holds it. */
  const statusOf = (store: VoxelStore, cx: number, cz: number): number => {
    const b = store.table.find(cx, cz);
    return b < 0 ? -1 : store.table.status(b);
  };
  /** The statuses of the square rings 0 … 4 around the 1 × 1 region at (5, −3) (each ring's columns agree). */
  const rings = (store: VoxelStore): number[] => [0, 1, 2, 3, 4].map((r) => {
    const seen = new Set<number>();
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dz)) === r) seen.add(statusOf(store, 5 + dx, -3 + dz));
    expect(seen.size, `ring ${r}`).toBe(1);
    return [...seen][0]!;
  });

  afterAll(() => rmSync(DIR, { recursive: true, force: true }));

  test('D covers one more ring than L, and T two more than D (the settle\'s window): T on R+3, D on R+1, L on R for upTo L', async () => {
    expect(rings((await genRegion(base)).view.store)).toEqual([1, -1, -1, -1, -1]);
    expect(rings((await genRegion({ ...base, upTo: 'D' })).view.store)).toEqual([2, 1, 1, -1, -1]);
    const l = await genRegion({ ...base, upTo: 'L', order: 'shuffled' });
    expect(rings(l.view.store)).toEqual([3, 2, 1, 1, -1]);
    // Jobs per thread count every stage: 49 T, 9 D and 1 L.
    expect(l.columnsPerThread).toEqual([59]);
    expect(l.timings.perColumnMs.length).toBe(1);
  });

  test('settleRadius 3 (SP7f): T covers three rings more than D, the other stages as before; the 64-column check counts its ring; no cache', async () => {
    expect(rings((await genRegion({ ...base, upTo: 'D', settleRadius: 3 })).view.store)).toEqual([2, 1, 1, 1, -1]);
    expect(rings((await genRegion({ ...base, upTo: 'L', settleRadius: 3 })).view.store)).toEqual([3, 2, 1, 1, 1]);
    await expect(genRegion({ ...base, upTo: 'D', w: 59, settleRadius: 3 })).rejects.toThrow(RangeError);
    await expect(genRegion({ ...base, upTo: 'D', settleRadius: 3, cache: true })).rejects.toThrow(/settleRadius/);
  });

  test("upTo 'T' with w 64 still generates 64 × h columns", async () => {
    const r = await genRegion({ ...base, cx0: -32, w: 64, h: 1 });
    expect(r.columnsPerThread).toEqual([64]);
    expect(r.timings.perColumnMs.length).toBe(64);
    expect(statusOf(r.view.store, -33, -3)).toBe(-1);
    expect(statusOf(r.view.store, 31, -3)).toBe(1);
  });

  test("upTo 'L' with w 59 throws RangeError (and every outermost set wider than 64)", async () => {
    await expect(genRegion({ ...base, upTo: 'L', w: 59 })).rejects.toThrow(RangeError);
    await expect(genRegion({ ...base, upTo: 'L', h: 59 })).rejects.toThrow(RangeError);
    await expect(genRegion({ ...base, upTo: 'D', w: 61 })).rejects.toThrow(RangeError);
    await expect(genRegion({ ...base, upTo: 'MESH', h: 57 })).rejects.toThrow(RangeError);
    await expect(genRegion({ ...base, upTo: 'T', w: 65 })).rejects.toThrow(RangeError);
  });

  test("upTo MESH meshes the cached L region; mesh() is non-null exactly for the region's columns", async () => {
    rmSync(DIR, { recursive: true, force: true });
    const o: GenRegionOptions = { ...base, cx0: 0, cz0: 0, w: 2, h: 2, upTo: 'MESH', cache: true, cacheDir: DIR };
    const a = await genRegion(o);
    expect(a.cacheHit).toBe(false);
    // The dump is the 'L' region grown by one ring, (cx0 − 1, cz0 − 1, w + 2, h + 2); the meshes are never dumped.
    const grown: RegionCacheHeader = {
      genKey: genKey(seedFromInput('42'), stageHashes(o.params)), srcKey: srcKey(), cx0: -1, cz0: -1, w: 4, h: 4, upTo: 'L',
      features: featuresOf(ambientGenOptions()),
    };
    expect(readdirSync(DIR)).toEqual([regionCachePath(grown, DIR).slice(DIR.length)]);
    const b = await genRegion(o);
    expect(b.cacheHit).toBe(true);
    expect(b.columnsPerThread).toEqual([0]);
    expect(b.timings.perColumnMs.length).toBe(4);
    for (let cz = -2; cz < 4; cz++) {
      for (let cx = -2; cx < 4; cx++) {
        const inside = cx >= 0 && cx < 2 && cz >= 0 && cz < 2;
        for (const r of [a, b]) expect(r.view.mesh(cx, cz) !== null, `(${cx}, ${cz})`).toBe(inside);
        // The L ring around R is Published, so every column of R meshes with a Published 3 × 3.
        if (cx >= -1 && cx < 3 && cz >= -1 && cz < 3) expect(statusOf(b.view.store, cx, cz)).toBe(3);
        if (!inside) continue;
        const pa = a.view.mesh(cx, cz)!;
        const pb = b.view.mesh(cx, cz)!;
        expect(payloadProblem(pb)).toBeNull();
        expect([pb.cx, pb.cz]).toEqual([cx, cz]);
        expect(pb.rows.length).toBeGreaterThan(0);
        for (const k of ['versions', 'connectivity', 'position', 'data', 'index', 'rows', 'spheres'] as const) {
          expect([...pb[k]], `(${cx}, ${cz}) ${k}`).toEqual([...pa[k]]);
        }
      }
    }
    expect(b.view.litHash()).toBe(a.view.litHash());
  });

  test('the view reads light and aux A through the final set; mesh() is null below MESH', async () => {
    const t = await genRegion(base);
    const l = await genRegion({ ...base, upTo: 'L' });
    const f = l.view.store.final(5, -3)!;
    let lit = 0;
    for (let y = -64; y < 320; y += 3) {
      for (const [lx, lz] of [[0, 0], [7, 11], [15, 15]] as const) {
        const x = 80 + lx;
        const z = -48 + lz;
        expect(l.view.light(x, y, z)).toBe(f.light(lx, y, lz));
        expect(l.view.block(x, y, z)).toBe(t.view.block(x, y, z));
        expect(t.view.light(x, y, z)).toBe(0);
        if (l.view.light(x, y, z) !== 0) lit++;
      }
    }
    expect(lit).toBeGreaterThan(0);
    // D wrote the final heightmaps into aux A.
    expect(l.view.aux(5, -3).motionBlocking).toEqual(f.aux()!.motionBlocking);
    expect(l.view.aux(5, -3).motionBlocking.some((v) => v > -64)).toBe(true);
    expect(() => l.view.aux(6, -3)).toThrow(RangeError);
    expect(l.view.mesh(5, -3)).toBeNull();
    expect(t.view.mesh(5, -3)).toBeNull();
    expect(() => t.view.litHash()).toThrow(/litHash/);
  });

  test('litRegionHash: changing one light byte changes litHash and leaves hash unchanged', async () => {
    const l = await genRegion({ ...base, upTo: 'L' });
    const s = l.view.store;
    const h0 = l.view.hash();
    const lit0 = l.view.litHash();
    expect(lit0).toBe(litRegionHash(s, 5, -3, 1, 1));
    const fb = s.table.find(5, -3);
    const sy = [...Array(24).keys()].find((k: number) => s.table.ints[finalAt(fb, k) + 1]! >= 0)!;
    const slot = s.bytePool.u8(s.table.ints[finalAt(fb, sy) + 1]!);
    slot[123] = slot[123]! ^ 1;
    expect(l.view.litHash()).not.toBe(lit0);
    expect(l.view.hash()).toBe(h0);
    slot[123] = slot[123]! ^ 1;
    expect(l.view.litHash()).toBe(lit0);
    // An aux A byte is hashed too.
    const a = s.final(5, -3)!.aux()!;
    a.tintTH[9] = a.tintTH[9]! ^ 1;
    expect(l.view.litHash()).not.toBe(lit0);
    a.tintTH[9] = a.tintTH[9]! ^ 1;
  });
});

describe('genRegion with a diff (SP5a spec §6.3)', () => {
  const base: GenRegionOptions = { seed: '42', params: paramsWith(), cx0: 5, cz0: -3, w: 1, h: 1, upTo: 'D', order: 'spiral', threads: 1 };
  const val = (state: number, fluid = NO_FLUID): number => (state << 8) | fluid;
  /** Voxels of column (5, −3) (x 80 … 95, z −48 … −33) and their final values, in canonical order (sy, then idx). */
  const ENTRIES: ReadonlyArray<readonly [x: number, y: number, z: number, value: number]> = [
    [83, 0, -41, val(AIR)], [81, 86, -47, val(AIR, WATER_SOURCE)], [84, 100, -44, val(STONE)], [81, 200, -47, val(TORCH)],
  ];
  const DIFF: ColumnDiff = {
    sy: Uint8Array.from(ENTRIES, ([, y]) => (y + 64) >> 4),
    idx: Uint16Array.from(ENTRIES, ([x, y, z]) => (((y + 64) & 15) << 8) | ((z & 15) << 4) | (x & 15)),
    value: Uint32Array.from(ENTRIES, (e) => e[3]),
  };
  const NEVER = (): boolean => false;

  test('genRegion with a diff equals the overlay of D', async () => {
    const r = await genRegion({ ...base, diff: new Map([[colKey(5, -3), DIFF]]) });
    const plain = await genRegion(base);
    // The overlay by hand: T over the 5 × 5, then the centre's D with the diff.
    const ref = createStore({ shared: false, maxBlockBytes: 16 * MiB, maxByteBytes: 16 * MiB });
    const ctx = ctxFor('42');
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) fillColumnT(ref, ctx, 5 + dx, -3 + dz, NEVER);
    expect(fillColumnD(ref, ctx, 5, -3, NEVER, DIFF)).toBe(true);
    const got = litRegionHash(r.view.store, 5, -3, 1, 1);
    expect(got).toBe(litRegionHash(ref, 5, -3, 1, 1));
    expect(got, 'the entries change the final').not.toBe(litRegionHash(plain.view.store, 5, -3, 1, 1));
    // Each entry reads back from the final, while the proto keeps the generated value (D places nothing yet).
    const proto = r.view.store.proto(5, -3)!;
    for (const [x, y, z, value] of ENTRIES) {
      expect(val(r.view.block(x, y, z), r.view.fluid(x, y, z)), `(${x}, ${y}, ${z})`).toBe(value);
      expect(val(proto.block(x & 15, y, z & 15), proto.fluid(x & 15, y, z & 15)), `(${x}, ${y}, ${z})'s proto`).toBe(val(plain.view.block(x, y, z), plain.view.fluid(x, y, z)));
    }
    // The overlay sets the column's diff flag.
    expect([r.view.store.diffFlag(5, -3), plain.view.store.diffFlag(5, -3)]).toEqual([true, false]);
    // Up to L, the diff's torch lights its voxel (the flag opens L's block-light scan).
    const lit = await genRegion({ ...base, upTo: 'L', diff: new Map([[colKey(5, -3), DIFF]]) });
    const dark = await genRegion({ ...base, upTo: 'L' });
    expect(lit.view.light(81, 200, -47) & 15).toBeGreaterThan(0);
    expect(dark.view.light(81, 200, -47) & 15).toBe(0);
  });

  test('a diff with threads: 4, or with cache: true, throws', async () => {
    const diff = new Map([[colKey(5, -3), DIFF]]);
    await expect(genRegion({ ...base, threads: 4, diff })).rejects.toThrow('genRegion: diff needs threads 1 and no cache');
    await expect(genRegion({ ...base, cache: true, diff })).rejects.toThrow('genRegion: diff needs threads 1 and no cache');
    // The same options without the diff run.
    expect((await genRegion({ ...base, cache: false })).view.store.diffFlag(5, -3)).toBe(false);
  });
});

describe('the face references (SP4a spec §9.2, ruling P32)', () => {
  /**
   * A canned 3 × 3 of Published columns around (1, 1): a stone floor at y < 0, a deterministic scatter of stone, dirt and
   * deepslate over y 0 … 40 (crossing the sections 4 … 6 and every column seam), still water in some of its air, a
   * stone pillar to y 319 and a lone voxel at y −64. With `caves` (SP6a spec §3.3), a cave tag (kinds 1-9) on part of
   * the voxels of y 0 … 40, air, water and rock alike (rock is never hollow), written through the proto set and shared.
   */
  function cannedStore(caves = false): VoxelStore {
    const s = createStore({ shared: false, maxBlockBytes: 32 * MiB, maxByteBytes: 32 * MiB });
    const blocks = new Uint16Array(4096);
    const fluid = new Uint8Array(4096);
    const light = new Uint8Array(4096);
    const cave = new Uint8Array(4096);
    const hash = (x: number, y: number, z: number): number => {
      let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
      h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
      return (h ^ (h >>> 15)) >>> 0;
    };
    for (let cz = 0; cz < 3; cz++) {
      for (let cx = 0; cx < 3; cx++) {
        const w = s.claimColumn(cx, cz, 0);
        for (let sy = 0; sy < 24; sy++) {
          for (let i = 0; i < 4096; i++) {
            const lx = i & 15;
            const lz = (i >> 4) & 15;
            const y = sy * 16 - 64 + (i >> 8);
            const x = cx * 16 + lx;
            const z = cz * 16 + lz;
            const r = hash(x, y, z) % 100;
            let b = AIR;
            let f = 0;
            if (y < 0) b = y === -64 && (x + z) % 5 === 0 ? AIR : STONE;
            else if (y <= 40) {
              if (r < 25) b = STONE;
              else if (r < 32) b = DIRT;
              else if (r < 36) b = DEEPSLATE;
              else if (r < 50 && y <= 20) f = WATER_SOURCE;
            }
            if (x === 23 && z === 24 && y >= 0) b = STONE;
            if (x === 17 && z === 30 && y === 200) b = DIRT;
            blocks[i] = b;
            fluid[i] = f;
            light[i] = y > 20 ? 0xf0 : (8 + (y & 1)) << 4 | 3;
            cave[i] = y >= 0 && y <= 40 && hash(z, x, y) % 3 !== 0 ? 1 + (hash(y, z, x) % 9) : 0;
          }
          if (caves) {
            w.setProto(sy, blocks, fluid, cave);
            w.shareFinal(sy, light);
          } else {
            w.setFinal(sy, blocks, light, fluid);
          }
        }
        w.commit(3);
      }
    }
    return s;
  }

  /**
   * A small hand-built 3 × 3 of Published columns around (1, 1): stone at y < 0, and the states and fluid bytes given by
   * column (1, 1)'s local `x,y,z` (x and z may leave 0 … 15, into its neighbours).
   */
  function smallStore(states: ReadonlyMap<string, number>, fluids: ReadonlyMap<string, number>): VoxelStore {
    const s = createStore({ shared: false, maxBlockBytes: 32 * MiB, maxByteBytes: 32 * MiB });
    for (let cz = 0; cz < 3; cz++) for (let cx = 0; cx < 3; cx++) {
      const w = s.claimColumn(cx, cz, 0);
      for (let sy = 0; sy < 24; sy++) {
        const blocks = new Uint16Array(4096);
        const fluid = new Uint8Array(4096);
        for (let i = 0; i < 4096; i++) {
          const y = sy * 16 - 64 + (i >> 8);
          const at = `${16 * (cx - 1) + (i & 15)},${y},${16 * (cz - 1) + (i >> 4 & 15)}`;
          blocks[i] = y < 0 ? STONE : states.get(at) ?? AIR;
          fluid[i] = fluids.get(at) ?? NO_FLUID;
        }
        w.setFinal(sy, blocks, new Uint8Array(4096).fill(0xf0), fluid);
      }
      w.commit(3);
    }
    return s;
  }

  test("bruteFaces equals meshFaceCounts' unit faces on a canned 3 × 3 store", () => {
    const s = cannedStore();
    const view = regionView(s, 0, 0, 3, 3);
    const brute = bruteFaces(view, 1, 1);
    for (const o of [{ ao: true, smoothLight: true }, { ao: false, smoothLight: false }]) {
      const p = meshColumnPayload(s.neighborhood(1, 1), createMeshScratch(), o);
      const mesh = meshFaceCounts(p);
      expect(brute.opaque.length).toBeGreaterThan(1000);
      expect(brute.water.length).toBeGreaterThan(100);
      expect(mesh.opaque.length).toBe(brute.opaque.length);
      expect(mesh.water.length).toBe(brute.water.length);
      expect(Buffer.from(mesh.opaque.buffer).equals(Buffer.from(brute.opaque.buffer))).toBe(true);
      expect(Buffer.from(mesh.water.buffer).equals(Buffer.from(brute.water.buffer))).toBe(true);
      // The greedy merge covers several unit faces per quad.
      expect(mesh.quadsOpaque).toBeGreaterThan(0);
      expect(mesh.quadsOpaque).toBeLessThan(mesh.opaque.length);
      expect(mesh.quadsWater).toBeLessThan(mesh.water.length);
    }
    // The keys: sorted and unique, ((y + 64)·256 + lz·16 + lx)·6 + face. The lone voxel at y −64 shows no down face,
    // and the pillar's top at y 319 shows its up face.
    for (const a of [brute.opaque, brute.water]) for (let i = 1; i < a.length; i++) expect(a[i]!).toBeGreaterThan(a[i - 1]!);
    const key = (lx: number, y: number, lz: number, f: number) => ((y + 64) * 256 + lz * 16 + lx) * 6 + f;
    expect(brute.opaque.includes(key(7, 319, 8, FACE_UP))).toBe(true);
    expect(brute.opaque.includes(key(7, 319, 8, FACE_EAST))).toBe(true);
    expect(brute.opaque.some((k) => k < 256 * 6 && k % 6 === FACE_DOWN)).toBe(false);
  });

  test('leaves (SP8a spec §4.6): bruteFaces and the mesher agree on a pair, beside glass, ice and each fluid, holding water, and on a 3 × 3 × 3 block with a glass wall', () => {
    /** Voxels of column (1, 1), by local x, y and z: a state, a fluid byte, or both. */
    const states = new Map<string, number>();
    const fluids = new Map<string, number>();
    const put = (x: number, y: number, z: number, s: number) => states.set(`${x},${y},${z}`, s);
    // Two leaves west to east (over the sections' and the columns' seams too), one above the other, north to south.
    put(1, 100, 1, OAK_LEAVES); put(2, 100, 1, OAK_LEAVES);
    put(15, 100, 1, OAK_LEAVES); put(16, 100, 1, OAK_LEAVES);
    put(5, 95, 1, OAK_LEAVES); put(5, 96, 1, OAK_LEAVES);
    put(8, 100, 1, OAK_LEAVES); put(8, 100, 2, OAK_LEAVES);
    // Glass and ice on each side of a leaf in turn.
    for (const [row, other] of [[4, GLASS], [8, ICE]] as const) {
      put(1, 100, row, other); put(2, 100, row, OAK_LEAVES);
      put(5, 100, row, OAK_LEAVES); put(6, 100, row, other);
      put(9, 100, row, OAK_LEAVES); put(9, 101, row, other);
      put(12, 100, row, other); put(12, 101, row, OAK_LEAVES);
    }
    // The four fluids east of a leaf.
    [WATER_SOURCE, packFluid(FLUID_WATER, 7), packFluid(FLUID_WATER, 0, true), LAVA_SOURCE].forEach((f, i) => {
      put(1 + 4 * i, 100, 12, OAK_LEAVES);
      fluids.set(`${2 + 4 * i},100,12`, f);
    });
    // Two leaves that hold water, one a source and one an eighth, beside the same water.
    put(5, 110, 12, OAK_LEAVES); put(6, 110, 12, OAK_LEAVES);
    fluids.set('5,110,12', WATER_SOURCE); fluids.set('6,110,12', packFluid(FLUID_WATER, 7)); fluids.set('7,110,12', packFluid(FLUID_WATER, 7));
    // Three by three by three leaves, and a glass wall on their west side.
    for (let y = 120; y < 123; y++) for (let z = 6; z < 9; z++) {
      put(5, y, z, GLASS);
      for (let x = 6; x < 9; x++) put(x, y, z, OAK_LEAVES);
    }

    const s = smallStore(states, fluids);
    const brute = bruteFaces(regionView(s, 0, 0, 3, 3), 1, 1);
    const mesh = meshFaceCounts(meshColumnPayload(s.neighborhood(1, 1), createMeshScratch(), { ao: true, smoothLight: true }));
    expect([...mesh.opaque]).toEqual([...brute.opaque]);
    expect([...mesh.water]).toEqual([...brute.water]);

    /** The faces the brute force gives a voxel, and how many a set of them has. */
    const faces = (x: number, y: number, z: number): number[] => [...brute.opaque]
      .filter((k) => Math.floor(k / 6) === (y + 64) * 256 + z * 16 + x).map((k) => k % 6);
    const [N, E, S, W, U, D] = [FACE_NORTH, FACE_EAST, FACE_SOUTH, FACE_WEST, FACE_UP, FACE_DOWN];
    expect([faces(1, 100, 1), faces(2, 100, 1)]).toEqual([[N, E, S, W, U, D], [N, E, S, U, D]]);
    expect([faces(5, 95, 1), faces(5, 96, 1)]).toEqual([[N, E, S, W, U, D], [N, E, S, W, U]]);
    expect([faces(8, 100, 1), faces(8, 100, 2)]).toEqual([[N, E, S, W, U, D], [E, S, W, U, D]]);
    for (const row of [4, 8]) {
      expect([faces(1, 100, row), faces(6, 100, row), faces(9, 101, row), faces(12, 100, row)], `row ${row}`)
        .toEqual([[N, S, W, U, D], [N, E, S, U, D], [N, E, S, W, U], [N, E, S, W, D]]);
      for (const [x, y] of [[2, 100], [5, 100], [9, 100], [12, 101]] as const) expect(faces(x, y, row), `row ${row}, leaf ${x}`).toHaveLength(6);
    }
    for (const x of [1, 5, 9, 13]) expect(faces(x, 100, 12), `the leaf at ${x} beside its fluid`).toHaveLength(6);
    expect([faces(5, 110, 12), faces(6, 110, 12)]).toEqual([[N, E, S, W, U, D], [N, E, S, U, D]]);
    // The block: 6 outer sides of 9 faces and, on each axis, 2 inner planes of 9; its glass wall keeps all but its east.
    let leaves = 0;
    let glass = 0;
    for (let y = 120; y < 123; y++) for (let z = 6; z < 9; z++) {
      glass += faces(5, y, z).length;
      for (let x = 6; x < 9; x++) leaves += faces(x, y, z).length;
    }
    expect([leaves, glass]).toEqual([6 * 9 + 3 * 2 * 9, 9 + 4 * 3]);
  });

  /** The faces a sorted `opaque` key list gives a voxel of a cube, each as often as it is there. */
  const cubeFaces = (opaque: Uint32Array, x: number, y: number, z: number): number[] =>
    [...opaque].filter((k) => k < PLANT_KEYS && Math.floor(k / 6) === (y + 64) * 256 + z * 16 + x).map((k) => k % 6);

  /** Ferns: beside a stone, at a corner of the column on a section's top border, and one holding water. */
  const fernStore = (): VoxelStore => smallStore(
    new Map([['5,100,5', FERN], ['6,100,5', STONE], ['15,95,15', FERN], ['9,100,9', FERN]]), new Map([['9,100,9', WATER_SOURCE]]),
  );

  test('crossed plants (SP8a spec §4.6): two keys each, over the cubes\' keys, and nothing hidden behind them', () => {
    const s = fernStore();
    const brute = bruteFaces(regionView(s, 0, 0, 3, 3), 1, 1);
    const sheets = ([[15, 95, 15], [5, 100, 5], [9, 100, 9]] as const)
      .flatMap(([x, y, z]) => [0, 1].map((k) => 589_824 + 2 * ((y + 64) * 256 + z * 16 + x) + k));
    expect(PLANT_KEYS).toBe(589_824);
    expect([plantKey(5, 100, 5, 6), plantKey(5, 100, 5, 7)]).toEqual(sheets.slice(2, 4));
    expect([...brute.opaque].filter((k) => k >= PLANT_KEYS)).toEqual(sheets);
    expect(cubeFaces(brute.opaque, 6, 100, 5)).toEqual([FACE_NORTH, FACE_EAST, FACE_SOUTH, FACE_WEST, FACE_UP, FACE_DOWN]);
    // The water a plant's voxel holds is drawn as any water in air.
    expect(brute.water).toHaveLength(6);
    for (const o of [{ ao: true, smoothLight: true }, { ao: false, smoothLight: false }]) {
      const mesh = meshFaceCounts(meshColumnPayload(s.neighborhood(1, 1), createMeshScratch(), o));
      expect([...mesh.opaque]).toEqual([...brute.opaque]);
      expect([...mesh.water]).toEqual([...brute.water]);
    }
  });

  test('a sheet left out of the mesh is one missing face, a sheet drawn twice one hidden', () => {
    const s = fernStore();
    const brute = bruteFaces(regionView(s, 0, 0, 3, 3), 1, 1).opaque;
    const p = meshColumnPayload(s.neighborhood(1, 1), createMeshScratch(), { ao: true, smoothLight: true });
    expect(faceDiff(meshFaceCounts(p).opaque, brute)).toEqual({ hidden: 0, missing: 0 });
    // The cutout row of section 9 holds the fern at y 95 alone: its two sheets.
    const o = ROW_INTS * [...Array(p.rows.length / ROW_INTS).keys()].find((r) => p.rows[r * ROW_INTS] === 9 && p.rows[r * ROW_INTS + 1] === 1)!;
    const first = p.rows[o + 2]!;
    expect(p.rows[o + 3]).toBe(8);
    const without = p.rows.slice();
    without[o + 2] = first + 4;
    without[o + 3] = 4;
    expect(faceDiff(meshFaceCounts({ ...p, rows: without }).opaque, brute)).toEqual({ hidden: 0, missing: 1 });
    const twice = new Int32Array([...p.rows, 9, 1, first, 4, 0, 6]);
    expect(faceDiff(meshFaceCounts({ ...p, rows: twice }).opaque, brute)).toEqual({ hidden: 1, missing: 0 });
    // A sheet that does not stand corner to corner in one voxel is refused.
    const bent = p.position.slice();
    bent[4 * first]!++;
    expect(() => meshFaceCounts({ ...p, position: bent })).toThrow(/sheet/);
  });

  test('glass beside water', () => {
    const states = new Map<string, number>();
    const fluids = new Map<string, number>();
    // West to east: glass, ice and a leaf, each beside water (rows 2, 5, 8) and beside lava (rows 3, 6, 9 at y 110).
    [GLASS, ICE, OAK_LEAVES].forEach((state, i) => {
      states.set(`5,100,${2 + 3 * i}`, state).set(`5,110,${3 + 3 * i}`, state);
      fluids.set(`6,100,${2 + 3 * i}`, WATER_SOURCE).set(`6,110,${3 + 3 * i}`, LAVA_SOURCE);
    });
    states.set('5,100,13', GLASS).set('6,100,13', ICE);
    const s = smallStore(states, fluids);
    const view = regionView(s, 0, 0, 3, 3);
    const unlisted = bruteFaces(view, 1, 1);
    // `listed` takes world coordinates: column (1, 1) starts at (16, 16).
    const listed = bruteFaces(view, 1, 1, undefined, (x, y, z) => fluids.has(`${x - 16},${y},${z - 16}`));
    const others = bruteFaces(view, 1, 1, undefined, (x, y, z) => !fluids.has(`${x - 16},${y},${z - 16}`));
    const east = (b: { opaque: Uint32Array }, y: number, z: number): boolean => cubeFaces(b.opaque, 5, y, z).includes(FACE_EAST);
    for (const [y, z0] of [[100, 2], [110, 3]] as const) {
      expect([0, 1, 2].map((i) => east(unlisted, y, z0 + 3 * i)), `y ${y}, not listed`).toEqual([false, false, true]);
      expect([0, 1, 2].map((i) => east(listed, y, z0 + 3 * i)), `y ${y}, listed`).toEqual([true, true, true]);
      expect([0, 1, 2].map((i) => east(others, y, z0 + 3 * i)), `y ${y}, others listed`).toEqual([false, false, true]);
    }
    // Glass shows nothing towards ice, listed or not; ice shows its face towards glass.
    for (const b of [unlisted, listed]) {
      expect(east(b, 100, 13)).toBe(false);
      expect(cubeFaces(b.opaque, 6, 100, 13)).toHaveLength(6);
    }
    expect([...listed.water]).toEqual([...unlisted.water]);
    const mesh = meshFaceCounts(meshColumnPayload(s.neighborhood(1, 1), createMeshScratch(), { ao: true, smoothLight: true }));
    expect([...mesh.opaque]).toEqual([...unlisted.opaque]);
    expect([...mesh.water]).toEqual([...unlisted.water]);
  });

  test('meshFaceCounts keeps duplicates; bruteFaces throws for a column whose neighbours are outside the view', () => {
    const s = cannedStore();
    const p = meshColumnPayload(s.neighborhood(1, 1), createMeshScratch(), { ao: true, smoothLight: true });
    const twice: typeof p = {
      ...p,
      position: new Uint8Array([...p.position, ...p.position.subarray(0, 16)]),
      data: new Uint32Array([...p.data, ...p.data.subarray(0, 4)]),
    };
    const once = meshFaceCounts(p);
    const both = meshFaceCounts({ ...twice, rows: appendRow(p.rows, p.rows[0]!, p.rows[1]!, p.data.length) });
    expect(both.opaque.length + both.water.length).toBeGreaterThan(once.opaque.length + once.water.length);
    expect(() => bruteFaces(regionView(s, 0, 0, 3, 3), 0, 1)).toThrow(RangeError);
  });

  describe('the X-ray faces (SP6a spec §5.1, §10.4: R1.xray)', () => {
  /** `p` without its X-ray rows (pass 3): the same buffers, the other rows and their spheres. */
  const withoutXray = (p: ColumnMeshPayload): ColumnMeshPayload => {
    const keep: number[] = [];
    for (let r = 0; r < p.rows.length / ROW_INTS; r++) if (p.rows[r * ROW_INTS + 1] !== MESH_PASS_XRAY) keep.push(r);
    return {
      ...p,
      rows: Int32Array.from(keep.flatMap((r) => [...p.rows.subarray(r * ROW_INTS, (r + 1) * ROW_INTS)])),
      spheres: Float32Array.from(keep.flatMap((r) => [...p.spheres.subarray(4 * r, 4 * r + 4)])),
    };
  };

  test('meshFaceCounts files the X-ray rows apart: R1\'s and R2\'s counts equal those of the payload without its pass-3 rows, and its X-ray list (decoded with `PACK_LAYOUT.xray.face`) equals bruteXrayFaces on a canned 3 × 3 with caves and film', () => {
    const s = cannedStore(true);
    const view = regionView(s, 0, 0, 3, 3);
    const brute = bruteXrayFaces(view, 1, 1);
    const kindOf = (k: number): number => k & 15;
    // Cave walls of several kinds, and the film over the sky-lit tops.
    expect(brute.length).toBeGreaterThan(500);
    expect(brute.some((k) => kindOf(k) === CAVE_FILM_KIND)).toBe(true);
    expect(new Set([...brute].map(kindOf).filter((k) => k !== CAVE_FILM_KIND)).size).toBe(9);
    for (let i = 1; i < brute.length; i++) expect(brute[i]!).toBeGreaterThan(brute[i - 1]!);
    for (const o of [{ ao: true, smoothLight: true }, { ao: false, smoothLight: false }]) {
      const p = meshColumnPayload(s.neighborhood(1, 1), createMeshScratch(), o);
      expect(payloadProblem(p)).toBeNull();
      const rows = p.rows.length / ROW_INTS;
      const xrayRows = [...Array(rows).keys()].filter((r) => p.rows[r * ROW_INTS + 1] === MESH_PASS_XRAY).length;
      expect(xrayRows).toBeGreaterThan(0);
      const m = meshFaceCounts(p);
      const plain = meshFaceCounts(withoutXray(p));
      expect(plain.xray).toHaveLength(0);
      expect(plain.quadsXray).toBe(0);
      expect({ opaque: [...m.opaque], water: [...m.water], quadsOpaque: m.quadsOpaque, quadsWater: m.quadsWater })
        .toEqual({ opaque: [...plain.opaque], water: [...plain.water], quadsOpaque: plain.quadsOpaque, quadsWater: plain.quadsWater });
      expect(Buffer.from(m.xray.buffer).equals(Buffer.from(brute.buffer))).toBe(true);
      // The greedy merge covers several unit faces per X-ray quad.
      expect(m.quadsXray).toBeGreaterThan(0);
      expect(m.quadsXray).toBeLessThan(m.xray.length);
    }
    // The opaque and water categories still equal bruteFaces with the cave channel written.
    const p = meshColumnPayload(s.neighborhood(1, 1), createMeshScratch(), { ao: true, smoothLight: true });
    const m = meshFaceCounts(p);
    const plainBrute = bruteFaces(view, 1, 1);
    expect(Buffer.from(m.opaque.buffer).equals(Buffer.from(plainBrute.opaque.buffer))).toBe(true);
    expect(Buffer.from(m.water.buffer).equals(Buffer.from(plainBrute.water.buffer))).toBe(true);
  });

  test('without a cave tag the X-ray faces are the film alone: the up faces of opaque and water voxels under sky-15 air (the pillar\'s top at y 319 included)', () => {
    const s = cannedStore();
    const view = regionView(s, 0, 0, 3, 3);
    const brute = bruteXrayFaces(view, 1, 1);
    expect(brute.length).toBeGreaterThan(0);
    // An X-ray key is faceKey·256 + (kind | biome << 4) (SP6b spec §7.1); the film's biome is 0.
    expect(brute.every((k) => (k & 255) === CAVE_FILM_KIND && (k >> 8) % 6 === FACE_UP)).toBe(true);
    const key = (lx: number, y: number, lz: number, f: number, kind: number) => (((y + 64) * 256 + lz * 16 + lx) * 6 + f) * 256 + kind;
    expect(brute.includes(key(7, 319, 8, FACE_UP, CAVE_FILM_KIND))).toBe(true);
    const m = meshFaceCounts(meshColumnPayload(s.neighborhood(1, 1), createMeshScratch(), { ao: false, smoothLight: false }));
    expect(Buffer.from(m.xray.buffer).equals(Buffer.from(brute.buffer))).toBe(true);
  });

  test('an X-ray quad decoded with the solid layout would name another face: the X-ray word keeps its face in bits 0-2', () => {
    const s = cannedStore(true);
    const p = meshColumnPayload(s.neighborhood(1, 1), createMeshScratch(), { ao: false, smoothLight: false });
    const m = meshFaceCounts(p);
    // Every X-ray key's face is the word's bits 0-2, and some differ from the solid layout's bits 10-12.
    let differ = 0;
    for (let r = 0; r < p.rows.length / ROW_INTS; r++) {
      if (p.rows[r * ROW_INTS + 1] !== MESH_PASS_XRAY) continue;
      const v0 = p.rows[r * ROW_INTS + 2]!;
      for (let v = v0; v < v0 + p.rows[r * ROW_INTS + 3]!; v += 4) if ((p.data[v]! & 7) !== ((p.data[v]! >>> 10) & 7)) differ++;
    }
    expect(differ).toBeGreaterThan(0);
    expect(m.xray.length).toBeGreaterThan(0);
  });
  });
});

/** `rows` plus one row (sy, pass) of one quad at `vertexStart`. */
function appendRow(rows: Int32Array, sy: number, pass: number, vertexStart: number): Int32Array {
  return new Int32Array([...rows, sy, pass, vertexStart, 4, 0, 6]);
}
