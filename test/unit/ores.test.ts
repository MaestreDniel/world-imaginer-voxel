/**
 * The ore veins (SP8b1 spec §4.1, §4.2): `oresColumn` against `referenceOres`, a reading of §4.2 written here that asks
 * every vein of the 3 × 3 sources at every voxel with no bounding box, then the order of columns, the rock replaced, the
 * hot rule, the even spread of the centres, the shares of a try and the parameters. Then U2's verdicts on their leaves.
 */
import { describe, expect, test } from 'vitest';
import { deriveSeed, hash2, hash3 } from '../../src/core/hash';
import { DEFAULTS } from '../../src/core/params/defaults';
import { HOT_BIOMES, ORE_AMOUNTS, ORE_NAMES, ORE_ROWS, type OreRow } from '../../src/core/params/featureTables';
import { Xoshiro128 } from '../../src/core/rng';
import { seedFromInput } from '../../src/core/seed';
import { biomeName, SURFACE_BIOMES } from '../../src/gen/biomes/registry';
import { buildColumnSample, newColumnSample, readBiome } from '../../src/gen/column/columnStage';
import type { GenContext } from '../../src/gen/context';
import { DEEPSLATE_ORES, hotMask, orePlan, orePlanOf, oresColumn, STONE_ORES } from '../../src/gen/features/ores';
import { featureWitness, leafLiveness } from '../../src/metrics/liveness';
import { fillColumnT } from '../../src/metrics/region';
import { DEEPSLATE, GRAVEL, REGISTRY, STONE } from '../../src/world/blocks/index';
import { createStore } from '../../src/world/store/store';
import { ctxFor } from '../harness/gen';
import { chiSquareP } from '../harness/stats';
import { FEATURE_LEAVES } from './fixtures/liveness';

const VOXELS = 98304;
const ABYSS = REGISTRY.parseStateKey('abyss_stone');
const SOLID = new Uint8Array(VOXELS).fill(1);
const HOT = new Uint8Array(256).fill(1);
const COLD = new Uint8Array(256);
const RUBY = ORE_ROWS.findIndex((r) => r.name === 'ruby') + 1;
/** A column of solid `state`. */
const rock = (state: number): Uint16Array => new Uint16Array(VOXELS).fill(state);

/** Vein tries a chunk at amount 1, ruby's hot ones included (they come last in its row). */
const triesOf = (row: OreRow): number => ORE_AMOUNTS.tries[row.name] + (row.name === 'ruby' ? ORE_AMOUNTS.tries.ruby_hot : 0);

/** The nine draws of a vein (§4.2): x, z and the two of the height, then the axis, the elongation and the size. */
interface Vein {
  readonly x: number; readonly y: number; readonly z: number;
  readonly ax: number; readonly ay: number; readonly az: number;
  readonly el: number; readonly size: number;
}

function drawVein(rng: Xoshiro128, row: OreRow, cx: number, cz: number): Vein {
  const x = 16 * (cx + rng.nextFloat()), z = 16 * (cz + rng.nextFloat());
  const y = row.lo + ((row.hi - row.lo) * (rng.nextFloat() + rng.nextFloat())) / 2;
  const ax = 2 * rng.nextFloat() - 1, ay = 2 * rng.nextFloat() - 1, az = 2 * rng.nextFloat() - 1;
  return { x, y, z, ax, ay, az, el: 1.2 + 1.4 * rng.nextFloat(), size: 0.85 + 0.3 * rng.nextFloat() };
}

/**
 * The first `limit` voxels of column (cx, cz) of solid `state` under hot land, from §4.2 alone: for every voxel, every
 * vein in the order row, source z, source x, try; the first whose rough ellipsoid holds the voxel's centre wins.
 */
