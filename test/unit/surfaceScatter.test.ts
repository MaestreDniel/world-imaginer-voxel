/**
 * The surface metric's per-column analysis moved into its region worker (SP3c spec §5.1-§5.2; Task 14): each worker
 * accumulates a `SurfaceAcc` of plain counts and the main thread only merges them. The merge must be an exact sum of
 * every field (so the threaded pass equals one pass over every column in any order), the record must survive
 * `postMessage`'s structured clone, and the worker's handler must give the analyser's own record. Two column slices'
 * passes, each through its record, merge to the whole pass (SP6b spec §13 Stage 2 item 1; the user's ruling U15). The
 * shared pass (`columnPassThreaded`, SP7d Task 27d, rulings R47), which generates each column once for the terrain and the
 * surface analyses, gives what their own passes give.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { fillColumnT } from '../../src/metrics/region';
import { seedFromInput } from '../../src/core/seed';
import { AIR, DEEPSLATE, SAND, STONE } from '../../src/world/blocks/index';
import type { ColumnView } from '../../src/world/store/api';
import { createStore } from '../../src/world/store/store';
import { resolveProfile } from '../../src/core/params/profiles';
import { paramsWith } from '../harness/gen';
import { createGenContext } from '../../src/gen/context';
import { readSlices, sliceOf, writeSlice } from '../harness/columnSlices';
import { analyseColumnsThreaded, columnPassThreaded, type ColumnPass } from '../harness/surfaceAnalysis';
import { createSurfaceColumnAnalyser, filledHollow, mergeSurfaceAcc, newSurfaceAcc, type SurfaceAcc } from '../harness/surfaceScatter';
import { createTaskHandler, type SurfaceScatterReply } from '../harness/surfaceScatterWorker';
import { newScattered, scatterColumns, scatterColumnsThreaded, SCATTER_PROFILES, sumScattered } from '../harness/terrainScatter';

type Field = number | Float64Array;
const fields = (a: SurfaceAcc): Record<string, Field> => a as unknown as Record<string, Field>;

/** An accumulator whose every number and every array element holds a distinct value derived from `k`. */
function filled(k: number): SurfaceAcc {
  const a = newSurfaceAcc();
  let v = k;
  for (const [name, f] of Object.entries(fields(a))) {
    if (typeof f === 'number') fields(a)[name] = (v += 7);
    else for (let i = 0; i < f.length; i++) f[i] = (v += 3);
  }
  return a;
}

describe('SurfaceAcc', () => {
  test('a new accumulator holds only zeros: numbers and Float64Arrays', () => {
    const a = newSurfaceAcc();
    const entries = Object.entries(fields(a));
    expect(entries.length).toBeGreaterThan(40);
    for (const [name, f] of entries) {
      if (typeof f === 'number') expect(f, name).toBe(0);
      else {
        expect(f, name).toBeInstanceOf(Float64Array);
        expect(f.every((x) => x === 0), name).toBe(true);
      }
    }
  });

  test('mergeSurfaceAcc adds every number and every array element into `into` and leaves `from` alone', () => {
    const x = filled(1);
    const y = filled(1000);
    const xs = structuredClone(x);
    const ys = structuredClone(y);
    const r = mergeSurfaceAcc(x, y);
    expect(r).toBe(x);
    expect(y).toEqual(ys);
    for (const [name, f] of Object.entries(fields(x))) {
      const a = fields(xs)[name]!;
      const b = fields(ys)[name]!;
      if (typeof f === 'number') expect(f, name).toBe((a as number) + (b as number));
      else for (let i = 0; i < f.length; i++) expect(f[i], `${name}[${i}]`).toBe((a as Float64Array)[i]! + (b as Float64Array)[i]!);
    }
  });

  test('merging into a new accumulator copies; the merge is order-independent on counts', () => {
    const parts = [filled(3), filled(50), filled(900)];
    const fwd = parts.reduce((acc, p) => mergeSurfaceAcc(acc, p), newSurfaceAcc());
    const rev = [...parts].reverse().reduce((acc, p) => mergeSurfaceAcc(acc, p), newSurfaceAcc());
    expect(fwd).toEqual(rev);
    expect(mergeSurfaceAcc(newSurfaceAcc(), parts[0]!)).toEqual(parts[0]);
  });

  test('a structured clone (postMessage) keeps the record: same fields, Float64Arrays, values', () => {
    const a = filled(11);
    const c = structuredClone(a);
    expect(c).toEqual(a);
    for (const [name, f] of Object.entries(fields(c))) if (typeof f !== 'number') expect(f, name).toBeInstanceOf(Float64Array);
    expect(mergeSurfaceAcc(newSurfaceAcc(), c)).toEqual(a);
  });

  test('mergeSurfaceAcc rejects records of another shape', () => {
    const missing = fields(newSurfaceAcc());
    delete missing['buried'];
    expect(() => mergeSurfaceAcc(newSurfaceAcc(), missing as unknown as SurfaceAcc)).toThrow(/buried/);
    const extra = { ...newSurfaceAcc(), bogus: 1 };
    expect(() => mergeSurfaceAcc(newSurfaceAcc(), extra)).toThrow(/bogus/);
    const short = newSurfaceAcc();
    fields(short)['blocks'] = new Float64Array(3);
    expect(() => mergeSurfaceAcc(newSurfaceAcc(), short)).toThrow(/blocks/);
    const kind = newSurfaceAcc();
    fields(kind)['buried'] = new Float64Array(1);
    expect(() => mergeSurfaceAcc(newSurfaceAcc(), kind)).toThrow(/buried/);
  });
});

