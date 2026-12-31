/**
 * The lava-lake step (SP8b1 spec §4.7) on columns made by hand: what a lake holds, that it is sealed, opens no air and
 * leaves the tops right, where none is laid, and the draws that `lavaLakeDraw` and `lavaLakeCentres` share with it.
 * Then the lakes of stage T on generated ground, at sites that `test/tools/lavaLakeRoom.ts` prints, and U2's verdict on
 * `lavaLakes.amount`.
 */
import { describe, expect, test } from 'vitest';
import { ISLAND_RUN_MIN_BOTTOM } from '../../src/core/constants';
import { hash3 } from '../../src/core/hash';
import { LAVA_LAKE_CHANCE, MARK_LAVA_LAKE } from '../../src/core/params/featureTables';
import { resolveProfile } from '../../src/core/params/profiles';
import { seedFromInput } from '../../src/core/seed';
import { biomeId, biomeName, type SurfaceBiome } from '../../src/gen/biomes/registry';
import { buildColumnSample, newColumnSample, readBiome, readField } from '../../src/gen/column/columnStage';
import { findSpawn } from '../../src/gen/column/spawn';
import { createGenContext, type GenContext } from '../../src/gen/context';
import type { FeatureColumn } from '../../src/gen/features/column';
import { lavaLakeCentres, lavaLakeColumn, lavaLakeDraw } from '../../src/gen/fluids/lavaLakes';
import { tEff } from '../../src/gen/surface/scan';
import { featureWitness, leafLiveness } from '../../src/metrics/liveness';
import { fillColumnD, fillColumnT, genRegionInProcess } from '../../src/metrics/region';
import { FLUID_LAVA, fluidType, LAVA_SOURCE, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, COBBLESTONE, SAND, STONE } from '../../src/world/blocks/index';
import type { ColumnView } from '../../src/world/store/api';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import { ctxFor } from '../harness/gen';
import { topDownHeightmaps } from '../harness/heightmaps';

const VOXELS = 98304;
const CTX = ctxFor('42');
const LEVEL = 80;
/** The voxel index of the position's first voxel at height y. */
const at = (y: number): number => 256 * (y + 64);
const SIDES = [1, -1, 16, -16] as const;

interface Flat { readonly level?: number; readonly biome?: SurfaceBiome; readonly temperature?: number }

/**
 * Solid stone up to `level` with four layers of sand on it, no fluid. Of `sample` the step reads
 * the chunk only, which `lay` sets, and `pass` not at all.
 */
function flat({ level = LEVEL, biome = 'desert', temperature = 1 }: Flat = {}): FeatureColumn {
  return {
    sample: null as never, pass: null as never,
    solid: new Uint8Array(VOXELS).fill(1, 0, at(level + 1)),
    state: new Uint16Array(VOXELS).fill(STONE, 0, at(level - 3)).fill(SAND, at(level - 3), at(level + 1)),
    tags: new Uint8Array(VOXELS), fluid: new Uint8Array(VOXELS),
    top: new Int32Array(256).fill(level), topFluid: new Int32Array(256).fill(-65),
    biomes: new Uint8Array(256).fill(biomeId(biome)), temperature: new Float64Array(256).fill(temperature),
  };
}

/** `flat` with a cave from three under the ground down: a roof of three blocks, two of them under the top one. */
function roofed(): FeatureColumn {
  const c = flat();
  c.solid.fill(0, at(-63), at(LEVEL - 2));
  return c;
}

/** `flat` with one voxel in thirty hollow in the three layers under the ground. */
function holed(cx: number): FeatureColumn {
  const c = flat();
  for (let j = at(LEVEL - 3); j < at(LEVEL); j++) if (hash3(7, cx, j, 0) % 30 === 0) c.solid[j] = 0;
  return c;
}

/** Copies of the arrays the step may write. */
const bytes = (c: FeatureColumn) =>
  [c.solid, c.state, c.tags, c.fluid, c.top, c.topFluid].map((a) => a.slice());