function referenceOres(seedText: string, cx: number, cz: number, state: number, limit: number): Uint16Array {
  const seed = seedFromInput(seedText);
  const edge = deriveSeed(seed, 'ores.edge');
  const ores = state === STONE ? STONE_ORES : DEEPSLATE_ORES;
  // Per vein: centre, unit axis, 1 / a² along it, 1 / r² across it, the ore's state.
  const veins: number[] = [];
  for (const row of ORE_ROWS) {
    const rng0 = deriveSeed(seed, `ores.${row.name}`);
    for (let sz = cz - 1; sz <= cz + 1; sz++) {
      for (let sx = cx - 1; sx <= cx + 1; sx++) {
        const rng = new Xoshiro128(hash2(rng0, sx, sz));
        for (let t = 0; t < triesOf(row); t++) {
          const v = drawVein(rng, row, sx, sz);
          const len = Math.hypot(v.ax, v.ay, v.az);
          const [ux, uy, uz] = len < 0.01 ? [1, 0, 0] : [v.ax / len, v.ay / len, v.az / len];
          // 4/3·π·r³·el is the row's mean size, r scaled by the size draw.
          const r = v.size * Math.cbrt((3 * row.size) / (4 * Math.PI * v.el)), a = r * v.el;
          veins.push(v.x, v.y, v.z, ux!, uy!, uz!, 1 / (a * a), 1 / (r * r), ores[ORE_NAMES.indexOf(row.ore)]!);
        }
      }
    }
  }
  const V = Float64Array.from(veins);
  const out = new Uint16Array(limit).fill(state);
  for (let j = 256; j < limit; j++) { // y −64 is bedrock
    const x = 16 * cx + (j & 15), y = (j >> 8) - 64, z = 16 * cz + ((j >> 4) & 15);
    const bound = 0.7 + 0.6 * (hash3(edge, x, j >> 8, z) / 4294967296); // the hash counts y from the world's floor
    for (let k = 0; k < V.length; k += 9) {
      const dx = x + 0.5 - V[k]!, dy = y + 0.5 - V[k + 1]!, dz = z + 0.5 - V[k + 2]!;
      const u = dx * V[k + 3]! + dy * V[k + 4]! + dz * V[k + 5]!;
      if (u * u * V[k + 6]! + (dx * dx + dy * dy + dz * dz - u * u) * V[k + 7]! <= bound) { out[j] = V[k + 8]!; break; }
    }
  }
  return out;
}

const PLAN = orePlan(seedFromInput('42'), ORE_AMOUNTS);
const run = (cx: number, cz: number, state: Uint16Array, solid = SOLID, hot = HOT, marks: Uint8Array | null = null) =>
  { oresColumn(PLAN, cx, cz, solid, state, hot, marks); return state; };

/** The blocks of column (0, 0) as stage T leaves them. */
function blocksOfT(ctx: GenContext): Uint16Array {
  const store = createStore({ shared: false, maxBlockBytes: 4 << 20, maxByteBytes: 4 << 20 });
  fillColumnT(store, ctx, 0, 0, () => false);
  const v = store.proto(0, 0)!;
  return Uint16Array.from({ length: VOXELS }, (_, j) => v.block(j & 15, (j >> 8) - 64, (j >> 4) & 15));
}

