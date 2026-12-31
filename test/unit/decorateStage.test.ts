/**
 * D (SP4a spec §3.1, §2.3, §2.5): `decorateStage` over a 5 × 5 shared store filled to T by `fillColumnT`, through
 * `fillColumnD` on the centre. With zero features the final set shares the proto's blocks slots and, outside the
 * sections SP7a's settle changes, its fluid slots; the final heightmaps are the final's; a stop leaves the column as T
 * committed it.
 * SP5a (spec §2.5, D21): D's diff overlay. With a diff, the final equals the generated value (the settled proto) plus
 * the entries, the proto keeps its slots and values and the heightmaps are the final's. `REC_DIFF_FLAG` is set only by
 * an overlay that writes a state emitting light (SP5a D23; SP5b lever 18f): generated terrain holds no emitter, so an
 * overlay of anything else gives L's block-light scan nothing to find.
 * SP7a (spec §4.2, D22, D23): D's settle at step 2 on synthetic 5 × 5 stores built through `setProto`: the in-column
 * seeds through aux B's `seedSections`, the 40 boundaries' cross-column seeds (SP7f: the window is `SETTLE_RADIUS`
 * columns), a run from the window's far side, the shared and replaced entries, the generated-fluid layer, the overlay on
 * settled output, the heightmaps counting a waterfall, the stops, and Review Focus 5's missing source column.
 * SP7f (spec §6.3): the window's edge is never guessed, on generated terrain: a column that water sent the wrong way
 * reached, and the last column the world window lets D run on. Its seed memo (§6.5): the same bytes, table and stats with
 * and without it, over a regenerated neighbour, another store and more columns than it holds.
 * SP7b (spec §3.3, §3.5, D19): D's step 2b, the reveal table of the springs found in the window: the springs and entries
 * `decorateStatsInto` reports on `SETTLE_WINDOWS[0]`'s spring column, and no slot (`REC_REVEAL` −1) for a column with no
 * spring in its window or none of whose voxels a spring's flow enters (rulings P13).
 * SP8a (spec §4.5): D writes `tintTH`, the bytes of T and H of the column sample.
 * SP8b1 (spec §4.5, §4.8): with the option, the voxels where water meets lava are rock in the final set and in the
 * generated layers: the pairs that touch in the protos (inside a column, over a border, over two sections), the stops, a
 * record used again, and neighbours decorated in either order.
 */
import { beforeAll, describe, expect, test } from 'vitest';
import { climateByte } from '../../src/core/climateByte';
import { MIN_Y, SETTLE_RADIUS } from '../../src/core/constants';
import { WINDOW_HALF } from '../../src/core/coords';
import { resolveProfile } from '../../src/core/params/profiles';
import { seedFromInput } from '../../src/core/seed';
import { STAGES } from '../../src/core/stage/registry';
import { hex64, fnv1a64Bytes } from '../../src/core/hash';
import { revealEntryIndex } from '../../src/core/revealEntry';
import { decorateStage, decorateStatsInto, resetSeedMemo, seedMemoStatsInto } from '../../src/gen/pipeline/decorateStage';
import { buildColumnSample, newColumnSample, readField } from '../../src/gen/column/columnStage';
import { createSettleScratch, seedSectionsOf, settleWindow, type SettleFar, type SettleSource } from '../../src/gen/fluids/settle';
import { createGenContext, type GenContext } from '../../src/gen/context';
import { writeFinalHeightmaps } from '../../src/gen/pipeline/finalHeightmaps';
import { fillColumnD, fillColumnT } from '../../src/metrics/region';
import { FLUID_WATER, LAVA_SOURCE, NO_FLUID, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, COBBLESTONE, GLASS, OAK_PLANKS, OBSIDIAN, STONE, TORCH } from '../../src/world/blocks/index';
import type { AuxBView, AuxView, ColumnDiff, ColumnWriter } from '../../src/world/store/api';
import {
  finalAt, protoAt, REC_GEN_BLOCK_MASK, REC_GEN_BLOCKS, REC_GEN_FLUID, REC_GEN_FLUID_MASK, REC_REVEAL, SECTIONS, STATUS_DECORATED, STATUS_PROTO,
} from '../../src/world/store/columnTable';
import { FINAL_BLOCKS, FINAL_FLUID, PROTO_BLOCKS, PROTO_FLUID } from '../../src/world/store/section';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import { ctxFor } from '../harness/gen';
import { windowedReference } from '../harness/refs';
import { regionView } from '../harness/regionView';
import { SETTLE_WINDOWS } from '../harness/settleWindows';
import { newSpringList, settleFarOf } from '../../src/gen/fluids/springs';
import { terrainSpringsDebug } from '../../src/gen/pipeline/terrainStage';

const MiB = 1 << 20;
const NEVER = () => false;
/** Seed '42', the COAST column of terrainStage.test.ts (sea and land mixed) and its neighbours. */
const ctx = ctxFor('42');
/** The same with the contacts turned to rock (SP8b1), and with every SP8b1 step off whatever the ambient option. */
const ctxRock = ctxFor('42', {}, { contacts: true });
const ctxOff = ctxFor('42', {}, {});
const CX = -1667;
const CZ = -2000;

const R = SETTLE_RADIUS;

/** A shared store with the settle window around (CX, CZ), its 5 × 5, committed at Proto. */
function filledT(): VoxelStore {
  const s = createStore({ shared: true, maxBlockBytes: 16 * MiB, maxByteBytes: 16 * MiB });
  for (let dz = -R; dz <= R; dz++) {
    for (let dx = -R; dx <= R; dx++) expect(fillColumnT(s, ctx, CX + dx, CZ + dz, NEVER)).toBe(true);
  }
  return s;
}

const statusOf = (s: VoxelStore, cx: number, cz: number) => s.table.status(s.table.find(cx, cz));
/** The centre's [blockVersion, lightVersion]. */
const versionsOf = (s: VoxelStore) => [...s.neighborhood(CX, CZ).versions().subarray(8, 10)];

/** Every dense proto slot of (cx, cz): [pool, slot] pairs. */
function denseProtoSlots(s: VoxelStore, cx: number, cz: number): Array<['blocks' | 'bytes', number]> {
  const base = s.table.find(cx, cz);
  const out: Array<['blocks' | 'bytes', number]> = [];
  for (let sy = 0; sy < SECTIONS; sy++) {
    const p = protoAt(base, sy);
    const b = s.table.ints[p + PROTO_BLOCKS]!;
    const f = s.table.ints[p + PROTO_FLUID]!;
    if (b >= 0) out.push(['blocks', b]);
    if (f >= 0) out.push(['bytes', f]);
  }
  return out;
}

const refcount = (s: VoxelStore, [pool, slot]: ['blocks' | 'bytes', number]) =>
  (pool === 'blocks' ? s.blockPool : s.bytePool).refcount(slot);

/** A writer that records the calls it gets and stores nothing (its aux A is a detached scratch). */
function recordingWriter(): { w: ColumnWriter; calls: string[] } {
  const calls: string[] = [];
  const h = () => new Int16Array(256);
  const auxA: AuxView = {
    worldSurfaceWG: h(), oceanFloorWG: h(), worldSurface: h(), motionBlocking: h(), oceanFloor: h(), lightBlocking: h(),
    surfaceBiome: new Uint8Array(256), tintTH: new Uint8Array(768),
  };
  const w: ColumnWriter = {
    cx: CX,
    cz: CZ,
    setProto: () => { calls.push('setProto'); },
    setFinal: () => { calls.push('setFinal'); },
    shareFinal: () => { calls.push('shareFinal'); },
    setLight: () => { calls.push('setLight'); },
    resetLight: () => { calls.push('resetLight'); },
    aux: () => { calls.push('aux'); return auxA; },
    auxB: () => { calls.push('auxB'); return null as unknown as AuxBView; },
    replaceBlocks: () => { calls.push('replaceBlocks'); },
    replaceFluid: () => { calls.push('replaceFluid'); },
    setGeneratedFluid: () => { calls.push('setGeneratedFluid'); },
    setGeneratedBlocks: () => { calls.push('setGeneratedBlocks'); },
    clearGeneratedFluid: () => { calls.push('clearGeneratedFluid'); },
    setRevealTable: () => { calls.push('setRevealTable'); },
    setDiffFlag: () => { calls.push('setDiffFlag'); },
    commit: () => { calls.push('commit'); },
  };
  return { w, calls };
}

