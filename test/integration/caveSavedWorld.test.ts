/**
 * A world saved before SP6a, opened with edits in what are now caves (the SP6a plan's Review Focus 2; spec §3.3,
 * §12.4, D20, D36): a GV5 record (schema 2, `params.density.defs` the SP5c default tree of
 * `test/fixtures/sp5c-density-trees.json`) whose `ColumnDiffV1` places stone at a voxel the T stage now tags cheese and
 * digs a voxel T leaves solid, opened through `openPersistWorld` (the page's open on the real stack). The world opens
 * with today's tree and the older-generator flag; the edits read back; the placed stone keeps the T stage's tag in the
 * final set (`replaceBlocks` keeps the section's cave entry) and the dug voxel's tag is 0 (it was rock: not cave).
 * The X-ray's half (Task 17, SP6a spec §5.1): `meshXray` over the final sets' padded sections shows a wall toward the
 * placed stone from each hollow neighbour, kind its tag, and no face owned by the dug voxel (air, tag 0: not hollow).
 *
 * SP6b's Review Focus 2 (Task 20; spec §5.2, §14.4, D29): a GV8 world (schema 4, both built-in trees as GV8 stored them,
 * `test/fixtures/gv8-*-trees.json`) whose diff digs (x, −60, z), which today's T leaves rock under the rock floor, and
 * places stone at a cave voxel above it, opens with today's trees (the migration) and the older-generator flag; the dug
 * voxel reads air with cave byte 0, the placed stone keeps its column's whole cave byte (kind and cave biome), and the
 * X-ray shows no wall toward the dug voxel and none owned by it. Task 22 extends it: the stone is placed where SP6b's
 * rule 4 would put a cave block (moss, clay, dripstone, ash or the abyss's strata) were the voxel generated solid, and it
 * keeps its state: rule 4 never runs on a published edit.
 *
 * SP7a's Review Focus 1 (Task 18; spec §9.3, §15.4, D23, D34): a GV9 world (schema 5, the GV9 default surface tree of
 * `test/fixtures/gv9-surface-trees.json`) whose diff digs three voxels of a cave that today's aquifer floods (air with
 * fluid 0 at three tagged voxels stacked on the cave's floor voxel, each where today's `fluidAt` is water) and places
 * stone at that floor voxel, opens with today's surface tree and the older-generator flag; the dug voxels stay a dry
 * pocket (dry until touched, the SP7c spec §8.2) with the water around them as D generated it (`WATER_SOURCE`, or the
 * settled byte where the generated-fluid layer holds the section); the stone keeps its state and its column's cave byte;
 * a `revert` of a dug voxel writes the generated value (`store.generated`), removes its entry, and reads the same after a
 * reload; and `meshFluid` draws the water's faces toward the pocket.
 *
 * SP7f's old world (Task 1; its spec §9, D7): a version 10 world (`test/fixtures/world-v10.json`, `test/harness/v10World.ts`)
 * saved beside cut water fronts: a stone where the lengthened stream will run, a dam with its water still receding (so
 * the save holds ticks) and a finite residue. It opens with its blocks, the receded water gone and the residue kept.
 * Task 16 runs it on, the sim ticking: every saved tick is there at each open, and a touch of the lengthened front rests.
 * SP8b1 (its spec §4.11) asks the same of it under version 12, and that a third open holds what the run left.
 *
 * SP8b1's old world: a version 11 world (`test/fixtures/world-v11.json`, `test/harness/v11World.ts`), whose places
 * version 12 generates otherwise (ice, contact rock, a lava lake, ore). Every entry stays through 200 ticks and a reload.
 *
 * SP7e's lava placed in older worlds (Task 42; its spec §12.3): a world with `fluidSim: 1` and no `lavaSim` holds a lava
 * bucket's source, bit 7 clear, and the step that placed it. Each open makes both small, still, until a flush stores it.
 */
import { expect, test, vi } from 'vitest';
import { CAVE_KIND, caveKindOf, GENERATOR_VERSION } from '../../src/core/constants';
import { colKey, colKeyCx, colKeyCz } from '../../src/core/coords';
import { parseHex64 } from '../../src/core/hash';
import { canonicalJSON } from '../../src/core/params/canonical';
import { DEFAULT_DENSITY_TREE, DEFAULT_SURFACE_RULES } from '../../src/core/params/defaultTrees';
import { resolveProfile } from '../../src/core/params/profiles';
import type { JsonObject } from '../../src/core/params/migrate';
import { cavePickerOf } from '../../src/gen/biomes/cavePicker';
import { terrainStage } from '../../src/gen/pipeline/terrainStage';
import { createDensityContext } from '../../src/gen/density/context';
import { aquiferOf, fluidAt } from '../../src/gen/fluids/aquifer';
import { surfaceContextOf } from '../../src/gen/surface/context';
import { surfaceProbeColumn } from '../../src/gen/surface/probe';
import { newSurfaceScan, scanColumn } from '../../src/gen/surface/scan';
import { createMeshBuilder } from '../../src/mesh/builder';
import { fluidDepths, meshFluid } from '../../src/mesh/fluid';
import { unpackFluid } from '../../src/mesh/packing';
import { unpackXray } from '../../src/mesh/packing';
import { meshXray } from '../../src/mesh/xray';
import { decodeColumnDiff, encodeColumnDiff } from '../../src/persist/diffCodec';
import { createMemoryKV, type MemoryKV } from '../../src/persist/memory';
import { createSaves, historyOps, loadParams, newState, NO_VALUE, wholeWrite, type StateRecord, type WorldDump } from '../../src/persist/saves';
import { DEFAULT_MAP_STATE, openMapSession } from '../../src/ui/map/mapState';
import { generatedAt } from '../../src/sim/edits';
import { createFluidSim, type FluidSim, type SimClock } from '../../src/sim/fluidSim';
import { STATE_BOUNDS } from '../../src/ui/world/stateBounds';
import { newWorldRecord, OLDER_GENERATOR_NOTICE } from '../../src/ui/world/worldPage';
import { FLUID_FINITE, FLUID_NONE, FLUID_WATER, fluidType, LAVA_SOURCE, NO_FLUID, volumeOf, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, COBBLESTONE, FULL_FACES, ICE, OBSIDIAN, PASS, REGISTRY, STONE } from '../../src/world/blocks/index';
import { ALL_FACES, PASS_OPAQUE } from '../../src/world/blocks/kinds';
import type { NeighborhoodReader } from '../../src/world/store/api';
import { REC_GEN_FLUID_MASK } from '../../src/world/store/columnTable';
import { copyPaddedSection, createPaddedSection, padIndex } from '../../src/world/store/padded';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import { ctxFor } from '../harness/gen';
import { gv8DensityTrees, gv8SurfaceTrees } from '../harness/gv8Trees';
import { gv9SurfaceTrees } from '../harness/gv9Trees';
import { openPersistWorld, type PersistWorld } from '../harness/persistWorld';
import { genRegion } from '../harness/region';
import { sp5cTrees } from '../harness/sp5cTrees';
import { readV10World, V10 } from '../harness/v10World';
import { readV11World, V11, v11Entries } from '../harness/v11World';
import { quadsOf } from '../unit/fixtures/padded';

// The tick engine, wrapped so that the version 10 world's case can read the one its open built (it runs the real one).
vi.mock('../../src/sim/fluidSim', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/sim/fluidSim')>();
  return { ...real, createFluidSim: vi.fn(real.createFluidSim) };
});

const MiB = 1 << 20;
/** A generator key no world of today's generator has (the record's, from SP5c). */
const OLD = 'f00df00df00df00d';

