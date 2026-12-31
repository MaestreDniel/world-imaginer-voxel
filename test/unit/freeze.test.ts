/**
 * Ice in D (SP8b1 spec §4.4): the rule `freezes` at its limits; `writeTint`'s temperatures; the `freeze` step on generated
 * columns of seed 42 (a sea, a river, two lakes, and a sea column that the snow line crosses) and on hand-built ones,
 * against the rule read voxel by voxel here and against the slow reference (`referenceDecorate`); the option off; and a
 * column made again under a player's build (Review Focus 2). The cases that need the contact rock are tests of their own,
 * named "contact …".
 */
import { describe, expect, test } from 'vitest';
import { MIN_Y, SETTLE_RADIUS } from '../../src/core/constants';
import { deriveSeed, fnv1a64Bytes, hash2, hex64 } from '../../src/core/hash';
import { buildColumnSample, newColumnSample, readField } from '../../src/gen/column/columnStage';
import { writeTint } from '../../src/gen/column/tintSampler';
import type { GenContext } from '../../src/gen/context';
import { freezes } from '../../src/gen/features/freeze';
import { seedSectionsOf } from '../../src/gen/fluids/settle';
import { settleFarOf } from '../../src/gen/fluids/springs';
import { decorateStatsInto } from '../../src/gen/pipeline/decorateStage';
import { tEff } from '../../src/gen/surface/scan';
import { fillColumnD, fillColumnT } from '../../src/metrics/region';
import { entryFor } from '../../src/sim/edits';
import { NO_ENTRY } from '../../src/sim/diffStore';
import { LAVA_SOURCE, NO_FLUID, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { isPassable } from '../../src/world/blocks/fluidRules';
import { AIR, COBBLESTONE, ICE, OBSIDIAN, STONE } from '../../src/world/blocks/index';
import type { ColumnDiff } from '../../src/world/store/api';
import { STATUS_PROTO } from '../../src/world/store/columnTable';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import { ctxFor } from '../harness/gen';
import { referenceDecorate, referenceSettleKey } from '../harness/refs';
import { regionView } from '../harness/regionView';

const MiB = 1 << 20;
const NEVER = (): boolean => false;
const R = SETTLE_RADIUS;
const VOXELS = 98304;
const SNOWLINE = -0.6;

const ctxOff = ctxFor('42', {}, {});
const ctxIce = ctxFor('42', {}, { ice: true });
const ctxBoth = ctxFor('42', {}, { ice: true, contacts: true });

const SITES = {
  sea: [170, -185], river: [68, -441], 'lake A': [144, 422], 'lake B': [145, 456], edge: [185, -190],
} as const;
type Site = keyof typeof SITES;
const NAMES = Object.keys(SITES) as Site[];
const LAKES: readonly Site[] = ['lake A', 'lake B'];
/** The plan's four; `edge` is the column that the snow line crosses. */
const FOUR: readonly Site[] = ['sea', 'river', ...LAKES];

const indexOf = (lx: number, y: number, lz: number): number => (((y - MIN_Y) << 8) | (lz << 4) | lx);
const yOf = (i: number): number => (i >> 8) + MIN_Y;

/** A column's values, `state << 8 | fluid` by voxel index. */
function valuesOf(s: VoxelStore, which: 'final' | 'generated' | 'proto', cx: number, cz: number): Uint32Array {
  const v = s[which](cx, cz)!;
  const out = new Uint32Array(VOXELS);
  for (let sy = 0; sy < 24; sy++) {
    const b = v.sectionBlocks(sy);
    const f = v.sectionFluid(sy);
    for (let i = 0; i < 4096; i++) out[4096 * sy + i] = ((typeof b === 'number' ? b : b[i]!) << 8) | (typeof f === 'number' ? f : f[i]!);
  }
  return out;
}

const DRY_AIR = (AIR << 8) | NO_FLUID;
const SOURCE = (AIR << 8) | WATER_SOURCE;
const FROZEN = (ICE << 8) | NO_FLUID;

/** The index of the highest voxel of position `p` that is not dry air. */
function topOf(values: Uint32Array, p: number): number {
  let i = VOXELS - 256 + p;
  while (values[i] === DRY_AIR) i -= 256;
  return i;
}

/** The first differences between two columns' values, as text. */
function differing(got: Uint32Array, want: Uint32Array): string[] {
  const out: string[] = [];
  for (let i = 0; i < VOXELS && out.length < 12; i++) {
    if (got[i] !== want[i]) out.push(`(${i & 15}, ${yOf(i)}, ${(i >> 4) & 15}): ${got[i]}, not ${want[i]}`);
  }
  return out;
}

interface Decorated {
  readonly proto: Uint32Array;
  readonly final: Uint32Array;
  readonly generated: Uint32Array;
  readonly worldSurface: Int16Array;
  readonly motionBlocking: Int16Array;
  /** Aux A's 4,096 bytes. */
  readonly aux: Uint8Array;
  /** `decorateStatsInto`'s [8], [9] and [10]. */
  readonly rocks: number;
  readonly ice: number;
  readonly open: number;
}

/** D of column (cx, cz) of `s`, its settle window at Proto, and what it wrote. */
function decorate(s: VoxelStore, ctx: GenContext, cx: number, cz: number, diff: ColumnDiff | null = null): Decorated {
  expect(fillColumnD(s, ctx, cx, cz, NEVER, diff)).toBe(true);
  const stats = new Int32Array(11);
  decorateStatsInto(stats);
  const a = s.final(cx, cz)!.aux()!;
  return {
    proto: valuesOf(s, 'proto', cx, cz), final: valuesOf(s, 'final', cx, cz), generated: valuesOf(s, 'generated', cx, cz),
    worldSurface: a.worldSurface.slice(), motionBlocking: a.motionBlocking.slice(),
    aux: new Uint8Array(a.worldSurfaceWG.buffer, a.worldSurfaceWG.byteOffset, 4096).slice(),
    rocks: stats[8]!, ice: stats[9]!, open: stats[10]!,
  };
}

/** T of the settle window round (cx, cz), `east` more columns to +x. No option of this file changes T. */
function terrain(ctx: GenContext, cx: number, cz: number, east = 0): VoxelStore {
  const s = createStore({ shared: false, maxBlockBytes: 32 * MiB, maxByteBytes: 32 * MiB });
  for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R + east; dx++) expect(fillColumnT(s, ctx, cx + dx, cz + dz, NEVER)).toBe(true);
  return s;
}