describe('decorateStage and fillColumnD (SP4a spec §3.1)', () => {
  let s: VoxelStore;
  /** The number of `stop` polls of a whole run, and its settle's visits. */
  let polls = 0;
  let visits = 0;
  /** The centre's status and versions after each stopped or throwing D, in order: always, at the last poll, a throw. */
  const stopped: Array<{ result: boolean | 'threw'; status: number; versions: number[] }> = [];
  let tVersions: number[] = [];

  beforeAll(() => {
    s = filledT();
    tVersions = versionsOf(s);
    const nb = s.neighborhood(CX, CZ);
    const r = recordingWriter();
    expect(decorateStage(ctx, nb, r.w, () => { polls++; return false; })).toBe(true);
    const stats = new Int32Array(3);
    decorateStatsInto(stats);
    visits = stats[0]!;

    stopped.push({ result: fillColumnD(s, ctx, CX, CZ, () => true), status: statusOf(s, CX, CZ), versions: versionsOf(s) });
    let n = 0;
    stopped.push({ result: fillColumnD(s, ctx, CX, CZ, () => ++n === polls), status: statusOf(s, CX, CZ), versions: versionsOf(s) });
    let result: boolean | 'threw';
    try {
      result = fillColumnD(s, ctx, CX, CZ, () => { throw new Error('boom'); });
    } catch {
      result = 'threw';
    }
    stopped.push({ result, status: statusOf(s, CX, CZ), versions: versionsOf(s) });

    expect(fillColumnD(s, ctx, CX, CZ, NEVER)).toBe(true);
  }, 60_000);

  test('T left the centre at Proto with blockVersion 1, lightVersion 0', () => {
    expect(tVersions).toEqual([1, 0]);
  });

  test('D polls stop between steps (the nine source columns times the ten steps, then once more) and once per 1,024 settle visits', () => {
    expect(polls).toBe(9 * 10 + 1 + Math.ceil(visits / 1024));
    expect(visits, 'the coast settles something').toBeGreaterThan(0);
  });

  test('a stop at the last step poll (before the settle) or at the last settle poll writes nothing', () => {
    const nb = s.neighborhood(CX, CZ);
    for (const at of [9 * 10 + 1, polls]) {
      const r = recordingWriter();
      let n = 0;
      expect(decorateStage(ctx, nb, r.w, () => ++n === at)).toBe(false);
      expect(r.calls, `stop at poll ${at}`).toEqual([]);
    }
  });

  test('a stop before the shares (or a throw) leaves status 1 and the versions unchanged', () => {
    expect(stopped.map((x) => x.result)).toEqual([false, false, 'threw']);
    for (const x of stopped) {
      expect(x.status).toBe(STATUS_PROTO);
      expect(x.versions).toEqual([1, 0]);
    }
  });

  test('status 2, blockVersion 2, lightVersion 0', () => {
    expect(statusOf(s, CX, CZ)).toBe(STATUS_DECORATED);
    expect(versionsOf(s)).toEqual([2, 0]);
    // The neighbours stay at Proto, versions [1, 0].
    const v = s.neighborhood(CX, CZ).versions();
    for (let k = 0; k < 9; k++) if (k !== 4) expect([v[2 * k], v[2 * k + 1]]).toEqual([1, 0]);
  });

  test('final blocks equal proto at every voxel, final fluid the generated value (the settled sections, else the proto\'s); the light is all zero', () => {
    const p = s.generated(CX, CZ)!;
    const f = s.final(CX, CZ)!;
    for (let sy = 0; sy < SECTIONS; sy++) {
      const pb = p.sectionBlocks(sy);
      const fb = f.sectionBlocks(sy);
      const pf = p.sectionFluid(sy);
      const ff = f.sectionFluid(sy);
      expect(typeof fb).toBe(typeof pb);
      expect(typeof ff).toBe(typeof pf);
      if (typeof pb === 'number') expect(fb).toBe(pb);
      else expect(fb).toEqual(pb);
      if (typeof pf === 'number') expect(ff).toBe(pf);
      else expect(ff).toEqual(pf);
      expect(f.sectionLight(sy)).toBe(0);
    }
    for (let lz = 0; lz < 16; lz++) {
      for (let lx = 0; lx < 16; lx++) {
        for (let y = -64; y < 320; y++) {
          if (f.block(lx, y, lz) !== p.block(lx, y, lz) || f.fluid(lx, y, lz) !== p.fluid(lx, y, lz)) {
            throw new Error(`final differs from proto at (${lx}, ${y}, ${lz})`);
          }
        }
      }
    }
  });

  test('every dense proto slot now has refcount 2 but the fluid of a settled section, 1 (the neighbours\' stay 1)', () => {
    const slots = denseProtoSlots(s, CX, CZ);
    expect(slots.length).toBeGreaterThan(0);
    const base = s.table.find(CX, CZ);
    const mask = s.table.ints[base + REC_GEN_FLUID_MASK]!;
    const settled = new Set<number>();
    for (let sy = 0; sy < SECTIONS; sy++) if (((mask >>> sy) & 1) !== 0) settled.add(s.table.ints[protoAt(base, sy) + PROTO_FLUID]!);
    for (const slot of slots) expect(refcount(s, slot)).toBe(slot[0] === 'bytes' && settled.has(slot[1]) ? 1 : 2);
    for (let dz = -R; dz <= R; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        if (dx === 0 && dz === 0) continue;
        for (const slot of denseProtoSlots(s, CX + dx, CZ + dz)) expect(refcount(s, slot)).toBe(1);
      }
    }
  });

  test('the final heightmaps are writeFinalHeightmaps over the final; oceanFloor equals oceanFloorWG at every position (zero features)', () => {
    const f = s.final(CX, CZ)!;
    const a = f.aux()!;
    const want = recordingWriter().w.aux();
    writeFinalHeightmaps((lx, y, lz) => f.block(lx, y, lz), (lx, y, lz) => f.fluid(lx, y, lz), want);
    for (const k of ['worldSurface', 'motionBlocking', 'oceanFloor', 'lightBlocking'] as const) expect([...a[k]], k).toEqual([...want[k]]);
    expect([...a.oceanFloor]).toEqual([...a.oceanFloorWG]);
    // The coast column holds both sea and land, so the two maps differ somewhere.
    expect([...a.worldSurface]).not.toEqual([...a.oceanFloor]);
    // Until SP8a every state is air or an opaque, colliding full cube (spec §4.1), so MOTION_BLOCKING and
    // LIGHT_BLOCKING (water stops the fall) equal WORLD_SURFACE.
    expect([...a.motionBlocking]).toEqual([...a.worldSurface]);
    expect([...a.lightBlocking]).toEqual([...a.worldSurface]);
  });

  test('tintTH holds T and H of the column sample, the third byte 0', () => {
    const tint = s.final(CX, CZ)!.aux()!.tintTH;
    const c = buildColumnSample(ctx, CX, CZ, newColumnSample());
    for (let i = 0; i < 256; i++) {
      const [x, z] = [16 * CX + (i & 15), 16 * CZ + (i >> 4)];
      expect([...tint.subarray(3 * i, 3 * i + 3)]).toEqual([climateByte(readField(c, 'T', x, z)), climateByte(readField(c, 'H', x, z)), 0]);
    }
  });

  test("STAGES' decorate version is 3 (SP7a's settle 2; SP7f's 5 × 5 settle, its spec §6.7)", () => {
    expect(STAGES.find((d) => d.id === 'decorate')!.version).toBe(3);
  });
});

/** The bytes of every aux A field, in a fixed order, hashed (FNV-1a 64, hex). */
function auxHash(a: AuxView): string {
  const fields = [a.worldSurfaceWG, a.oceanFloorWG, a.worldSurface, a.motionBlocking, a.oceanFloor, a.lightBlocking, a.surfaceBiome, a.tintTH];
  return hex64(fnv1a64Bytes(new Uint8Array(Buffer.concat(fields.map((v) => Buffer.from(v.buffer, v.byteOffset, v.byteLength))))));
}

/** The centre's [blockVersion, lightVersion] after D, with or without a diff. */
const VERSIONS_FIXTURE = [2, 0];

/** The centre's generated value (state << 8 | fluid) at (sy, idx): the proto's blocks, the settled fluid (SP7a D23). */
function generatedValue(s: VoxelStore): (sy: number, idx: number) => number {
  const g = s.generated(CX, CZ)!;
  return (sy, idx) => {
    const lx = idx & 15;
    const lz = (idx >> 4) & 15;
    const y = sy * 16 + (idx >> 8) - 64;
    return (g.block(lx, y, lz) << 8) | g.fluid(lx, y, lz);
  };
}

/** The proto's 24 sections of (CX, CZ): its table entries and a copy of its values. */
function protoSnapshot(s: VoxelStore): { entries: number[]; blocks: Uint16Array[]; fluid: Uint8Array[] } {
  const base = s.table.find(CX, CZ);
  const p = s.proto(CX, CZ)!;
  const entries: number[] = [];
  const blocks: Uint16Array[] = [];
  const fluid: Uint8Array[] = [];
  for (let sy = 0; sy < SECTIONS; sy++) {
    entries.push(s.table.ints[protoAt(base, sy) + PROTO_BLOCKS]!, s.table.ints[protoAt(base, sy) + PROTO_FLUID]!);
    const b = p.sectionBlocks(sy);
    const f = p.sectionFluid(sy);
    blocks.push(typeof b === 'number' ? new Uint16Array(4096).fill(b) : b.slice());
    fluid.push(typeof f === 'number' ? new Uint8Array(4096).fill(f) : f.slice());
  }
  return { entries, blocks, fluid };
}

/** Throws at the first voxel where the centre's final differs from `want(sy, idx)` (state << 8 | fluid). */
function expectFinal(s: VoxelStore, want: (sy: number, idx: number) => number): void {
  const f = s.final(CX, CZ)!;
  for (let sy = 0; sy < SECTIONS; sy++) {
    for (let idx = 0; idx < 4096; idx++) {
      const lx = idx & 15;
      const lz = (idx >> 4) & 15;
      const y = sy * 16 + (idx >> 8) - 64;
      const got = (f.block(lx, y, lz) << 8) | f.fluid(lx, y, lz);
      if (got !== want(sy, idx)) throw new Error(`final at (${lx}, ${y}, ${lz}): ${got}, expected ${want(sy, idx)}`);
    }
  }
}

