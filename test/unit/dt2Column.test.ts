import { afterEach, describe, expect, it, vi } from 'vitest';
import { fnv1a32, hash2 } from '../../src/core/hash';
import { resolveProfile } from '../../src/core/params/profiles';
import { Xoshiro128 } from '../../src/core/rng';
import { seedFromInput } from '../../src/core/seed';
import { createGenContext, type GenContext } from '../../src/gen/context';
import { cornerValueIndex } from '../../src/gen/density/compile';
import { createDensityContext } from '../../src/gen/density/context';
import { probe } from '../../src/gen/density/probe';
import type { Expr } from '../../src/gen/density/expr';
import { createDensityReference, findTap, interpolatedNodes } from '../../src/gen/density/reference';
import { caveTagAt } from '../../src/gen/caves/tags';
import { aquiferOf } from '../../src/gen/fluids/aquifer';
import { terrainSolidAt } from '../../src/gen/fluids/solidAt';
import { CAVE_KIND, caveKindOf } from '../../src/core/constants';
import { terrainDensityDebug, terrainSurfaceDebug } from '../../src/gen/pipeline/terrainStage';
import { createSurfaceContext, surfaceContextOf } from '../../src/gen/surface/context';
import { surfaceProbe } from '../../src/gen/surface/probe';
import { newSurfaceScan, runAt } from '../../src/gen/surface/scan';
import { fillColumnT } from '../../src/metrics/region';
import { LAVA_SOURCE, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR } from '../../src/world/blocks/index';
import type { ColumnWriter } from '../../src/world/store/api';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import { kindsStore, nibblingStore } from '../harness/caveNibbles';
import { DT2_VOXELS_PER_COLUMN, dt2Column, dt2Setup, newDt2Acc, type Dt2Acc, type Dt2Stratum, type Dt2Voxel } from '../harness/dt2';
import { pick } from '../harness/genOptions';
import { topDownHeightmaps } from '../harness/heightmaps';

// SP6b §2.1 (Task 8): DT2 generates its columns itself (`fillColumnT` on its own store), so the nibble fixture reaches its
// stored bytes through the store `fillColumnT` writes into (`nibblingStore`; `kindsStore` for the plain run, T writing
// biomes since Task 17) while NIB.wrap is set.
const NIB = vi.hoisted(() => ({ wrap: null as null | ((s: VoxelStore) => VoxelStore) }));
vi.mock('../../src/metrics/region', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/metrics/region')>();
  return {
    ...real,
    fillColumnT: (...[store, ...rest]: Parameters<typeof real.fillColumnT>) => real.fillColumnT(NIB.wrap === null ? store : NIB.wrap(store), ...rest),
  };
});
afterEach(() => { NIB.wrap = null; });

/**
 * `dt2Column` (SP3e spec §5.1 "Extractions", D18): DT2's per-column checks moved out of `region.metric.ts`. The
 * reference below is the inline loop as `region.metric.ts` ran it before the extraction (SP3b/SP3c's DT2 body for one
 * column, its counters only), run on the same column with a stream in the same state.
 */

interface Inline {
  probeBulk: number; compiledReference: number; surfaceProbeBulk: number; surfaceReference: number;
  voxels: number; maskedVoxels: number; corners: number; surfaceVoxels: number; surfaceExtraVoxels: number;
  surfaceExtraSkipped: number; indices: number[];
}