const stores = new Map<Site, VoxelStore>();
/** D of a site's column under `ctx`, on the site's one store: a column already decorated is freed and made again first. */
function atSite(site: Site, ctx: GenContext, diff: ColumnDiff | null = null): Decorated {
  const [cx, cz] = SITES[site];
  let s = stores.get(site);
  if (s === undefined) stores.set(site, s = terrain(ctxOff, cx, cz));
  if (s.table.status(s.table.find(cx, cz)) !== STATUS_PROTO) {
    s.freeColumn(cx, cz);
    expect(fillColumnT(s, ctx, cx, cz, NEVER)).toBe(true);
  }
  return decorate(s, ctx, cx, cz, diff);
}

/** T_eff, the patch noise and the hash of position p of column (cx, cz) at height y, read apart from D. */
function rulesInputs(ctx: GenContext, cx: number, cz: number): (p: number, y: number) => readonly [tEff: number, patch: number, hash: number] {
  const sample = buildColumnSample(ctx, cx, cz, newColumnSample());
  const { lapse, lapseBase } = ctx.params.surface;
  const patch = ctx.noise.get('surface.noises.patch')!;
  const seed = deriveSeed(ctx.seed, 'freeze');
  return (p, y) => {
    const x = 16 * cx + (p & 15);
    const z = 16 * cz + (p >> 4);
    return [tEff(readField(sample, 'T', x, z), y, lapse, lapseBase), patch.z2(x, z), hash2(seed, x, z) * 2 ** -32];
  };
}