/** The first `n` chunks (cx ≥ 0, cz 0) whose draw is under the desert's chance, `flat`'s biome. */
function chunks(n: number): number[] {
  const out: number[] = [];
  for (let cx = 0; out.length < n; cx++) if (lavaLakeDraw(CTX.seed, cx, 0) < LAVA_LAKE_CHANCE.desert) out.push(cx);
  return out;
}
const FORTY = chunks(40);
const CHUNK = FORTY[0]!;

const lay = (c: FeatureColumn, cx = CHUNK, marks: Uint8Array | null = null): boolean =>
  lavaLakeColumn(CTX, { ...c, sample: { cx, cz: 0 } as never }, marks);

/** The indices of the voxels that hold lava. */
function lavaOf(c: FeatureColumn): number[] {
  const out: number[] = [];
  c.fluid.forEach((f, j) => { if (f === LAVA_SOURCE) out.push(j); });
  return out;
}

/** Lava voxels with a side or a floor that would let it out. */
const leaks = (c: FeatureColumn): number[] => lavaOf(c).filter((j) =>
  c.solid[j - 256] !== 1 && c.fluid[j - 256] !== LAVA_SOURCE
  || SIDES.some((d) => c.solid[j + d] !== 1 && c.fluid[j + d] !== LAVA_SOURCE));