interface Voxel { readonly x: number; readonly y: number; readonly z: number }

/** Per face (north, east, south, west, up, down): the normal axis, its sign and the unit normal (master face order). */
const AXIS = [2, 0, 2, 0, 1, 1] as const;
const SIGN = [-1, 1, 1, -1, 1, -1] as const;
const NORMAL: ReadonlyArray<readonly [number, number, number]> = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
const OPPOSITE = [2, 3, 0, 1, 5, 4] as const;

/**
 * The X-ray faces of section `sy` of column (cx, cz), each unit face keyed `x,y,z,face,kind` by the world voxel that
 * owns it, and the section's padded copy (`meshXray` over `copyPaddedSection`, as the mesh job runs it).
 */
function xrayFaces(nb: NeighborhoodReader, cx: number, cz: number, sy: number): { faces: Set<string>; tagAt: (v: Voxel) => number; blockAt: (v: Voxel) => number } {
  const padded = createPaddedSection();
  copyPaddedSection(nb, sy, padded);
  const b = createMeshBuilder();
  meshXray(padded, b);
  const view = b.view(3);
  const faces = new Set<string>();
  for (let q = 0; q < view.vertices / 4; q++) {
    const { face: f, kind } = unpackXray(view.data[4 * q]!);
    const corners = [0, 1, 2, 3].map((k) => [0, 1, 2].map((a) => view.position[4 * (4 * q + k) + a]! / 8));
    const lo = [0, 1, 2].map((a) => Math.min(...corners.map((c) => c[a]!)));
    const hi = [0, 1, 2].map((a) => Math.max(...corners.map((c) => c[a]!)));
    const a = AXIS[f]!;
    lo[a] = SIGN[f]! > 0 ? corners[0]![a]! - 1 : corners[0]![a]!;
    hi[a] = lo[a]! + 1;
    for (let y = lo[1]!; y < hi[1]!; y++) {
      for (let z = lo[2]!; z < hi[2]!; z++) {
        for (let x = lo[0]!; x < hi[0]!; x++) faces.add(`${16 * cx + x},${16 * sy - 64 + y},${16 * cz + z},${f},${kind}`);
      }
    }
  }
  const local = (v: Voxel): number => padIndex(v.x - 16 * cx, v.y + 64 - 16 * sy, v.z - 16 * cz);
  return { faces, tagAt: (v) => padded.cave[local(v)]! & 15, blockAt: (v) => padded.blocks[local(v)]! };
}

/**
 * The first column of seed 42 (default) from (0, 0) outward whose T output holds a cheese-tagged voxel: that voxel and
 * a voxel T leaves solid (stone, tag 0) in the same column.
 */
function findVoxels(): { cx: number; cz: number; cheese: Voxel; rock: Voxel } {
  const ctx = ctxFor('42');
  for (let r = 0; r < 6; r++) {
    for (let dz = (-r) | 0; dz <= r; dz++) {
      for (let dx = (-r) | 0; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const store = createStore({ shared: false, maxBlockBytes: 8 * MiB, maxByteBytes: 8 * MiB });
        const w = store.claimColumn(dx, dz, 0);
        expect(terrainStage(ctx, dx, dz, w, () => false)).toBe(true);
        w.commit(1);
        const v = store.proto(dx, dz)!;
        let cheese: Voxel | null = null, rock: Voxel | null = null;
        for (let y = -63; y < 320 && (cheese === null || rock === null); y++) {
          for (let lz = 0; lz < 16; lz++) {
            for (let lx = 0; lx < 16; lx++) {
              const at = { x: 16 * dx + lx, y, z: 16 * dz + lz };
              if (cheese === null && caveKindOf(v.cave(lx, y, lz)) === CAVE_KIND.cheese && v.block(lx, y, lz) === AIR) cheese = at;
              if (rock === null && y > 0 && v.block(lx, y, lz) === STONE && v.cave(lx, y, lz) === 0) rock = at;
            }
          }
        }
        if (cheese !== null && rock !== null) return { cx: dx, cz: dz, cheese, rock };
      }
    }
  }
  throw new Error('no cheese voxel within 5 columns of (0, 0)');
}

test('a GV5 world with edits in what are now caves opens with the caves: today\'s tree, the older-generator flag, the edits read back, the stone keeps its cheese tag and the dug voxel has none; the X-ray walls the stone and not the dug voxel (Review Focus 2)', async () => {
  const { cx, cz, cheese, rock } = findVoxels();
  const kv = createMemoryKV();
  const id = 'gv5';
  const session = openMapSession({ ...DEFAULT_MAP_STATE, seed: '42', profile: 'default' }, () => [1, 2]);
  const world = newWorldRecord(id, 'A GV5 world', session.state, 1_700_000_000_000);
  const state = { ...newState(id, STATE_BOUNDS), player: { x: 16 * cx + 8.5, y: 140.25, z: 16 * cz + 7.5, yaw: 0, pitch: -10, mode: 'fly' as const, speed: 12 } };
  expect((await createSaves(kv).create(world, state)).status).toBe('complete');
  // The SP5c record: schema 2, the SP5c default tree, generator version 5 and its genKey; one column of edits.
  const sp5c = { density: { defs: sp5cTrees().default } } as unknown as JsonObject;
  const entry = (v: Voxel, value: number) => ({ sy: (v.y + 64) >> 4, idx: (((v.y + 64) & 15) << 8) | ((v.z & 15) << 4) | (v.x & 15), value });
  const entries = [entry(cheese, STONE << 8), entry(rock, AIR << 8)];
  expect((await kv.write([
    { op: 'put', store: 'worlds', key: id, value: { ...world, params: sp5c, schemaVersion: 2, generatorVersion: 5, genKey: OLD } },
    { op: 'put', store: 'diffs', key: [id, colKey(cx, cz)], value: encodeColumnDiff({
      sy: Uint8Array.from(entries, (e) => e.sy), idx: Uint16Array.from(entries, (e) => e.idx), value: Uint32Array.from(entries, (e) => e.value),
    }, parseHex64(OLD)) },
  ])).status).toBe('complete');

  const p = await openPersistWorld({ kv, worldId: id, rd: 4 });
  try {
    expect([p.centre.cx, p.centre.cz]).toEqual([cx, cz]);
    // Opened with today's tree (D36's migration) and flagged older (D8), its notice shown once.
    const params = loadParams(p.kept());
    expect(params.ok).toBe(true);
    if (!params.ok) return;
    expect(canonicalJSON(params.value.density.defs)).toBe(canonicalJSON(DEFAULT_DENSITY_TREE));
    expect(p.opened.older).toBe(true);
    expect(p.notices.filter((t) => t === OLDER_GENERATOR_NOTICE).length).toBe(1);
    p.store.enterRead();
    try {
      // The edits read back: the stone floats where it was placed, the dug voxel is air.
      expect(p.store.blockAt(cheese.x, cheese.y, cheese.z)).toBe(STONE);
      expect(p.store.blockAt(rock.x, rock.y, rock.z)).toBe(AIR);
      // The final set keeps T's tag under the edit (`replaceBlocks` kept the section's cave entry); the dug voxel: 0.
      const fin = p.store.final(cx, cz)!;
      expect(caveKindOf(fin.cave(cheese.x & 15, cheese.y, cheese.z & 15))).toBe(CAVE_KIND.cheese);
      expect(fin.cave(rock.x & 15, rock.y, rock.z & 15)).toBe(0);
      expect(fin.block(cheese.x & 15, cheese.y, cheese.z & 15)).toBe(STONE);

      // The X-ray (spec §5.1): each hollow neighbour of the placed stone shows a wall toward it, kind its tag; the stone
      // is an opaque full cube, so it is not hollow and owns no face.
      const opaqueFull = (s: number): boolean => PASS[s] === PASS_OPAQUE && FULL_FACES[s] === ALL_FACES;
      const sectionOf = (v: Voxel): number => (v.y + 64) >> 4;
      const nb = p.store.neighborhood(cx, cz);
      let walls = 0;
      for (let f = 0; f < 6; f++) {
        const [dx, dy, dz] = NORMAL[f]!;
        const n = { x: cheese.x + dx, y: cheese.y + dy, z: cheese.z + dz };
        const ncx = n.x >> 4;
        const ncz = n.z >> 4;
        const x = xrayFaces(ncx === cx && ncz === cz ? nb : p.store.neighborhood(ncx, ncz), ncx, ncz, sectionOf(n));
        const tag = x.tagAt(n);
        if (tag === 0 || opaqueFull(x.blockAt(n))) continue;
        expect(x.faces, `the hollow neighbour ${n.x},${n.y},${n.z} (kind ${tag}) shows no wall toward the placed stone`).toContain(`${n.x},${n.y},${n.z},${OPPOSITE[f]},${tag}`);
        walls++;
      }
      expect(walls, 'the placed stone has no hollow neighbour (the case is vacuous)').toBeGreaterThan(0);
      const own = xrayFaces(nb, cx, cz, sectionOf(cheese));
      expect([...own.faces].filter((k) => k.startsWith(`${cheese.x},${cheese.y},${cheese.z},`))).toEqual([]);
      // The dug voxel: air with tag 0 (it was rock), so not hollow: it owns no X-ray face.
      const dug = xrayFaces(nb, cx, cz, sectionOf(rock));
      expect(dug.tagAt(rock)).toBe(0);
      expect(dug.blockAt(rock)).toBe(AIR);
      expect([...dug.faces].filter((k) => k.startsWith(`${rock.x},${rock.y},${rock.z},`))).toEqual([]);
    } finally {
      p.store.exitRead();
    }
  } finally {
    p.dispose();
  }
});