describe('ore veins (SP8b1 §4.1, §4.2)', () => {
  test('ORE_ROWS holds the design\'s table', () => expect(ORE_ROWS.map((r) => [r.name, r.ore, r.size, r.lo, r.hi])).toEqual([
    ['coal', 'coal', 14, 0, 160], ['iron', 'iron', 8, -40, 56], ['iron_upper', 'iron', 8, 64, 288], ['copper', 'copper', 10, -8, 88],
    ['gold', 'gold', 7, -64, 0], ['lapis', 'lapis', 6, -32, 0], ['diamond', 'diamond', 5, -112, 0], ['ruby', 'ruby', 4, 4, 36]]));

  // A box that reaches only 0.7 of a vein's long half-axis on any one of its six sides changes voxels in both columns.
  test.each([[0, 0], [-7, 1200]])('column (%i, %i) equals the reference without a bounding box, below y 96', (cx, cz) => {
    const limit = 256 * 160;
    expect(run(cx, cz, rock(STONE)).subarray(0, limit)).toEqual(referenceOres('42', cx, cz, STONE, limit));
  });

  test('any order of columns gives the same bytes', () => {
    const at = [[0, 0], [1, 0], [0, 1], [1, 1]] as const;
    const once = at.map(([x, z]) => run(x, z, rock(STONE)));
    [...at.entries()].reverse().forEach(([k, [x, z]]) => expect(run(x, z, rock(STONE))).toEqual(once[k]));
  });

  test('only solid stone and deepslate change, each to its own variant', () => {
    const state = rock(STONE), solid = SOLID.slice();
    for (let j = 0; j < state.length; j++) { state[j] = [STONE, DEEPSLATE, GRAVEL, ABYSS][j % 4]!; if (j % 3 === 0) solid[j] = 0; }
    const before = state.slice(), marks = new Uint8Array(98304);
    run(3, -5, state, solid, HOT, marks);
    let n = 0;
    for (let j = 0; j < state.length; j++) {
      if (state[j] === before[j]) { expect(marks[j]).toBe(0); continue; }
      n++;
      const list = before[j] === STONE ? STONE_ORES : before[j] === DEEPSLATE ? DEEPSLATE_ORES : [];
      expect(solid[j]).toBe(1);
      expect(state[j]).toBe(list[ORE_NAMES.indexOf(ORE_ROWS[marks[j]! - 1]!.ore)]);
    }
    expect(n).toBeGreaterThan(50);
  });

  test('ruby\'s hot tries place under hot land only, by the position of the voxel', () => {
    const half = new Uint8Array(256).fill(1, 0, 128);
    const marksOf = (cx: number, cz: number, hot: typeof HOT): Uint8Array => {
      const marks = new Uint8Array(VOXELS);
      run(cx, cz, rock(STONE), SOLID, hot, marks);
      return marks;
    };
    let cold = 0, warm = 0, lost = 0, wrong = 0;
    for (let c = 0; c < 64; c++) {
      const cx = c % 8, cz = c >> 3;
      const mc = marksOf(cx, cz, COLD), mh = marksOf(cx, cz, HOT), mm = marksOf(cx, cz, half);
      for (let j = 0; j < VOXELS; j++) {
        if (mc[j] === RUBY) { cold++; if (mh[j] !== RUBY) lost++; }
        if (mh[j] === RUBY) warm++;
        // Outside the mask the column is the cold one, inside it the hot one.
        if (mm[j] !== (half[j & 255] === 1 ? mh : mc)[j]) wrong++;
      }
    }
    expect(lost).toBe(0);
    expect(wrong).toBe(0);
    expect(cold).toBeGreaterThan(0);
    expect(cold).toBeLessThan(warm);
  });

  test('the centres of 200 × 200 chunks spread evenly over x and z mod 16, and over y mod 16 as the row\'s triangle does', () => {
    const seed = seedFromInput('42');
    for (const row of ORE_ROWS) {
      const X = new Float64Array(16), Y = new Float64Array(16), Z = new Float64Array(16), P = new Float64Array(16);
      // The triangle's share below y, then of each voxel from y −63 (under it is bedrock) by its residue.
      const below = (y: number): number => {
        const t = Math.min(1, Math.max(0, (y - row.lo) / (row.hi - row.lo)));
        return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
      };
      for (let y = Math.max(row.lo, -63); y < row.hi; y++) P[y & 15]! += (below(y + 1) - below(y)) / (1 - below(-63));
      const rowSeed = deriveSeed(seed, `ores.${row.name}`);
      for (let cz = -100; cz < 100; cz++) {
        for (let cx = -100; cx < 100; cx++) {
          const rng = new Xoshiro128(hash2(rowSeed, cx, cz));
          for (let t = 0; t < triesOf(row); t++) {
            const v = drawVein(rng, row, cx, cz);
            X[Math.floor(v.x) & 15]!++;
            Z[Math.floor(v.z) & 15]!++;
            if (v.y >= -63) Y[Math.floor(v.y) & 15]!++;
          }
        }
      }
      const p = (seen: Float64Array, share: (k: number) => number): number => {
        const n = seen.reduce((a, b) => a + b, 0);
        return chiSquareP(seen.reduce((s, o, k) => s + (o - n * share(k)) ** 2 / (n * share(k)), 0), 15);
      };
      expect(p(X, () => 1 / 16), `${row.name} x`).toBeGreaterThanOrEqual(0.001);
      expect(p(Z, () => 1 / 16), `${row.name} z`).toBeGreaterThanOrEqual(0.001);
      expect(p(Y, (k) => P[k]!), `${row.name} y`).toBeGreaterThanOrEqual(0.001);
    }
  });

  test('amount 0 places nothing, and half the amount half the voxels', () => {
    const placed = (amount: number, columns: number): number => {
      const plan = orePlan(seedFromInput('42'), { ...ORE_AMOUNTS, amount });
      const state = rock(STONE);
      let n = 0;
      for (let c = 0; c < columns; c++) {
        state.fill(STONE);
        oresColumn(plan, c % 20, Math.floor(c / 20), SOLID, state, HOT, null);
        for (let j = 0; j < VOXELS; j++) if (state[j] !== STONE) n++;
      }
      return n;
    };
    expect(placed(0, 20)).toBe(0);
    const share = placed(0.5, 400) / placed(1, 400);
    expect(share).toBeGreaterThan(0.45);
    expect(share).toBeLessThan(0.55);
  });

  test('hotMask marks the hot biomes, and a context keeps its plan', () => {
    const biomes = Uint8Array.from({ length: 256 }, (_, p) => p % SURFACE_BIOMES.length);
    const mask = new Uint8Array(256).fill(7);
    expect(hotMask(biomes, mask)).toBe(mask);
    expect([...mask]).toEqual([...biomes].map((b) => ((HOT_BIOMES as readonly string[]).includes(biomeName(b)) ? 1 : 0)));
    const ctx = ctxFor('42');
    expect(orePlanOf(ctx)).toBe(orePlanOf(ctx));
    expect(orePlanOf(ctx)).toEqual(PLAN);
  });

  test('ores.amount and ores.tries.* (§4.9): the defaults are the table, 0 is the column without ores, 0.5 places fewer than 1', () => {
    expect(DEFAULTS.ores).toEqual(ORE_AMOUNTS);
    const at = (ores: object): Uint16Array => blocksOfT(ctxFor('42', { ores }));
    const isOre = (b: number): boolean => STONE_ORES.includes(b) || DEEPSLATE_ORES.includes(b);
    const none = at({ amount: 0 });
    expect(none.some(isOre)).toBe(false);
    expect(none, 'amount 0 against every number of tries at 0').toEqual(at({ tries: Object.fromEntries(Object.keys(ORE_AMOUNTS.tries).map((k) => [k, 0])) }));
    expect(at({}).some(isOre)).toBe(true);
    const placed = (ores: object): number => {
      const plan = orePlanOf(ctxFor('42', { ores })), state = rock(STONE);
      let n = 0;
      for (let c = 0; c < 64; c++) {
        oresColumn(plan, c % 8, c >> 3, SOLID, state.fill(STONE), COLD, null);
        for (let j = 0; j < VOXELS; j++) if (state[j] !== STONE) n++;
      }
      return n;
    };
    const half = placed({ amount: 0.5 }), whole = placed({ amount: 1 });
    expect(half).toBeGreaterThan(0);
    expect(half).toBeLessThan(whole);
    const gold = ORE_ROWS.findIndex((r) => r.name === 'gold');
    expect(orePlanOf(ctxFor('42', { ores: { tries: { gold: 0 } } })).rows.map((r) => r.tries)).toEqual(PLAN.rows.map((r, k) => (k === gold ? 0 : r.tries)));
  });
});