describe('lava lakes (SP8b1 §4.7)', () => {
  test('lays a lake: one piece of 16 cells or more in 1 to 14, one to three deep, all sources', () => {
    const c = flat();
    expect(lay(c)).toBe(true);
    const lava = lavaOf(c);
    const cells = lava.filter((j) => j >= at(LEVEL)).map((j) => j - at(LEVEL));
    expect(cells.length).toBeGreaterThanOrEqual(16);
    expect(cells.every((p) => p < 256 && (p & 15) >= 1 && (p & 15) <= 14 && p >> 4 >= 1 && p >> 4 <= 14)).toBe(true);
    expect(c.fluid.every((f) => f === 0 || f === LAVA_SOURCE)).toBe(true);
    expect(lava.every((j) => c.solid[j] === 0 && c.tags[j] === 0)).toBe(true);
    const piece = new Set([cells[0]!]);
    for (const p of piece) for (const d of SIDES) if (cells.includes(p + d)) piece.add(p + d);
    expect(piece.size).toBe(cells.length);
    // Every lava voxel is in one of the cells' columns, which are unbroken from the level down.
    let voxels = 0;
    for (const p of cells) {
      let depth = 0;
      while (c.fluid[at(LEVEL - depth) + p] === LAVA_SOURCE) depth++;
      expect(depth).toBeGreaterThanOrEqual(1);
      expect(depth).toBeLessThanOrEqual(3);
      voxels += depth;
    }
    expect(voxels).toBe(lava.length);
  });

  test('is sealed, over whole ground, over a cave roof and over hollow ground', () => {
    let hollow = 0, deep = 0, roofDeep = 0;
    for (const cx of FORTY) {
      const whole = flat(), roof = roofed(), holes = holed(cx);
      expect(lay(whole, cx)).toBe(true);
      expect(lay(roof, cx)).toBe(true);
      if (lay(holes, cx)) hollow++;
      for (const c of [whole, roof, holes]) expect(leaks(c)).toEqual([]);
      deep += lavaOf(whole).filter((j) => j < at(LEVEL - 1)).length;
      roofDeep += lavaOf(roof).filter((j) => j < at(LEVEL - 1)).length;
    }
    expect(hollow).toBeGreaterThan(20);
    expect(deep).toBeGreaterThan(0);
    expect(roofDeep).toBe(0); // three deep would lie on the cave
  });

  test('opens no air: a voxel that stopped being solid holds lava', () => {
    for (const cx of FORTY) {
      const c = holed(cx), before = c.solid.slice();
      lay(c, cx);
      expect(before.every((s, j) => s === c.solid[j] || (s === 1 && c.fluid[j] === LAVA_SOURCE))).toBe(true);
    }
  });

  test('the tops: the ground is the bed and the fluid the level on its cells, unchanged elsewhere', () => {
    const c = flat();
    lay(c);
    for (let p = 0; p < 256; p++) {
      let top = 319;
      while (c.solid[at(top) + p] === 0) top--;
      expect(c.top[p]).toBe(top);
      const lake = c.fluid[at(LEVEL) + p] === LAVA_SOURCE;
      expect(c.topFluid[p]).toBe(lake ? LEVEL : -65);
      if (!lake) expect(c.top[p]).toBe(LEVEL);
    }
  });

  test('rim and bed are stone or cobblestone, and marked with the lava', () => {
    const seen = new Set<number>();
    for (const cx of FORTY) {
      for (const c of [flat(), holed(cx)]) {
        const before = c.state.slice(), marks = new Uint8Array(VOXELS);
        if (!lay(c, cx, marks)) continue;
        for (const j of lavaOf(c)) {
          expect(marks[j]).toBe(MARK_LAVA_LAKE);
          for (const d of [-256, ...SIDES]) {
            if (c.solid[j + d] === 0) continue;
            seen.add(c.state[j + d]!);
            expect(marks[j + d]).toBe(MARK_LAVA_LAKE);
          }
        }
        expect(before.every((s, j) => s === c.state[j] || (marks[j] === MARK_LAVA_LAKE && c.solid[j] === 1))).toBe(true);
      }
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([STONE, COBBLESTONE].sort((a, b) => a - b));
  });

  test('water two cells from the outline: no lake, and not a byte changed', () => {
    const lake = flat();
    lay(lake);
    const cells = lavaOf(lake).filter((j) => j >= at(LEVEL)).map((j) => j - at(LEVEL));
    /** A position `n` cells from the nearest cell of the lake. */
    const away = (n: number): number => {
      for (let p = 0; p < 256; p++) {
        if (Math.min(...cells.map((q) => Math.max(Math.abs((p & 15) - (q & 15)), Math.abs((p >> 4) - (q >> 4))))) === n) return p;
      }
      throw new Error(`no position ${n} cells away`);
    };
    // On the ground, so the outline is the same one.
    const wet = (n: number): FeatureColumn => {
      const c = flat(), p = away(n);
      c.fluid[at(LEVEL + 1) + p] = WATER_SOURCE;
      c.topFluid[p] = LEVEL + 1;
      return c;
    };
    const c = wet(2), before = bytes(c), marks = new Uint8Array(VOXELS);
    expect(lay(c, CHUNK, marks)).toBe(false);
    expect(bytes(c)).toEqual(before);
    expect(marks.every((m) => m === 0)).toBe(true);
    expect(lay(wet(3))).toBe(true);
  });

  test('the water is looked for from 4 below the level to 2 above', () => {
    const lake = flat();
    lay(lake);
    const cells = lavaOf(lake).filter((j) => j >= at(LEVEL)).map((j) => j - at(LEVEL));
    // Two cells west of the lake's westmost cell, or east of its eastmost: outside it, so the outline stays the same.
    const west = cells.reduce((a, b) => ((b & 15) < (a & 15) ? b : a)), east = cells.reduce((a, b) => ((b & 15) > (a & 15) ? b : a));
    const p = (west & 15) >= 2 ? west - 2 : east + 2;
    expect((p >> 4) === ((west & 15) >= 2 ? west : east) >> 4).toBe(true);
    const laid = [-5, -4, 2, 3].map((dy) => {
      const c = flat(), j = at(LEVEL + dy) + p;
      c.solid[j] = 0;
      c.fluid[j] = WATER_SOURCE;
      c.topFluid[p] = LEVEL + dy;
      return lay(c);
    });
    expect(laid).toEqual([true, false, false, true]);
  });

  test('a level at y −62 or under has none; above it the bedrock stays', () => {
    expect(lay(flat({ level: -62 }))).toBe(false);
    const c = flat({ level: -61 }), bedrock = c.state.slice(0, 256);
    const marks = new Uint8Array(VOXELS);
    expect(lay(c, CHUNK, marks)).toBe(true);
    expect(leaks(c)).toEqual([]);
    expect(c.state.slice(0, 256)).toEqual(bedrock);
    expect(marks.subarray(0, 256).every((m) => m === 0)).toBe(true);
  });

  test('only the five biomes have one, at the centre and at each cell', () => {
    for (const biome of ['plains', 'jagged_peaks', 'snowy_slopes', 'volcano'] as const) {
      for (const cx of FORTY) expect(lay(flat({ biome }), cx)).toBe(false);
    }
    let lakes = 0;
    for (const cx of FORTY) {
      const c = flat();
      for (let p = 0; p < 256; p++) if ((p & 15) >= 8) c.biomes[p] = biomeId('plains');
      if (lay(c, cx)) lakes++;
      expect(lavaOf(c).every((j) => (j & 15) < 8)).toBe(true);
    }
    expect(lakes).toBeGreaterThan(0);
  });

  test('none where it is cold enough for snow, by the height of the ground', () => {
    const { snowline, lapse, lapseBase } = CTX.params.surface;
    expect(lay(flat({ temperature: snowline - 0.01 }))).toBe(false);
    expect(lay(flat({ temperature: snowline }))).toBe(true);
    const level = 180, drop = lapse * (level - lapseBase);
    expect(lay(flat({ level, temperature: snowline + drop - 0.01 }))).toBe(false);
    expect(lay(flat({ level, temperature: snowline + drop + 0.01 }))).toBe(true);
  });

  test('lavaLakes.amount multiplies the chance (§4.9): 0 lays none, and a draw between the chance and twice it has a lake only at 2', () => {
    const by = (amount: number, cx: number, biome: SurfaceBiome = 'desert'): boolean =>
      lavaLakeColumn(ctxFor('42', { lavaLakes: { amount } }), { ...flat({ biome }), sample: { cx, cz: 0 } as never }, null);
    for (const cx of FORTY) expect([cx, by(0, cx), by(1, cx)]).toEqual([cx, false, true]);
    // The stony peaks have the greatest chance of the five.
    for (const biome of ['desert', 'stony_peaks'] as const) {
      const chance = LAVA_LAKE_CHANCE[biome];
      for (let cx = 0, n = 0; n < 10; cx++) {
        const draw = lavaLakeDraw(CTX.seed, cx, 0);
        if (draw < chance || draw >= 2 * chance) continue;
        n++;
        expect([biome, cx, by(1, cx, biome), by(2, cx, biome)]).toEqual([biome, cx, false, true]);
      }
    }
  });

  test('the draw is even and the centres lie in [4, 12)', () => {
    let under = 0;
    for (let i = 0; i < 40_000; i++) if (lavaLakeDraw(CTX.seed, i % 200, Math.floor(i / 200)) < 1 / 51) under++;
    expect(Math.abs(under / 40_000 - 1 / 51)).toBeLessThan(0.002);
    const out = new Float64Array(16);
    for (const cx of FORTY) {
      expect(lavaLakeCentres(CTX.seed, cx, 0, out.fill(-1))).toBe(out);
      expect(out.every((v) => v >= 4 && v < 12)).toBe(true);
      expect(new Set(out).size).toBe(16);
    }
  });

  test('the same column again, after others, gives the same bytes', () => {
    const first = flat();
    lay(first);
    for (const cx of FORTY.slice(1, 8)) lay(holed(cx), cx);
    const again = flat();
    lay(again);
    expect(bytes(again)).toEqual(bytes(first));
  });
});

/** The first three chunks of seed 42 with a lake, by biome, and three of `floating_islands` whose lake lies on an island. */
const SITES: Readonly<Record<'desert' | 'savanna' | 'badlands' | 'windswept_hills' | 'stony_peaks', readonly (readonly [cx: number, cz: number])[]>> = {
  desert: [[-20405, -7174], [-1820, -17320], [-21943, 28983]],
  savanna: [[-12808, -16306], [-22066, -20119], [19138, -11025]],
  badlands: [[-11670, 28528], [10217, -6884], [6366, 28025]],
  windswept_hills: [[-840, -29576], [-19445, -2854], [-17389, -25513]],
  stony_peaks: [[-3212, 16329], [12264, 15170], [11656, -15209]],
};
const ISLAND_SITES = [[-23886, 25643], [-7295, -23875], [-14100, 10493]] as const;

describe('lava lakes in stage T (SP8b1 §4.7)', () => {
  const NEVER = (): boolean => false;
  const ON = ctxFor('42');
  const ISLANDS = resolveProfile('floating_islands');
  const [ISLANDS_ON, ISLANDS_OFF] = [ISLANDS, { ...ISLANDS, lavaLakes: { ...ISLANDS.lavaLakes, amount: 0 } }]
    .map((params) => createGenContext(seedFromInput('42'), params)) as [GenContext, GenContext];

  const proto = (ctx: GenContext, cx: number, cz: number): ColumnView => {
    const store = createStore({ shared: false, maxBlockBytes: 4 << 20, maxByteBytes: 4 << 20 });
    fillColumnT(store, ctx, cx, cz, NEVER);
    return store.proto(cx, cz)!;
  };
  /** The voxel indices of the lake's lava: from the top of its position down, untagged, where a spring's lies buried. */
  const lakeOf = (v: ColumnView): number[] => {
    const out: number[] = [];
    for (let p = 0; p < 256; p++) {
      for (let y = topDownHeightmaps(v, p & 15, p >> 4)[0] - 1; v.fluid(p & 15, y, p >> 4) === LAVA_SOURCE && v.cave(p & 15, y, p >> 4) === 0; y--) out.push(at(y) + p);
    }
    return out;
  };

  test('every site has its lake, and aux A equals a scan from the top on one of each biome and an island', () => {
    for (const list of Object.values(SITES)) for (const [cx, cz] of list) expect([cx, cz, lakeOf(proto(ON, cx, cz)).length > 15]).toEqual([cx, cz, true]);
    const views = [...Object.values(SITES).map((list) => proto(ON, ...list[0]!)), proto(ISLANDS_ON, ...ISLAND_SITES[0])];
    expect(views).toHaveLength(6);
    for (const v of views) {
      expect(lakeOf(v).length).toBeGreaterThan(15);
      const { worldSurfaceWG, oceanFloorWG } = v.aux()!;
      for (let p = 0; p < 256; p++) expect([p, worldSurfaceWG[p], oceanFloorWG[p]]).toEqual([p, ...topDownHeightmaps(v, p & 15, p >> 4)]);
    }
  });

  test('T gives the step its own column\'s temperature: the same lake with the snow line just under its coldest cell, none just over the warmest', () => {
    const [cx, cz] = SITES.windswept_hills[0]!;
    const { lapse, lapseBase } = ON.params.surface;
    const lake = lakeOf(proto(ON, cx, cz));
    const level = lake.reduce((a, j) => Math.max(a, (j >> 8) - 64), -64);
    const s = buildColumnSample(ON, cx, cz, newColumnSample());
    const T = (p: number): number => readField(s, 'T', 16 * cx + (p & 15), 16 * cz + (p >> 4));
    const cells = lake.filter((j) => (j >> 8) - 64 === level).map((j) => j & 255);
    const coldest = Math.min(...cells.map((p) => tEff(T(p), level, lapse, lapseBase)));
    // Over every position and without the height term, so that no other outline finds a warm place.
    const warmest = Math.max(...Array.from({ length: 256 }, (_, p) => T(p)));
    // The parameter takes hundredths.
    const at100 = (n: number): number[] => lakeOf(proto(ctxFor('42', { surface: { snowline: n / 100 } }), cx, cz));
    expect(at100(Math.floor(100 * coldest))).toEqual(lake);
    expect(at100(Math.ceil(100 * warmest))).toEqual([]);
    expect(Math.ceil(100 * warmest) - Math.floor(100 * coldest)).toBeLessThan(10);
  });

  test.each(ISLAND_SITES)('on the island at (%i, %i): sealed after D, and no lava runs that does not with lakes off (Review Focus 4)', (cx, cz) => {
    const [on, off] = [ISLANDS_ON, ISLANDS_OFF].map((ctx) => {
      const store = createStore({ shared: false });
      genRegionInProcess(store, ctx, cx - 2, cz - 2, 5, 5);
      expect(fillColumnD(store, ctx, cx, cz, NEVER)).toBe(true);
      return store;
    }) as [VoxelStore, VoxelStore];
    const lake = lakeOf(on.proto(cx, cz)!), v = on.final(cx, cz)!, was = off.final(cx, cz)!;
    expect(lake.length).toBeGreaterThan(15);
    // An island: under the ground that holds the lake there is air again, far over the land.
    let under = (lake[0]! >> 8) - 64;
    while (v.block(lake[0]! & 15, under, (lake[0]! >> 4) & 15) !== AIR || v.fluid(lake[0]! & 15, under, (lake[0]! >> 4) & 15) === LAVA_SOURCE) under--;
    expect(under).toBeGreaterThanOrEqual(ISLAND_RUN_MIN_BOTTOM - 1);
    const inLake = new Set(lake), leaks: string[] = [], runs: string[] = [];
    for (const j of lake) {
      const x = j & 15, y = (j >> 8) - 64, z = (j >> 4) & 15;
      expect(v.fluid(x, y, z)).toBe(LAVA_SOURCE);
      for (const [dx, dy, dz] of [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] as const) {
        if (v.block(x + dx, y + dy, z + dz) === AIR && !inLake.has(at(y + dy) + 16 * (z + dz) + x + dx)) leaks.push(`(${x}, ${y}, ${z}) to (${dx}, ${dy}, ${dz})`);
      }
    }
    for (let j = 0; j < VOXELS; j++) {
      const p = [j & 15, (j >> 8) - 64, (j >> 4) & 15] as const;
      if (fluidType(v.fluid(...p)) === FLUID_LAVA && !inLake.has(j) && fluidType(was.fluid(...p)) !== FLUID_LAVA) runs.push(p.join(', '));
    }
    expect([leaks, runs]).toEqual([[], []]);
  });

  test('the spawn lies on cell 0 of its chunk, outside the cells 1 to 14 that a lake can take', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { x, z } = findSpawn(ctxFor(String(seed)));
      expect([seed, x & 15, z & 15]).toEqual([seed, 0, 0]);
    }
  });
});