/** The pre-extraction inline DT2 loop for column (cx, cz), with every context built here. */
function inlineDt2(ctx: GenContext, cx: number, cz: number, r: Xoshiro128): Inline {
  const store = createStore({ shared: false, maxBlockBytes: 4 << 20, maxByteBytes: 4 << 20 });
  const out = new Float64Array(98304);
  const mask = new Uint8Array(98304);
  const masked = new Int32Array(98304);
  const scan = newSurfaceScan();
  const dc = createDensityContext(ctx);
  const aq = aquiferOf(ctx);
  const ref = createDensityReference(dc.expr, dc.noises);
  const c = dc.compiled;
  const interp = interpolatedNodes(dc.expr).map((n) => ({ inner: n.x, slot: c.interpolatedSlot(n) }));
  const compiled = surfaceContextOf(ctx).compiled;
  const sc = createSurfaceContext(ctx);
  const maxSurfaceDepth = compiled.fastPath!.maxSurfaceDepth;
  const o: Inline = {
    probeBulk: 0, compiledReference: 0, surfaceProbeBulk: 0, surfaceReference: 0, voxels: 0, maskedVoxels: 0,
    corners: 0, surfaceVoxels: 0, surfaceExtraVoxels: 0, surfaceExtraSkipped: 0, indices: [],
  };
  expect(fillColumnT(store, ctx, cx, cz, () => false)).toBe(true);
  const view = store.proto(cx, cz)!;
  terrainDensityDebug(ctx, cx, cz, out, mask);
  let m = 0;
  for (let i = 256; i < 98304; i++) if (mask[i] === 1) masked[m++] = i;
  const s = dc.column(cx, cz);
  terrainSurfaceDebug(ctx, cx, cz, scan);
  const checkSurface = (p: number, y: number): boolean => {
    if (runAt(scan, p, y) < 0) return false;
    o.surfaceVoxels++;
    if (compiled.state(scan, p, y) !== sc.reference.state(scan, sc.settings, p, y)) o.surfaceReference++;
    return true;
  };
  for (let v = 0; v < 16; v++) {
    let i: number;
    if (v >= 11) {
      const p = r.nextInt(256);
      const y = Math.min(319, Math.max(-63, view.aux()!.oceanFloorWG[p]! - 1 + r.nextInt(9) - 4));
      i = ((y + 64) << 8) | p;
    } else {
      i = v >= 6 && m > 0 ? masked[r.nextInt(m)]! : 256 + r.nextInt(98304 - 256);
    }
    o.indices.push(i);
    const lx = i & 15, lz = (i >> 4) & 15, y = (i >> 8) - 64;
    const x = 16 * cx + lx, z = 16 * cz + lz;
    const value = probe(dc, x, y, z);
    const block = view.block(lx, y, lz);
    o.voxels++;
    // The stored solidity: the density probe's after the carvers and the aquifer's barriers (SP6a §3.4, SP7a D20), as
    // `dt2Column` reads it since SP7a; the pre-extraction loop compared `value > 0`, which a carved or barrier voxel
    // breaks (SP7a Task 15: with caves open under the sea, the stream's draws on this column meet one).
    if (terrainSolidAt(aq, dc, x, y, z) !== (block !== AIR)) o.probeBulk++;
    if (surfaceProbe(sc, x, y, z).state !== block) o.surfaceProbeBulk++;
    checkSurface(i & 255, y);
    if (mask[i] === 1) {
      o.maskedVoxels++;
      if (!Object.is(value, out[i])) o.probeBulk++;
    }
    if (!Object.is(value, ref.voxel(s, x, y, z))) o.compiledReference++;
    const ci = lx >> 2, ck = (y + 64) >> 3, cj = lz >> 2;
    c.cellCorners(ci, ck, cj);
    for (const { inner, slot } of interp) {
      for (let d = 0; d < 8; d++) {
        const ii = ci + (d & 1), kk = ck + ((d >> 2) & 1), jj = cj + ((d >> 1) & 1);
        o.corners++;
        if (!Object.is(c.cornerValues[cornerValueIndex(slot, ii, kk, jj)]!, ref.corner(s, inner, ii, kk, jj))) o.compiledReference++;
      }
    }
  }
  const rSurface = new Xoshiro128(hash2(fnv1a32('DT2.surface'), cx, cz));
  for (let k = 0; k < 8; k++) {
    const p = rSurface.nextInt(256);
    const d = rSurface.nextInt(maxSurfaceDepth + 1);
    const first = scan.runFirst[p]!;
    if (first < scan.runFirst[p + 1]! && checkSurface(p, scan.runTop[first]! - d)) o.surfaceExtraVoxels++;
    else o.surfaceExtraSkipped++;
  }
  return o;
}

const LABEL = "profile default, seed '42'";
const ctxOf = (): GenContext => createGenContext(seedFromInput('42'), resolveProfile('default'));

/** DT2's stream after its first column draw (the metric's first default column at seed '42'), and that column. */
function firstColumn(): { r: Xoshiro128; cx: number; cz: number } {
  const r = new Xoshiro128(fnv1a32('DT2'));
  const cx = -1024 + r.nextInt(2048);
  const cz = -1024 + r.nextInt(2048);
  return { r, cx, cz };
}

const failures = (a: Dt2Acc) => [a.probeBulk, a.compiledReference, a.surfaceProbeBulk, a.surfaceReference];