/** Whether a dry voxel that fluid can enter lies below or beside voxel `i` of column (cx, cz), in the protos of `s`. */
function openInProtos(s: VoxelStore, cx: number, cz: number, i: number): boolean {
  const [x, y, z] = [16 * cx + (i & 15), yOf(i), 16 * cz + ((i >> 4) & 15)];
  return ([[0, -1, 0], [-1, 0, 0], [1, 0, 0], [0, 0, -1], [0, 0, 1]] as const).some(([dx, dy, dz]) => {
    const v = s.proto((x + dx) >> 4, (z + dz) >> 4)!;
    const [lx, lz] = [(x + dx) & 15, (z + dz) & 15];
    return isPassable(v.block(lx, y + dy, lz)) && v.fluid(lx, y + dy, lz) === NO_FLUID;
  });
}

/** Where D's column is not `referenceDecorate`'s. */
function againstReference(s: VoxelStore, d: Decorated, ctx: GenContext, cx: number, cz: number): string[] {
  const view = regionView(s, cx - R, cz - R, 2 * R + 1, 2 * R + 1);
  const box = { x0: 16 * cx, z0: 16 * cz, x1: 16 * cx + 16, z1: 16 * cz + 16 };
  const ref = referenceDecorate(view, box, ctx.options, null, settleFarOf(ctx), ctx);
  const want = d.proto.map((v, i) => {
    const k = referenceSettleKey(view, box.x0 + (i & 15), yOf(i), box.z0 + ((i >> 4) & 15));
    return ((ref.blocks.get(k) ?? v >> 8) << 8) | (ref.bytes.get(k) ?? v & 255);
  });
  return differing(d.final, want);
}

describe('freezes (SP8b1 spec §4.4): the rule, snow line −0.6', () => {
  test.each([
    [-0.625, 1, 0.999], [-0.601, -1, 0], [-0.62, 1, 0.5], [-0.61, 0, 0.5],
  ])('T_eff %f, patch %f, hash %f: ice', (t, patch, hash) => {
    expect(freezes(t, SNOWLINE, patch, hash)).toBe(true);
  });
  test.each([
    [-0.6, -1, 0], [-0.5, -1, 0], [-0.601, 1, 0.5], [-0.609, 0, 0.5],
  ])('T_eff %f, patch %f, hash %f: open', (t, patch, hash) => {
    expect(freezes(t, SNOWLINE, patch, hash)).toBe(false);
  });
});

test("writeTint's temperatures are the column sample's, as doubles, and the tint bytes are the same without them", () => {
  const [cx, cz] = SITES.edge;
  const [plain, withT] = [new Uint8Array(768), new Uint8Array(768)];
  const temperature = new Float64Array(256);
  writeTint(ctxIce, cx, cz, plain);
  writeTint(ctxIce, cx, cz, withT, temperature);
  expect(withT).toEqual(plain);
  const sample = buildColumnSample(ctxIce, cx, cz, newColumnSample());
  expect([...temperature]).toEqual(Array.from({ length: 256 }, (_, p) => readField(sample, 'T', 16 * cx + (p & 15), 16 * cz + (p >> 4))));
});