/** Rule 4's states (SP6b spec §3.4). */
const RULE4_STATES: ReadonlySet<number> = new Set(['moss_block', 'clay', 'dripstone_block', 'abyss_ash', 'abyss_stone', 'abyss_shale', 'cracked_abyss_stone', 'abyss_stone_veined'].map((k) => REGISTRY.parseStateKey(k)));

/**
 * The first column of seed 42 (default, today's T) from (0, 0) outward holding a tagged air voxel at y > −60 whose cave
 * byte carries a cave biome (high nibble ≠ 0) and that rule 4 would give one of its states were it solid (the default
 * rules over the probe's rebuild of the column with that voxel made solid; the first column with any tagged air voxel
 * when none within 5 does), and a position whose voxel at y −60 T leaves solid with cave byte 0 (rock under the rock
 * floor): that voxel at −60, the cave voxel with its whole cave byte, and the state rule 4 would give it (or −1).
 */
function findFloorVoxels(): { cx: number; cz: number; dug: Voxel; cave: Voxel; caveByte: number; ruled: number } {
  const ctx = ctxFor('42');
  const sc = surfaceContextOf(ctx);
  /** The default rules' state at voxel (lx, y, lz) of column (cx, cz) made solid, on the probe's rebuild of the column. */
  const solidState = (cx: number, cz: number, lx: number, y: number, lz: number): number => {
    const c = surfaceProbeColumn(sc, cx, cz);
    const p = (lz << 4) | lx;
    const solid = c.solid.slice();
    solid[256 * (y + 64) + p] = 1;
    const scan = scanColumn(newSurfaceScan(), sc.settings, sc.density.columns.get(cx, cz), solid, c.water, c.biomes, c.tags, { inputs: cavePickerOf(ctx), pass: c.pass });
    return sc.reference.state(scan, sc.settings, p, y);
  };
  let fallback: { cx: number; cz: number; dug: Voxel; cave: Voxel; caveByte: number; ruled: number } | null = null;
  for (let r = 0; r < 6; r++) {
    for (let dz = (-r) | 0; dz <= r; dz++) {
      for (let dx = (-r) | 0; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const store = createStore({ shared: false, maxBlockBytes: 8 * MiB, maxByteBytes: 8 * MiB });
        const w = store.claimColumn(dx, dz, 0);
        expect(terrainStage(ctx, dx, dz, w, () => false)).toBe(true);
        w.commit(1);
        const v = store.proto(dx, dz)!;
        let dug: Voxel | null = null;
        for (let q = 0; q < 256 && dug === null; q++) {
          if (v.block(q & 15, -60, q >> 4) !== AIR && v.cave(q & 15, -60, q >> 4) === 0) dug = { x: 16 * dx + (q & 15), y: -60, z: 16 * dz + (q >> 4) };
        }
        if (dug === null) continue;
        for (let y = -59; y < 320; y++) {
          for (let lz = 0; lz < 16; lz++) {
            for (let lx = 0; lx < 16; lx++) {
              const b = v.cave(lx, y, lz);
              if (caveKindOf(b) === 0 || v.block(lx, y, lz) !== AIR) continue;
              const found = { cx: dx, cz: dz, dug, cave: { x: 16 * dx + lx, y, z: 16 * dz + lz }, caveByte: b, ruled: -1 };
              fallback ??= found;
              if (b >> 4 === 0) continue;
              const ruled = solidState(dx, dz, lx, y, lz);
              if (RULE4_STATES.has(ruled)) return { ...found, ruled };
            }
          }
        }
      }
    }
  }
  if (fallback === null) throw new Error('no cave voxel above the rock floor within 5 columns of (0, 0)');
  return fallback;
}