describe('filledHollow (SP7f spec §8.2, approval II)', () => {
  test('a wet position is a filled hollow when its 2D level gives no water and no cave-tagged water lies over its floor', () => {
    expect(filledHollow(-Infinity, false)).toBe(true);
    expect(filledHollow(63, false)).toBe(false);
    expect(filledHollow(-Infinity, true)).toBe(false);
  });
});

describe('the analyser and the worker handler on real columns', () => {
  const SEED = '42';
  const params = paramsWith();
  const COLS: ReadonlyArray<readonly [number, number]> = [[0, 0], [-124, 7], [-125, -125]];

  /** One accumulator per column, analysed in process. */
  const perColumn = (): SurfaceAcc[] => {
    const ctx = createGenContext(seedFromInput(SEED), params);
    const analyse = createSurfaceColumnAnalyser(SEED, ctx);
    const store = createStore({ shared: false, maxBlockBytes: 8 << 20, maxByteBytes: 8 << 20 });
    return COLS.map(([cx, cz]) => {
      const a = newSurfaceAcc();
      expect(fillColumnT(store, ctx, cx, cz, () => false)).toBe(true);
      analyse(store.proto(cx, cz)!, cx, cz, a);
      store.freeColumn(cx, cz);
      return a;
    });
  };

  test('one accumulator over the columns equals the merge of per-column accumulators, in any order', () => {
    const ctx = createGenContext(seedFromInput(SEED), params);
    const analyse = createSurfaceColumnAnalyser(SEED, ctx);
    const store = createStore({ shared: false, maxBlockBytes: 8 << 20, maxByteBytes: 8 << 20 });
    const whole = newSurfaceAcc();
    for (const [cx, cz] of [...COLS].reverse()) {
      fillColumnT(store, ctx, cx, cz, () => false);
      analyse(store.proto(cx, cz)!, cx, cz, whole);
      store.freeColumn(cx, cz);
    }
    const parts = perColumn();
    expect(whole.columns).toBe(3);
    expect(whole.positions).toBe(768);
    expect(whole.landTops + whole.wetTops).toBe(768);
    expect(parts.reduce((acc, p) => mergeSurfaceAcc(acc, p), newSurfaceAcc())).toEqual(whole);
  }, 30_000);

  test('a uniform section counts as its 4096 voxels: the store view and a dense copy of it give the same record', () => {
    // Without SP8b1's ores and lava lakes: the ores leave (0, 3) no uniform rock section.
    const ctx = createGenContext(seedFromInput(SEED), { ...params, ores: { ...params.ores, amount: 0 }, lavaLakes: { ...params.lavaLakes, amount: 0 } });
    const analyse = createSurfaceColumnAnalyser(SEED, ctx);
    const store = createStore({ shared: false, maxBlockBytes: 8 << 20, maxByteBytes: 8 << 20 });
    const uniform = new Set<number>();
    // (0, 3) holds uniform stone and deepslate sections: since SP6a's spaghetti and noodles, the three COLS have no uniform
    // rock section left.
    for (const [cx, cz] of [...COLS, [0, 3] as const]) {
      fillColumnT(store, ctx, cx, cz, () => false);
      const view = store.proto(cx, cz)!;
      const dense: ColumnView = {
        cx, cz,
        block: (lx, y, lz) => view.block(lx, y, lz),
        fluid: (lx, y, lz) => view.fluid(lx, y, lz),
        light: (lx, y, lz) => view.light(lx, y, lz),
        sectionBlocks: (sy) => { const b = view.sectionBlocks(sy); return typeof b === 'number' ? new Uint16Array(4096).fill(b) : b; },
        sectionFluid: (sy) => view.sectionFluid(sy),
        sectionLight: (sy) => view.sectionLight(sy),
        sectionCave: (sy) => view.sectionCave(sy),
        cave: (lx, y, lz) => view.cave(lx, y, lz),
        aux: () => view.aux(),
        auxB: () => view.auxB(),
        revealTable: () => null,
      };
      for (let sy = 0; sy < 24; sy++) { const b = view.sectionBlocks(sy); if (typeof b === 'number') uniform.add(b); }
      const a = newSurfaceAcc();
      const d = newSurfaceAcc();
      analyse(view, cx, cz, a);
      analyse(dense, cx, cz, d);
      expect(a).toEqual(d);
      store.freeColumn(cx, cz);
    }
    // The columns hold uniform air, stone and deepslate sections (the counted-whole path is exercised).
    expect([...uniform].sort((x, y) => x - y)).toEqual(expect.arrayContaining([AIR, STONE, DEEPSLATE]));
  }, 30_000);

  test('uniform sections at every height, y 0 … 8 included: counted whole = counted voxel by voxel', () => {
    const ctx = createGenContext(seedFromInput(SEED), params);
    const analyse = createSurfaceColumnAnalyser(SEED, ctx);
    const store = createStore({ shared: false, maxBlockBytes: 8 << 20, maxByteBytes: 8 << 20 });
    fillColumnT(store, ctx, 0, 0, () => false);
    const real = store.proto(0, 0)!;
    // Every section uniform: stone and deepslate alternating up to y 255 (section 4 is y 0 … 15), sand, then air.
    const stateOf = (sy: number): number => (sy < 20 ? (sy % 2 === 0 ? STONE : DEEPSLATE) : sy === 20 ? SAND : AIR);
    const view = (dense: boolean, shift: number): ColumnView => ({
      cx: 0, cz: 0,
      block: (lx, y, lz) => real.block(lx, y, lz),
      fluid: () => 0,
      light: () => 0,
      sectionBlocks: (sy) => (dense ? new Uint16Array(4096).fill(stateOf(sy + shift)) : stateOf(sy + shift)),
      sectionFluid: () => 0,
      sectionLight: () => 0,
      sectionCave: (sy) => real.sectionCave(sy),
      cave: (lx, y, lz) => real.cave(lx, y, lz),
      aux: () => real.aux(),
      auxB: () => real.auxB(),
      revealTable: () => null,
    });
    for (const shift of [0, 1]) {
      const a = newSurfaceAcc();
      const d = newSurfaceAcc();
      analyse(view(false, shift), 0, 0, a);
      analyse(view(true, shift), 0, 0, d);
      expect(a).toEqual(d);
      expect(a.stoneAbove8 + a.stoneBelow0).toBe(256 * (16 * (20 - shift) - 9));
    }
    store.freeColumn(0, 0);
  }, 30_000);

  test("the worker handler ('attach', 'column' ×n, 'take') returns the analyser's record and starts a new one", () => {
    const h = createTaskHandler();
    const send = (m: unknown): SurfaceScatterReply => h.handle(m).msg;
    expect(send({ type: 'column', cx: 0, cz: 0 })).toMatchObject({ type: 'error', message: expect.stringMatching(/before 'attach'/) });
    expect(send({ type: 'attach', seedText: SEED, params })).toEqual({ type: 'ready' });
    for (const [cx, cz] of COLS) expect(send({ type: 'column', cx, cz })).toMatchObject({ type: 'done', cx, cz });
    const r = send({ type: 'take' });
    if (r.type !== 'acc') throw new Error(`expected an acc reply, got ${r.type}`);
    expect(r.acc).toEqual(perColumn().reduce((acc, p) => mergeSurfaceAcc(acc, p), newSurfaceAcc()));
    expect(r, 'attached without terrain').not.toHaveProperty('scattered');
    const again = send({ type: 'take' });
    expect(again.type === 'acc' ? again.acc : null).toEqual(newSurfaceAcc());
    expect(send({ type: 'nope' })).toMatchObject({ type: 'error', message: expect.stringMatching(/unknown message 'nope'/) });
  }, 30_000);

  test('two column slices (SP6b spec §13 Stage 2 item 1; ruling U15): each slice\'s threaded pass through its record, merged, equals the whole threaded pass', async () => {
    // 32 default columns of seed '42', drawn as the metric draws them (`scatterColumns`).
    const cols = scatterColumns(['default'], [SEED], { default: 32, large_biomes: 0 }, { default: 1024, large_biomes: 4096 }).default![0]!;
    const whole = newSurfaceAcc();
    await analyseColumnsThreaded('surfaceScatterTest', SEED, params, cols, whole);
    expect(whole.columns).toBe(32);
    const dir = mkdtempSync(join(tmpdir(), 'surfaceSlices-'));
    try {
      const meta = { tier: 'test', columns: cols.length };
      for (const k of [0, 1]) {
        const part = newSurfaceAcc();
        await analyseColumnsThreaded('surfaceScatterTest', SEED, params, sliceOf(cols, { k, n: 2 }), part);
        expect(part.columns).toBe(16);
        writeSlice('surfaceScatterTest', { k, n: 2 }, meta, part, dir);
      }
      const merged = (readSlices('surfaceScatterTest', 2, meta, dir) as SurfaceAcc[]).reduce((acc, p) => mergeSurfaceAcc(acc, p), newSurfaceAcc());
      expect(merged.ymod).toBeInstanceOf(Float64Array);
      expect(merged).toEqual(whole);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});

describe('the shared column pass (columnPassThreaded, SP7d Task 27d)', () => {
  const SEED = '42';

  test("the worker handler attached with 'terrain' answers both records and starts new ones", () => {
    const h = createTaskHandler();
    const send = (m: unknown): SurfaceScatterReply => h.handle(m).msg;
    expect(send({ type: 'attach', seedText: SEED, params: paramsWith(), terrain: true })).toEqual({ type: 'ready' });
    for (const [cx, cz] of [[0, 0], [-124, 7]]) expect(send({ type: 'column', cx, cz })).toMatchObject({ type: 'done', cx, cz });
    const r = send({ type: 'take' });
    expect(r.type === 'acc' ? [r.acc.columns, r.scattered?.columns] : r).toEqual([2, 2]);
    expect(send({ type: 'take' })).toEqual({ type: 'acc', acc: newSurfaceAcc(), scattered: newScattered() });
  }, 30_000);

  test.each(SCATTER_PROFILES)('%s: equal to scatterColumnsThreaded and analyseColumnsThreaded, whole and as two slices through their records', async (profile) => {
    const params = resolveProfile(profile);
    // 32 columns of seed '42' per profile, drawn as the metric draws them (`scatterColumns`).
    const cols = scatterColumns([profile], [SEED], { default: 32, large_biomes: 32 }, { default: 1024, large_biomes: 4096 })[profile]![0]!;
    const pass = (c: typeof cols): Promise<ColumnPass> => columnPassThreaded('columnPassTest', SEED, params, c);
    const whole = await pass(cols);
    const scattered = await scatterColumnsThreaded('columnPassTerrainTest', SEED, params, cols);
    const surface = newSurfaceAcc();
    await analyseColumnsThreaded('columnPassTest', SEED, params, cols, surface);
    // Both analyses counted the columns: cave air under its depth band, T5's list, land tops.
    expect([scattered.columns, surface.columns]).toEqual([32, 32]);
    expect(scattered.caveDepthBands.some((n) => n > 0)).toBe(true);
    expect(scattered.t5.length).toBeGreaterThan(0);
    expect(surface.landTops).toBeGreaterThan(0);
    expect(whole.scattered).toEqual(scattered);
    expect(whole.surface).toEqual(surface);
    const dir = mkdtempSync(join(tmpdir(), 'columnPassSlices-'));
    try {
      const meta = { tier: 'test', profile, columns: cols.length };
      for (const k of [0, 1]) {
        const part = await pass(sliceOf(cols, { k, n: 2 }));
        expect([part.scattered.columns, part.surface.columns]).toEqual([16, 16]);
        writeSlice('columnPassTest', { k, n: 2 }, meta, part, dir);
      }
      const parts = readSlices('columnPassTest', 2, meta, dir) as ColumnPass[];
      expect(sumScattered(parts.map((p) => p.scattered))).toEqual(scattered);
      expect(parts.reduce((acc, p) => mergeSurfaceAcc(acc, p.surface), newSurfaceAcc())).toEqual(surface);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