describe("D's diff overlay (SP5a spec §2.5, D21)", () => {
  /** 40 entries over sections 4 (y 0 … 15), 8 (y 64 … 79, the coast's surface) and 20 (y 256 … 271, all air). */
  function diff40(): ColumnDiff {
    const values = [STONE << 8, GLASS << 8, TORCH << 8, (AIR << 8) | WATER_SOURCE, OAK_PLANKS << 8];
    const sy: number[] = [];
    const idx: number[] = [];
    const value: number[] = [];
    for (const [s, n] of [[4, 15], [8, 15], [20, 10]] as const) {
      for (let k = 0; k < n; k++) {
        sy.push(s);
        idx.push(100 + 250 * k);
        // Section 20 is air in the proto: planks there raise the column's surface.
        value.push(s === 20 ? OAK_PLANKS << 8 | NO_FLUID : values[k % values.length]!);
      }
    }
    return { sy: Uint8Array.from(sy), idx: Uint16Array.from(idx), value: Uint32Array.from(value) };
  }

  test('with a diff of 40 entries over 3 sections: the final equals the generated value (the settled proto) + entries, the proto\'s slots unchanged, REC_DIFF_FLAG set (its torches emit), the heightmaps equal writeFinalHeightmaps over the final', () => {
    const s = filledT();
    const before = protoSnapshot(s);
    const d = diff40();
    expect(d.sy.length).toBe(40);
    expect(fillColumnD(s, ctx, CX, CZ, NEVER, d)).toBe(true);
    expect(statusOf(s, CX, CZ)).toBe(STATUS_DECORATED);
    // Blocks written, no light: blockVersion 2, lightVersion 0.
    expect(versionsOf(s)).toEqual([2, 0]);

    const entry = new Map<number, number>();
    for (let k = 0; k < d.sy.length; k++) entry.set(d.sy[k]! * 4096 + d.idx[k]!, d.value[k]!);
    const gen = generatedValue(s);
    expectFinal(s, (sy, idx) => entry.get(sy * 4096 + idx) ?? gen(sy, idx));

    // The proto keeps its entries and values; a section the overlay replaced no longer shares the proto's slots.
    const after = protoSnapshot(s);
    expect(after.entries).toEqual(before.entries);
    for (let sy = 0; sy < SECTIONS; sy++) {
      expect(Buffer.from(after.blocks[sy]!.buffer).equals(Buffer.from(before.blocks[sy]!.buffer)), `proto blocks of ${sy}`).toBe(true);
      expect(Buffer.from(after.fluid[sy]!.buffer).equals(Buffer.from(before.fluid[sy]!.buffer)), `proto fluid of ${sy}`).toBe(true);
    }
    const base = s.table.find(CX, CZ);
    for (let sy = 0; sy < SECTIONS; sy++) {
      const overlaid = sy === 4 || sy === 8 || sy === 20;
      const pb = s.table.ints[protoAt(base, sy) + PROTO_BLOCKS]!;
      const fb = s.table.ints[finalAt(base, sy) + FINAL_BLOCKS]!;
      if (overlaid) expect(fb, `final blocks of ${sy}`).not.toBe(pb);
      else expect(fb, `final blocks of ${sy}`).toBe(pb);
      if (pb >= 0) expect(s.blockPool.refcount(pb), `proto blocks slot of ${sy}`).toBe(overlaid ? 1 : 2);
    }

    // The diff's torches emit, so the column is flagged for L's block-light scan; its neighbours are not.
    expect(d.value.some((v) => v >>> 8 === TORCH)).toBe(true);
    expect(s.diffFlag(CX, CZ)).toBe(true);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (dx !== 0 || dz !== 0) expect(s.diffFlag(CX + dx, CZ + dz)).toBe(false);

    const f = s.final(CX, CZ)!;
    const a = f.aux()!;
    const want = recordingWriter().w.aux();
    writeFinalHeightmaps((lx, y, lz) => f.block(lx, y, lz), (lx, y, lz) => f.fluid(lx, y, lz), want);
    for (const k of ['worldSurface', 'motionBlocking', 'oceanFloor', 'lightBlocking'] as const) expect([...a[k]], k).toEqual([...want[k]]);
    // The planks at y 256 … 270 are the surface where they stand: the heightmaps read the rebuilt section.
    for (let k = 0; k < 10; k++) {
      const i = 100 + 250 * k;
      expect(a.worldSurface[i & 255], `planks ${k}`).toBe(256 + (i >> 8) + 1);
    }
  });

  test('without a diff: the final shares the proto\'s blocks slots, and its fluid slots outside the settled sections; versions [2, 0]', () => {
    const s = filledT();
    expect(fillColumnD(s, ctx, CX, CZ, NEVER)).toBe(true);
    const base = s.table.find(CX, CZ);
    const mask = s.table.ints[base + REC_GEN_FLUID_MASK]!;
    for (let sy = 0; sy < SECTIONS; sy++) {
      expect(s.table.ints[finalAt(base, sy) + FINAL_BLOCKS], `blocks of ${sy}`).toBe(s.table.ints[protoAt(base, sy) + PROTO_BLOCKS]);
      if (((mask >>> sy) & 1) !== 0) continue;
      expect(s.table.ints[finalAt(base, sy) + FINAL_FLUID], `fluid of ${sy}`).toBe(s.table.ints[protoAt(base, sy) + PROTO_FLUID]);
    }
    expect(versionsOf(s)).toEqual(VERSIONS_FIXTURE);
    expect(s.diffFlag(CX, CZ)).toBe(false);
  });

  test('a diff equal to the generated value everywhere leaves the column\'s values and aux unchanged and the column unflagged (generated terrain holds no emitter)', () => {
    const plain = filledT();
    expect(fillColumnD(plain, ctx, CX, CZ, NEVER)).toBe(true);
    const gen = generatedValue(plain);
    const aux = auxHash(plain.final(CX, CZ)!.aux()!);
    const s = filledT();
    const before = protoSnapshot(s);
    const n = SECTIONS * 4096;
    const d: ColumnDiff = { sy: new Uint8Array(n), idx: new Uint16Array(n), value: new Uint32Array(n) };
    for (let k = 0; k < n; k++) {
      const sy = k >> 12;
      const idx = k & 4095;
      d.sy[k] = sy;
      d.idx[k] = idx;
      d.value[k] = gen(sy, idx);
    }
    expect(fillColumnD(s, ctx, CX, CZ, NEVER, d)).toBe(true);
    expectFinal(s, gen);
    expect(protoSnapshot(s).entries).toEqual(before.entries);
    expect(versionsOf(s)).toEqual(VERSIONS_FIXTURE);
    expect(auxHash(s.final(CX, CZ)!.aux()!)).toBe(aux);
    expect(s.diffFlag(CX, CZ)).toBe(false);
  });

  test('a torch overlay flags; an air or planks overlay does not', () => {
    /** One entry at (3, 200, 5), in section 16 (all air in the proto); the column's flag after D overlays it. */
    const flagAfter = (value: number): boolean => {
      const s = filledT();
      const d: ColumnDiff = { sy: Uint8Array.of(16), idx: Uint16Array.of((8 << 8) | (5 << 4) | 3), value: Uint32Array.of(value) };
      expect(fillColumnD(s, ctx, CX, CZ, NEVER, d)).toBe(true);
      expect(s.final(CX, CZ)!.block(3, 200, 5), 'the entry is overlaid').toBe(value >>> 8);
      return s.diffFlag(CX, CZ);
    };
    expect(flagAfter(TORCH << 8)).toBe(true);
    expect(flagAfter(AIR << 8)).toBe(false);
    expect(flagAfter(OAK_PLANKS << 8)).toBe(false);
  });
});

/** K of the synthetic 5 × 5 stores, and its world origin. */
const KX = 2;
const KZ = 3;
const X0 = 16 * KX;
const Z0 = 16 * KZ;
const water = (level: number, falling = false, unsettled = false): number => packFluid(FLUID_WATER, level, falling, unsettled);

/** A voxel's state << 8 | fluid, by world position. */
type WorldFn = (x: number, y: number, z: number) => number;

/**
 * Claims column (cx, cz) of `s` and commits it at Proto through `setProto`: each voxel `world(x, y, z)`, cave byte 0; aux
 * B's `seedSections` is `seedSectionsOf` over the column, as T writes it.
 */
function claimProto(s: VoxelStore, world: WorldFn, cx: number, cz: number): void {
  const blocks = new Uint16Array(4096);
  const fluid = new Uint8Array(4096);
  const solid = new Uint8Array(98304);
  const fluids = new Uint8Array(98304);
  const w = s.claimColumn(cx, cz, 0);
  for (let sy = 0; sy < SECTIONS; sy++) {
    for (let i = 0; i < 4096; i++) {
      const v = world(16 * cx + (i & 15), 16 * sy + (i >> 8) - 64, 16 * cz + ((i >> 4) & 15));
      blocks[i] = v >>> 8;
      fluid[i] = v & 255;
      solid[4096 * sy + i] = v >>> 8 === AIR ? 0 : 1;
      fluids[4096 * sy + i] = v & 255;
    }
    w.setProto(sy, blocks, fluid);
  }
  w.auxB().seedSections[0] = seedSectionsOf(solid, fluids);
  w.commit(1);
}