test('a GV8 world with edits where the rock floor closes opens with the floor and the cave biomes: today\'s trees, the older-generator flag, the dug voxel air with cave byte 0, the placed stone keeps its column\'s byte and its state (rule 4 never runs on a published edit); the X-ray walls nothing toward the dug voxel (SP6b Review Focus 2)', async () => {
  const { cx, cz, dug, cave, caveByte, ruled } = findFloorVoxels();
  // Rule 4 would give the placed voxel one of its cave states were T to generate it solid (Task 22: not vacuous).
  expect(RULE4_STATES.has(ruled), `rule 4 gives ${ruled} at the placed voxel`).toBe(true);
  const kv = createMemoryKV();
  const id = 'gv8';
  const session = openMapSession({ ...DEFAULT_MAP_STATE, seed: '42', profile: 'default' }, () => [1, 2]);
  const world = newWorldRecord(id, 'A GV8 world', session.state, 1_700_000_000_000);
  const state = { ...newState(id, STATE_BOUNDS), player: { x: 16 * cx + 8.5, y: 140.25, z: 16 * cz + 7.5, yaw: 0, pitch: -10, mode: 'fly' as const, speed: 12 } };
  expect((await createSaves(kv).create(world, state)).status).toBe('complete');
  // The GV8 record: schema 4, the default profile's params with both built-in trees as GV8 stored them, generator
  // version 8 and a genKey no world of today's generator has; one column of edits.
  const params = JSON.parse(canonicalJSON(resolveProfile('default'))) as Record<string, Record<string, unknown>>;
  params['density']!['defs'] = gv8DensityTrees().default;
  params['surface']!['rules'] = gv8SurfaceTrees().default;
  expect(canonicalJSON(params['density']!['defs'])).not.toBe(canonicalJSON(DEFAULT_DENSITY_TREE));
  expect(canonicalJSON(params['surface']!['rules'])).not.toBe(canonicalJSON(DEFAULT_SURFACE_RULES));
  const entry = (v: Voxel, value: number) => ({ sy: (v.y + 64) >> 4, idx: (((v.y + 64) & 15) << 8) | ((v.z & 15) << 4) | (v.x & 15), value });
  const entries = [entry(dug, AIR << 8), entry(cave, STONE << 8)];
  expect((await kv.write([
    { op: 'put', store: 'worlds', key: id, value: { ...world, params: params as unknown as JsonObject, schemaVersion: 4, generatorVersion: 8, genKey: OLD } },
    { op: 'put', store: 'diffs', key: [id, colKey(cx, cz)], value: encodeColumnDiff({
      sy: Uint8Array.from(entries, (e) => e.sy), idx: Uint16Array.from(entries, (e) => e.idx), value: Uint32Array.from(entries, (e) => e.value),
    }, parseHex64(OLD)) },
  ])).status).toBe('complete');

  const p = await openPersistWorld({ kv, worldId: id, rd: 4 });
  try {
    expect([p.centre.cx, p.centre.cz]).toEqual([cx, cz]);
    // Both trees are today's (MIGRATIONS[3] maps each GV8 tree to the live built-in one, D29); flagged older.
    const loaded = loadParams(p.kept());
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    // Identity (ruling P14); since SP6b's rule 4 (Task 22) the GV8 surface tree differs from today's canonically too.
    expect(loaded.value.density.defs).toBe(resolveProfile('default').density.defs);
    expect(loaded.value.surface.rules).toBe(resolveProfile('default').surface.rules);
    expect(canonicalJSON(loaded.value.density.defs)).toBe(canonicalJSON(DEFAULT_DENSITY_TREE));
    expect(canonicalJSON(loaded.value.surface.rules)).toBe(canonicalJSON(DEFAULT_SURFACE_RULES));
    expect(p.opened.older).toBe(true);
    expect(p.notices.filter((t) => t === OLDER_GENERATOR_NOTICE).length).toBe(1);
    p.store.enterRead();
    try {
      const fin = p.store.final(cx, cz)!;
      // The dug voxel under the floor: air, cave byte 0 (it was rock, not cave).
      expect(p.store.blockAt(dug.x, dug.y, dug.z)).toBe(AIR);
      expect(fin.cave(dug.x & 15, dug.y, dug.z & 15)).toBe(0);
      // The placed stone keeps its column's whole cave byte (kind and cave biome; `replaceBlocks` keeps the cave entry)
      // and its state (Task 22): the published edit is never re-ruled, so no moss, dripstone, ash or strata replaces it.
      expect(p.store.blockAt(cave.x, cave.y, cave.z)).toBe(STONE);
      expect(fin.block(cave.x & 15, cave.y, cave.z & 15)).toBe(STONE);
      expect(fin.cave(cave.x & 15, cave.y, cave.z & 15)).toBe(caveByte);

      // The X-ray: the dug voxel is not hollow (air, tag 0), so it owns no face, and no neighbour shows a wall toward it.
      const sectionOf = (v: Voxel): number => (v.y + 64) >> 4;
      const nb = p.store.neighborhood(cx, cz);
      const own = xrayFaces(nb, cx, cz, sectionOf(dug));
      expect(own.tagAt(dug)).toBe(0);
      expect(own.blockAt(dug)).toBe(AIR);
      expect([...own.faces].filter((k) => k.startsWith(`${dug.x},${dug.y},${dug.z},`))).toEqual([]);
      for (let f = 0; f < 6; f++) {
        const [dx, dy, dz] = NORMAL[f]!;
        const n = { x: dug.x + dx, y: dug.y + dy, z: dug.z + dz };
        const ncx = n.x >> 4;
        const ncz = n.z >> 4;
        const x = xrayFaces(ncx === cx && ncz === cz ? nb : p.store.neighborhood(ncx, ncz), ncx, ncz, sectionOf(n));
        expect([...x.faces].filter((k) => k.startsWith(`${n.x},${n.y},${n.z},${OPPOSITE[f]},`)), `a wall from ${n.x},${n.y},${n.z} toward the dug voxel`).toEqual([]);
      }
    } finally {
      p.store.exitRead();
    }
  } finally {
    p.dispose();
  }
});

/**
 * A cave floor under water in seed 42 (default, today's generator), found by a scan of the 7 × 7 columns around (0, 0)
 * generated up to 'D' (`genRegion`), each at local x and z 1 … 14 and y upward: a tagged air voxel holding water on a
 * solid voxel (the floor voxel, `stone`) with three more tagged water voxels stacked on it (`dug`, bottom first), each
 * with water beside it in the column, every one of the four where today's `fluidAt` is water. The first such floor
 * (columns row-major) whose dug voxels lie in sections the column's generated-fluid layer holds (the settle changed
 * them), else the first one.
 */
async function findFloodedFloor(): Promise<{ cx: number; cz: number; stone: Voxel; dug: Voxel[]; settled: boolean }> {
  const ctx = ctxFor('42');
  const inp = aquiferOf(ctx);
  const dc = createDensityContext(ctx);
  const store = (await genRegion({ seed: '42', params: resolveProfile('default'), cx0: -3, cz0: -3, w: 7, h: 7, upTo: 'D', order: 'spiral', threads: 1 })).view.store;
  let first: { cx: number; cz: number; stone: Voxel; dug: Voxel[]; settled: boolean } | null = null;
  for (let cz = -3; cz <= 3; cz++) {
    for (let cx = -3; cx <= 3; cx++) {
      const v = store.proto(cx, cz)!;
      const mask = store.table.ints[store.table.find(cx, cz) + REC_GEN_FLUID_MASK]!;
      const wet = (lx: number, y: number, lz: number): boolean =>
        v.block(lx, y, lz) === AIR && caveKindOf(v.cave(lx, y, lz)) !== 0 && fluidType(v.fluid(lx, y, lz)) === FLUID_WATER;
      const waterBeside = (lx: number, y: number, lz: number): boolean =>
        [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([ox, oz]) => fluidType(v.fluid(lx + ox!, y, lz + oz!)) === FLUID_WATER);
      for (let lz = 1; lz < 15; lz++) {
        for (let lx = 1; lx < 15; lx++) {
          for (let y = -62; y < 316; y++) {
            if (v.block(lx, y - 1, lz) === AIR || v.fluid(lx, y - 1, lz) !== NO_FLUID) continue;
            if (![0, 1, 2, 3].every((k) => wet(lx, y + k, lz)) || ![1, 2, 3].every((k) => waterBeside(lx, y + k, lz))) continue;
            const four = [0, 1, 2, 3].map((k): Voxel => ({ x: 16 * cx + lx, y: y + k, z: 16 * cz + lz }));
            // Today's point function agrees with T at each (DT2's `aquiferProbe`): water.
            for (const q of four) expect(fluidAt(inp, dc, q.x, q.y, q.z), `fluidAt (${q.x}, ${q.y}, ${q.z})`).toBe(v.fluid(lx, q.y, lz));
            const settled = [1, 2, 3].every((k) => ((mask >>> ((y + k + 64) >> 4)) & 1) !== 0);
            const found = { cx, cz, stone: four[0]!, dug: four.slice(1), settled };
            if (settled) return found;
            first ??= found;
          }
        }
      }
    }
  }
  if (first === null) throw new Error('no flooded cave floor within 3 columns of (0, 0)');
  return first;
}

/**
 * The unit faces of section `sy` of column (cx, cz) that `meshFluid` emits in the translucent pass, keyed
 * `x,y,z,face` by the world voxel that owns each (as the mesh job runs it: `copyPaddedSection`, `fluidDepths`).
 */