describe("D's ice on generated columns", () => {
  test('the sea: the whole column is ice at y 63 and nowhere else, dry, and the generated layers say the same', () => {
    const d = atSite('sea', ctxIce);
    const ice: number[] = [];
    for (let i = 0; i < VOXELS; i++) if (d.final[i]! >> 8 === ICE) ice.push(i);
    expect(ice).toEqual(Array.from({ length: 256 }, (_, p) => indexOf(0, 63, 0) + p));
    for (const i of ice) expect([d.final[i], d.generated[i]]).toEqual([FROZEN, FROZEN]);
    expect(differing(d.generated, d.final)).toEqual([]);
    expect([d.ice, d.open]).toEqual([256, 0]);
  });

  test.each(NAMES)('%s: ice is a source of T under dry air, colder than the snow line; a cold source left open feeds a dry side', (site) => {
    const [cx, cz] = SITES[site];
    const d = atSite(site, ctxIce);
    const s = stores.get(site)!;
    const inputs = rulesInputs(ctxIce, cx, cz);
    let ice = 0;
    let open = 0;
    for (let i = 0; i < VOXELS; i++) if (d.final[i]! >> 8 === ICE) ice++;
    for (let p = 0; p < 256; p++) {
      const i = topOf(d.final, p);
      const y = yOf(i);
      const [t, patch, hash] = inputs(p, y);
      if (d.final[i] === FROZEN) {
        ice--;
        expect(d.proto[i], `the proto under the ice at (${p & 15}, ${y}, ${p >> 4})`).toBe(SOURCE);
        expect(t).toBeLessThan(SNOWLINE);
        expect(freezes(t, SNOWLINE, patch, hash)).toBe(true);
        expect(openInProtos(s, cx, cz, i)).toBe(false);
        expect([d.worldSurface[p], d.motionBlocking[p]]).toEqual([y + 1, y + 1]);
      } else if (d.final[i] === SOURCE && d.proto[i] === SOURCE && freezes(t, SNOWLINE, patch, hash)) {
        open++;
        expect(openInProtos(s, cx, cz, i), `the source left at (${p & 15}, ${y}, ${p >> 4})`).toBe(true);
      }
    }
    expect(ice, 'ice that is not the top of its position').toBe(0);
    expect(d.ice).toBeGreaterThan(0);
    expect(d.open).toBe(open);
  });

  test('over the two lakes some sources are left open to feed their streams', () => {
    expect(LAKES.reduce((n, site) => n + atSite(site, ctxIce).open, 0)).toBeGreaterThan(0);
  });

  test('the edge: the snow line crosses the column, and on its cold side ice and open water both stand', () => {
    const d = atSite('edge', ctxIce);
    const inputs = rulesInputs(ctxIce, ...SITES.edge);
    const seen = { warm: 0, coldOpen: 0, ice: 0 };
    for (let p = 0; p < 256; p++) {
      const i = topOf(d.final, p);
      if (inputs(p, yOf(i))[0] >= SNOWLINE) seen.warm++;
      else if (d.final[i] === FROZEN) seen.ice++;
      else seen.coldOpen++;
    }
    expect(seen.ice).toBe(d.ice);
    for (const n of Object.values(seen)) expect(n).toBeGreaterThan(0);
  });

  test.each(NAMES)('%s: D is the reference, block and fluid at every voxel', (site) => {
    const [cx, cz] = SITES[site];
    const d = atSite(site, ctxIce);
    expect(againstReference(stores.get(site)!, d, ctxIce, cx, cz)).toEqual([]);
  });

  test('two neighbours decorated in either order hold the same final values', () => {
    const [cx, cz] = SITES['lake A'];
    const run = (order: readonly number[]): Uint32Array[] => {
      const s = terrain(ctxIce, cx, cz, 1);
      let ice = 0;
      for (const dx of order) ice += decorate(s, ctxIce, cx + dx, cz).ice;
      expect(ice).toBeGreaterThan(0);
      return [valuesOf(s, 'final', cx, cz), valuesOf(s, 'final', cx + 1, cz)];
    };
    const [forth, back] = [run([0, 1]), run([1, 0])];
    for (const k of [0, 1]) expect(differing(back[k]!, forth[k]!), `column ${k}`).toEqual([]);
  });

  test.each([
    { site: 'sea', values: 'b202be26d7005d25', aux: 'd169cfe38392fe60' },
    { site: 'river', values: 'fce1253350e2356d', aux: '7d62e3ddf0c83110' },
    { site: 'lake A', values: '7b5753e0ea68b745', aux: '1df672375b6ea97d' },
    { site: 'lake B', values: '71085069ee1abe45', aux: 'a8a508f512035d7f' },
  ] as const)('the option off, $site: the final and the generated values and aux A are the ones from before the ice', ({ site, values, aux }) => {
    const d = atSite(site, ctxOff);
    const both = new Uint32Array(2 * VOXELS);
    both.set(d.final);
    both.set(d.generated, VOXELS);
    expect([hex64(fnv1a64Bytes(new Uint8Array(both.buffer))), hex64(fnv1a64Bytes(d.aux))]).toEqual([values, aux]);
    expect([d.ice, d.open]).toEqual([0, 0]);
  });

  test('the reference asks for the context that holds the temperature', () => {
    const [cx, cz] = SITES.sea;
    atSite('sea', ctxOff);
    const view = regionView(stores.get('sea')!, cx, cz, 1, 1);
    expect(() => referenceDecorate(view, { x0: 16 * cx, z0: 16 * cz, x1: 16 * cx + 16, z1: 16 * cz + 16 }, ctxIce.options)).toThrow(/ctx/);
  });
});