/** A 5 × 5 store around (KX, KZ), `east` more columns to +x, each `claimProto`'s. Columns `skip` names stay unclaimed. */
function synthetic(world: WorldFn, skip: (cx: number, cz: number) => boolean = () => false, east = 0): VoxelStore {
  const s = createStore({ shared: true, maxBlockBytes: 16 * MiB, maxByteBytes: 16 * MiB });
  for (let cz = KZ - R; cz <= KZ + R; cz++) {
    for (let cx = KX - R; cx <= KX + R + east; cx++) if (!skip(cx, cz)) claimProto(s, world, cx, cz);
  }
  return s;
}

interface RunStats { visits: number; seeds: number; changed: number; springs: number; entries: number; rounds: number; rocks: number }
/** D of (KX, KZ) on `s` through `fillColumnD`, then the stats of the run. */
function runD(s: VoxelStore, diff: ColumnDiff | null = null, c: GenContext = ctx): RunStats {
  expect(fillColumnD(s, c, KX, KZ, NEVER, diff)).toBe(true);
  const out = new Int32Array(9);
  decorateStatsInto(out);
  return { visits: out[0]!, seeds: out[1]!, changed: out[2]!, springs: out[3]!, entries: out[4]!, rounds: out[7]!, rocks: out[8]! };
}

/** K's final descriptors (blocks, fluid per section), its two layers' masks and their 24 entries each. */
function finalState(s: VoxelStore, cx = KX, cz = KZ): number[] {
  const base = s.table.find(cx, cz);
  const out: number[] = [];
  for (let sy = 0; sy < SECTIONS; sy++) out.push(s.table.ints[finalAt(base, sy) + FINAL_BLOCKS]!, s.table.ints[finalAt(base, sy) + FINAL_FLUID]!);
  out.push(s.table.ints[base + REC_GEN_FLUID_MASK]!);
  for (let sy = 0; sy < SECTIONS; sy++) out.push(s.table.ints[base + REC_GEN_FLUID + sy]!);
  out.push(s.table.ints[base + REC_GEN_BLOCK_MASK]!);
  for (let sy = 0; sy < SECTIONS; sy++) out.push(s.table.ints[base + REC_GEN_BLOCKS + sy]!);
  return out;
}

/**
 * Stone below y 60 and air above, with a rock face in K: stone at lx ≥ 8 for y 60 … 79, a water source in it at
 * (8, 75, 8) (a spring as T writes it) whose outlet (7, 75, 8) is open air inside K.
 */
const FACE_SOURCE = [X0 + 8, 75, Z0 + 8] as const;
function rockFace(x: number, y: number, z: number): number {
  if (y < 60) return STONE << 8;
  if (x === FACE_SOURCE[0] && y === FACE_SOURCE[1] && z === FACE_SOURCE[2]) return (AIR << 8) | WATER_SOURCE;
  if (x >= X0 + 8 && x < X0 + 16 && z >= Z0 && z < Z0 + 16 && y < 80) return STONE << 8;
  return AIR << 8;
}