function waterFaces(nb: NeighborhoodReader, cx: number, cz: number, sy: number): Set<string> {
  const padded = createPaddedSection();
  copyPaddedSection(nb, sy, padded);
  const depth = new Uint8Array(4096);
  fluidDepths(nb, sy, depth);
  const b = createMeshBuilder();
  meshFluid(padded, depth, b);
  const faces = new Set<string>();
  for (const q of quadsOf(b.view(2))) {
    const f = unpackFluid(q.words[0]!).face;
    const a = AXIS[f]!;
    const plane = q.corners[0]![a]! / 8;
    const lo = [0, 1, 2].map((ax) => Math.min(...q.corners.map((c) => c[ax]!)) / 8);
    const hi = [0, 1, 2].map((ax) => Math.max(...q.corners.map((c) => c[ax]!)) / 8);
    lo[a] = SIGN[f]! > 0 ? plane - 1 : plane;
    hi[a] = lo[a]! + 1;
    // A side strip (all four positions at one y) covers the voxels whose top that y is.
    if (a !== 1 && lo[1] === hi[1]) lo[1] = hi[1]! - 1;
    for (let y = Math.floor(lo[1]!); y < hi[1]!; y++) {
      for (let z = lo[2]!; z < hi[2]!; z++) {
        for (let x = lo[0]!; x < hi[0]!; x++) faces.add(`${16 * cx + x},${16 * sy - 64 + y},${16 * cz + z},${f}`);
      }
    }
  }
  return faces;
}

test('a GV9 world with edits in a cave that now floods opens with the water: today\'s surface tree, the older-generator flag, the dug voxels a dry pocket in the generated water, the stone keeps its state and cave byte; a revert writes the generated value, removes its entry and survives a reload; meshFluid draws the water toward the pocket (SP7a Review Focus 1)', async () => {
  const { cx, cz, stone, dug, settled } = await findFloodedFloor();
  const kv = createMemoryKV();
  const id = 'gv9';
  const session = openMapSession({ ...DEFAULT_MAP_STATE, seed: '42', profile: 'default' }, () => [1, 2]);
  const world = newWorldRecord(id, 'A GV9 world', session.state, 1_700_000_000_000);
  const state = { ...newState(id, STATE_BOUNDS), player: { x: 16 * cx + 8.5, y: 140.25, z: 16 * cz + 7.5, yaw: 0, pitch: -10, mode: 'fly' as const, speed: 12 } };
  expect((await createSaves(kv).create(world, state)).status).toBe('complete');
  // The GV9 record: schema 5, the default profile's params with the GV9 default surface tree, generator version 9 and
  // a genKey no world of today's generator has; one column of edits: the three dug voxels and the stone on the floor.
  const params = JSON.parse(canonicalJSON(resolveProfile('default'))) as Record<string, Record<string, unknown>>;
  // (Canonically equal to today's tree until rule 4's under-water branches, SP7a Task 29; the migration maps it by its
  // hash to the live built-in tree either way.)
  params['surface']!['rules'] = gv9SurfaceTrees().default;
  const sectionOf = (v: Voxel): number => (v.y + 64) >> 4;
  const indexOf = (v: Voxel): number => (((v.y + 64) & 15) << 8) | ((v.z & 15) << 4) | (v.x & 15);
  const entry = (v: Voxel, value: number) => ({ sy: sectionOf(v), idx: indexOf(v), value });
  const entries = [...dug.map((v) => entry(v, (AIR << 8) | NO_FLUID)), entry(stone, STONE << 8)];
  expect((await kv.write([
    { op: 'put', store: 'worlds', key: id, value: { ...world, params: params as unknown as JsonObject, schemaVersion: 5, generatorVersion: 9, genKey: OLD } },
    { op: 'put', store: 'diffs', key: [id, colKey(cx, cz)], value: encodeColumnDiff({
      sy: Uint8Array.from(entries, (e) => e.sy), idx: Uint16Array.from(entries, (e) => e.idx), value: Uint32Array.from(entries, (e) => e.value),
    }, parseHex64(OLD)) },
  ])).status).toBe('complete');

  const key = (v: Voxel): string => `${v.x},${v.y},${v.z}`;
  const edited = new Set([...dug, stone].map(key));
  const valueAt = (s: VoxelStore, v: Voxel): number => ((s.blockAt(v.x, v.y, v.z) << 8) | s.fluidAt(v.x, v.y, v.z)) >>> 0;
  const reverted = dug[1]!;
  let generatedValue = -1;
  const p = await openPersistWorld({ kv, worldId: id, rd: 4 });
  try {
    expect([p.centre.cx, p.centre.cz]).toEqual([cx, cz]);
    // Today's surface tree (MIGRATIONS[4] maps the GV9 tree to the live built-in one, D34); flagged older.
    const loaded = loadParams(p.kept());
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.value.surface.rules).toBe(resolveProfile('default').surface.rules);
    expect(p.opened.older).toBe(true);
    expect(p.notices.filter((t) => t === OLDER_GENERATOR_NOTICE).length).toBe(1);
    p.store.enterRead();
    try {
      const fin = p.store.final(cx, cz)!;
      const gen = p.store.generated(cx, cz)!;
      const proto = p.store.proto(cx, cz)!;
      const mask = p.store.table.ints[p.store.table.find(cx, cz) + REC_GEN_FLUID_MASK]!;
      // The open's D settles as the scan's did: the layer holds the dug voxels' sections exactly when the scan found so.
      expect(dug.every((v) => ((mask >>> sectionOf(v)) & 1) !== 0)).toBe(settled);
      // The dug voxels: air with fluid 0, a dry pocket (saved diffs are absolute; dry until touched, the SP7c spec §8.2).
      for (const v of dug) expect([key(v), valueAt(p.store, v)]).toEqual([key(v), (AIR << 8) | NO_FLUID]);
      // Their unedited neighbours: the water D generated, a proto source or, where the layer holds the section, the
      // settled byte.
      let water = 0;
      for (const v of dug) {
        for (const [ox, oy, oz] of NORMAL) {
          const n = { x: v.x + ox, y: v.y + oy, z: v.z + oz };
          if (edited.has(key(n))) continue;
          const f = p.store.fluidAt(n.x, n.y, n.z);
          const g = gen.fluid(n.x & 15, n.y, n.z & 15);
          expect([key(n), f]).toEqual([key(n), g]);
          if (((mask >>> sectionOf(n)) & 1) === 0 && fluidType(proto.fluid(n.x & 15, n.y, n.z & 15)) === FLUID_WATER) expect([key(n), f]).toEqual([key(n), WATER_SOURCE]);
          if (fluidType(f) === FLUID_WATER) water++;
        }
      }
      expect(water, 'water around the pocket').toBeGreaterThanOrEqual(3);
      // The stone on the floor keeps its state and its column's cave byte (`replaceBlocks` keeps the cave entry).
      expect(p.store.blockAt(stone.x, stone.y, stone.z)).toBe(STONE);
      expect(fin.block(stone.x & 15, stone.y, stone.z & 15)).toBe(STONE);
      expect(fin.cave(stone.x & 15, stone.y, stone.z & 15)).toBe(proto.cave(stone.x & 15, stone.y, stone.z & 15));
      expect(caveKindOf(fin.cave(stone.x & 15, stone.y, stone.z & 15))).not.toBe(0);

      // The mesher (SP7a §6.2): each water neighbour of a dug voxel shows its face toward the pocket.
      const nb = p.store.neighborhood(cx, cz);
      const meshed = new Map<number, Set<string>>();
      let faces = 0;
      for (const v of dug) {
        for (let f = 0; f < 6; f++) {
          const [ox, oy, oz] = NORMAL[f]!;
          const n = { x: v.x + ox, y: v.y + oy, z: v.z + oz };
          if (edited.has(key(n)) || fluidType(p.store.fluidAt(n.x, n.y, n.z)) !== FLUID_WATER) continue;
          const sy = sectionOf(n);
          if (!meshed.has(sy)) meshed.set(sy, waterFaces(nb, cx, cz, sy));
          expect(meshed.get(sy), `the water at ${key(n)} draws no face toward the pocket`).toContain(`${key(n)},${OPPOSITE[f]}`);
          faces++;
        }
      }
      expect(faces).toBe(water);
      generatedValue = ((gen.block(reverted.x & 15, reverted.y, reverted.z & 15) << 8) | gen.fluid(reverted.x & 15, reverted.y, reverted.z & 15)) >>> 0;
    } finally {
      p.store.exitRead();
    }
    expect(fluidType(generatedValue & 255)).toBe(FLUID_WATER);

    // A revert of the middle dug voxel (the block history's undo of a dig): the generated value, its entry removed.
    const out = await p.edit([{ ...reverted, op: 'revert', value: 0, expect: (AIR << 8) | NO_FLUID }]);
    expect(out.ok).toBe(true);
    p.store.enterRead();
    try {
      expect(valueAt(p.store, reverted)).toBe(generatedValue);
    } finally {
      p.store.exitRead();
    }
    const diff = (await p.settle(p.simClient.diff(cx, cz), 'the column\'s diff'))!;
    const left = Array.from(diff.idx, (idx, k) => `${diff.sy[k]},${idx}`);
    expect(left).not.toContain(`${sectionOf(reverted)},${indexOf(reverted)}`);
    expect(left.length).toBe(3);
    expect((await p.flushNow()).ok).toBe(true);
  } finally {
    p.dispose();
  }

  // A reload reads the same: the reverted voxel's generated value, the other two dug voxels dry, the stone.
  const q = await openPersistWorld({ kv, worldId: id, rd: 4 });
  try {
    q.store.enterRead();
    try {
      expect(valueAt(q.store, reverted)).toBe(generatedValue);
      for (const v of [dug[0]!, dug[2]!]) expect([key(v), valueAt(q.store, v)]).toEqual([key(v), (AIR << 8) | NO_FLUID]);
      expect(q.store.blockAt(stone.x, stone.y, stone.z)).toBe(STONE);
    } finally {
      q.store.exitRead();
    }
  } finally {
    q.dispose();
  }
});