describe('dt2Column (SP3e spec §5.1, D18)', () => {
  it('on a default column: no failures, the inline loop\'s populations and voxels, the stream advanced by its draws', () => {
    const ctx = ctxOf();
    const a = firstColumn();
    const b = firstColumn();
    expect([a.cx, a.cz]).toEqual([b.cx, b.cz]);
    const inline = inlineDt2(ctx, a.cx, a.cz, a.r);
    const acc = newDt2Acc(LABEL);
    const indices = dt2Column(ctx, b.cx, b.cz, b.r, acc);
    expect(acc.problems).toEqual([]);
    expect(failures(acc)).toEqual([0, 0, 0, 0]);
    expect(failures(acc)).toEqual([inline.probeBulk, inline.compiledReference, inline.surfaceProbeBulk, inline.surfaceReference]);
    expect({
      voxels: acc.voxels, maskedVoxels: acc.maskedVoxels, corners: acc.corners, columns: acc.columns,
      surfaceVoxels: acc.surfaceVoxels, surfaceExtraVoxels: acc.surfaceExtraVoxels, surfaceExtraSkipped: acc.surfaceExtraSkipped,
    }).toEqual({
      voxels: inline.voxels, maskedVoxels: inline.maskedVoxels, corners: inline.corners, columns: 1,
      surfaceVoxels: inline.surfaceVoxels, surfaceExtraVoxels: inline.surfaceExtraVoxels, surfaceExtraSkipped: inline.surfaceExtraSkipped,
    });
    expect(acc.voxels).toBe(DT2_VOXELS_PER_COLUMN);
    expect(acc.maskedVoxels).toBeGreaterThan(0);
    expect(acc.corners).toBeGreaterThan(0);
    expect(indices).toEqual(inline.indices);
    expect(acc.tagProbe).toBe(0);
    expect(acc.tagVoxels).toBe(DT2_VOXELS_PER_COLUMN);
    const next = a.r.nextU32();
    expect(b.r.nextU32()).toBe(next);
    expect(next).toBe(PINNED_NEXT);
  });

  it('accumulates over columns: populations add, columns counts calls', () => {
    const ctx = ctxOf();
    const { r, cx, cz } = firstColumn();
    const acc = newDt2Acc(LABEL);
    dt2Column(ctx, cx, cz, r, acc);
    const once = { ...acc, problems: [...acc.problems] };
    const cx2 = -1024 + r.nextInt(2048);
    const cz2 = -1024 + r.nextInt(2048);
    dt2Column(ctx, cx2, cz2, r, acc);
    expect(acc.columns).toBe(2);
    expect(acc.voxels).toBe(2 * DT2_VOXELS_PER_COLUMN);
    expect(acc.corners).toBeGreaterThan(once.corners);
    expect(failures(acc)).toEqual([0, 0, 0, 0]);
  });

  it('an injected mismatch is counted in its own part: a wrong density reference → compiledReference', () => {
    const ctx = ctxOf();
    const setup = dt2Setup(ctx, LABEL);
    const ref = setup.ref;
    setup.ref = { ...ref, voxel: (s, x, y, z, e) => ref.voxel(s, x, y, z, e) + 1 };
    const { r, cx, cz } = firstColumn();
    const acc = newDt2Acc(LABEL);
    dt2Column(ctx, cx, cz, r, acc);
    expect(acc.compiledReference).toBe(DT2_VOXELS_PER_COLUMN);
    expect([acc.probeBulk, acc.surfaceProbeBulk, acc.surfaceReference]).toEqual([0, 0, 0]);
    expect(acc.problems).toHaveLength(DT2_VOXELS_PER_COLUMN);
    expect(acc.problems[0]).toMatch(new RegExp(`^profile default, seed '42', column \\(${cx}, ${cz}\\): \\(-?\\d+, -?\\d+, -?\\d+\\) compiled .* ≠ reference `));

    setup.ref = { ...ref, corner: (s, e, i, k, j) => ref.corner(s, e, i, k, j) - 1 };
    const acc2 = newDt2Acc(LABEL);
    dt2Column(ctx, cx, cz, new Xoshiro128(7), acc2);
    expect(acc2.corners).toBeGreaterThan(0);
    expect(acc2.compiledReference).toBe(acc2.corners);
    expect([acc2.probeBulk, acc2.surfaceProbeBulk, acc2.surfaceReference]).toEqual([0, 0, 0]);
    expect(acc2.problems[0]).toMatch(/: corner \(\d+, \d+, \d+\) compiled .* ≠ reference /);
  });

  it('an injected mismatch is counted in its own part: a wrong surface reference → surfaceReference', () => {
    const ctx = ctxOf();
    const setup = dt2Setup(ctx, LABEL);
    const sc = setup.sc;
    setup.sc = { ...sc, reference: { ...sc.reference, state: () => 65535 } };
    const { r, cx, cz } = firstColumn();
    const acc = newDt2Acc(LABEL);
    dt2Column(ctx, cx, cz, r, acc);
    expect(acc.surfaceVoxels).toBeGreaterThan(0);
    expect(acc.surfaceReference).toBe(acc.surfaceVoxels);
    expect([acc.probeBulk, acc.compiledReference, acc.surfaceProbeBulk]).toEqual([0, 0, 0]);
    expect(acc.problems.every((t) => t.includes('compiled state') && t.endsWith('≠ reference 65535'))).toBe(true);
  });

  it('dt2Setup is memoised per GenContext and refuses a rule tree without a fast path with the label', () => {
    const ctx = ctxOf();
    expect(dt2Setup(ctx, LABEL)).toBe(dt2Setup(ctx, 'other'));
    expect(dt2Setup(ctx, LABEL).maxSurfaceDepth).toBe(surfaceContextOf(ctx).compiled.fastPath!.maxSurfaceDepth);
    const ctx2 = ctxOf();
    const sc = surfaceContextOf(ctx2);
    Object.defineProperty(sc, 'compiled', { value: { ...sc.compiled, fastPath: null } });
    expect(() => dt2Setup(ctx2, LABEL)).toThrow(`DT2: ${LABEL}: the default tree has no fast path`);
  });
});