describe("D's settle (SP7a spec §4.2, D22, D23)", () => {
  test('a proto source in a rock face whose outlet lies inside its own column falls in D through seedSections: the fall\'s voxels falling, the spill below', () => {
    const s = synthetic(rockFace);
    expect(s.proto(KX, KZ)!.auxB()!.seedSections[0]).toBe(1 << ((75 + 64) >> 4));
    const r = runD(s);
    expect(r.seeds).toBe(1);
    const f = s.final(KX, KZ)!;
    expect(f.fluid(8, 75, 8)).toBe(WATER_SOURCE);
    expect(f.fluid(7, 75, 8)).toBe(water(1));
    for (let y = 60; y <= 74; y++) expect([y, f.fluid(7, y, 8)]).toEqual([y, water(0, true)]);
    // The landing spreads as a source would: level 1 beside it, 7 at Manhattan distance 7 on the floor.
    expect(f.fluid(6, 60, 8)).toBe(water(1));
    expect(f.fluid(7, 60, 7)).toBe(water(1));
    expect(f.fluid(0, 60, 8)).toBe(water(7));
    expect(f.fluid(7, 59, 8)).toBe(NO_FLUID);
  });

  test('seeds across each of the 12 boundaries of K\'s 3 × 3 are found: one seed per boundary, each spilling across it', () => {
    // [the source A at the boundary, its neighbour B across it]; every other side of A is stone, the floor y < 60.
    const cases: Array<[readonly [number, number], readonly [number, number]]> = [
      [[X0 - 1, Z0 - 1], [X0, Z0 - 1]], [[X0 + 16, Z0 - 1], [X0 + 15, Z0 - 1]], [[X0 - 1, Z0 + 2], [X0, Z0 + 2]],
      [[X0 + 16, Z0 + 2], [X0 + 15, Z0 + 2]], [[X0 - 1, Z0 + 16], [X0, Z0 + 16]], [[X0 + 16, Z0 + 16], [X0 + 15, Z0 + 16]],
      [[X0 - 1, Z0 - 1], [X0 - 1, Z0]], [[X0 + 16, Z0 - 1], [X0 + 16, Z0]], [[X0 + 8, Z0 - 1], [X0 + 8, Z0]],
      [[X0 + 8, Z0 + 16], [X0 + 8, Z0 + 15]], [[X0 - 1, Z0 + 16], [X0 - 1, Z0 + 15]], [[X0 + 16, Z0 + 16], [X0 + 16, Z0 + 15]],
    ];
    const inK = (x: number, z: number): boolean => x >= X0 && x < X0 + 16 && z >= Z0 && z < Z0 + 16;
    const boundaries = new Set<string>();
    for (const [[ax, az], [bx, bz]] of cases) {
      boundaries.add([`${Math.floor(ax / 16)},${Math.floor(az / 16)}`, `${Math.floor(bx / 16)},${Math.floor(bz / 16)}`].sort().join(' | '));
      const s = synthetic((x, y, z) => {
        if (y < 60) return STONE << 8;
        if (y > 60) return AIR << 8;
        if (x === ax && z === az) return (AIR << 8) | WATER_SOURCE;
        // A's other three sides are stone.
        if (Math.abs(x - ax) + Math.abs(z - az) === 1 && (x !== bx || z !== bz)) return STONE << 8;
        return AIR << 8;
      });
      const r = runD(s);
      const what = `A (${ax}, ${az}) → B (${bx}, ${bz})`;
      expect(r.seeds, what).toBe(1);
      // B takes level 1 across the boundary; when B lies outside K, K's voxel beside B takes level 2.
      const [tx, tz] = inK(bx, bz) ? [bx, bz] : [Math.min(Math.max(bx, X0), X0 + 15), Math.min(Math.max(bz, Z0), Z0 + 15)];
      expect([what, s.final(KX, KZ)!.fluid(tx - X0, 60, tz - Z0)]).toEqual([what, water(inK(bx, bz) ? 1 : 2)]);
    }
    expect(boundaries.size).toBe(12);
  });

  test('seeds across each of the 40 boundaries of the 5 × 5 are found: one source per boundary, each at its own height', () => {
    // Rock, with a two-voxel notch across each boundary: the source on its low side, air on its high side.
    const notch = new Map<string, number>();
    const spills: Array<readonly [number, number, number]> = [];
    let n = 0;
    const add = (ax: number, az: number, bx: number, bz: number): void => {
      const y = -50 + 6 * n++;
      notch.set(`${ax},${y},${az}`, (AIR << 8) | WATER_SOURCE);
      notch.set(`${bx},${y},${bz}`, AIR << 8);
      if (bx >> 4 === KX && bz >> 4 === KZ) spills.push([bx - X0, y, bz - Z0]);
    };
    for (let c = -R; c <= R; c++) {
      for (let k = -R; k < R; k++) {
        const edge = 16 * k + 16;
        add(X0 + edge - 1, Z0 + 16 * c + 5, X0 + edge, Z0 + 16 * c + 5);
        add(X0 + 16 * c + 5, Z0 + edge - 1, X0 + 16 * c + 5, Z0 + edge);
      }
    }
    expect(n).toBe(40);
    const s = synthetic((x, y, z) => notch.get(`${x},${y},${z}`) ?? STONE << 8);
    const r = runD(s);
    expect(r.seeds).toBe(40);
    // K's own low sides: the two notches whose air lies in K fill with level 1.
    expect(spills).toHaveLength(2);
    for (const [lx, y, lz] of spills) expect(s.final(KX, KZ)!.fluid(lx, y, lz)).toBe(water(1));
  });

  test('no limit inside the window: down a staircase a source 29 blocks west of K reaches it at level 1; one 33 blocks west is outside the 5 × 5', () => {
    /** Rock, with a staircase corridor at z = Z0 + 5 descending toward +x from a source at x = X0 + d (y 100 − ⌊(x − X0 − d)/2⌋). */
    const stair = (d: number) => (x: number, y: number, z: number): number => {
      const u = x - (X0 + d);
      if (z !== Z0 + 5 || u < 0 || y < 100 - (u >> 1) || y > 101) return STONE << 8;
      return u === 0 && y === 100 ? (AIR << 8) | WATER_SOURCE : AIR << 8;
    };
    const near = synthetic(stair(-29));
    runD(near);
    const f = near.final(KX, KZ)!;
    // As settle.test.ts' staircase at x = 29, an odd step: level 1 beside the last fall, then level 2 and the next fall.
    expect(f.fluid(0, 86, 5)).toBe(water(1));
    expect(f.fluid(1, 86, 5)).toBe(water(2));
    expect(f.fluid(1, 85, 5)).toBe(water(0, true));

    const far = synthetic(stair(-33));
    const r = runD(far);
    expect(r.changed).toBe(0);
    const base = far.table.find(KX, KZ);
    for (let sy = 0; sy < SECTIONS; sy++) {
      expect(far.table.ints[finalAt(base, sy) + FINAL_FLUID], `fluid of ${sy}`).toBe(far.table.ints[protoAt(base, sy) + PROTO_FLUID]);
    }
  });

  test('an unchanged section keeps the proto\'s fluid slot and no bit 6; a changed section\'s blocks entry stays the proto\'s (replaceFluid); generated() reads the settled bytes', () => {
    const s = synthetic(rockFace);
    const r = runD(s);
    expect(r.changed).toBeGreaterThan(0);
    const base = s.table.find(KX, KZ);
    const ints = s.table.ints;
    const changed = ints[base + REC_GEN_FLUID_MASK]!;
    expect(changed).not.toBe(0);
    let n = 0;
    const p = s.proto(KX, KZ)!;
    const f = s.final(KX, KZ)!;
    const g = s.generated(KX, KZ)!;
    for (let sy = 0; sy < SECTIONS; sy++) {
      const pb = ints[protoAt(base, sy) + PROTO_BLOCKS]!;
      const pf = ints[protoAt(base, sy) + PROTO_FLUID]!;
      expect(ints[finalAt(base, sy) + FINAL_BLOCKS], `blocks of ${sy}`).toBe(pb);
      if (((changed >>> sy) & 1) === 0) {
        expect(ints[finalAt(base, sy) + FINAL_FLUID], `fluid of ${sy}`).toBe(pf);
        const sf = f.sectionFluid(sy);
        if (typeof sf === 'number') expect(sf & 64).toBe(0);
        else expect(sf.some((b) => (b & 64) !== 0), `bit 6 in ${sy}`).toBe(false);
        continue;
      }
      n++;
      expect(ints[finalAt(base, sy) + FINAL_FLUID], `fluid of ${sy}`).not.toBe(pf);
      // The layer references the settled entry (no diff: the final's own slot).
      expect(ints[base + REC_GEN_FLUID + sy]).toBe(ints[finalAt(base, sy) + FINAL_FLUID]);
    }
    expect(n).toBe(r.changed);
    for (let y = 60; y <= 75; y++) {
      expect([y, g.fluid(7, y, 8)]).toEqual([y, f.fluid(7, y, 8)]);
      expect(p.fluid(7, y, 8)).toBe(NO_FLUID);
    }
    expect(g.fluid(7, 70, 8)).toBe(water(0, true));
  });

  test('an edit beside a spill: the rebuilt section holds the edit and the settled bytes around it; the layer keeps the settled byte', () => {
    const s = synthetic(rockFace);
    const sy = (60 + 64) >> 4;
    const idx = ((60 + 64 - 16 * sy) << 8) | (8 << 4) | 5;
    const d: ColumnDiff = { sy: Uint8Array.of(sy), idx: Uint16Array.of(idx), value: Uint32Array.of(STONE << 8) };
    runD(s, d);
    const f = s.final(KX, KZ)!;
    expect(f.block(5, 60, 8)).toBe(STONE);
    expect(f.fluid(5, 60, 8)).toBe(NO_FLUID);
    expect(f.fluid(6, 60, 8)).toBe(water(1));
    expect(f.fluid(4, 60, 8)).toBe(water(3));
    expect(f.fluid(7, 60, 8)).toBe(water(0, true));
    expect(s.generated(KX, KZ)!.fluid(5, 60, 8)).toBe(water(2));
  });

  test('worldSurface at a waterfall\'s position is the fall\'s top + 1', () => {
    const s = synthetic(rockFace);
    runD(s);
    const a = s.final(KX, KZ)!.aux()!;
    expect(a.worldSurface[8 * 16 + 7]).toBe(76);
    expect(a.motionBlocking[8 * 16 + 7]).toBe(76);
    // Beside the fall the spill's surface is the floor's water: y 60 + 1.
    expect(a.worldSurface[8 * 16 + 5]).toBe(61);
  });

  test('a stop at each of the polls writes nothing (K\'s final set and layer as before the run)', () => {
    // More than 1,024 visits: a sheet of sources at y 80 over open air west of x = X0 + 4, falling to the floor at y 60.
    const sheet = (x: number, y: number): number => (y < 60 ? STONE << 8 : y === 80 && x < X0 + 4 ? (AIR << 8) | WATER_SOURCE : AIR << 8);
    const s = synthetic(sheet);
    const before = finalState(s);
    let polls = 0;
    const w = s.reopenColumn(KX, KZ, 1);
    expect(decorateStage(ctx, s.neighborhood(KX, KZ), w, () => { polls++; return false; })).toBe(true);
    const out = new Int32Array(3);
    decorateStatsInto(out);
    expect(out[0]).toBeGreaterThan(1024);
    expect(polls).toBe(9 * 10 + 1 + Math.ceil(out[0]! / 1024));
    // The run above wrote K (uncommitted); a fresh store for the stops.
    const t = synthetic(sheet);
    expect(finalState(t)).toEqual(before);
    for (let k = 1; k <= polls; k++) {
      let n = 0;
      expect(fillColumnD(t, ctx, KX, KZ, () => ++n === k), `stop at poll ${k}`).toBe(false);
      expect(finalState(t), `stop at poll ${k}`).toEqual(before);
      expect(statusOf(t, KX, KZ)).toBe(STATUS_PROTO);
    }
  }, 60_000);

  test('Review Focus 5: with one source column of K\'s 3 × 3 at status 0, decorateStage throws \'is not at Proto\' before any write (K\'s final set and layer untouched)', () => {
    const s = synthetic(rockFace, (cx, cz) => cx === KX + 1 && cz === KZ - 1);
    const before = finalState(s);
    expect(() => fillColumnD(s, ctx, KX, KZ, NEVER)).toThrow(/is not at Proto/);
    expect(finalState(s)).toEqual(before);
    expect(statusOf(s, KX, KZ)).toBe(STATUS_PROTO);
  });

  test('the same two columns out: with the column at (2, 0) of K\'s 5 × 5 below Proto, decorateStage throws \'is not at Proto\' before any write', () => {
    const s = synthetic(rockFace, (cx, cz) => cx === KX + 2 && cz === KZ);
    const before = finalState(s);
    expect(() => fillColumnD(s, ctx, KX, KZ, NEVER)).toThrow(`source column (${KX + 2}, ${KZ}) is not at Proto`);
    expect(finalState(s)).toEqual(before);
    expect(statusOf(s, KX, KZ)).toBe(STATUS_PROTO);
  });
});