/** A KV holding the old world `dump`, its player over column `centre`. */
async function savedDump(dump: WorldDump, [cx, cz]: readonly [cx: number, cz: number]): Promise<MemoryKV> {
  const kv = createMemoryKV();
  const { world } = dump;
  const state = { ...dump.state, player: { x: 16 * cx + 8.5, y: 140.25, z: 16 * cz + 7.5, yaw: 0, pitch: -10, mode: 'fly' as const, speed: 12 } };
  expect((await createSaves(kv).create(world, state)).status).toBe('complete');
  expect((await kv.write(dump.cols.map((c) => ({ op: 'put' as const, store: 'diffs' as const, key: [world.id, c.key], value: c.bytes })))).status).toBe('complete');
  return kv;
}

/** A saved entry: a voxel and its value (`block << 8 | fluid`). */
type Entry = readonly [x: number, y: number, z: number, value: number];

const entriesOf = (key: number, d: { readonly sy: ArrayLike<number>; readonly idx: ArrayLike<number>; readonly value: ArrayLike<number> }): Entry[] =>
  Array.from(d.value, (value, i) => {
    const idx = d.idx[i]!;
    return [16 * colKeyCx(key) + (idx & 15), 16 * d.sy[i]! - 64 + (idx >> 8), 16 * colKeyCz(key) + ((idx >> 4) & 15), value];
  });
/** The entries of the diffs `kv` stores. */
const storedEntries = (kv: MemoryKV, states: number): Entry[] =>
  kv.dump('diffs').flatMap(([k, bytes]) => entriesOf((k as [string, number])[1], decodeColumnDiff(bytes as Uint8Array, states).diff));
/** The entries the sim of `w` holds in the columns `keys`. */
async function heldEntries(w: PersistWorld, keys: readonly number[]): Promise<Entry[]> {
  const out: Entry[] = [];
  for (const key of keys) out.push(...entriesOf(key, (await w.settle(w.simClient.diff(colKeyCx(key), colKeyCz(key)), 'a column\'s diff'))!));
  return out;
}
const sorted = (entries: readonly Entry[]): string[] => entries.map((e) => e.join()).sort();
/** 200 ticks by hand: at rest the loop sleeps with nothing due. A held tick does not count, so the turns are bounded. */
function tick200(sim: FluidSim): void {
  const end = sim.simTick + 200;
  for (let turns = 0; sim.simTick < end; turns++) {
    if (turns === 1_000) throw new Error(`200 ticks took over ${turns} turns`);
    sim.tick();
  }
  expect(sim.failed).toBe(false);
}
/** The real timers, `rate` times as fast from the moment it is raised: the same ticks, less waiting between them. */
function paced(): SimClock & { rate: number } {
  let rate = 1;
  let from = performance.now();
  let base = from;
  const now = (): number => base + rate * (performance.now() - from);
  return {
    now,
    set: (fn, ms) => setTimeout(fn, ms / rate),
    clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    get rate() { return rate; },
    set rate(r) {
      base = now();
      from = performance.now();
      rate = r;
    },
  };
}
const olderNotices = (w: PersistWorld): number => w.notices.filter((t) => t === OLDER_GENERATOR_NOTICE).length;

test('a version 10 world at a lengthened front (SP7f spec §9): stone, dam, finite residue, ticks', async () => {
  const v = readV10World();
  expect(v.dump.world.generatorVersion).toBe(10);
  const cols = v.dump.cols.map((c) => decodeColumnDiff(c.bytes, v.dump.world.stateTable.length));
  expect(cols.reduce((n, c) => n + c.ticks.length, 0)).toBeGreaterThan(0);
  expect(v.receded.length).toBeGreaterThanOrEqual(3);
  const kv = await savedDump(v.dump, V10.centre);

  const w = await openPersistWorld({ kv, worldId: v.dump.world.id, rd: 4 });
  try {
    expect([w.centre.cx, w.centre.cz]).toEqual(V10.centre);
    expect(w.opened.older, 'its stored key is version 10\'s').toBe(true);
    w.store.enterRead();
    try {
      expect(w.store.blockAt(...V10.stone)).toBe(STONE);
      expect(w.store.blockAt(...v.dam)).toBe(STONE);
      for (const p of v.receded) expect(w.store.fluidAt(...p)).toBe(NO_FLUID);
    } finally {
      w.store.exitRead();
    }
    expect(cols.some((c) => c.diff.value.some((x) => fluidType(x & 255) === FLUID_WATER && (x & FLUID_FINITE) !== 0))).toBe(true);
  } finally {
    w.dispose();
  }
});