describe('dt2Column\'s optional trailing argument (SP3e spec §5.2: DT2.presets)', () => {
  it('without it nothing changes; with it the 16 voxels are the same, the extras follow from the same stream', () => {
    const ctx = ctxOf();
    const a = firstColumn();
    const b = firstColumn();
    const plain = newDt2Acc(LABEL);
    const plainIdx = dt2Column(ctx, a.cx, a.cz, a.r, plain);
    const acc = newDt2Acc(LABEL);
    const seen: Dt2Voxel[] = [];
    const corners: [number, number][] = [];
    const views: [number, number][] = [];
    const idx = dt2Column(ctx, b.cx, b.cz, b.r, acc, {
      extra: { count: 2, yLo: 296, yHi: 319 },
      voxel: (v) => seen.push(v),
      corner: (cv, rc) => corners.push([cv, rc]),
      column: (view) => {
        views.push([view.cx, view.cz]);
        for (let p = 0; p < 256; p++) {
          const aux = view.aux()!;
          expect([aux.worldSurfaceWG[p], aux.oceanFloorWG[p]]).toEqual(topDownHeightmaps(view, p & 15, p >> 4));
        }
      },
    });
    expect(idx.slice(0, DT2_VOXELS_PER_COLUMN)).toEqual(plainIdx);
    expect(idx).toHaveLength(DT2_VOXELS_PER_COLUMN + 2);
    for (const i of idx.slice(DT2_VOXELS_PER_COLUMN)) expect((i >> 8) - 64).toBeGreaterThanOrEqual(296);
    // The extras draw a position, then y in 296 … 319, from DT2's stream after the 16 (a's stream is there now).
    const want: number[] = [];
    for (let k = 0; k < 2; k++) {
      const p = a.r.nextInt(256);
      want.push(((296 + a.r.nextInt(24) + 64) << 8) | p);
    }
    expect(idx.slice(DT2_VOXELS_PER_COLUMN)).toEqual(want);
    expect(b.r.nextU32()).toBe(a.r.nextU32());
    expect(acc.voxels).toBe(DT2_VOXELS_PER_COLUMN + 2);
    expect(failures(acc)).toEqual([0, 0, 0, 0]);
    expect(acc.corners).toBeGreaterThan(plain.corners);
    expect(corners).toHaveLength(acc.corners);
    expect(corners.every(([cv, rc]) => Object.is(cv, rc))).toBe(true);
    expect(views).toEqual([[b.cx, b.cz]]);
    const strata = new Map<Dt2Stratum, number>();
    for (const v of seen) strata.set(v.stratum, (strata.get(v.stratum) ?? 0) + 1);
    expect(Object.fromEntries(strata)).toEqual({ uniform: 6, bulk: 5, top: 5, extra: 2 });
    expect(seen.map((v) => v.index)).toEqual(idx);
    for (const v of seen) {
      expect(Object.is(v.value, v.reference)).toBe(true);
      expect(v.index).toBe(((v.y + 64) << 8) | ((v.z - 16 * b.cz) << 4) | (v.x - 16 * b.cx));
      if (v.runBottom !== null) expect(v.runBottom).toBeLessThanOrEqual(v.y);
      expect(v.runBottom !== null).toBe(v.block !== AIR);
    }
  });

  it('extras on an amplified column with offset0 ≥ 180 check the moved slide and ceiling (y 296 … 319) exactly', () => {
    const ctx = createGenContext(seedFromInput('42'), resolveProfile('amplified'));
    const acc = newDt2Acc("profile amplified, seed '42'");
    const r = new Xoshiro128(fnv1a32('dt2Column.amplified'));
    let nonFinite = 0;
    const extraYs: number[] = [];
    // Task 4's first offset0 ≥ 180 column of the terrain.real scan (offset0 201.7, top 305).
    dt2Column(ctx, -13197, 10773, r, acc, {
      extra: { count: 24, yLo: 296, yHi: 319 },
      voxel: (v) => {
        if (!Number.isFinite(v.value) || !Number.isFinite(v.reference)) nonFinite++;
        if (v.stratum === 'extra') extraYs.push(v.y);
      },
      corner: (cv, rc) => { if (!Number.isFinite(cv) || !Number.isFinite(rc)) nonFinite++; },
    });
    expect(acc.problems).toEqual([]);
    expect(failures(acc)).toEqual([0, 0, 0, 0]);
    expect(nonFinite).toBe(0);
    expect(extraYs).toHaveLength(24);
    expect(Math.min(...extraYs)).toBeGreaterThanOrEqual(296);
    expect(Math.max(...extraYs)).toBeLessThanOrEqual(319);
  });

  it('refuses an extra range outside y −63 … 319 or not made of integers', () => {
    const ctx = ctxOf();
    const { r, cx, cz } = firstColumn();
    for (const extra of [{ count: 1, yLo: -64, yHi: 0 }, { count: 1, yLo: 300, yHi: 320 }, { count: 1, yLo: 10, yHi: 9 }, { count: 1.5, yLo: 0, yHi: 1 }]) {
      expect(() => dt2Column(ctx, cx, cz, r, newDt2Acc(LABEL), { extra })).toThrow(/extra voxels/);
    }
  });
});

/** The caverns' cave class column of seed 42 (pinned in test/unit/liveness.test.ts). */
const CAVERNS: readonly [number, number] = [546, 25857];
/** The four carving families' taps (SP6a spec §3.2). */
const FAMILY_TAPS = ['entrances', 'cheese', 'spag3d', 'spag2d'] as const;

/**
 * The cave interval of cell (ci, ck, cj) of the current column, from the reference interpreter's corners: the hull of
 * caves = max(min(E, C, S3, S2), keep) over the cell's 8 corners per family (each tap's `interpolated` child), keep
 * = −1e6 where P·(1/16) < threshold, else P (non-decreasing in P).
 */