describe("D's seed memo (SP7f spec §6.5)", () => {
  /**
   * Rock below y 60, air above, with water that seeds inside columns and across their borders: single sources over the
   * floor, placed by a hash of their position and `salt`, and a spring in a rock pillar of every column.
   */
  const watery = (salt: number): WorldFn => (x, y, z) => {
    if (y < 60) return STONE << 8;
    const [lx, lz] = [x & 15, z & 15];
    if (lx >= 10 && lx <= 12 && lz >= 4 && lz <= 6 && y < 72) return lx === 10 && lz === 5 && y === 70 ? (AIR << 8) | WATER_SOURCE : STONE << 8;
    return y < 64 && (Math.imul(x * 73 + y * 179 + z * 283 + salt, 0x9e3779b1) >>> 24) === 0 ? (AIR << 8) | WATER_SOURCE : AIR << 8;
  };
  interface Ran { fluid: string; table: number[] | null; stats: number[] }
  /** D of (cx, cz) to Decorated: its final fluid's digest, its reveal table and the run's stats. */
  const ran = (s: VoxelStore, cx: number, cz: number): Ran => {
    expect(fillColumnD(s, ctx, cx, cz, NEVER)).toBe(true);
    const stats = new Int32Array(7);
    decorateStatsInto(stats);
    const f = s.final(cx, cz)!;
    const fluid = new Uint8Array(98304);
    for (let sy = 0; sy < SECTIONS; sy++) {
      const e = f.sectionFluid(sy);
      if (typeof e === 'number') fluid.fill(e, 4096 * sy, 4096 * (sy + 1));
      else fluid.set(e, 4096 * sy);
    }
    const table = f.revealTable();
    return { fluid: hex64(fnv1a64Bytes(fluid)), table: table === null ? null : [...table], stats: [...stats] };
  };
  /** `ran` from a cleared memo. */
  const fresh = (s: VoxelStore, cx: number, cz: number): Ran => {
    resetSeedMemo();
    return ran(s, cx, cz);
  };
  /** The last run's hits and misses, then the columns the memo holds. */
  const memo = (): number[] => {
    const out = new Int32Array(3);
    seedMemoStatsInto(out);
    return [...out];
  };

  test("K then K + 1: the second run reads 51 of its 65 lists from the memo, and both give what a cleared memo gives", () => {
    const want = synthetic(watery(1), undefined, 1);
    const wanted = [fresh(want, KX, KZ), fresh(want, KX + 1, KZ)];
    for (const w of wanted) expect(Math.min(w.stats[1]!, w.stats[2]!, w.stats[3]!, w.stats[4]!), 'seeds, changed sections, springs, entries').toBeGreaterThan(0);
    const s = synthetic(watery(1), undefined, 1);
    resetSeedMemo();
    const first = ran(s, KX, KZ);
    expect(memo()).toEqual([0, 65, 25]);
    const second = ran(s, KX + 1, KZ);
    expect(memo()).toEqual([51, 14, 30]);
    expect([first, second]).toEqual(wanted);
  });

  test('a neighbour freed, claimed again and filled with other water: K settles the new water', () => {
    const swapped = (cx: number, cz: number): boolean => cx === KX + 1 && cz === KZ;
    const want = synthetic(watery(1), swapped);
    claimProto(want, watery(2), KX + 1, KZ);
    const wanted = fresh(want, KX, KZ);

    const s = synthetic(watery(1));
    resetSeedMemo();
    // A first run of K, not committed, fills the memo.
    expect(decorateStage(ctx, s.neighborhood(KX, KZ), s.reopenColumn(KX, KZ, 1), NEVER)).toBe(true);
    const old = new Int32Array(7);
    decorateStatsInto(old);
    s.freeColumn(KX + 1, KZ);
    claimProto(s, watery(2), KX + 1, KZ);
    expect(ran(s, KX, KZ)).toEqual(wanted);
    // Its own list and its four borders.
    expect(memo()).toEqual([60, 5, 25]);
    expect([...old], 'the old water gives another run').not.toEqual(wanted.stats);
  });

  test('two stores with the same coordinates and other water: nothing of the first serves the second', () => {
    const wanted = fresh(synthetic(watery(2)), KX, KZ);
    const a = fresh(synthetic(watery(1)), KX, KZ);
    const b = ran(synthetic(watery(2)), KX, KZ);
    expect(memo()).toEqual([0, 65, 25]);
    expect(b).toEqual(wanted);
    expect(b.fluid).not.toBe(a.fluid);
  });

  test('a strip of 1,100 columns: the memo holds 1,024, and every run gives what a cleared memo gives', () => {
    const LENGTH = 1100 / 5;
    const rock = new Uint16Array(4096).fill(STONE);
    const air = new Uint16Array(4096).fill(AIR);
    const dry = new Uint8Array(4096).fill(NO_FLUID);
    /** Rock to y 63 and, on it, one source a column, its place a hash of the column; without aux B, so every section is scanned. */
    const claim = (s: VoxelStore, cx: number, cz: number): void => {
      const w = s.claimColumn(cx, cz, 0);
      const wet = dry.slice();
      wet[Math.imul(cx * 73 + cz * 283 + 1, 0x9e3779b1) >>> 24] = WATER_SOURCE;
      for (let sy = 0; sy < SECTIONS; sy++) w.setProto(sy, sy < 8 ? rock : air, sy === 8 ? wet : dry);
      w.commit(1);
    };
    /** D along the strip's middle row, the columns behind it freed. */
    const along = (run: (s: VoxelStore, cx: number, cz: number) => Ran, each: (cx: number) => void): Ran[] => {
      const s = createStore({ shared: false, maxBlockBytes: 16 * MiB, maxByteBytes: 16 * MiB });
      const out: Ran[] = [];
      for (let x = 0; x < LENGTH; x++) {
        for (let z = 0; z < 5; z++) claim(s, x, z);
        if (x < 4) continue;
        out.push(run(s, x - R, R));
        each(x);
        for (let z = 0; z < 5; z++) s.freeColumn(x - 4, z);
      }
      return out;
    };
    const wanted = along(fresh, () => {});
    expect(wanted.every((w) => w.stats[2]! > 0), 'every column changes').toBe(true);
    resetSeedMemo();
    const counts: number[][] = [];
    expect(along(ran, () => { counts.push(memo()); })).toEqual(wanted);
    expect(counts[0]).toEqual([0, 65, 25]);
    expect(counts.slice(1).every(([hits, misses]) => hits === 51 && misses === 14)).toBe(true);
    expect(counts.at(-1)![2]).toBe(1024);
  });
});

describe("the settle's window edge on generated terrain (SP7f spec §6.3)", () => {
  /** A store holding T of `c`'s 5 × 5 round (cx, cz). */
  const filled = (c: GenContext, cx: number, cz: number): VoxelStore => {
    const s = createStore({ shared: true, maxBlockBytes: 32 * MiB, maxByteBytes: 32 * MiB });
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) expect(fillColumnT(s, c, cx + dx, cz + dz, NEVER)).toBe(true);
    return s;
  };
  /** D of (cx, cz) alone, into a recording writer: whether it ran through, its polls, its writer's calls. */
  const dry = (s: VoxelStore, c: GenContext, cx: number, cz: number, stopAt: number): { done: boolean; polls: number; calls: number } => {
    const r = recordingWriter();
    let polls = 0;
    const done = decorateStage(c, s.neighborhood(cx, cz), r.w, () => ++polls === stopAt);
    return { done, polls, calls: r.calls.length };
  };

  describe('large_biomes, seed 42, column (−11, −9)', () => {
    const c = createGenContext(seedFromInput('42'), resolveProfile('large_biomes'));
    const [cx, cz] = [-11, -9];
    let s: VoxelStore;
    beforeAll(() => { s = filled(c, cx, cz); }, 60_000);

    test('read as rock, the edge sends 112 voxels of water into the column; D changes nothing', () => {
      const W = 16 * (2 * R + 1);
      const x0 = 16 * (cx - R);
      const z0 = 16 * (cz - R);
      const col = (x: number, z: number) => s.proto(x >> 4, z >> 4)!;
      const src: SettleSource = {
        x0, z0, x1: x0 + W, z1: z0 + W,
        block: (x, y, z) => col(x, z).block(x & 15, y, z & 15),
        fluid: (x, y, z) => col(x, z).fluid(x & 15, y, z & 15),
        cave: (x, y, z) => col(x, z).cave(x & 15, y, z & 15),
      };
      const seeds: number[] = [];
      for (let k = 0; k < 384 * W * W; k++) {
        if (src.fluid(x0 + (k % W), MIN_Y + Math.floor(k / (W * W)), z0 + (Math.floor(k / W) % W)) !== NO_FLUID) seeds.push(k);
      }
      const changed: number[][] = [];
      settleWindow(src, Int32Array.from(seeds), seeds.length, Int32Array.of(16 * cx, 16 * cz, 16 * cx + 16, 16 * cz + 16),
        { set: (x, y, z, byte) => { changed.push([x, y, z, byte]); } }, createSettleScratch(), NEVER);
      expect(changed.length).toBe(112);
      expect(changed[0]).toEqual([-176, -38, -139, 17]);

      expect(dry(s, c, cx, cz, 0).done).toBe(true);
      const out = new Int32Array(6);
      decorateStatsInto(out);
      expect(out[2], 'sections D changes').toBe(0);
    });

    test("the far memo: a run that finds it full, and one after another world's, give what a cleared memo gives", () => {
      const other = createGenContext(seedFromInput('43'), resolveProfile('large_biomes'));
      const stats = (world: GenContext): number[] => {
        expect(dry(s, world, cx, cz, 0).done).toBe(true);
        const out = new Int32Array(9);
        decorateStatsInto(out);
        return [...out];
      };
      resetSeedMemo();
      const want = stats(c);
      expect(want[5], 'voxels read outside').toBeGreaterThan(0);
      expect(stats(c)).toEqual(want);
      resetSeedMemo();
      const wantOther = stats(other);
      expect(wantOther, 'the other world answers otherwise').not.toEqual(want);
      expect(stats(c)).toEqual(want);
      expect(stats(other)).toEqual(wantOther);
    });

    test('stop true at each poll in turn writes nothing', () => {
      const { polls } = dry(s, c, cx, cz, 0);
      expect(polls).toBeGreaterThan(9 * 10 + 1);
      for (let k = 1; k <= polls; k++) expect([k, dry(s, c, cx, cz, k)]).toEqual([k, { done: false, polls: k, calls: 0 }]);
    });
  });

  test("the world's edge (Review Focus 3): the last decorated column at +x equals the windowed reference, with nothing read beyond the limit", () => {
    const cx = WINDOW_HALF / 16 - 1 - R;
    // A row where the reference's search meets voxels past the limit.
    const cz = 47;
    const s = filled(ctx, cx, cz);
    const open = settleFarOf(ctx);
    let past = 0;
    const far: SettleFar = {
      solid(x, y, z) {
        if (x >= WINDOW_HALF) past++;
        return open.solid(x, y, z);
      },
      fluid: (x, y, z) => open.fluid(x, y, z),
    };
    // Closed beyond the limit, where a point probe would throw, and at the bedrock row.
    expect([far.solid(WINDOW_HALF, 60, 0), far.fluid(WINDOW_HALF, 60, 0)]).toEqual([true, NO_FLUID]);
    expect(far.solid(WINDOW_HALF - 1, MIN_Y, 0)).toBe(true);
    past = 0;
    const want = windowedReference(regionView(s, cx - R, cz - R, 2 * R + 1, 2 * R + 1), cx, cz, R, far);
    expect(past, 'the voxels past the limit the reference asks for').toBeGreaterThan(0);
    expect(fillColumnD(s, ctx, cx, cz, NEVER)).toBe(true);
    const got = s.final(cx, cz)!;
    let differ = 0;
    let wet = 0;
    for (let y = -64; y < 320; y++) {
      for (let z = 16 * cz; z < 16 * cz + 16; z++) {
        for (let x = 16 * cx; x < 16 * cx + 16; x++) {
          const b = got.fluid(x & 15, y, z & 15);
          if (b !== want(x, y, z)) differ++;
          if (b !== s.proto(cx, cz)!.fluid(x & 15, y, z & 15)) wet++;
        }
      }
    }
    expect(differ).toBe(0);
    expect(wet, 'the settle makes water there').toBeGreaterThan(0);
  }, 60_000);
});