/** A diff of single voxels: [lx, y, lz, state]. */
function diffOf(edits: ReadonlyArray<readonly [number, number, number, number]>): ColumnDiff {
  const at = edits.map(([lx, y, lz]) => indexOf(lx, y, lz));
  return { sy: Uint8Array.from(at, (i) => i >> 12), idx: Uint16Array.from(at, (i) => i & 4095), value: Uint32Array.from(edits, (e) => e[3] << 8) };
}
const roofAt = (y: number): Array<readonly [number, number, number, number]> => Array.from({ length: 256 }, (_, p) => [p & 15, y, p >> 4, STONE] as const);

describe("Review Focus 2: a column made again under a player's build", () => {
  test('the sea under a stone roof, one ice as stone: the generated values stay, and untouched ice is no edit', () => {
    const once = atSite('sea', ctxIce);
    const [ex, ey, ez] = [5, 63, 9];
    const again = atSite('sea', ctxIce, diffOf([...roofAt(73), [ex, ey, ez, STONE]]));
    expect(differing(again.generated, once.generated)).toEqual([]);
    expect(again.final[indexOf(3, 73, 3)]).toBe(STONE << 8);
    const edited = indexOf(ex, ey, ez);
    expect([again.final[edited], again.generated[edited]]).toEqual([STONE << 8, FROZEN]);
    let untouched = 0;
    for (let i = 0; i < VOXELS; i++) {
      if (again.generated[i] !== FROZEN || i === edited) continue;
      untouched++;
      expect(entryFor(again.final[i]!, again.generated[i]!, false)).toBe(NO_ENTRY);
    }
    expect(untouched).toBe(255);
  });

  test('contact: C1 (seed 1) under a stone roof, one contact rock as air: the generated values stay', () => {
    const ctx = ctxFor('1', {}, { ice: true, contacts: true });
    const [cx, cz] = [151, 28];
    const s = terrain(ctx, cx, cz);
    const once = decorate(s, ctx, cx, cz);
    const rocks: number[] = [];
    for (let i = 0; i < VOXELS; i++) if (once.generated[i]! >> 8 !== once.proto[i]! >> 8) rocks.push(i);
    expect(rocks.length).toBe(once.rocks);
    expect(rocks.length).toBeGreaterThan(1);
    const broken = rocks[0]!;
    s.freeColumn(cx, cz);
    expect(fillColumnT(s, ctx, cx, cz, NEVER)).toBe(true);
    const again = decorate(s, ctx, cx, cz, diffOf([...roofAt(73), [broken & 15, yOf(broken), (broken >> 4) & 15, AIR]]));
    expect(differing(again.generated, once.generated)).toEqual([]);
    expect(again.final[broken]).toBe(AIR << 8);
    for (const i of rocks.slice(1)) expect(entryFor(again.final[i]!, again.generated[i]!, false)).toBe(NO_ENTRY);
  });
});

/** The sea column's place, far below the snow line, with hand-built protos: stone up to y 63 and air above, but for `voxels`. */
function byHand(voxels: ReadonlyArray<readonly [lx: number, y: number, lz: number, value: number]>): VoxelStore {
  const [kx, kz] = SITES.sea;
  const at = new Map(voxels.map(([lx, y, lz, v]) => [`${16 * kx + lx},${y},${16 * kz + lz}`, v]));
  const s = createStore({ shared: false, maxBlockBytes: 16 * MiB, maxByteBytes: 16 * MiB });
  const [blocks, fluid] = [new Uint16Array(4096), new Uint8Array(4096)];
  const [solid, fluids] = [new Uint8Array(VOXELS), new Uint8Array(VOXELS)];
  for (let cz = kz - R; cz <= kz + R; cz++) {
    for (let cx = kx - R; cx <= kx + R; cx++) {
      const w = s.claimColumn(cx, cz, 0);
      for (let i = 0; i < VOXELS; i++) {
        const v = at.get(`${16 * cx + (i & 15)},${yOf(i)},${16 * cz + ((i >> 4) & 15)}`) ?? (yOf(i) <= 63 ? STONE << 8 : DRY_AIR);
        blocks[i & 4095] = v >> 8;
        fluid[i & 4095] = v & 255;
        solid[i] = v >> 8 === AIR ? 0 : 1;
        fluids[i] = v & 255;
        if ((i & 4095) === 4095) w.setProto(i >> 12, blocks, fluid);
      }
      w.auxB().seedSections[0] = seedSectionsOf(solid, fluids);
      w.commit(1);
    }
  }
  return s;
}
const LAVA = (AIR << 8) | LAVA_SOURCE;