test('the version 10 world runs on (SP7f §9)', async () => {
  const v = readV10World();
  // Its stored key is version 10's, so it opens as an older world's.
  const world = v.dump.world;
  const kv = await savedDump(v.dump, V10.centre);
  const ticks = v.dump.cols.reduce((n, c) => n + decodeColumnDiff(c.bytes, world.stateTable.length).ticks.length, 0);
  type Pos = readonly [number, number, number];
  const open = async () => {
    const clock = paced();
    const w = await openPersistWorld({ kv, worldId: world.id, rd: 4, simResume: true, simClock: clock });
    return { w, clock, sim: vi.mocked(createFluidSim).mock.results.at(-1)!.value as FluidSim };
  };
  const at = (w: PersistWorld, p: Pos): number => {
    w.store.enterRead();
    try {
      return ((w.store.blockAt(...p) << 8) | w.store.fluidAt(...p)) >>> 0;
    } finally {
      w.store.exitRead();
    }
  };
  /** The eighths of the window's finite water, bit 7 set. */
  const eighths = (w: PersistWorld): number => {
    let n = 0;
    w.store.enterRead();
    try {
      for (let cz = w.centre.cz - 4; cz <= w.centre.cz + 4; cz++) {
        for (let cx = w.centre.cx - 4; cx <= w.centre.cx + 4; cx++) {
          const fin = w.store.final(cx, cz)!;
          for (let sy = 0; sy < 24; sy++) {
            const f = fin.sectionFluid(sy);
            if (typeof f === 'number') expect(f & FLUID_FINITE).toBe(0);
            else for (const b of f) if ((b & FLUID_FINITE) !== 0) n += volumeOf(b);
          }
        }
      }
    } finally {
      w.store.exitRead();
    }
    return n;
  };
  /** At the open, before any tick: the blocks as saved, the new water round them, every saved tick in the engine. */
  const atOpen = (w: PersistWorld, sim: FluidSim): void => {
    expect([w.opened.older, sim.simTick]).toEqual([true, 0]);
    expect([at(w, V10.stone), at(w, v.dam)]).toEqual([STONE << 8, STONE << 8]);
    for (const p of v.receded) expect(fluidType(at(w, p) & 255), p.join()).toBe(FLUID_NONE);
    expect(at(w, V10.residue), 'the residue').toBe((AIR << 8) | WATER_SOURCE | FLUID_FINITE);
    expect(sim.pendingCount() + sim.parkedCount()).toBe(ticks);
  };
  const first = await open();
  try {
    atOpen(first.w, first.sim);
    expect([first.w.kept().generatorVersion, olderNotices(first.w)]).toEqual([GENERATOR_VERSION, 1]);
    const saved = storedEntries(kv, world.stateTable.length);
    expect(first.w.opened.loaded.entries).toBe(saved.length);
    expect(saved.map(([x, y, z]): Entry => [x, y, z, at(first.w, [x, y, z])]), 'every saved entry').toEqual(saved);
  } finally {
    first.w.dispose();
  }

  // Opened again with nothing saved in between: the same ticks.
  const { w, sim, clock } = await open();
  try {
    atOpen(w, sim);
    const finite = eighths(w);
    expect([finite, sim.absorbed], 'the residue alone').toEqual([8, 0]);
    // A touch: a stone on the side the front was dry at version 10 (south), where the stream runs on now, then broken.
    const south: Pos = [V10.front[0], V10.front[1], V10.front[2] + 1];
    const ran = at(w, south);
    expect(fluidType(ran & 255), 'the stream past the old front').toBe(FLUID_WATER);
    for (const state of [STONE, AIR]) {
      const out = await w.edit([{ x: south[0], y: south[1], z: south[2], op: 'set', value: state << 8, expect: at(w, south), looseFluid: true }]);
      expect(out.ok).toBe(true);
    }
    // At rest: the loop has nothing left, parked water included. Nothing but the ticks happens until then, so they come
    // 20 times as fast as the page's 20 a second; `until`'s stall counts from the last 20 ticks.
    clock.rate = 20;
    while (sim.nextDue() !== -1 && sim.simTick < 2_000) {
      const t = sim.simTick + 20;
      await w.until(() => sim.nextDue() === -1 || sim.simTick >= t, 'the water at rest');
    }
    expect([sim.pendingCount(), sim.parkedCount(), sim.failed]).toEqual([0, 0, false]);
    expect(at(w, south), 'the stream runs on again').toBe(ran);
    for (const p of v.receded) {
      if (p[1] >= v.dam[1]) continue;
      const b = at(w, p) & 255;
      expect(fluidType(b) === FLUID_WATER && (b & FLUID_FINITE) === 0, `${p.join()} below the dam`).toBe(false);
    }
    expect(eighths(w) + sim.absorbed + sim.evaporated, 'the residue, absorbed, dried or not').toBe(finite);
    expect(at(w, V10.stone)).toBe(STONE << 8);
    expect(await w.flushNow()).toMatchObject({ ok: true });
  } finally {
    w.dispose();
  }

  // The saved ticks move water, so the run adds entries to the ten; at rest, 200 ticks and a reload change none.
  const left = storedEntries(kv, world.stateTable.length);
  expect(left.length).toBeGreaterThan(0);
  const last = await open();
  try {
    expect([last.w.opened.older, olderNotices(last.w), last.w.opened.loaded.entries]).toEqual([false, 0, left.length]);
    tick200(last.sim);
    expect(await last.w.flushNow()).toMatchObject({ ok: true });
    expect(sorted(storedEntries(kv, world.stateTable.length))).toEqual(sorted(left));
    expect(left.map(([x, y, z]): Entry => [x, y, z, at(last.w, [x, y, z])])).toEqual(left);
    expect([at(last.w, V10.stone), at(last.w, v.dam)]).toEqual([STONE << 8, STONE << 8]);
  } finally {
    last.w.dispose();
  }
});

test('the version 11 world opens under version 12\'s ice, contact rock, lava lake and ore: every entry stays, through 200 ticks and a reload; the notice shows once (SP8b1 §4.11)', async () => {
  const { dump } = readV11World();
  const { world } = dump;
  const entries = v11Entries();
  const keys = dump.cols.map((c) => c.key);
  const kv = await savedDump(dump, V11.centre);
  const open = async () => {
    const w = await openPersistWorld({ kv, worldId: world.id, rd: 4, simResume: true });
    return { w, sim: vi.mocked(createFluidSim).mock.results.at(-1)!.value as FluidSim };
  };
  /** The saved entries near the player as the store reads them, and what is generated at `places`. */
  const read = (w: PersistWorld, places: readonly (readonly [number, number, number])[]) => {
    const near = entries.filter(([x, , z]) => Math.abs((x >> 4) - w.centre.cx) <= 4 && Math.abs((z >> 4) - w.centre.cz) <= 4);
    w.store.enterRead();
    try {
      return {
        near,
        stored: near.map(([x, y, z]): Entry => [x, y, z, ((w.store.blockAt(x, y, z) << 8) | w.store.fluidAt(x, y, z)) >>> 0]),
        generated: places.map(([x, y, z]) => generatedAt(w.store.generated(x >> 4, z >> 4)!, x, y, z)),
      };
    } finally {
      w.store.exitRead();
    }
  };
  const { x0, z, ground } = V11.wall;
  const wallFoot = (x: number) => [x, ground[x - x0]!, z] as const;

  // On land. The generated values are what makes the fixture prove something: none of them was there at version 11.
  const land = await open();
  try {
    const { w, sim } = land;
    expect([w.centre.cx, w.centre.cz]).toEqual(V11.centre);
    expect([w.opened.older, w.kept().generatorVersion, olderNotices(w), w.opened.loaded.entries]).toEqual([true, GENERATOR_VERSION, 1, entries.length]);
    const check = (): void => {
      const { near, stored, generated } = read(w, [V11.contact, wallFoot(-3014), V11.broken, wallFoot(-3010)]);
      expect(near).toHaveLength(64);
      expect(stored).toEqual(near);
      // The last: the lake's rim under the wall's own cobblestone, an entry equal to what is generated.
      expect(generated).toEqual([OBSIDIAN << 8, (AIR << 8) | LAVA_SOURCE, REGISTRY.parseStateKey('deepslate_diamond_ore') << 8, COBBLESTONE << 8]);
    };
    check();
    tick200(sim);
    check();
    expect(sorted(await heldEntries(w, keys))).toEqual(sorted(entries));
    expect(await w.flushNow()).toMatchObject({ ok: true });
  } finally {
    land.w.dispose();
  }

  // The reload, at the hut on the sea that freezes round it: the land's entries are in the sim, the hut's in the world too.
  const [cx, cz] = V11.hutCentre;
  const stored = kv.dump('state')[0]![1] as StateRecord;
  expect((await kv.write([{ op: 'put', store: 'state', key: world.id, value: { ...stored, player: { ...stored.player!, x: 16 * cx + 8.5, z: 16 * cz + 7.5 } } }])).status).toBe('complete');
  const hut = await open();
  try {
    const { w, sim } = hut;
    expect([w.centre.cx, w.centre.cz]).toEqual(V11.hutCentre);
    expect([w.opened.older, olderNotices(w), w.opened.loaded.entries]).toEqual([false, 0, entries.length]);
    const check = (): void => {
      const { near, stored: now, generated } = read(w, [[V11.hut.x0, V11.hut.y0, V11.hut.z0]]);
      expect(near).toHaveLength(96);
      expect(now).toEqual(near);
      expect(generated).toEqual([ICE << 8]);
    };
    check();
    expect(sorted(await heldEntries(w, keys))).toEqual(sorted(entries));
    tick200(sim);
    check();
    expect(await w.flushNow()).toMatchObject({ ok: true });
  } finally {
    hut.w.dispose();
  }
  expect(sorted(storedEntries(kv, world.stateTable.length))).toEqual(sorted(entries));
});