describe("D's step 2b: the reveal table (SP7b spec §3.3, §3.5, D19)", () => {
  test("decorateStatsInto reports the springs and entries on SETTLE_WINDOWS[0]'s spring column: one spring in its window, the slot's header count of entries", () => {
    // The interior column whose springs step accepts the window's water spring (`terrainSpringsDebug`).
    const w = SETTLE_WINDOWS[0]!;
    const list = newSpringList();
    const found: Array<[number, number]> = [];
    for (let cz = 6 * w.b; cz < 6 * w.b + 6; cz++) {
      for (let cx = 6 * w.a; cx < 6 * w.a + 6; cx++) {
        terrainSpringsDebug(ctx, cx, cz, list);
        if (list.n > 0) found.push([cx, cz]);
      }
    }
    expect(found).toHaveLength(1);
    const [sx, sz] = found[0]!;
    const s = createStore({ shared: true, maxBlockBytes: 32 * MiB, maxByteBytes: 32 * MiB });
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) expect(fillColumnT(s, ctx, sx + dx, sz + dz, NEVER)).toBe(true);
    expect(fillColumnD(s, ctx, sx, sz, NEVER)).toBe(true);
    const out = new Int32Array(5);
    decorateStatsInto(out);
    const table = s.final(sx, sz)!.revealTable();
    expect(table, 'the spring column holds a reveal slot').not.toBeNull();
    expect(out[3], 'springs').toBe(1);
    expect(out[4], 'entries').toBe(table!.length - 3);
    expect(out[4]).toBeGreaterThan(0);
    expect(table![0]! & 0xffff).toBe(out[4]);
  }, 60_000);

  test('a column with no spring in its window holds REC_REVEAL −1 (a source on the floor under open air is no spring)', () => {
    const s = synthetic((x, y, z) => {
      if (y < 60) return STONE << 8;
      return x === X0 + 8 && y === 60 && z === Z0 + 8 ? (AIR << 8) | WATER_SOURCE : AIR << 8;
    });
    const r = runD(s);
    expect(r.changed).toBeGreaterThan(0);
    expect([r.springs, r.entries]).toEqual([0, 0]);
    expect(s.table.ints[s.table.find(KX, KZ) + REC_REVEAL]).toBe(-1);
    expect(s.final(KX, KZ)!.revealTable()).toBeNull();
  });

  test("a column whose 3 × 3 holds a spring whose flow never enters the column holds REC_REVEAL −1, no empty slot (rulings P13)", () => {
    // A rock face in the +x neighbour, its spring 11 blocks from K, the outlet west at x = X0 + 25:
    // the fall lands on the floor at y 60 and spreads 7, to x = X0 + 18 at the nearest, never into K.
    const sx = X0 + 26;
    const s = synthetic((x, y, z) => {
      if (y < 60) return STONE << 8;
      if (x === sx && y === 75 && z === Z0 + 8) return (AIR << 8) | WATER_SOURCE;
      if (x >= sx && x < X0 + 32 && y < 80) return STONE << 8;
      return AIR << 8;
    });
    const r = runD(s);
    expect(r.springs).toBe(1);
    expect(r.entries).toBe(0);
    expect(r.changed, 'the flow stays out of K').toBe(0);
    expect(s.table.ints[s.table.find(KX, KZ) + REC_REVEAL]).toBe(-1);
  });

  test("the rock face's spring flow in K gets a slot: one spring, its entries the slot's (the fall and the spill below)", () => {
    const s = synthetic(rockFace);
    const r = runD(s);
    expect(r.springs).toBe(1);
    const table = s.final(KX, KZ)!.revealTable()!;
    expect(table).not.toBeNull();
    expect(r.entries).toBe(table.length - 3);
    expect(r.entries).toBeGreaterThan(15);
  });
});

