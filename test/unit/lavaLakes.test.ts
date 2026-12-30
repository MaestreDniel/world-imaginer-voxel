/**
 * The lava-lake step (SP8b1 spec §4.7) on columns made by hand: what a lake holds, that it is sealed, opens no air and
 * leaves the tops right, where none is laid, and the draws that `lavaLakeDraw` and `lavaLakeCentres` share with it.
 */
import { describe, expect, test } from 'vitest';
import { hash3 } from '../../src/core/hash';
import { MARK_LAVA_LAKE } from '../../src/core/params/featureTables';
import { biomeId, type SurfaceBiome } from '../../src/gen/biomes/registry';
import type { FeatureColumn } from '../../src/gen/features/column';
import { lavaLakeCentres, lavaLakeColumn, lavaLakeDraw } from '../../src/gen/fluids/lavaLakes';
import { LAVA_SOURCE, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { COBBLESTONE, SAND, STONE } from '../../src/world/blocks/index';
import { ctxFor } from '../harness/gen';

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

/** The first `n` chunks (cx ≥ 0, cz 0) whose draw is under the savanna's chance, so under the desert's too. */
function chunks(n: number): number[] {
  const out: number[] = [];
  for (let cx = 0; out.length < n; cx++) if (lavaLakeDraw(CTX.seed, cx, 0) < 1 / 57) out.push(cx);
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