function caveIntervalByReference(ctx: GenContext, cx: number, cz: number, ci: number, ck: number, cj: number): [number, number] {
  const dc = createDensityContext(ctx);
  const ref = createDensityReference(dc.expr, dc.noises);
  const s = dc.column(cx, cz);
  const hull = (name: string): [number, number] => {
    const t = findTap(dc.expr, name)!;
    const x = t.node.x as Extract<Expr, { op: 'interpolated' }>;
    expect(x.op).toBe('interpolated');
    let lo = Infinity, hi = -Infinity;
    for (let d = 0; d < 8; d++) {
      const v = ref.corner(s, x.x, ci + (d & 1), ck + ((d >> 2) & 1), cj + ((d >> 1) & 1));
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    return [lo, hi];
  };
  let lo = Infinity, hi = Infinity;
  for (const name of FAMILY_TAPS) {
    const [a, b] = hull(name);
    lo = Math.min(lo, a);
    hi = Math.min(hi, b);
  }
  const th = ctx.params.caves.pillars.threshold;
  const keep = (p: number): number => (p * 0.0625 < th ? -1e6 : p);
  const [pa, pb] = hull('pillars');
  return [Math.max(lo, keep(pa)), Math.max(hi, keep(pb))];
}

describe('DT2 tagProbe and the straddle stratum (SP6a spec §10.3, D22; Task 12)', () => {
  it('ext.straddle: only cells whose cave interval straddles 0, at least 1 voxel per column that holds a cave; the 16 and DT2\'s stream unchanged; tagProbe 0', () => {
    const ctx = ctxOf();
    let holding = 0, straddle = 0;
    for (let n = 0; n < 8; n++) {
      const cx = CAVERNS[0] - 1 + (n & 3), cz = CAVERNS[1] + (n >> 2);
      const a = new Xoshiro128(100 + n), b = new Xoshiro128(100 + n);
      const plain = dt2Column(ctx, cx, cz, a, newDt2Acc(LABEL));
      const acc = newDt2Acc(LABEL);
      const seen: Dt2Voxel[] = [];
      let holds = false;
      const idx = dt2Column(ctx, cx, cz, b, acc, {
        straddle: 6,
        voxel: (v) => seen.push(v),
        column: (view) => {
          for (let y = -63; y < 320 && !holds; y++) {
            for (let p = 0; p < 256; p++) {
              const k = caveKindOf(view.cave(p & 15, y, p >> 4));
              if (k === CAVE_KIND.cheese || k === CAVE_KIND.spaghetti3d || k === CAVE_KIND.spaghetti2d || k === CAVE_KIND.entrance) { holds = true; break; }
            }
          }
        },
      });
      expect(acc.problems).toEqual([]);
      expect([...failures(acc), acc.tagProbe]).toEqual([0, 0, 0, 0, 0]);
      expect(idx.slice(0, DT2_VOXELS_PER_COLUMN)).toEqual(plain);
      expect(b.nextU32(), 'the stratum draws from its own stream').toBe(a.nextU32());
      const picked = seen.filter((v) => v.stratum === 'straddle');
      expect(idx.slice(DT2_VOXELS_PER_COLUMN)).toEqual(picked.map((v) => v.index));
      expect(acc.straddleVoxels).toBe(picked.length);
      expect(acc.voxels).toBe(DT2_VOXELS_PER_COLUMN + picked.length);
      expect(acc.tagVoxels).toBe(acc.voxels);
      if (holds) {
        holding++;
        expect(picked.length, `column (${cx}, ${cz}) holds a cave`).toBe(6);
      }
      for (const v of picked) {
        expect(v.y).toBeGreaterThanOrEqual(-63);
        const [lo, hi] = caveIntervalByReference(ctx, cx, cz, (v.x - 16 * cx) >> 2, (v.y + 64) >> 3, (v.z - 16 * cz) >> 2);
        expect(lo <= 0 && hi > 0, `(${v.x}, ${v.y}, ${v.z}): cave interval [${lo}, ${hi}]`).toBe(true);
        straddle++;
      }
    }
    expect(holding).toBeGreaterThan(0);
    expect(straddle).toBeGreaterThan(0);
  });

  it('the stratum\'s draws are its own stream\'s: the same column twice picks the same voxels', () => {
    const ctx = ctxOf();
    const one = dt2Column(ctx, ...CAVERNS, new Xoshiro128(1), newDt2Acc(LABEL), { straddle: 4 });
    const two = dt2Column(ctx, ...CAVERNS, new Xoshiro128(2), newDt2Acc(LABEL), { straddle: 4 });
    expect(one.slice(DT2_VOXELS_PER_COLUMN)).toEqual(two.slice(DT2_VOXELS_PER_COLUMN));
    expect(one.length).toBe(DT2_VOXELS_PER_COLUMN + 4);
  });

  it('an injected mismatch is counted in its own part: a wrong caveTagAt → tagProbe', () => {
    const ctx = ctxOf();
    const setup = dt2Setup(ctx, LABEL);
    const dc = setup.dc;
    setup.tagAt = (x, y, z) => caveTagAt(dc, x, y, z) + 1;
    const { r, cx, cz } = firstColumn();
    const acc = newDt2Acc(LABEL);
    dt2Column(ctx, cx, cz, r, acc);
    expect(acc.tagProbe).toBe(DT2_VOXELS_PER_COLUMN);
    expect(failures(acc)).toEqual([0, 0, 0, 0]);
    expect(acc.problems).toHaveLength(DT2_VOXELS_PER_COLUMN);
    expect(acc.problems[0]).toMatch(new RegExp(`^profile default, seed '42', column \\(${cx}, ${cz}\\): \\(-?\\d+, -?\\d+, -?\\d+\\) stored tag \\d+ ≠ caveTagAt \\d+$`));
  });
});

describe('DT2 with the aquifer\'s barriers (SP7a spec §13.4, D20; Task 13)', () => {
  /** (40, 900): a cave-rich column at seed '42' whose aquifer places barriers (terrainStage.test.ts' "T's aquifer step"). */
  const BARRIERS = [40, 900] as const;

  it('probeBulk reads terrainSolidAt and tagProbe expects 0 where barrierAt holds: 0 on a column holding barriers, some of them checked as extras', () => {
    const ctx = ctxOf();
    const setup = dt2Setup(ctx, LABEL);
    const acc = newDt2Acc(LABEL);
    const seen: Dt2Voxel[] = [];
    dt2Column(ctx, ...BARRIERS, new Xoshiro128(7), acc, { extra: { count: 1024, yLo: -63, yHi: 120 }, voxel: (v) => seen.push(v) });
    let barriers = 0;
    for (const v of seen) if (setup.barrierAt(v.x, v.y, v.z)) barriers++;
    expect([...failures(acc), acc.tagProbe]).toEqual([0, 0, 0, 0, 0]);
    expect(barriers, 'some checked voxel is a barrier').toBeGreaterThan(0);
  }, 120_000);

  it('an injected mismatch is counted in its own part: a wrong terrainSolidAt → probeBulk; a barrier everywhere → tagProbe at each tagged voxel', () => {
    const ctx = ctxOf();
    const setup = dt2Setup(ctx, LABEL);
    const solidAt = setup.solidAt;
    setup.solidAt = (x, y, z) => !solidAt(x, y, z);
    const acc = newDt2Acc(LABEL);
    dt2Column(ctx, ...BARRIERS, new Xoshiro128(7), acc);
    setup.solidAt = solidAt;
    expect([acc.probeBulk, acc.tagProbe]).toEqual([DT2_VOXELS_PER_COLUMN, 0]);
    expect(acc.problems[0]).toMatch(/terrainSolidAt (true|false), block \d+$/);
    const barrierAt = setup.barrierAt;
    setup.barrierAt = () => true;
    const acc2 = newDt2Acc(LABEL);
    dt2Column(ctx, ...BARRIERS, new Xoshiro128(7), acc2, { extra: { count: 64, yLo: -63, yHi: 60 } });
    setup.barrierAt = barrierAt;
    expect(acc2.tagNonZero).toBeGreaterThan(0);
    expect([acc2.probeBulk, acc2.tagProbe]).toEqual([0, acc2.tagNonZero]);
  }, 120_000);
});

describe('DT2 aquiferProbe (SP7a spec §13.4, D19; Task 14)', () => {
  /** (−2000, −2000): a column under the sea at seed '42' (terrainStage.test.ts' SEA); (40, 900): one holding barriers. */
  const SEA = [-2000, -2000] as const;
  const BARRIERS = [40, 900] as const;

  it('reads 0 on 2 columns, one under the sea and one with a barrier: fluidAt equals the stored fluid at every checked non-solid voxel, tagged and untagged', () => {
    const ctx = ctxOf();
    const setup = dt2Setup(ctx, LABEL);
    for (const [cx, cz] of [SEA, BARRIERS]) {
      const acc = newDt2Acc(LABEL);
      const seen: Dt2Voxel[] = [];
      dt2Column(ctx, cx, cz, new Xoshiro128(11), acc, { extra: { count: 512, yLo: -63, yHi: 120 }, voxel: (v) => seen.push(v) });
      expect(acc.problems).toEqual([]);
      expect([...failures(acc), acc.tagProbe, acc.aquiferProbe]).toEqual([0, 0, 0, 0, 0, 0]);
      // The population is every checked voxel T left non-solid; some hold water, and the probe reads both rules.
      expect(acc.aquiferVoxels).toBe(seen.filter((v) => v.block === AIR).length);
      expect(acc.aquiferWet, `column (${cx}, ${cz}) has checked fluid voxels`).toBeGreaterThan(0);
      expect(acc.aquiferTagged).toBeLessThan(acc.aquiferVoxels);
      if (cx === BARRIERS[0]) {
        expect(acc.aquiferTagged, 'tagged non-solid voxels checked').toBeGreaterThan(0);
        expect(seen.some((v) => setup.barrierAt(v.x, v.y, v.z)), 'some checked voxel is a barrier').toBe(true);
      }
    }
  }, 120_000);

  it('an injected mismatch is counted in its own part: a wrong fluidAt → aquiferProbe at every checked non-solid voxel', () => {
    const ctx = ctxOf();
    const setup = dt2Setup(ctx, LABEL);
    const fluidAt = setup.fluidAt;
    setup.fluidAt = (x, y, z) => fluidAt(x, y, z) ^ 1;
    const acc = newDt2Acc(LABEL);
    dt2Column(ctx, ...SEA, new Xoshiro128(11), acc, { extra: { count: 64, yLo: -63, yHi: 120 } });
    setup.fluidAt = fluidAt;
    expect(acc.aquiferVoxels).toBeGreaterThan(0);
    expect([...failures(acc), acc.tagProbe, acc.aquiferProbe]).toEqual([0, 0, 0, 0, 0, acc.aquiferVoxels]);
    expect(acc.problems).toHaveLength(acc.aquiferVoxels);
    expect(acc.problems[0]).toMatch(new RegExp(`^profile default, seed '42', column \\(${SEA[0]}, ${SEA[1]}\\): \\(-?\\d+, -?\\d+, -?\\d+\\) stored fluid \\d+ ≠ fluidAt \\d+$`));
  }, 120_000);
});

describe('DT2 spring voxels (SP7a spec §3, D21; Task 19)', () => {
  /** (1250, −30453): a column holding one water spring at the defaults, at (4, 127, 3) facing south (springs.test.ts). */
  const SPRING = [1250, -30453] as const;
  const AT = [16 * SPRING[0] + 4, 127, 16 * SPRING[1] + 3] as const;

  it('a column holding a water spring, the spring voxel checked, reads probeBulk, surfaceProbeBulk and aquiferProbe 0: T stores air plus WATER_SOURCE where terrainSolidAt says solid, fluidAt dry and surfaceProbe a rock state', () => {
    const ctx = ctxOf();
    const setup = dt2Setup(ctx, LABEL);
    const [x, y, z] = AT;
    // What the exclusion is for: the point functions are blind to springs (`surfaceProbe` sees them with SP8b1's steps on).
    expect([setup.solidAt(x, y, z), setup.fluidAt(x, y, z), surfaceProbe(setup.sc, x, y, z).state !== AIR]).toEqual([true, 0, pick(true, false)]);
    const acc = newDt2Acc(LABEL);
    const seen: Dt2Voxel[] = [];
    let block = -1;
    dt2Column(ctx, ...SPRING, new Xoshiro128(19), acc, {
      extra: { count: 2048, yLo: y, yHi: y }, voxel: (v) => seen.push(v), column: (view) => { block = view.block(x & 15, y, z & 15) * 256 + view.fluid(x & 15, y, z & 15); },
    });
    expect(block, 'the stored spring: air, WATER_SOURCE').toBe(AIR * 256 + WATER_SOURCE);
    const hits = seen.filter((v) => v.x === x && v.y === y && v.z === z).length;
    expect(hits, 'the spring voxel is checked').toBeGreaterThan(0);
    expect(acc.springVoxels).toBe(hits);
    expect(acc.problems).toEqual([]);
    expect([acc.probeBulk, acc.surfaceProbeBulk, acc.aquiferProbe, acc.tagProbe]).toEqual([0, 0, 0, 0]);
  }, 120_000);

  it('a floating_islands column holding an island spring (SP7a §3.3, Task 20), the spring voxel checked, reads probeBulk and surfaceProbeBulk 0: Task 19\'s exclusion covers every kind', () => {
    // (−20, 5): the island spring at (5, 209, 5) facing north (springs.test.ts' ISLAND_SPRINGS[0]).
    const ISLAND = [-20, 5] as const;
    const [x, y, z] = [16 * ISLAND[0] + 5, 209, 16 * ISLAND[1] + 5] as const;
    const label = "profile floating_islands, seed '42'";
    const ctx = createGenContext(seedFromInput('42'), resolveProfile('floating_islands'));
    const setup = dt2Setup(ctx, label);
    expect([setup.solidAt(x, y, z), setup.fluidAt(x, y, z), surfaceProbe(setup.sc, x, y, z).state !== AIR]).toEqual([true, 0, pick(true, false)]);
    const acc = newDt2Acc(label);
    const seen: Dt2Voxel[] = [];
    let block = -1;
    dt2Column(ctx, ...ISLAND, new Xoshiro128(19), acc, {
      extra: { count: 2048, yLo: y, yHi: y }, voxel: (v) => seen.push(v), column: (view) => { block = view.block(x & 15, y, z & 15) * 256 + view.fluid(x & 15, y, z & 15); },
    });
    expect(block, 'the stored island spring: air, WATER_SOURCE').toBe(AIR * 256 + WATER_SOURCE);
    const hits = seen.filter((v) => v.x === x && v.y === y && v.z === z).length;
    expect(hits, 'the spring voxel is checked').toBeGreaterThan(0);
    expect(acc.springVoxels).toBe(hits);
    expect(acc.problems).toEqual([]);
    expect([acc.probeBulk, acc.surfaceProbeBulk, acc.aquiferProbe, acc.tagProbe]).toEqual([0, 0, 0, 0]);
  }, 120_000);

  it('a column holding a lava spring in the abyss (SP7a §3.4, Task 21), the spring voxel checked, reads probeBulk and surfaceProbeBulk 0: T stores air plus LAVA_SOURCE where terrainSolidAt says solid', () => {
    // (−3002, −1181): the lava spring at (13, 21, 13) facing west (springs.test.ts' LAVA_COLUMN, beside SP6b's abyss column).
    const LAVA = [-3002, -1181] as const;
    const [x, y, z] = [16 * LAVA[0] + 13, 21, 16 * LAVA[1] + 13] as const;
    const ctx = ctxOf();
    const setup = dt2Setup(ctx, LABEL);
    expect([setup.solidAt(x, y, z), setup.fluidAt(x, y, z), surfaceProbe(setup.sc, x, y, z).state !== AIR]).toEqual([true, 0, pick(true, false)]);
    const acc = newDt2Acc(LABEL);
    const seen: Dt2Voxel[] = [];
    let block = -1;
    dt2Column(ctx, ...LAVA, new Xoshiro128(19), acc, {
      extra: { count: 2048, yLo: y, yHi: y }, voxel: (v) => seen.push(v), column: (view) => { block = view.block(x & 15, y, z & 15) * 256 + view.fluid(x & 15, y, z & 15); },
    });
    expect(block, 'the stored lava spring: air, LAVA_SOURCE').toBe(AIR * 256 + LAVA_SOURCE);
    const hits = seen.filter((v) => v.x === x && v.y === y && v.z === z).length;
    expect(hits, 'the spring voxel is checked').toBeGreaterThan(0);
    expect(acc.springVoxels).toBe(hits);
    expect(acc.problems).toEqual([]);
    expect([acc.probeBulk, acc.surfaceProbeBulk, acc.aquiferProbe, acc.tagProbe]).toEqual([0, 0, 0, 0]);
  }, 120_000);
});

describe('DT2 tagProbe reads the cave kind (SP6b spec §2.1, Spec correction 4; Task 8)', () => {
  it('a column with every nibble set gives the same kind-level outputs as with them cleared: DT2\'s tagProbe comparison count', () => {
    const ctx = ctxOf();
    const run = (nibbles: boolean) => {
      NIB.wrap = nibbles ? nibblingStore : kindsStore;
      const acc = newDt2Acc(LABEL);
      const idx: number[][] = [];
      let set = 0;
      for (let n = 0; n < 4; n++) {
        const cx = CAVERNS[0] - 1 + n, cz = CAVERNS[1];
        idx.push(dt2Column(ctx, cx, cz, new Xoshiro128(300 + n), acc, {
          straddle: 16,
          column: (view) => {
            for (let i = 256; i < 98304; i++) if (view.cave(i & 15, (i >> 8) - 64, (i >> 4) & 15) >> 4 !== 0) set++;
          },
        }));
      }
      NIB.wrap = null;
      return { acc, idx, set };
    };
    const plain = run(false);
    const nibbled = run(true);
    expect(plain.set).toBe(0);
    expect(nibbled.set).toBeGreaterThan(0);
    expect(plain.acc.tagNonZero).toBeGreaterThan(0);
    expect(plain.acc.tagProbe).toBe(0);
    expect(nibbled.idx).toEqual(plain.idx);
    // Kind level: caveBiomeProbe (Task 18) reads the nibbles themselves, so it and its texts are left out.
    const kindLevel = (a: Dt2Acc) => ({ ...a, caveBiomeProbe: 0, problems: a.problems.filter((t) => !t.includes('caveBiome')) });
    expect(kindLevel(nibbled.acc)).toEqual(kindLevel(plain.acc));
    expect(kindLevel(plain.acc).problems).toEqual([]);
  }, 120_000); // four DT2 columns twice: about 0.5 s alone, more under load
});

describe('DT2 caveBiomeProbe (SP6b spec §2.3, §12.5; Task 18)', () => {
  /** `store` whose first `setProto` holding a tagged byte gets that byte's bit 4 flipped (its cave biome changed), recorded in `at`. */
  const flippingStore = (store: VoxelStore, at: Array<{ x: number; y: number; z: number }>): VoxelStore => {
    let done = false;
    return Object.assign(Object.create(store) as VoxelStore, {
      claimColumn(cx: number, cz: number, epoch: number): ColumnWriter {
        const w = store.claimColumn(cx, cz, epoch);
        return Object.assign(Object.create(w) as ColumnWriter, {
          setProto(sy: number, blocks: Uint16Array, fluid: Uint8Array, cave?: Uint8Array): void {
            if (cave === undefined || done) return w.setProto(sy, blocks, fluid, cave);
            const i = cave.findIndex((b) => caveKindOf(b) !== 0);
            if (i < 0) return w.setProto(sy, blocks, fluid, cave);
            done = true;
            const copy = cave.slice();
            copy[i] = copy[i]! ^ 16;
            at.push({ x: 16 * cx + (i & 15), y: -64 + 16 * sy + (i >> 8), z: 16 * cz + ((i >> 4) & 15) });
            w.setProto(sy, blocks, fluid, copy);
          },
        });
      },
    });
  };

  it('0 mismatches on two columns: every tagged voxel\'s nibble is caveBiomeAt\'s, every quart holding one its majority', () => {
    const ctx = ctxOf();
    const acc = newDt2Acc(LABEL);
    for (let n = 0; n < 2; n++) dt2Column(ctx, CAVERNS[0] + n, CAVERNS[1], new Xoshiro128(500 + n), acc);
    expect(acc.problems).toEqual([]);
    expect([...failures(acc), acc.tagProbe, acc.caveBiomeProbe]).toEqual([0, 0, 0, 0, 0, 0]);
    expect(acc.caveBiomeVoxels).toBeGreaterThan(1000);
    expect(acc.caveBiomeQuarts).toBeGreaterThan(20);
    expect(acc.caveBiomeQuarts).toBeLessThan(acc.caveBiomeVoxels);
  }, 120_000);

  it('a flipped stored nibble counts one: its voxel (T\'s caveBiomeQ is unchanged, and so is the majority caveBiomeAt gives)', () => {
    const ctx = ctxOf();
    const at: Array<{ x: number; y: number; z: number }> = [];
    NIB.wrap = (st) => flippingStore(st, at);
    const acc = newDt2Acc(LABEL);
    dt2Column(ctx, ...CAVERNS, new Xoshiro128(500), acc);
    NIB.wrap = null;
    expect(at).toHaveLength(1);
    const { x, y, z } = at[0]!;
    expect(acc.caveBiomeProbe).toBe(1);
    expect([...failures(acc), acc.tagProbe]).toEqual([0, 0, 0, 0, 0]);
    expect(acc.problems).toHaveLength(1);
    expect(acc.problems[0]).toMatch(new RegExp(`^profile default, seed '42', column \\(${CAVERNS[0]}, ${CAVERNS[1]}\\): \\(${x}, ${y}, ${z}\\) stored cave biome \\d+ ≠ caveBiomeAt \\d+$`));
  }, 120_000);
});

/** The DT2 stream's next u32 after the metric's first default column (seed '42') and its 16 voxels. */
const PINNED_NEXT = 3754532636;