/** Open ground of seed 42 (default) near (0, 0): dry air on a solid voxel, its 4 sides the same, nothing over it. */
async function findOpenGround(): Promise<Voxel> {
  const store = (await genRegion({ seed: '42', params: resolveProfile('default'), cx0: -1, cz0: -1, w: 3, h: 3, upTo: 'D', order: 'spiral', threads: 1 })).view.store;
  for (let cz = -1; cz <= 1; cz++) {
    for (let cx = -1; cx <= 1; cx++) {
      const v = store.proto(cx, cz)!;
      const dry = (lx: number, y: number, lz: number): boolean => v.block(lx, y, lz) === AIR && v.fluid(lx, y, lz) === NO_FLUID;
      for (let lz = 1; lz < 15; lz++) {
        for (let lx = 1; lx < 15; lx++) {
          let y = 318;
          while (y > 0 && dry(lx, y - 1, lz)) y--;
          const open = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) =>
            dry(lx + dx!, y, lz + dz!) && FULL_FACES[v.block(lx + dx!, y - 1, lz + dz!)] === ALL_FACES);
          if (open) return { x: 16 * cx + lx, y, z: 16 * cz + lz };
        }
      }
    }
  }
  throw new Error('no open ground within 1 column of (0, 0)');
}

test('an older world with a lava bucket opens still, is migrated once, and once more when it closed before its first flush', async () => {
  const at = await findOpenGround();
  const key = colKey(at.x >> 4, at.z >> 4);
  const small = LAVA_SOURCE | FLUID_FINITE;
  const kv = createMemoryKV();
  const id = 'lava';
  const session = openMapSession({ ...DEFAULT_MAP_STATE, seed: '42', profile: 'default' }, () => [1, 2]);
  const world = newWorldRecord(id, 'A world with a lava bucket', session.state, 1_700_000_000_000);
  delete world.lavaSim;
  expect(world.fluidSim).toBe(1);
  const state = { ...newState(id, STATE_BOUNDS), player: { x: at.x + 0.5, y: 140.25, z: at.z + 0.5, yaw: 0, pitch: -10, mode: 'fly' as const, speed: 12 } };
  expect((await createSaves(kv).create(world, state)).status).toBe('complete');
  const entry = { sy: Uint8Array.of((at.y + 64) >> 4), idx: Uint16Array.of((((at.y + 64) & 15) << 8) | ((at.z & 15) << 4) | (at.x & 15)), value: Uint32Array.of(LAVA_SOURCE) };
  expect((await kv.write([
    { op: 'put', store: 'diffs', key: [id, key], value: encodeColumnDiff(entry, parseHex64(world.genKey)) },
    ...historyOps(id, wholeWrite({ worldId: id, done: [{ edits: [{ ...at, before: NO_VALUE, after: LAVA_SOURCE }] }], undone: [] })),
  ])).status).toBe('complete');

  const stored = () => (['worlds', 'state', 'history', 'historySteps', 'diffs'] as const).map((s) => structuredClone(kv.dump(s)));
  const storedEntry = (): number[] => [...decodeColumnDiff(kv.dump('diffs')[0]![1] as Uint8Array, world.stateTable.length).diff.value];
  const valueNow = (p: PersistWorld): number => {
    p.store.enterRead();
    try {
      return ((p.store.blockAt(at.x, at.y, at.z) << 8) | p.store.fluidAt(at.x, at.y, at.z)) >>> 0;
    } finally {
      p.store.exitRead();
    }
  };
  /** An open with the sim running: the lava small in the world and in the sim's entries, and 100 ticks that write nothing. */
  const open = async (): Promise<PersistWorld> => {
    const p = await openPersistWorld({ kv, worldId: id, rd: 4, simResume: true });
    const sim = vi.mocked(createFluidSim).mock.results.at(-1)!.value as FluidSim;
    const entries = async (): Promise<number[]> => [...(await p.settle(p.simClient.diff(at.x >> 4, at.z >> 4), 'the column\'s diff'))!.value];
    expect([valueNow(p), await entries()]).toEqual([small, [small]]);
    expect([sim.pendingCount(), sim.parkedCount(), sim.nextDue()], 'no tick from the load').toEqual([0, 0, -1]);
    // The loop sleeps with nothing due, so the engine is ticked by hand.
    const from = sim.simTick;
    let written = 0;
    for (let i = 0; i < 100; i++) {
      const r = sim.tick();
      written += r.changed + r.staged;
    }
    expect([sim.simTick - from, written, sim.pendingCount(), sim.failed]).toEqual([100, 0, 0, false]);
    expect([valueNow(p), await entries(), p.ticked()], 'nothing written').toEqual([small, [small], 0]);
    return p;
  };

  // Closed before its first flush: nothing stored, so the next open does the same again.
  const before = stored();
  const first = await open();
  first.dispose();
  expect(stored()).toEqual(before);
  const second = await open();
  try {
    expect(stored()).toEqual(before);
    expect(await second.flushNow()).toMatchObject({ ok: true, columns: 1 });
  } finally {
    second.dispose();
  }
  expect(kv.dump('worlds')).toEqual([[id, { ...world, lavaSim: 1 }]]);
  expect(storedEntry()).toEqual([small]);

  // Stored: the third open has nothing to change, and the bucket's step still undoes.
  const migrated = stored();
  const third = await open();
  try {
    expect(third.posted('record')).toBe(0);
    expect(await third.flushNow()).toMatchObject({ ok: true, columns: 0 });
    const [worlds, , history, steps, diffs] = stored();
    expect([worlds, history, steps, diffs]).toEqual([migrated[0], migrated[2], migrated[3], migrated[4]]);
    third.history.undo();
    await third.settle(third.history.drained(), 'the undo');
    expect([third.history.size, third.history.redoSize]).toEqual([0, 1]);
    expect(valueNow(third)).toBe(AIR << 8);
  } finally {
    third.dispose();
  }
});