describe('open tops, by hand', () => {
  test('closed water freezes; water with an open side, below or over the border, water that only the settle made and water under a roof do not', () => {
    const s = byHand([
      [12, 63, 12, SOURCE],
      // Two sources with a gap between: the settle fills it with a third.
      [3, 63, 3, SOURCE], [4, 63, 3, DRY_AIR], [5, 63, 3, SOURCE],
      // An open voxel below.
      [3, 63, 12, SOURCE], [3, 62, 12, DRY_AIR],
      // An open side in the next column.
      [0, 63, 8, SOURCE], [-1, 63, 8, DRY_AIR],
      // A roof.
      [8, 63, 8, SOURCE], [8, 80, 8, STONE << 8],
    ]);
    const [cx, cz] = SITES.sea;
    const d = decorate(s, ctxIce, cx, cz);
    const at = (lx: number, y: number, lz: number): number => d.final[indexOf(lx, y, lz)]!;
    expect(at(12, 63, 12)).toBe(FROZEN);
    for (const [lx, lz] of [[3, 3], [4, 3], [5, 3], [3, 12], [0, 8], [8, 8]] as const) expect(at(lx, 63, lz), `(${lx}, ${lz})`).toBe(SOURCE);
    // The third source is none of T's, so it is not counted among those left open.
    expect([d.ice, d.open]).toEqual([1, 4]);
    expect(againstReference(s, d, ctxIce, cx, cz)).toEqual([]);
  });

  /** Water, a dry voxel and lava in a row: the lava runs into the gap, beside the water. */
  const row = [[8, 63, 8, SOURCE], [9, 63, 8, DRY_AIR], [10, 63, 8, LAVA]] as const;

  test('a cold source beside one dry voxel stays open', () => {
    const s = byHand(row);
    const d = decorate(s, ctxIce, ...SITES.sea);
    expect(d.final[indexOf(8, 63, 8)]).toBe(SOURCE);
    expect([d.ice, d.open]).toEqual([0, 1]);
    expect(againstReference(s, d, ctxIce, ...SITES.sea)).toEqual([]);
  });

  test('contact: a cold source whose only dry neighbour becomes contact rock freezes', () => {
    const s = byHand(row);
    const d = decorate(s, ctxBoth, ...SITES.sea);
    expect([8, 9, 10].map((lx) => d.final[indexOf(lx, 63, 8)])).toEqual([FROZEN, COBBLESTONE << 8, LAVA]);
    expect(differing(d.generated, d.final)).toEqual([]);
    expect([d.rocks, d.ice, d.open]).toEqual([1, 1, 0]);
    expect(againstReference(s, d, ctxBoth, ...SITES.sea)).toEqual([]);
  });

  test('contact: a source of lava right beside the water is rock, and the water freezes', () => {
    const s = byHand([[8, 63, 8, SOURCE], [9, 63, 8, LAVA]]);
    const d = decorate(s, ctxBoth, ...SITES.sea);
    expect([8, 9].map((lx) => d.final[indexOf(lx, 63, 8)])).toEqual([FROZEN, OBSIDIAN << 8]);
    expect(againstReference(s, d, ctxBoth, ...SITES.sea)).toEqual([]);
  });
});

test.each(FOUR)('contact: %s, ice and contacts together: D is the reference, block and fluid at every voxel', (site) => {
  const [cx, cz] = SITES[site];
  const d = atSite(site, ctxBoth);
  expect(d.ice).toBeGreaterThan(0);
  expect(againstReference(stores.get(site)!, d, ctxBoth, cx, cz)).toEqual([]);
});