describe('lavaLakes.amount in U2 (SP8b1 §4.9, §9)', () => {
  test('is live on its pinned column, in 24 checks or fewer: the chunk\'s draw lies between the chances at 0.85 and 1.15 of the biome at a centre', () => {
    const path = 'lavaLakes.amount';
    const [cx, cz] = [-11760, -5883];
    const via = `feature witness column (${cx}, ${cz})`;
    const w = featureWitness(CTX, path);
    expect([w.via, w.draws <= 4096, w.checks >= 1 && w.checks <= 24]).toEqual([via, true, true]);
    // The class columns are passed by, the witness itself among them.
    expect(leafLiveness(CTX, path, [{ cx, cz, cls: 'land' }])).toEqual({ path, live: true, via, cls: null });
    const draw = lavaLakeDraw(CTX.seed, cx, cz), centres = lavaLakeCentres(CTX.seed, cx, cz, new Float64Array(16));
    const s = buildColumnSample(CTX, cx, cz, newColumnSample());
    const near = Array.from({ length: 8 }, (_, k) => {
      const biome = biomeName(readBiome(s, CTX, 16 * cx + Math.floor(centres[2 * k]!), 16 * cz + Math.floor(centres[2 * k + 1]!)));
      const chance = (LAVA_LAKE_CHANCE as Readonly<Record<string, number>>)[biome] ?? 0;
      return draw >= 0.85 * chance && draw < 1.15 * chance;
    });
    expect(near).toContain(true);
  });
});