/** Each ore leaf's witness column at seed 42 (Task 22b), searched with no class column. */
const WITNESS: Readonly<Record<string, readonly [cx: number, cz: number]>> = {
  'ores.amount': [-30293, 19904], 'ores.tries.coal': [-30293, 19904], 'ores.tries.iron': [-30293, 19904],
  'ores.tries.iron_upper': [-25912, -12610], 'ores.tries.copper': [-30293, 19904], 'ores.tries.gold': [-30293, 19904],
  'ores.tries.lapis': [-30293, 19904], 'ores.tries.diamond': [-30293, 19904], 'ores.tries.ruby': [14238, 4712],
  'ores.tries.ruby_hot': [-6170, -20271],
};

describe('the ores\' leaves in U2 (SP8b1 §4.9, §9)', () => {
  const CTX = ctxFor('42');
  const ROWS = Object.entries(WITNESS).map(([path, [cx, cz]]) => ({ path, cx, cz, via: `feature witness column (${cx}, ${cz})` }));

  test('each of the ten is live on its pinned column, in 24 checks or fewer', () => {
    expect([...Object.keys(WITNESS), 'lavaLakes.amount']).toEqual([...FEATURE_LEAVES]);
    for (const { path, via } of ROWS) {
      const w = featureWitness(CTX, path);
      expect([path, w.via, w.draws <= 4096, w.checks >= 1 && w.checks <= 24]).toEqual([path, via, true, true]);
      expect(leafLiveness(CTX, path, [])).toEqual({ path, live: true, via, cls: null });
    }
    expect(() => featureWitness(CTX, 'springs.water.tries')).toThrow('not a leaf of the ores or the lava lakes');
  });

  test('the class columns come first, but for ruby and the mountain iron, whose witnesses lie in badlands and on high ground', () => {
    const sited = ['ores.tries.iron_upper', 'ores.tries.ruby', 'ores.tries.ruby_hot'];
    for (const { path, cx, cz, via } of ROWS) {
      // The witness itself, offered as a class column.
      const r = leafLiveness(CTX, path, [{ cx, cz, cls: 'land' }]);
      if (!sited.includes(path)) {
        expect(r).toEqual({ path, live: true, via: `land column (${cx}, ${cz})`, cls: 'land' });
        continue;
      }
      expect(r).toEqual({ path, live: true, via, cls: null });
      const s = buildColumnSample(CTX, cx, cz, newColumnSample());
      if (path === 'ores.tries.iron_upper') expect(Math.max(...s.f.offset)).toBeGreaterThanOrEqual(110);
      else expect([path, biomeName(readBiome(s, CTX, 16 * cx + 8, 16 * cz + 8))]).toEqual([path, 'badlands']);
    }
  });

  test('a skipped column is not the witness', () => {
    const [cx, cz] = WITNESS['ores.amount']!;
    const w = featureWitness(CTX, 'ores.amount', [{ cx, cz, cls: 'land' }]);
    expect(w.via).toMatch(/^feature witness column/);
    expect(w.via).not.toBe(`feature witness column (${cx}, ${cz})`);
  });
});