describe("D's contact rock (SP8b1 spec §4.5, §4.8)", () => {
  const L = (AIR << 8) | LAVA_SOURCE;
  const W = (AIR << 8) | WATER_SOURCE;
  const ROCK = OBSIDIAN << 8;
  /** Voxels of a world of stone, by place (x − X0, y, z − Z0), with their value. */
  type Voxels = ReadonlyArray<readonly [x: number, y: number, z: number, value: number]>;
  const inStone = (voxels: Voxels): WorldFn => {
    const at = new Map(voxels.map(([x, y, z, v]) => [`${X0 + x},${y},${Z0 + z}`, v]));
    return (x, y, z) => at.get(`${x},${y},${z}`) ?? STONE << 8;
  };
  const INSIDE: Voxels = [[4, 50, 4, L], [5, 50, 4, W]];
  const BORDER_AND_BELOW: Voxels = [[15, 50, 4, L], [16, 50, 4, W], [15, 49, 4, W]];
  const blockMask = (s: VoxelStore): number => s.table.ints[s.table.find(KX, KZ) + REC_GEN_BLOCK_MASK]!;
  /** The slots in use of each pool, none of them waiting to be reclaimed. */
  const usedSlots = (s: VoxelStore): number[] => {
    s.drain();
    return [s.blockPool, s.bytePool].map((p) => p.slotCount() - p.freeCount());
  };
  /** K's values (state << 8 | fluid), 98,304 of them by column voxel index: the final set's, or the generated layers'. */
  const valuesOf = (s: VoxelStore, which: 'final' | 'generated' | 'proto', cx = KX, cz = KZ): Uint32Array => {
    const v = s[which](cx, cz)!;
    const out = new Uint32Array(98304);
    for (let sy = 0; sy < SECTIONS; sy++) {
      const b = v.sectionBlocks(sy);
      const f = v.sectionFluid(sy);
      for (let i = 0; i < 4096; i++) out[4096 * sy + i] = ((typeof b === 'number' ? b : b[i]!) << 8) | (typeof f === 'number' ? f : f[i]!);
    }
    return out;
  };
  /** The voxels where `got` is not `want`: `x,y,z` in K, then `got`'s value. */
  const differing = (got: Uint32Array, want: Uint32Array): Record<string, number> => {
    const out: Record<string, number> = {};
    for (let i = 0; i < got.length; i++) if (got[i] !== want[i]) out[`${i & 15},${(i >> 8) - 64},${(i >> 4) & 15}`] = got[i]!;
    return out;
  };

  test.each<{ name: string; voxels: Voxels; rock: Record<string, number> }>([
    { name: 'inside one column', voxels: INSIDE, rock: { '4,50,4': ROCK } },
    { name: 'over the +x border', voxels: [[15, 50, 4, L], [16, 50, 4, W]], rock: { '15,50,4': ROCK } },
    { name: 'over the +z border', voxels: [[4, 50, 15, L], [4, 50, 16, W]], rock: { '4,50,15': ROCK } },
    { name: 'over the −x border, K holding the lava', voxels: [[0, 50, 4, L], [-1, 50, 4, W]], rock: { '0,50,4': ROCK } },
    { name: 'over the −z border, K holding the lava', voxels: [[4, 50, 0, L], [4, 50, -1, W]], rock: { '4,50,0': ROCK } },
    { name: 'over the −x border, water below the lava too', voxels: [[0, 50, 4, L], [-1, 50, 4, W], [0, 49, 4, W]], rock: { '0,50,4': ROCK } },
    { name: 'over the −z border, water below the lava too', voxels: [[4, 50, 0, L], [4, 50, -1, W], [4, 49, 0, W]], rock: { '4,50,0': ROCK } },
    { name: 'K holds only the water', voxels: [[-1, 50, 4, L], [0, 50, 4, W]], rock: {} },
    { name: 'water over lava, two sections', voxels: [[4, 47, 4, L], [4, 48, 4, W]], rock: { '4,47,4': ROCK } },
    { name: 'lava over water, two sections', voxels: [[4, 48, 4, L], [4, 47, 4, W]], rock: { '4,47,4': STONE << 8 } },
    { name: 'border and below', voxels: BORDER_AND_BELOW, rock: { '15,50,4': ROCK } },
  ])('$name: the rock, and nothing else of K, changes in the final set and in the generated layers', ({ voxels, rock }) => {
    const s = synthetic(inStone(voxels));
    const r = runD(s, null, ctxRock);
    const proto = valuesOf(s, 'proto');
    expect(differing(valuesOf(s, 'final'), proto)).toEqual(rock);
    expect(differing(valuesOf(s, 'generated'), proto)).toEqual(rock);
    expect([r.rounds, r.rocks]).toEqual([1, Object.keys(rock).length]);
  });

  test('an edit in a section with contact rock: the final set holds both, the generated layers the rock alone', () => {
    const s = synthetic(inStone(INSIDE));
    const [sy, idx] = [(50 + 64) >> 4, (((50 + 64) & 15) << 8) | (4 << 4)];
    runD(s, { sy: Uint8Array.of(sy, sy), idx: Uint16Array.of(idx | 4, idx | 9), value: Uint32Array.of(AIR << 8, GLASS << 8) }, ctxRock);
    const proto = valuesOf(s, 'proto');
    expect(differing(valuesOf(s, 'final'), proto)).toEqual({ '4,50,4': AIR << 8, '9,50,4': GLASS << 8 });
    expect(differing(valuesOf(s, 'generated'), proto)).toEqual({ '4,50,4': ROCK });
  });

  test('the option off: the touching pair stays as T left it, no section takes a slot and no block mask is set', () => {
    const s = synthetic(inStone(INSIDE));
    const before = usedSlots(s);
    const r = runD(s, null, ctxOff);
    const proto = valuesOf(s, 'proto');
    expect(differing(valuesOf(s, 'final'), proto)).toEqual({});
    expect(differing(valuesOf(s, 'generated'), proto)).toEqual({});
    // Aux A's slot, as every D takes.
    expect(usedSlots(s)).toEqual([before[0], before[1]! + 1]);
    expect(blockMask(s)).toBe(0);
    expect([r.rounds, r.rocks]).toEqual([0, 0]);
  });

  /** 8 × 8 sources at y 80 over open air (over 1,024 visits), above a floor whose top layer holds rows of lava sources. */
  const pouring: WorldFn = (x, y, z) => {
    if (y < 59) return STONE << 8;
    if (y === 59) return (x & 3) === 0 ? L : STONE << 8;
    return y === 80 && x >= X0 - 4 && x < X0 + 4 && z >= Z0 && z < Z0 + 8 ? W : AIR << 8;
  };
  test.each<{ name: string; world: WorldFn; settles: boolean }>([
    { name: 'border and below', world: inStone(BORDER_AND_BELOW), settles: false },
    { name: 'water poured on lava', world: pouring, settles: true },
  ])('Review Focus 3, $name: a stop at each of the polls writes nothing, and a whole run after them is a fresh store\'s', ({ world, settles }) => {
    const fresh = synthetic(world);
    const before = finalState(fresh);
    let polls = 0;
    expect(fillColumnD(fresh, ctxRock, KX, KZ, () => { polls++; return false; })).toBe(true);
    const out = new Int32Array(9);
    decorateStatsInto(out);
    expect(out[8]).toBeGreaterThan(0);
    // Polls inside the settle too, in more than one round.
    if (settles) expect([polls > 9 * 10 + 2, out[7]! > 1]).toEqual([true, true]);

    const s = synthetic(world);
    expect(finalState(s)).toEqual(before);
    for (let k = 1; k <= polls; k++) {
      let n = 0;
      expect(fillColumnD(s, ctxRock, KX, KZ, () => ++n === k), `stop at poll ${k}`).toBe(false);
      expect(finalState(s), `stop at poll ${k}`).toEqual(before);
      expect(blockMask(s), `stop at poll ${k}`).toBe(0);
      expect(statusOf(s, KX, KZ)).toBe(STATUS_PROTO);
    }
    runD(s, null, ctxRock);
    for (const which of ['final', 'generated'] as const) expect(differing(valuesOf(s, which), valuesOf(fresh, which)), which).toEqual({});
    expect(blockMask(s)).toBe(blockMask(fresh));
    expect(usedSlots(s)).toEqual(usedSlots(fresh));
  }, 60_000);

  test('Review Focus 3: a record that held contact rock, decorated again without it, keeps no mask and no slot', () => {
    const s = synthetic(inStone(BORDER_AND_BELOW));
    // Written but not committed, so the column can be opened again.
    expect(decorateStage(ctxRock, s.neighborhood(KX, KZ), s.reopenColumn(KX, KZ, 1), NEVER)).toBe(true);
    expect(blockMask(s)).toBe(1 << ((50 + 64) >> 4));
    runD(s, null, ctxOff);
    expect(blockMask(s)).toBe(0);
    const fresh = synthetic(inStone(BORDER_AND_BELOW));
    runD(fresh, null, ctxOff);
    expect(usedSlots(s)).toEqual(usedSlots(fresh));
    expect(differing(valuesOf(s, 'generated'), valuesOf(s, 'proto'))).toEqual({});
  });

  test('neighbours agree: the 3 × 3 columns round C1 (seed 1) decorated in row order and in reverse hold the same values', () => {
    const c1 = ctxFor('1', {}, { contacts: true });
    const [cx, cz] = [151, 28];
    const cols: Array<readonly [number, number]> = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) cols.push([cx + dx, cz + dz]);
    /** D of the nine in `order`, on a store of its own and from an empty memo, and their contact rocks in all. */
    const decorated = (order: ReadonlyArray<readonly [number, number]>): { s: VoxelStore; rocks: number } => {
      const s = createStore({ shared: true, maxBlockBytes: 32 * MiB, maxByteBytes: 32 * MiB });
      for (let dz = -R - 1; dz <= R + 1; dz++) for (let dx = -R - 1; dx <= R + 1; dx++) expect(fillColumnT(s, c1, cx + dx, cz + dz, NEVER)).toBe(true);
      resetSeedMemo();
      const out = new Int32Array(9);
      let rocks = 0;
      for (const [x, z] of order) {
        expect(fillColumnD(s, c1, x, z, NEVER)).toBe(true);
        decorateStatsInto(out);
        rocks += out[8]!;
      }
      return { s, rocks };
    };
    const rows = decorated(cols);
    const reverse = decorated([...cols].reverse());
    expect(rows.rocks).toBeGreaterThan(0);
    expect(reverse.rocks).toBe(rows.rocks);
    for (const [x, z] of cols) expect(differing(valuesOf(reverse.s, 'final', x, z), valuesOf(rows.s, 'final', x, z)), `column (${x}, ${z})`).toEqual({});
  }, 60_000);

  test('no entry of the reveal table names a contact rock: a water and a lava spring of one rock face, run together', () => {
    // `rockFace`'s water spring at y 75, and a lava spring 5 below it in the same face.
    const s = synthetic((x, y, z) => (x === X0 + 8 && y === 70 && z === Z0 + 8 ? L : rockFace(x, y, z)));
    const r = runD(s, null, ctxRock);
    expect(r.springs).toBe(2);
    const g = s.generated(KX, KZ)!;
    const p = s.proto(KX, KZ)!;
    const rocks = new Set<number>();
    for (let i = 0; i < 98304; i++) {
      const [lx, y, lz] = [i & 15, (i >> 8) - 64, (i >> 4) & 15];
      if (g.block(lx, y, lz) !== p.block(lx, y, lz)) rocks.add(i);
    }
    expect(rocks.size).toBe(r.rocks);
    expect(g.block(7, 70, 8)).toBe(COBBLESTONE);
    const named = [...s.final(KX, KZ)!.revealTable()!.subarray(3)].map(revealEntryIndex);
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((i) => rocks.has(i))).toEqual([]);
  });

  test('a neighbour freed, claimed again without its water: the pair kept for that border is not laid', () => {
    const s = synthetic(inStone([[15, 50, 4, L], [16, 50, 4, W]]));
    resetSeedMemo();
    // Not committed, so K runs again.
    expect(decorateStage(ctxRock, s.neighborhood(KX, KZ), s.reopenColumn(KX, KZ, 1), NEVER)).toBe(true);
    expect(blockMask(s)).not.toBe(0);
    s.freeColumn(KX + 1, KZ);
    claimProto(s, inStone([]), KX + 1, KZ);
    expect(runD(s, null, ctxRock).rocks).toBe(0);
    expect(s.final(KX, KZ)!.fluid(15, 50, 4)).toBe(LAVA_SOURCE);
  });

  test("the memo's counts name the seed lists alone: 65 a run with the contacts on, 51 of them kept for the next column", () => {
    const s = synthetic(inStone(BORDER_AND_BELOW), undefined, 1);
    resetSeedMemo();
    const out = new Int32Array(3);
    runD(s, null, ctxRock);
    seedMemoStatsInto(out);
    expect([...out]).toEqual([0, 65, 25]);
    expect(fillColumnD(s, ctxRock, KX + 1, KZ, NEVER)).toBe(true);
    seedMemoStatsInto(out);
    expect([...out]).toEqual([51, 14, 30]);
  });
});
