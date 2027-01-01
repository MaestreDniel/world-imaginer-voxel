/**
 * The fluid mesher and the water depth (SP4a spec §5.5, §5.6; rulings P11, P24, P25; SP7a spec §6.1-§6.3, D9, D26):
 * faces against non-occluders that are not the same fluid, full-height positions with each top corner's drop from the 4
 * voxels around it (a still source among stone keeps drop 1), sloped tops with the fixed split, merged only where
 * coplanar (L1, SP7b spec §9.3, D12), falls at full height, side strips between levels of one fluid and between water
 * and lava, the column's `depth` in every water word and key, water in the translucent pass; lava in the opaque pass
 * with its drops in the solid word's `flags`; a source under an occluder drawn full (ceiling-full, SP7b spec §9.2,
 * D11); no face towards ice but a lowered top (SP8b1 spec §4.4); R1's brute force in lockstep on a hand-built view; and
 * `fluidDepths` on a hand-built store.
 */
import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { CORNER_DRY, CORNER_FULL, CORNER_SOLID } from '../../src/core/constants';
import { TILE_ID } from '../../src/core/tiles';
import { createMeshBuilder, type MeshBuilder } from '../../src/mesh/builder';
import { createMeshScratch, meshColumnPayload, NO_REVEAL, type ColumnMeshPayload } from '../../src/mesh/column';
import { FALLING_DEPTH, FLUID_KEY_DEPTH, FLUID_KEY_DROP, FLUID_KEY_LIGHT, fluidDepths, meshFluid } from '../../src/mesh/fluid';
import { LAVA_LAYER, meshSolid, type MeshOptions, type MeshTables } from '../../src/mesh/greedy';
import { packFluid as packFluidWord, packSolid, unpackFluid, unpackSolid, type FluidFields } from '../../src/mesh/packing';
import { FIRST_LAYER } from '../../src/textures/layers';
import { AIR, FLUID_MODE, GLASS, ICE, LADDER, OAK_LEAVES, PACKED_ICE, REGISTRY, STONE, TORCH } from '../../src/world/blocks/index';
import { FLUID_FINITE, FLUID_LAVA, FLUID_WATER, LAVA_SOURCE, NO_FLUID, WATER_SOURCE, fluidFalling, fluidType, packFluid } from '../../src/world/blocks/fluid';
import { cornerDrop, cornerHeight, isPassable, surfaceHeight } from '../../src/world/blocks/fluidRules';
import { FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST, FLUID_MODE_DISPLACE, FLUID_MODE_HOLD, PASS_NONE, PASS_OPAQUE } from '../../src/world/blocks/kinds';
import { SECTIONS } from '../../src/world/store/columnTable';
import { padIndex, type PaddedSection } from '../../src/world/store/padded';
import { createStore, type VoxelStore } from '../../src/world/store/store';
import type { ColumnView, NeighborhoodReader } from '../../src/world/store/api';
import { bruteFaces, meshFaceCounts } from '../harness/refs';
import { regionView } from '../harness/regionView';
import { createScenarioSim } from '../harness/simScenarios';
import { createSimWorld } from '../harness/simWorld';
import { paddedFrom, quadsOf, type ReadQuad, type VoxelFn } from './fixtures/padded';

/** Per face (north, east, south, west, up, down): the normal axis (0 x, 1 y, 2 z) and its sign (master face order). */
const AXIS = [2, 0, 2, 0, 1, 1] as const;
const SIGN = [-1, 1, 1, -1, 1, -1] as const;
const NORMAL: ReadonlyArray<readonly [number, number, number]> = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];

/**
 * R1's scene and the flooded section of "bit 7 on water drawn full" without bit 7, meshed under
 * `{ ao: true, smoothLight: true }` then `{ ao: false, smoothLight: false }`: the first 16 hex digits of the SHA-256 of
 * each payload's arrays (SP7c rulings R55: generated water draws as before finite water's flat tops). First read at
 * d8f45c1; recorded again on 2026-12-23, when falling water and its lip took `FALLING_DEPTH`: both hold a fall, and
 * only `fluidDepths` changed. Again on 2026-12-25, when obsidian (SP7e spec §11) moved `LAVA_LAYER` from 66 to 67: both
 * hold lava, and with its words' layer written back as 66 the hashes are the ones before. Again on 2026-12-29, when the
 * solid word took the tile's first layer, `randomRotate` and the variants (SP8a spec §4.2): with each solid word written
 * back to its old form (the state as the layer, lava's 67; flags 0 but lava's; bits 30-31 clear) they are the ones before.
 */
const GENERATED_HASHES = ['c2d908f97f36b89d', 'c2d908f97f36b89d', 'a5d77421cec64b75', 'a5d77421cec64b75'];

/** Section-local voxel index `y·256 + z·16 + x` (the `depth` array's order). */
const local = (x: number, y: number, z: number): number => (y << 8) | (z << 4) | x;

interface Meshed {
  readonly b: MeshBuilder;
  readonly passes: readonly [ReadQuad[], ReadQuad[], ReadQuad[]];
}

function mesh(p: PaddedSection, depth: Uint8Array, t?: MeshTables): Meshed {
  const b = createMeshBuilder();
  meshFluid(p, depth, b, t);
  return { b, passes: [quadsOf(b.view(0)), quadsOf(b.view(1)), quadsOf(b.view(2))] };
}

const fieldsOf = (w: number): FluidFields => unpackFluid(w);
const faceOf = (q: ReadQuad): number => fieldsOf(q.words[0]!).face;

/** A depth array with `fn(x, y, z)` per section voxel. */
function depthFrom(fn: (x: number, y: number, z: number) => number): Uint8Array {
  const d = new Uint8Array(4096);
  for (let y = 0; y < 16; y++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) d[local(x, y, z)] = fn(x, y, z);
  return d;
}

/**
 * The unit faces a quad covers, as `x,y,z,face` keys of the voxel that owns each face; a side quad whose four positions
 * share one y is a side strip (SP7a spec §6.2), covering the unit faces of the voxels whose top that y is.
 */
function unitFaces(q: ReadQuad): string[] {
  const f = faceOf(q);
  const a = AXIS[f];
  const plane = q.corners[0]![a] / 8;
  const lo = [0, 1, 2].map((ax) => Math.min(...q.corners.map((c) => c[ax]!)) / 8);
  const hi = [0, 1, 2].map((ax) => Math.max(...q.corners.map((c) => c[ax]!)) / 8);
  lo[a] = SIGN[f] > 0 ? plane - 1 : plane;
  hi[a] = lo[a]! + 1;
  if (a !== 1 && lo[1] === hi[1]) lo[1] = hi[1]! - 1;
  const out: string[] = [];
  for (let y = lo[1]!; y < hi[1]!; y++) {
    for (let z = lo[2]!; z < hi[2]!; z++) {
      for (let x = lo[0]!; x < hi[0]!; x++) out.push(`${x},${y},${z},${f}`);
    }
  }
  return out;
}

const allUnitFaces = (quads: readonly ReadQuad[]): string[] => quads.flatMap(unitFaces).sort();

/** The brute-force water faces: a water voxel's face against a voxel that is neither water nor stone (SP4a spec §5.6). */
function bruteWaterFaces(p: PaddedSection): string[] {
  const out: string[] = [];
  for (let y = 0; y < 16; y++) {
    for (let z = 0; z < 16; z++) {
      for (let x = 0; x < 16; x++) {
        if (p.fluid[padIndex(x, y, z)] !== WATER_SOURCE) continue;
        for (let f = 0; f < 6; f++) {
          const [nx, ny, nz] = NORMAL[f]!;
          const n = padIndex(x + nx, y + ny, z + nz);
          if (p.fluid[n] === WATER_SOURCE || p.blocks[n] === STONE) continue;
          out.push(`${x},${y},${z},${f}`);
        }
      }
    }
  }
  return out.sort();
}

/** True when the vertex sits at the top of its voxel (position y = 8·(ly + 1) for the quad's top row). */
const ys = (q: ReadQuad): number[] => q.corners.map((c) => c[1]);

describe('meshFluid (SP4a spec §5.6)', () => {
  test('an open sea section: one merged top quad per 16 × 16 slice where depth > 15, corners at position y = 8·(ly + 1), cornerDrop 1 on all four', () => {
    // Water up to local y 9 everywhere, the padding included (the sea goes on past the section and below it).
    const water: VoxelFn = (_x, y) => (y <= 9 ? WATER_SOURCE : NO_FLUID);
    const p = paddedFrom(() => AIR, () => 0xF0, water);
    const depth = depthFrom((_x, y) => (y <= 9 ? 15 : 0));
    const { passes } = mesh(p, depth);
    expect(passes[2]).toHaveLength(1);
    const top = passes[2][0]!;
    expect(faceOf(top)).toBe(4);
    expect(ys(top)).toEqual([80, 80, 80, 80]);
    expect(allUnitFaces(passes[2])).toEqual(bruteWaterFaces(p));
    expect(allUnitFaces(passes[2])).toHaveLength(256);
    for (const w of top.words) {
      const f = fieldsOf(w);
      expect([f.cornerDrop, f.depth, f.sky, f.block, f.face, f.layer]).toEqual([1, 15, 15, 0, 4, AIR]);
    }
  });

  test('a shore: sides against air only, none against water or stone', () => {
    // A stone floor at y ≤ 3; water at y 4-5 for x 0-5; at x 6 a stone wall at y 4 and air at y 5; air beyond. The
    // padding continues the water west and along z, so only the east side at y 5 and the top meet air.
    const block: VoxelFn = (x, y) => (y <= 3 || (x === 6 && y === 4) ? STONE : AIR);
    const water: VoxelFn = (x, y) => (x <= 5 && (y === 4 || y === 5) ? WATER_SOURCE : NO_FLUID);
    const p = paddedFrom(block, () => 0xF0, water);
    const depth = depthFrom((x, y) => (x <= 5 && (y === 4 || y === 5) ? 2 : 0));
    const { passes } = mesh(p, depth);
    const faces = allUnitFaces(passes[2]);
    expect(faces).toEqual(bruteWaterFaces(p));
    const sides = faces.filter((k) => Number(k.split(',')[3]) < 4);
    expect(sides).toHaveLength(16);
    for (const k of sides) {
      const [x, y, , f] = k.split(',').map(Number);
      expect([x, y, f]).toEqual([5, 5, 1]);
    }
    // No bottom faces (stone below), and the east side at y 5 is one merged quad along z.
    expect(faces.filter((k) => k.endsWith(',5'))).toHaveLength(0);
    expect(passes[2].filter((q) => faceOf(q) === 1)).toHaveLength(1);
  });

  test('water against glass and the box states: its face stays (SP5a spec §1.3; the cutout and box faces are the ones culled)', () => {
    // One water voxel at (8, 8, 8) and a neighbour of each kind on three sides; air elsewhere.
    const at = new Map([[padIndex(9, 8, 8), GLASS], [padIndex(8, 8, 9), LADDER], [padIndex(8, 8, 7), TORCH]]);
    const p = paddedFrom((x, y, z) => at.get(padIndex(x, y, z)) ?? AIR, () => 0xF0, (x, y, z) => (x === 8 && y === 8 && z === 8 ? WATER_SOURCE : NO_FLUID));
    const { passes } = mesh(p, depthFrom((x, y, z) => (x === 8 && y === 8 && z === 8 ? 1 : 0)));
    expect(allUnitFaces(passes[2])).toEqual(['8,8,8,0', '8,8,8,1', '8,8,8,2', '8,8,8,3', '8,8,8,4', '8,8,8,5']);
    expect(allUnitFaces(passes[2])).toEqual(bruteWaterFaces(p));
  });

  test('pass 2 only', () => {
    const block: VoxelFn = (x, y) => (y <= 3 || x === 6 ? STONE : AIR);
    const water: VoxelFn = (x, y) => (x <= 5 && y >= 4 && y <= 7 ? WATER_SOURCE : NO_FLUID);
    const p = paddedFrom(block, () => 0xF0, water);
    const { passes } = mesh(p, depthFrom(() => 4));
    expect(passes[0]).toHaveLength(0);
    expect(passes[1]).toHaveLength(0);
    expect(passes[2].length).toBeGreaterThan(0);
  });

  test("a lone source in open air: cornerDrop 3 on its four top corners (SP7a spec §6.1: 8/9 at weight 10 beside three dry voxels)", () => {
    // One source on a stone floor in open air: each top corner averages the source (8/9, weight 10) with three dry
    // voxels (0, weight 1 each): (80/9)/13 ≈ 0.684, drop round(2.85) = 3. Its top quad has drop 3 on all four
    // corners at y = 8·(ly + 1); its side faces drop their two top corners by 3 and keep their bottom corners at 0.
    const p = paddedFrom(
      (_x, y) => (y <= 3 ? STONE : AIR), () => 0xF0, (x, y, z) => (x === 8 && y === 4 && z === 8 ? WATER_SOURCE : NO_FLUID),
    );
    const { passes } = mesh(p, depthFrom((x, y, z) => (x === 8 && y === 4 && z === 8 ? 1 : 0)));
    expect(passes[2]).toHaveLength(5);
    for (const q of passes[2]) {
      const f = faceOf(q);
      q.corners.forEach((c, k) => {
        const drop = fieldsOf(q.words[k]!).cornerDrop;
        if (f === 4) {
          expect(c[1]).toBe(40);
          expect(drop).toBe(3);
        } else {
          expect(f).toBeLessThan(4);
          expect(drop).toBe(c[1] === 40 ? 3 : 0);
          expect([32, 40]).toContain(c[1]);
        }
      });
    }
    // Under water the top corners meet the voxel above: a two-high column's lower sides keep drop 0 (full height).
    const tall = paddedFrom(
      (_x, y) => (y <= 3 ? STONE : AIR), () => 0xF0,
      (x, y, z) => (x === 8 && (y === 4 || y === 5) && z === 8 ? WATER_SOURCE : NO_FLUID),
    );
    const sides = mesh(tall, depthFrom(() => 2)).passes[2].filter((q) => faceOf(q) < 4);
    expect(sides).toHaveLength(8);
    for (const q of sides) {
      const lower = Math.max(...ys(q)) === 40;
      q.corners.forEach((c, k) => expect(fieldsOf(q.words[k]!).cornerDrop).toBe(!lower && c[1] === 48 ? 3 : 0));
    }
  });

  test('meshFluid emits depth[i]: every face of voxel i carries depth[i], and different depths do not merge', () => {
    // A row of eight isolated sources along x at y 4 (one apart), each with its own depth.
    const at = (x: number, y: number, z: number): boolean => y === 4 && z === 8 && x % 2 === 0 && x < 16;
    const p = paddedFrom((_x, y) => (y <= 3 ? STONE : AIR), () => 0xF0, (x, y, z) => (at(x, y, z) ? WATER_SOURCE : NO_FLUID));
    const depth = depthFrom((x, y, z) => (at(x, y, z) ? 1 + x / 2 : 0));
    const { passes } = mesh(p, depth);
    expect(passes[2]).toHaveLength(8 * 5);
    for (const q of passes[2]) {
      const owners = new Set(unitFaces(q).map((k) => k.split(',').slice(0, 3).join(',')));
      expect(owners.size).toBe(1);
      const [x, y, z] = [...owners][0]!.split(',').map(Number) as [number, number, number];
      for (const w of q.words) expect(fieldsOf(w).depth).toBe(depth[local(x, y, z)]);
    }
    // The same surface with two depths: the top merges only within equal depth.
    const sea = paddedFrom(() => AIR, () => 0xF0, (_x, y) => (y <= 2 ? WATER_SOURCE : NO_FLUID));
    const tops = mesh(sea, depthFrom((x, y) => (y <= 2 ? (x < 8 ? 3 : 15) : 0))).passes[2];
    expect(tops).toHaveLength(2);
    expect(tops.map((q) => fieldsOf(q.words[0]!).depth).sort((a, b) => a - b)).toEqual([3, 15]);
  });

  test("a test-only keyMask naming depth merges a pool's top across two depths (3 and 4, rulings P35): one quad, two without it (R5's split, SP7a §6.5)", () => {
    // A sea up to local y 6, 3 deep for x < 8 and 4 deep for x ≥ 8: one flat surface, two depths.
    const sea = paddedFrom(() => AIR, () => 0xF0, (_x, y) => (y <= 6 ? WATER_SOURCE : NO_FLUID));
    const depth = depthFrom((x, y) => (y <= 6 ? (x < 8 ? 3 : 4) : 0));
    const topsWith = (keyMask: number): ReadQuad[] => {
      const b = createMeshBuilder();
      meshFluid(sea, depth, b, undefined, keyMask);
      return quadsOf(b.view(2));
    };
    expect(topsWith(0)).toHaveLength(2);
    expect(topsWith(0).map((q) => fieldsOf(q.words[0]!).depth).sort((a, b) => a - b)).toEqual([3, 4]);
    const merged = topsWith(FLUID_KEY_DEPTH);
    expect(merged).toHaveLength(1);
    expect(faceOf(merged[0]!)).toBe(FACE_UP);
    expect(allUnitFaces(merged)).toEqual(allUnitFaces(topsWith(0)));
  });

  test("through meshColumnPayload, MeshOptions.fluidKeyMask naming depth merges the same two depths into one top quad; absent, two", () => {
    // A 3 × 3 of Published columns: stone up to y 3 where x < 8 in each column, up to y 2 elsewhere, water up to y 6:
    // the centre column's surface is 3 deep at x < 8 and 4 deep at x ≥ 8, every corner a source among sources.
    const s = createStore({ shared: false, maxBlockBytes: 32 << 20, maxByteBytes: 32 << 20 });
    for (let cz = -1; cz <= 1; cz++) {
      for (let cx = -1; cx <= 1; cx++) {
        const w = s.claimColumn(cx, cz, 0);
        for (let sy = 0; sy < SECTIONS; sy++) {
          const blocks = new Uint16Array(4096);
          const fluid = new Uint8Array(4096);
          for (let i = 0; i < 4096; i++) {
            const y = -64 + 16 * sy + (i >> 8);
            const floor = (i & 15) < 8 ? 3 : 2;
            blocks[i] = y <= floor ? STONE : AIR;
            fluid[i] = y > floor && y <= 6 ? WATER_SOURCE : NO_FLUID;
          }
          w.setFinal(sy, blocks, new Uint8Array(4096).fill(0xF0), fluid);
        }
        w.commit(3);
      }
    }
    /** Each water quad's (pass 2) face and depth, from its first vertex's word. */
    const waterQuads = (o: MeshOptions): Array<[face: number, depth: number]> => {
      const p = meshColumnPayload(s.neighborhood(0, 0), createMeshScratch(), o);
      const out: Array<[number, number]> = [];
      for (let r = 0; r < p.rows.length / 6; r++) {
        if (p.rows[6 * r + 1] !== 2) continue;
        for (let v = p.rows[6 * r + 2]!; v < p.rows[6 * r + 2]! + p.rows[6 * r + 3]!; v += 4) out.push([fieldsOf(p.data[v]!).face, fieldsOf(p.data[v]!).depth]);
      }
      return out.sort((a, b) => a[1] - b[1]);
    };
    const medium: MeshOptions = { ao: true, smoothLight: true };
    expect(waterQuads(medium)).toEqual([[FACE_UP, 3], [FACE_UP, 4]]);
    expect(waterQuads({ ...medium, fluidKeyMask: FLUID_KEY_DEPTH })).toHaveLength(1);
    expect(waterQuads({ ...medium, fluidKeyMask: FLUID_KEY_DEPTH })[0]![0]).toBe(FACE_UP);
  });

  test("water faces carry §5.3's smooth light per vertex; every word unpacks to in-range fields", () => {
    // A flat sea whose air above has sky 15 except one darker voxel (sky 9) above (8, 10, 8): the top quad's
    // vertices around it average it in, so the surface splits; all vertices away from it read 15.
    const light: VoxelFn = (x, y, z) => (x === 8 && y === 10 && z === 8 ? 0x90 : y >= 10 ? 0xF0 : 0xC0);
    const p = paddedFrom(() => AIR, light, (_x, y) => (y <= 9 ? WATER_SOURCE : NO_FLUID));
    const { passes } = mesh(p, depthFrom((_x, y) => (y <= 9 ? 15 : 0)));
    expect(passes[2].length).toBeGreaterThan(1);
    const skies = new Map<string, number>();
    for (const q of passes[2]) {
      q.corners.forEach((c, k) => {
        const f = fieldsOf(q.words[k]!);
        expect(f.layer).toBeLessThan(1024);
        const key = c.join(',');
        if (skies.has(key)) expect(skies.get(key)).toBe(f.sky);
        skies.set(key, f.sky);
      });
    }
    // The corner (8, 10, 8) in 1/8 units (64, 80, 64): the four samples 9, 15, 15, 15 → ⌊(2·54 + 4)/8⌋ = 14.
    expect(skies.get('64,80,64')).toBe(14);
    expect(skies.get('0,80,0')).toBe(15);
  });

  test('injected tables: a partial-face neighbour (PASS opaque, fullFaces without the facing bit) does not occlude water', () => {
    // State 7 is opaque with every face full but east's (bit 1): it occludes the water's west face only when its
    // facing bit (east) is set, so the water to its east draws its west face against it.
    const pass = new Uint8Array(32).fill(PASS_OPAQUE);
    pass[AIR] = PASS_NONE;
    const fullFaces = new Uint8Array(32).fill(63);
    fullFaces[AIR] = 0;
    fullFaces[7] = 63 & ~(1 << 1);
    const t: MeshTables = { pass, fullFaces, tint: new Uint8Array(32) };
    const p = paddedFrom(
      (x, y, z) => (y <= 3 ? STONE : x === 7 && y === 4 && z === 8 ? 7 : AIR), () => 0xF0,
      (x, y, z) => (x === 8 && y === 4 && z === 8 ? WATER_SOURCE : NO_FLUID),
    );
    const faces = allUnitFaces(mesh(p, depthFrom(() => 1), t).passes[2]);
    expect(faces).toContain('8,4,8,3');
  });
});

describe('lava (SP5a spec §1.3; SP7a spec §6.3)', () => {
  /** Lava sources at the voxels `at` holds (padded indices), the blocks from `block` (air by default). */
  const lavaAt = (at: ReadonlySet<number>, block: VoxelFn = () => AIR): PaddedSection =>
    paddedFrom(block, () => 0xF0, (x, y, z) => (at.has(padIndex(x, y, z)) ? LAVA_SOURCE : NO_FLUID));
  const one = new Set([padIndex(8, 8, 8)]);
  const lavaDepth = depthFrom((x, y, z) => (x === 8 && y === 8 && z === 8 ? 1 : 0));

  test('a lava source beside air: 6 faces in pass 0 at the lava tile\'s layer, positions at full height, the top corners in flags (3: alone in the air); lava beside lava: none', () => {
    expect(LAVA_LAYER).toBe(FIRST_LAYER[TILE_ID.lava]);
    const { passes } = mesh(lavaAt(one), lavaDepth);
    expect(passes[1]).toHaveLength(0);
    expect(passes[2]).toHaveLength(0);
    expect(passes[0]).toHaveLength(6);
    expect(allUnitFaces(passes[0])).toEqual(['8,8,8,0', '8,8,8,1', '8,8,8,2', '8,8,8,3', '8,8,8,4', '8,8,8,5']);
    for (const q of passes[0]) {
      const f = unpackSolid(q.words[0]!).face;
      // Full height: the voxel spans 64 … 72 in 1/8 units on every axis, the top at 8·(ly + 1).
      for (const c of q.corners) for (const v of c) expect([64, 72]).toContain(v);
      if (f === 4) expect(ys(q)).toEqual([72, 72, 72, 72]);
      // The solid word layout: the lava layer, its face, no AO or tint, 3 variants; the open sky's light; in `flags` each
      // vertex's corner drop (SP7a spec §6.3): a top vertex's (80/9)/13 ≈ 0.684 → 3 (one source, three dry voxels),
      // a bottom vertex's 0.
      q.corners.forEach((c, k) => expect(unpackSolid(q.words[k]!)).toEqual({
        layer: LAVA_LAYER, face: f, ao: 0, sky: 15, block: 0, tint: 0, flags: c[1] === 72 ? 3 : 0, variants: 2,
      }));
    }
    // Two lava voxels side by side: no faces between them, ten in all.
    const pair = mesh(lavaAt(new Set([padIndex(8, 8, 8), padIndex(9, 8, 8)])), depthFrom(() => 1)).passes[0];
    const faces = allUnitFaces(pair);
    expect(faces).toHaveLength(10);
    expect(faces).not.toContain('8,8,8,1');
    expect(faces).not.toContain('9,8,8,3');
    // A section of lava, its padding included: nothing.
    const sea = paddedFrom(() => AIR, () => 0xF0, () => LAVA_SOURCE);
    expect(mesh(sea, depthFrom(() => 15)).passes.map((p) => p.length)).toEqual([0, 0, 0]);
    // Against stone (an opaque full face) its face is culled, as water's is.
    const floor = mesh(lavaAt(one, (_x, y) => (y <= 7 ? STONE : AIR)), lavaDepth).passes[0];
    expect(allUnitFaces(floor)).not.toContain('8,8,8,5');
    expect(floor).toHaveLength(5);
  });

  test('the lava face against glass or a box state stays drawn', () => {
    const at = new Map([[padIndex(9, 8, 8), GLASS], [padIndex(8, 8, 9), LADDER], [padIndex(8, 8, 7), TORCH]]);
    const { passes } = mesh(lavaAt(one, (x, y, z) => at.get(padIndex(x, y, z)) ?? AIR), lavaDepth);
    expect(allUnitFaces(passes[0])).toEqual(['8,8,8,0', '8,8,8,1', '8,8,8,2', '8,8,8,3', '8,8,8,4', '8,8,8,5']);
    expect(passes[2]).toHaveLength(0);
  });

  test('water beside lava: the water face culled where lava covers it, the lava face drawn; water\'s down face over lava drawn (lava\'s top lowered, SP7a)', () => {
    // Water at (8, 8, 8); lava east of it (9, 8, 8), below it (8, 7, 8) and above it (8, 9, 8); air elsewhere.
    const fluidAt = new Map([
      [padIndex(8, 8, 8), WATER_SOURCE], [padIndex(9, 8, 8), LAVA_SOURCE], [padIndex(8, 7, 8), LAVA_SOURCE], [padIndex(8, 9, 8), LAVA_SOURCE],
    ]);
    const p = paddedFrom(() => AIR, () => 0xF0, (x, y, z) => fluidAt.get(padIndex(x, y, z)) ?? NO_FLUID);
    const { passes } = mesh(p, depthFrom((x, y, z) => (x === 8 && y >= 7 && y <= 9 && z === 8 ? 3 : x === 9 && y === 8 && z === 8 ? 1 : 0)));
    const water = allUnitFaces(passes[2]);
    const lava = allUnitFaces(passes[0]);
    // The planes the two share: the lava's opaque face alone covers each one. On the side, no strip (SP7a spec §6.2):
    // each fluid counts the other as solid, so the water's and the lava source's corners there are both (80/9)/12, drop 2.
    expect(water).not.toContain('8,8,8,1');
    expect(lava).toContain('9,8,8,3');
    expect(lava).toContain('8,7,8,4');
    // The lava below has water, not lava, above, so its top sits at its corners (alone in the air: drop 3, SP7a spec
    // §6.1), below the water's bottom: the water's down face is drawn over the gap.
    const lavaTop = passes[0].find((q) => unpackSolid(q.words[0]!).face === 4 && ys(q)[0] === 64)!;
    for (const w of lavaTop.words) expect(unpackSolid(w).flags).toBe(3);
    expect(water).toContain('8,8,8,5');
    // The water's surface under the lava sits below it, on no shared plane: both are drawn. Its corners follow §6.1
    // (SP7a): lava is not counted, so the corners on the lava's edge (x 9) average the water with two dry voxels,
    // (80/9)/12 ≈ 0.741, drop 2, and those on x 8 with three, drop 3.
    expect(water).toContain('8,8,8,4');
    const top = passes[2].find((q) => faceOf(q) === 4)!;
    top.corners.forEach((c, k) => expect(fieldsOf(top.words[k]!).cornerDrop).toBe(c[0] === 72 ? 2 : 3));
    expect(lava).toContain('8,9,8,5');
    // Its faces against air stay.
    expect(water).toEqual(['8,8,8,0', '8,8,8,2', '8,8,8,3', '8,8,8,4', '8,8,8,5']);
  });
});

describe('ice is solid towards fluids until SP8d (SP8b1 spec §4.4)', () => {
  /** One voxel of `fluid` at (8, 8, 8), held by `holder`, and `other` on its side `f`; both meshers, as `x,y,z,face` keys. */
  const beside = (fluid: number, f: number, other: number, holder = AIR): { readonly fluid: string[]; readonly cutout: string[]; readonly quads: ReadQuad[] } => {
    const [nx, ny, nz] = NORMAL[f]!;
    const at = padIndex(8 + nx, 8 + ny, 8 + nz);
    const here = padIndex(8, 8, 8);
    const p = paddedFrom((x, y, z) => (padIndex(x, y, z) === at ? other : padIndex(x, y, z) === here ? holder : AIR), () => 0xF0,
      (x, y, z) => (padIndex(x, y, z) === here ? fluid : NO_FLUID));
    const m = mesh(p, depthFrom((x, y, z) => (x === 8 && y === 8 && z === 8 ? 1 : 0)));
    const b = createMeshBuilder();
    meshSolid(p, { ao: true, smoothLight: true }, b);
    const quads = fluidType(fluid) === FLUID_LAVA ? m.passes[0] : m.passes[2];
    return { fluid: allUnitFaces(quads), cutout: allUnitFaces(quadsOf(b.view(1))), quads };
  };
  const FLUIDS: ReadonlyArray<readonly [name: string, fluid: number]> = [
    ['a source', WATER_SOURCE], ['level 7', packFluid(FLUID_WATER, 7)], ['falling water', packFluid(FLUID_WATER, 0, true)],
    ['finite water', WATER_SOURCE | FLUID_FINITE], ['lava', LAVA_SOURCE], ['falling lava', packFluid(FLUID_LAVA, 0, true)],
  ];
  const ALL = [0, 1, 2, 3, 4, 5].map((f) => `8,8,8,${f}`);

  test('beside, above and below each fluid: the ice draws the face between, the fluid none on that plane', () => {
    for (const [name, fluid] of FLUIDS) {
      for (let f = 0; f < 6; f++) {
        const [nx, ny, nz] = NORMAL[f]!;
        const m = beside(fluid, f, ICE);
        // Under the ice a lowered top stays, below the plane; one drawn full (falling) lies on it and goes.
        const lowered = f === FACE_UP && !fluidFalling(fluid);
        expect(m.fluid, `${name}, ice on side ${f}`).toEqual(ALL.filter((_k, g) => g !== f || lowered));
        expect(m.cutout, `${name}, ice on side ${f}`).toEqual([0, 1, 2, 3, 4, 5].map((g) => `${8 + nx},${8 + ny},${8 + nz},${g}`));
      }
    }
  });

  test('glass keeps its rule: the fluid draws the face between, the glass none', () => {
    for (const [name, fluid] of FLUIDS) {
      for (let f = 0; f < 6; f++) {
        const m = beside(fluid, f, GLASS);
        expect(m.fluid, `${name}, glass on side ${f}`).toEqual(ALL);
        expect(m.cutout, `${name}, glass on side ${f}`).toHaveLength(5);
      }
    }
  });

  test('the frozen sea\'s edge: the water\'s top drop 1 under the ice and beside it, no other water face; packed ice the same', () => {
    // Water up to y 8, ice in its place at y 8 for x < 8; the padding goes on alike, so nothing else is open.
    for (const ice of [ICE, PACKED_ICE]) {
      const iced = (x: number, y: number): boolean => y === 8 && x < 8;
      const p = paddedFrom((x, y) => (iced(x, y) ? ice : AIR), () => 0xF0, (x, y) => (y <= 8 && !iced(x, y) ? WATER_SOURCE : NO_FLUID));
      const { passes } = mesh(p, depthFrom((_x, y) => (y <= 8 ? 9 : 0)));
      const open = passes[2].filter((q) => faceOf(q) === FACE_UP && ys(q)[0] === 72);
      expect(open).toHaveLength(1);
      expect(unitFaces(open[0]!)).toHaveLength(8 * 16);
      for (const w of open[0]!.words) expect(fieldsOf(w).cornerDrop).toBe(1);
      // Under ice the source keeps its lowered top (ice is no occluder); under packed ice it is drawn full, so culled.
      const under = passes[2].filter((q) => faceOf(q) === FACE_UP && ys(q)[0] === 64);
      expect(under.flatMap(unitFaces)).toHaveLength(ice === ICE ? 8 * 16 : 0);
      if (ice === ICE) expect(under.flatMap((q) => q.words).every((w) => fieldsOf(w).sky === 15)).toBe(true);
      expect(passes[2]).toHaveLength(open.length + under.length);
    }
  });

  test('water held by leaves keeps its face towards ice, which draws none towards a leaf (SP8a spec §4.6)', () => {
    const m = beside(WATER_SOURCE, FACE_EAST, ICE, OAK_LEAVES);
    expect(m.fluid).toEqual(ALL);
    expect(m.cutout).toContain('8,8,8,1');
    expect(m.cutout).not.toContain('9,8,8,3');
  });

  test('water held by a box state (a ladder) gives its face to the ice, as open water does', () => {
    for (const f of [FACE_EAST, FACE_DOWN]) {
      const [nx, ny, nz] = NORMAL[f]!;
      const m = beside(WATER_SOURCE, f, ICE, LADDER);
      expect(m.fluid, `ice on side ${f}`).toEqual(ALL.filter((_k, g) => g !== f));
      expect(m.cutout, `ice on side ${f}`).toEqual([0, 1, 2, 3, 4, 5].map((g) => `${8 + nx},${8 + ny},${8 + nz},${g}`));
      expect(beside(WATER_SOURCE, f, GLASS, LADDER).fluid, `glass on side ${f}`).toEqual(ALL);
    }
  });
});

/** The drop of every vertex of the water quads, by its position `x,y,z` in 1/8 units; throws on two drops at one position. */
function dropsByPosition(quads: readonly ReadQuad[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const q of quads) {
    q.corners.forEach((c, k) => {
      const key = c.join(',');
      const drop = fieldsOf(q.words[k]!).cornerDrop;
      const had = out.get(key);
      if (had !== undefined && had !== drop) throw new Error(`a crack at ${key}: drops ${had} and ${drop}`);
      out.set(key, drop);
    });
  }
  return out;
}

/** The six indices of a quad split along v0-v2 (the builder's default) and along v1-v3 (`flip`). */
const SPLIT_02 = [0, 1, 2, 0, 2, 3];
const SPLIT_13 = [1, 2, 3, 1, 3, 0];

describe('flowing water (SP7a spec §6.1-§6.2, D26)', () => {
  /** A 5 × 5 pool of sources at y 4 (x, z 6 … 10) on a stone floor, the ring around it at y 4 from `ring`. */
  const POOL = (x: number, z: number): boolean => x >= 6 && x <= 10 && z >= 6 && z <= 10;
  const pool = (ring: number): PaddedSection => paddedFrom(
    (x, y, z) => (y <= 3 || (y === 4 && !POOL(x, z) && ring === STONE) ? STONE : AIR), () => 0xF0,
    (x, y, z) => (y === 4 && POOL(x, z) ? WATER_SOURCE : NO_FLUID),
  );
  const poolDepth = depthFrom((x, y, z) => (y === 4 && POOL(x, z) ? 1 : 0));

  test('a 5 × 5 pool of sources against stone: one top quad, every corner drop 1 (as before)', () => {
    const { passes } = mesh(pool(STONE), poolDepth);
    expect(passes[2]).toHaveLength(1);
    const top = passes[2][0]!;
    expect(faceOf(top)).toBe(4);
    expect(ys(top)).toEqual([40, 40, 40, 40]);
    for (const w of top.words) expect(fieldsOf(w).cornerDrop).toBe(1);
    expect(top.index).toEqual(SPLIT_02);
  });

  test('the same pool against air at the same y: edge corners drop 2, outer corners 3, inner corners 1', () => {
    // An edge corner: two sources and two dry voxels, (2·80/9)/22 ≈ 0.808, (1 − 0.808)·9 ≈ 1.73 → 2; an outer corner:
    // one source and three dry voxels, (80/9)/13 ≈ 0.684 → 2.85 → 3; an inner corner: four sources, 8/9 → 1.
    const p = pool(AIR);
    const { passes } = mesh(p, poolDepth);
    expect(allUnitFaces(passes[2])).toEqual(bruteWaterFaces(p));
    const tops = passes[2].filter((q) => faceOf(q) === 4);
    const drops = dropsByPosition(tops);
    // The outer corners are vertices; every other rim corner lies on the top over it: a vertex, or inside a side's
    // merged middle three (below); an inner corner is one where a rim quad meets the inner quad.
    const edgesOf = (X: number, Z: number): number => (X === 6 || X === 11 ? 1 : 0) + (Z === 6 || Z === 11 ? 1 : 0);
    for (const X of [6, 11]) for (const Z of [6, 11]) expect(drops.get(`${8 * X},40,${8 * Z}`), `corner (${X}, ${Z})`).toBe(3);
    for (const [key, drop] of drops) {
      const [x8, y8, z8] = key.split(',').map(Number) as [number, number, number];
      expect(y8).toBe(40);
      expect(drop, `corner ${key}`).toBe([1, 2, 3][edgesOf(x8 / 8, z8 / 8)]);
    }
    expect(drops.get('56,40,56'), 'the inner corner (7, 7)').toBe(1);
    expectCoplanar(p, tops);
    // The inner 3 × 3 is flat (drop 1) and merges into one quad; the 16 rim voxels are sloped: per side the middle three
    // share the tuple (2, 2, 1, 1) turned to face out and merge (L1, SP7b spec §9.3, D12), the four corners stay alone.
    expect(tops).toHaveLength(9);
    expect(tops.filter((q) => q.words.every((w) => fieldsOf(w).cornerDrop === 1))).toHaveLength(1);
    expect(tops.filter((q) => unitFaces(q).length === 3)).toHaveLength(4);
    // The sides against air take the same top corners: per side the middle three merge (2, 2), the ends (3, 2), (2, 3).
    const sides = passes[2].filter((q) => faceOf(q) < 4);
    expect(sides).toHaveLength(12);
    const all = dropsByPosition(passes[2]);
    for (const [key, drop] of drops) expect(all.get(key)).toBe(drop);
  });

  /**
   * A two-wide spill at y 4 on a stone floor, a stone wall at x −1: row z 8 holds a source at x 0 and level x at x 1 … 7,
   * row z 9 level x + 1 at x 0 … 6; air elsewhere at y 4 and above.
   */
  const spillLevel = (x: number, z: number): number => (z === 8 && x >= 0 && x <= 7 ? x : z === 9 && x >= 0 && x <= 6 ? x + 1 : -1);
  const spill = paddedFrom(
    (x, y) => (y <= 3 || (y === 4 && x === -1) ? STONE : AIR), () => 0xF0,
    (x, y, z) => (y === 4 && spillLevel(x, z) >= 0 ? packFluid(FLUID_WATER, spillLevel(x, z)) : NO_FLUID),
  );
  const spillDepth = depthFrom((x, y, z) => (y === 4 && spillLevel(x, z) >= 0 ? 1 : 0));

  test('a level-1 … 7 spill: each top one quad with the corner drops of §6.1, split along the lower-sum diagonal', () => {
    // Per voxel [x, z, drops at (x, z), (x + 1, z), (x + 1, z + 1), (x, z + 1)], from §6.1: h = (8 − level)/9, a height
    // ≥ 0.8 weighing 10, other water 1, a dry voxel 0 with weight 1, stone not counted; drop round((1 − h)·9). E.g.
    // (1, 9) averages the source (weight 10) with levels 1, 2, 1: (80/9 + 7/9 + 6/9 + 7/9)/13 ≈ 0.855 → 1; (2, 9)
    // levels 1, 2, 3, 2: (24/9)/4 ≈ 0.667 → 3; (2, 8) levels 1, 2 with two dry voxels: (13/9)/4 ≈ 0.361 → 5.75 → 6.
    const want: Array<[number, number, [number, number, number, number]]> = [
      [0, 8, [2, 2, 1, 1]], [1, 8, [2, 6, 3, 1]], [2, 8, [6, 6, 4, 3]], [3, 8, [6, 7, 5, 4]], [4, 8, [7, 7, 6, 5]],
      [5, 8, [7, 8, 7, 6]], [6, 8, [8, 8, 8, 7]], [7, 8, [8, 8, 8, 8]],
      [0, 9, [1, 1, 6, 6]], [1, 9, [1, 3, 6, 6]], [2, 9, [3, 4, 7, 6]], [3, 9, [4, 5, 7, 7]], [4, 9, [5, 6, 8, 7]],
      [5, 9, [6, 7, 8, 8]], [6, 9, [7, 8, 8, 8]],
    ];
    // The voxels whose v1-v3 diagonal has the lower summed height (the builder's flip); every other one splits v0-v2.
    const flipped = new Set(['1,8', '1,9', '3,9', '5,9', '6,9']);
    const tops = mesh(spill, spillDepth).passes[2].filter((q) => faceOf(q) === 4);
    expect(tops).toHaveLength(want.length);
    for (const [x, z, [c0, c1, c2, c3]] of want) {
      const owned = tops.filter((q) => q.corners.every((c) => c[0] >= 8 * x && c[0] <= 8 * x + 8 && c[2] >= 8 * z && c[2] <= 8 * z + 8));
      expect(owned, `voxel (${x}, ${z}): one top quad`).toHaveLength(1);
      const q = owned[0]!;
      const at = (X: number, Z: number): number => {
        const k = q.corners.findIndex((c) => c[0] === 8 * X && c[2] === 8 * Z);
        expect(k, `voxel (${x}, ${z}) has a vertex at (${X}, ${Z})`).toBeGreaterThanOrEqual(0);
        expect(q.corners[k]![1]).toBe(40);
        return fieldsOf(q.words[k]!).cornerDrop;
      };
      expect([at(x, z), at(x + 1, z), at(x + 1, z + 1), at(x, z + 1)], `voxel (${x}, ${z})`).toEqual([c0, c1, c2, c3]);
      const h = q.words.map((w) => 9 - fieldsOf(w).cornerDrop);
      expect(q.index, `voxel (${x}, ${z})'s split`).toEqual(h[0]! + h[2]! <= h[1]! + h[3]! ? SPLIT_02 : SPLIT_13);
      expect(q.index, `voxel (${x}, ${z})'s split, pinned`).toEqual(flipped.has(`${x},${z}`) ? SPLIT_13 : SPLIT_02);
    }
  });

  test('a falling column: full-height sides and no top under water; a falling top with nothing above is full height', () => {
    const FALLING = packFluid(FLUID_WATER, 0, true);
    // Falling water at (8, 4 … 10, 8) on a stone floor, air above: the top voxel (nothing above) is full height too.
    const bare = paddedFrom(
      (_x, y) => (y <= 3 ? STONE : AIR), () => 0xF0, (x, y, z) => (x === 8 && z === 8 && y >= 4 && y <= 10 ? FALLING : NO_FLUID),
    );
    const one = mesh(bare, depthFrom((x, y, z) => (x === 8 && z === 8 && y >= 4 && y <= 10 ? 7 : 0))).passes[2];
    // One top quad at y 88 (8·11) with drop 0, and one merged side quad per side spanning y 32 … 88, every drop 0.
    expect(one.map(faceOf).sort()).toEqual([0, 1, 2, 3, 4]);
    for (const q of one) {
      for (const w of q.words) expect(fieldsOf(w).cornerDrop).toBe(0);
      if (faceOf(q) === 4) expect(ys(q)).toEqual([88, 88, 88, 88]);
      else expect([Math.min(...ys(q)), Math.max(...ys(q))]).toEqual([32, 88]);
    }
    // Falling at y 4 … 9 under a source at y 10: no top below the source; the falling sides stay full height (drop 0)
    // and merge into one quad per side (y 32 … 80); the source's top and side top corners drop 3 (alone in the air).
    const fed = paddedFrom(
      (_x, y) => (y <= 3 ? STONE : AIR), () => 0xF0,
      (x, y, z) => (x === 8 && z === 8 ? (y >= 4 && y <= 9 ? FALLING : y === 10 ? WATER_SOURCE : NO_FLUID) : NO_FLUID),
    );
    const quads = mesh(fed, depthFrom((x, y, z) => (x === 8 && z === 8 && y >= 4 && y <= 10 ? 7 : 0))).passes[2];
    const tops = quads.filter((q) => faceOf(q) === 4);
    expect(tops).toHaveLength(1);
    expect(ys(tops[0]!)).toEqual([88, 88, 88, 88]);
    for (const w of tops[0]!.words) expect(fieldsOf(w).cornerDrop).toBe(3);
    const sides = quads.filter((q) => faceOf(q) < 4);
    expect(sides).toHaveLength(8);
    for (const q of sides) {
      const [lo, hi] = [Math.min(...ys(q)), Math.max(...ys(q))];
      if (hi === 80) {
        expect(lo).toBe(32);
        for (const w of q.words) expect(fieldsOf(w).cornerDrop).toBe(0);
      } else {
        expect([lo, hi]).toEqual([80, 88]);
        q.corners.forEach((c, k) => expect(fieldsOf(q.words[k]!).cornerDrop).toBe(c[1] === 88 ? 3 : 0));
      }
    }
  });

  test('two neighbouring voxels share each corner\'s drop exactly (no crack: the shared vertices\' y equal)', () => {
    // Every vertex of every water quad, tops and sides, of the spill and of the pool against air: one drop per position.
    for (const [p, depth] of [[spill, spillDepth], [pool(AIR), poolDepth]] as const) {
      const quads = mesh(p, depth).passes[2];
      expect(() => dropsByPosition(quads)).not.toThrow();
      // Each interior corner of the spill or pool is a vertex of all four voxels' top quads around it.
      const tops = quads.filter((q) => faceOf(q) === 4);
      const seen = new Map<string, number>();
      for (const q of tops) for (const c of q.corners) seen.set(c.join(','), (seen.get(c.join(',')) ?? 0) + 1);
      expect(Math.max(...seen.values())).toBeGreaterThanOrEqual(3);
    }
  });

  test('a still water body\'s quads per face unchanged where every corner is 8/9 (R5\'s still case)', () => {
    // An L-shaped lake of sources at y 4 in a stone basin: x 0 … 9 × z 0 … 3 and x 0 … 3 × z 4 … 9. Every corner sees
    // only sources and stone, so every drop is 1 and the top merges greedily as before: two quads, nothing else.
    const lake = (x: number, z: number): boolean => (x >= 0 && x <= 9 && z >= 0 && z <= 3) || (x >= 0 && x <= 3 && z >= 4 && z <= 9);
    const p = paddedFrom(
      (x, y, z) => (y <= 3 || (y === 4 && !lake(x, z)) ? STONE : AIR), () => 0xF0,
      (x, y, z) => (y === 4 && lake(x, z) ? WATER_SOURCE : NO_FLUID),
    );
    const quads = mesh(p, depthFrom((x, y, z) => (y === 4 && lake(x, z) ? 1 : 0))).passes[2];
    expect(quads).toHaveLength(2);
    for (const q of quads) {
      expect(faceOf(q)).toBe(4);
      expect(q.index).toEqual(SPLIT_02);
      for (const w of q.words) expect(fieldsOf(w).cornerDrop).toBe(1);
    }
    expect(allUnitFaces(quads)).toHaveLength(64);
  });
});

describe('side strips (SP7a spec §6.2)', () => {
  const FALLING = packFluid(FLUID_WATER, 0, true);
  const water = (level: number): number => packFluid(FLUID_WATER, level);
  const lava = (level: number): number => packFluid(FLUID_LAVA, level);
  /** Two voxels at y 4 on a stone floor, (8, 4, 8) holding `a` and (9, 4, 8) holding `b`, air (or `ring`) around them. */
  const pair = (a: number, b: number, ring = AIR): PaddedSection => paddedFrom(
    (x, y, z) => (y <= 3 || (y === 4 && ring === STONE && !(z === 8 && (x === 8 || x === 9))) ? STONE : AIR), () => 0xF0,
    (x, y, z) => (y === 4 && z === 8 ? (x === 8 ? a : x === 9 ? b : NO_FLUID) : NO_FLUID),
  );
  const pairDepth = depthFrom((x, y, z) => (y === 4 && z === 8 && (x === 8 || x === 9) ? 1 : 0));
  /** The water quads of `p` owning the unit face `key` (`x,y,z,face`). */
  const owning = (quads: readonly ReadQuad[], key: string): ReadQuad[] => quads.filter((q) => unitFaces(q).includes(key));
  /** A strip's vertices: all four positions at the owner's top (y 40 here), the drops by position `x,z`. */
  function stripDrops(q: ReadQuad): Map<string, number[]> {
    expect(ys(q), 'every strip position at the voxel\'s top').toEqual([40, 40, 40, 40]);
    const out = new Map<string, number[]>();
    q.corners.forEach((c, k) => {
      const key = `${c[0]! / 8},${c[2]! / 8}`;
      out.set(key, [...(out.get(key) ?? []), fieldsOf(q.words[k]!).cornerDrop].sort((a, b) => a - b));
    });
    return out;
  }

  test('a level-2 voxel beside a level-5 voxel at one y draws no face on the shared side (both read the same two corners); equal levels draw nothing', () => {
    for (const [a, b] of [[2, 5], [3, 3]] as const) {
      const quads = mesh(pair(water(a), water(b)), pairDepth).passes[2];
      const faces = allUnitFaces(quads);
      expect(faces, `levels ${a}, ${b}`).not.toContain('8,4,8,1');
      expect(faces, `levels ${a}, ${b}`).not.toContain('9,4,8,3');
      // Their two tops and their six sides against air, nothing else.
      expect(faces, `levels ${a}, ${b}`).toEqual(['8,4,8,0', '8,4,8,2', '8,4,8,3', '8,4,8,4', '9,4,8,0', '9,4,8,1', '9,4,8,2', '9,4,8,4']);
      expect(() => dropsByPosition(quads)).not.toThrow();
    }
  });

  test('a falling voxel with no water above beside a flowing voxel: a strip from the flowing voxel\'s corner drops up to drop 0', () => {
    // (8, 4, 8) falling with nothing above (a synthetic byte: in the settled world every fall has water above) beside
    // level 3 at (9, 4, 8). The shared corners (9, 8) and (9, 9) average the fall (h 1, weight 10), the level-3 voxel
    // (5/9) and two dry voxels: (10 + 5/9)/13 ≈ 0.812, drop 2.
    const quads = mesh(pair(FALLING, water(3)), pairDepth).passes[2];
    const strips = owning(quads, '8,4,8,1');
    expect(strips).toHaveLength(1);
    const strip = strips[0]!;
    expect(unitFaces(strip)).toEqual(['8,4,8,1']);
    expect(fieldsOf(strip.words[0]!).face).toBe(1);
    // Its bottom vertices sit on the flowing voxel's top corners (the gap closed exactly), its top ones at drop 0.
    const top = owning(quads, '9,4,8,4')[0]!;
    const topDrop = (X: number, Z: number): number => fieldsOf(top.words[top.corners.findIndex((c) => c[0] === 8 * X && c[2] === 8 * Z)]!).cornerDrop;
    expect([topDrop(9, 8), topDrop(9, 9)]).toEqual([2, 2]);
    expect(stripDrops(strip)).toEqual(new Map([['9,8', [0, 2]], ['9,9', [0, 2]]]));
    // The flowing voxel's side toward the fall: none (its neighbour is higher).
    expect(allUnitFaces(quads)).not.toContain('9,4,8,3');
  });

  test('a water source beside flowing lava (level 4, h 4/9) draws a strip from lava\'s corners up to 8/9; beside a lava source (8/9) nothing', () => {
    // A stone channel: only the two voxels are open at y 4, so the water's corners see only itself (8/9, drop 1) and
    // lava's only itself (each fluid counts the other as solid): 4/9 is drop 5.
    const flowing = mesh(pair(WATER_SOURCE, lava(4), STONE), pairDepth);
    const strips = owning(flowing.passes[2], '8,4,8,1');
    expect(strips).toHaveLength(1);
    expect(stripDrops(strips[0]!)).toEqual(new Map([['9,8', [1, 5]], ['9,9', [1, 5]]]));
    expect(allUnitFaces(flowing.passes[2])).toEqual(['8,4,8,1', '8,4,8,4']);
    // Lava draws its side against the water (pass 0), as against any non-lava neighbour.
    expect(allUnitFaces(flowing.passes[0])).toEqual(['9,4,8,3', '9,4,8,4']);
    // A lava source: 8/9 against 8/9, no strip; the water's top alone.
    const still = mesh(pair(WATER_SOURCE, LAVA_SOURCE, STONE), pairDepth);
    expect(allUnitFaces(still.passes[2])).toEqual(['8,4,8,4']);
    expect(allUnitFaces(still.passes[0])).toEqual(['9,4,8,3', '9,4,8,4']);
  });

  test('a fall into a pool: the pool\'s sides toward the falling column draw nothing (the column is full height)', () => {
    // A 5 × 5 pool of sources at y 4 in a stone basin, a falling column at (8, 4 … 10, 8) under a source at (8, 11, 8).
    const POOL = (x: number, z: number): boolean => x >= 6 && x <= 10 && z >= 6 && z <= 10;
    const p = paddedFrom(
      (x, y, z) => (y <= 3 || (y === 4 && !POOL(x, z)) ? STONE : AIR), () => 0xF0,
      (x, y, z) => (x === 8 && z === 8 && y >= 4 && y <= 10 ? FALLING : x === 8 && z === 8 && y === 11 ? WATER_SOURCE
        : y === 4 && POOL(x, z) ? WATER_SOURCE : NO_FLUID),
    );
    const quads = mesh(p, depthFrom((x, y, z) => (x === 8 && z === 8 && y >= 4 && y <= 11 ? 8 : y === 4 && POOL(x, z) ? 1 : 0))).passes[2];
    const faces = allUnitFaces(quads);
    // At y 4 only tops: the pool's sides meet stone or water, and none toward the column; the column's at y 4 none.
    expect(faces.filter((k) => k.split(',')[1] === '4' && Number(k.split(',')[3]) < 4)).toEqual([]);
    // The pool's corners at the column are 1 (it holds water with water above): drop 0 where its tops meet it.
    const drops = dropsByPosition(quads.filter((q) => faceOf(q) === 4 && ys(q)[0] === 40));
    for (const c of ['64,40,64', '72,40,64', '72,40,72', '64,40,72']) expect(drops.get(c), `corner ${c}`).toBe(0);
    // The column's sides above the pool: full height (drop 0), y 5 … 10 merged per side.
    for (const f of [0, 1, 2, 3]) {
      const side = quads.filter((q) => faceOf(q) === f && Math.max(...ys(q)) === 88);
      expect(side, `face ${f}`).toHaveLength(1);
      expect(Math.min(...ys(side[0]!))).toBe(40);
      for (const w of side[0]!.words) expect(fieldsOf(w).cornerDrop).toBe(0);
    }
  });
});

describe('flowing lava (SP7a spec §6.3, D9, D26)', () => {
  const lava = (level: number): number => packFluid(FLUID_LAVA, level);
  const LAVA_FALLING = packFluid(FLUID_LAVA, 0, true);
  const flagsOf = (w: number): number => unpackSolid(w).flags;
  const solidFace = (q: ReadQuad): number => unpackSolid(q.words[0]!).face;
  /** The lava quads of pass 0 owning the unit face `key` (`x,y,z,face`). */
  const owning = (quads: readonly ReadQuad[], key: string): ReadQuad[] => quads.filter((q) => unitFaces(q).includes(key));
  /** The `flags` (corner drop) of every vertex of the lava quads by its position `x,y,z`; throws on two drops at one position. */
  function flagsByPosition(quads: readonly ReadQuad[]): Map<string, number> {
    const out = new Map<string, number>();
    for (const q of quads) {
      q.corners.forEach((c, k) => {
        const key = c.join(',');
        const drop = flagsOf(q.words[k]!);
        const had = out.get(key);
        if (had !== undefined && had !== drop) throw new Error(`a crack at ${key}: drops ${had} and ${drop}`);
        out.set(key, drop);
      });
    }
    return out;
  }
  /** The drops of top quad `q` at its corners (X, Z) in blocks, every one at position y `y8`. */
  const topDrops = (q: ReadQuad, y8: number, at: ReadonlyArray<readonly [number, number]>): number[] => at.map(([X, Z]) => {
    const k = q.corners.findIndex((c) => c[0] === 8 * X && c[2] === 8 * Z);
    expect(k, `a vertex at (${X}, ${Z})`).toBeGreaterThanOrEqual(0);
    expect(q.corners[k]![1]).toBe(y8);
    return flagsOf(q.words[k]!);
  });
  /** Two voxels at y 4 on a stone floor, (8, 4, 8) holding `a` and (9, 4, 8) holding `b`, air (or `ring`) around them. */
  const pair = (a: number, b: number, ring = AIR): PaddedSection => paddedFrom(
    (x, y, z) => (y <= 3 || (y === 4 && ring === STONE && !(z === 8 && (x === 8 || x === 9))) ? STONE : AIR), () => 0xF0,
    (x, y, z) => (y === 4 && z === 8 ? (x === 8 ? a : x === 9 ? b : NO_FLUID) : NO_FLUID),
  );
  const none = depthFrom(() => 0);

  test('a lava sea: one merged top quad in pass 0, flags 1 on all four vertices (a source among sources sits at 8/9, D9)', () => {
    // Lava up to local y 9 everywhere, the padding included; air above.
    const p = paddedFrom(() => AIR, () => 0xF0, (_x, y) => (y <= 9 ? LAVA_SOURCE : NO_FLUID));
    const { passes } = mesh(p, none);
    expect([passes[1].length, passes[2].length]).toEqual([0, 0]);
    expect(passes[0]).toHaveLength(1);
    const top = passes[0][0]!;
    expect(ys(top)).toEqual([80, 80, 80, 80]);
    expect(top.index).toEqual(SPLIT_02);
    for (const w of top.words) expect(unpackSolid(w)).toEqual({ layer: LAVA_LAYER, face: FACE_UP, ao: 0, sky: 15, block: 0, tint: 0, flags: 1, variants: 2 });
  });

  test('lava levels 2, 4, 6 after a source carry their corners\' drops in flags; a sloped top is one quad, split along the lower-sum diagonal', () => {
    // A one-wide stone channel at y 4 along z 8: a source at x 3, levels 2, 4, 6 at x 4 … 6. Each corner sees the
    // channel's voxels only (stone is not counted): x 3 the source, 8/9 → 1; x 4 the source and level 2, (80/9 + 6/9)/11
    // ≈ 0.869 → 1; x 5 levels 2 and 4, 5/9 → 4; x 6 levels 4 and 6, 3/9 → 6; x 7 level 6, 2/9 → 7.
    const level = (x: number): number => (x === 3 ? 0 : x >= 4 && x <= 6 ? 2 * (x - 3) : -1);
    const p = paddedFrom(
      (x, y, z) => (y <= 3 || (y === 4 && !(z === 8 && level(x) >= 0)) ? STONE : AIR), () => 0xF0,
      (x, y, z) => (y === 4 && z === 8 && level(x) >= 0 ? (level(x) === 0 ? LAVA_SOURCE : lava(level(x))) : NO_FLUID),
    );
    const { passes } = mesh(p, none);
    expect(passes[2]).toHaveLength(0);
    expect(passes[0].every((q) => solidFace(q) === FACE_UP)).toBe(true);
    expect(passes[0]).toHaveLength(4);
    const want: Array<[number, number[]]> = [[3, [1, 1, 1, 1]], [4, [1, 4, 4, 1]], [5, [4, 6, 6, 4]], [6, [6, 7, 7, 6]]];
    for (const [x, drops] of want) {
      const owned = owning(passes[0], `${x},4,8,4`);
      expect(owned, `x ${x}: one top quad`).toHaveLength(1);
      expect(topDrops(owned[0]!, 40, [[x, 8], [x + 1, 8], [x + 1, 9], [x, 9]]), `x ${x}`).toEqual(drops);
      for (const w of owned[0]!.words) expect(unpackSolid(w).layer).toBe(LAVA_LAYER);
    }
    expect(() => flagsByPosition(passes[0])).not.toThrow();
    // The split rule as water's (§6.3): a 2 × 2 basin, a source at (8, 8), level 2 at (9, 8) and (8, 9), level 4 at
    // (9, 9). The source's corners drop [1, 1, 2, 1] (the centre averages the source at weight 10 with 6/9, 6/9 and 4/9:
    // (96/9)/13 ≈ 0.821 → 2), level 4's [2, 4, 5, 4]: the two quads' lower-sum diagonals cross.
    const BASIN = (x: number, z: number): boolean => (x === 8 || x === 9) && (z === 8 || z === 9);
    const basin = paddedFrom(
      (x, y, z) => (y <= 3 || (y === 4 && !BASIN(x, z)) ? STONE : AIR), () => 0xF0,
      (x, y, z) => (y === 4 && BASIN(x, z) ? (x === 8 && z === 8 ? LAVA_SOURCE : x === 9 && z === 9 ? lava(4) : lava(2)) : NO_FLUID),
    );
    const tops = mesh(basin, none).passes[0];
    expect(tops).toHaveLength(4);
    for (const q of tops) {
      const h = q.words.map((w) => 9 - flagsOf(w));
      expect(q.index).toEqual(h[0]! + h[2]! <= h[1]! + h[3]! ? SPLIT_02 : SPLIT_13);
    }
    const source = owning(tops, '8,4,8,4')[0]!;
    const four = owning(tops, '9,4,9,4')[0]!;
    expect(topDrops(source, 40, [[8, 8], [9, 8], [9, 9], [8, 9]])).toEqual([1, 1, 2, 1]);
    expect(topDrops(four, 40, [[9, 9], [10, 9], [10, 10], [9, 10]])).toEqual([2, 4, 5, 4]);
    expect(source.index).not.toEqual(four.index);
  });

  test('lava levels 2 and 6 side by side draw no face between them (both read the same two corners)', () => {
    const quads = mesh(pair(lava(2), lava(6)), none).passes[0];
    const faces = allUnitFaces(quads);
    expect(faces).not.toContain('8,4,8,1');
    expect(faces).not.toContain('9,4,8,3');
    expect(faces).toEqual(['8,4,8,0', '8,4,8,2', '8,4,8,3', '8,4,8,4', '9,4,8,0', '9,4,8,1', '9,4,8,2', '9,4,8,4']);
    expect(() => flagsByPosition(quads)).not.toThrow();
  });

  test('lava\'s side against water: from its bottom (flags 0) to its corners (level 4 in a channel: flags 5)', () => {
    const { passes } = mesh(pair(WATER_SOURCE, lava(4), STONE), depthFrom((x, y, z) => (x === 8 && y === 4 && z === 8 ? 1 : 0)));
    const side = owning(passes[0], '9,4,8,3');
    expect(side).toHaveLength(1);
    expect([Math.min(...ys(side[0]!)), Math.max(...ys(side[0]!))]).toEqual([32, 40]);
    side[0]!.corners.forEach((c, k) => expect(flagsOf(side[0]!.words[k]!), `vertex at y ${c[1]}`).toBe(c[1] === 40 ? 5 : 0));
    const top = owning(passes[0], '9,4,8,4')[0]!;
    for (const w of top.words) expect(flagsOf(w)).toBe(5);
  });

  test('a falling lava voxel with no lava above beside level 4: a strip in pass 0 from level 4\'s corners up to flags 0', () => {
    // The shared corners (9, 8) and (9, 9) average the fall (h 1, weight 10), level 4 (4/9) and two dry voxels:
    // (10 + 4/9)/13 ≈ 0.803 → 2.
    const quads = mesh(pair(LAVA_FALLING, lava(4)), none).passes[0];
    const strips = owning(quads, '8,4,8,1');
    expect(strips).toHaveLength(1);
    const strip = strips[0]!;
    expect(unitFaces(strip)).toEqual(['8,4,8,1']);
    expect(ys(strip), 'every strip position at the voxel\'s top').toEqual([40, 40, 40, 40]);
    for (const w of strip.words) expect([unpackSolid(w).layer, unpackSolid(w).face]).toEqual([LAVA_LAYER, FACE_EAST]);
    const byCorner = new Map<string, number[]>();
    strip.corners.forEach((c, k) => {
      const key = `${c[0]! / 8},${c[2]! / 8}`;
      byCorner.set(key, [...(byCorner.get(key) ?? []), flagsOf(strip.words[k]!)].sort((a, b) => a - b));
    });
    expect(byCorner).toEqual(new Map([['9,8', [0, 2]], ['9,9', [0, 2]]]));
    const top = owning(quads, '9,4,8,4')[0]!;
    expect(topDrops(top, 40, [[9, 8], [9, 9]])).toEqual([2, 2]);
    // Level 4's side toward the fall: none (its neighbour is higher).
    expect(allUnitFaces(quads)).not.toContain('9,4,8,3');
  });

  test('water\'s down face over lava: drawn over a lava source (its top at its corners), not over falling lava (full height, on the shared plane)', () => {
    // A water source at (8, 5, 8) over lava at (8, 4, 8) on a stone floor, air around.
    const column = (below: number): PaddedSection => paddedFrom(
      (_x, y) => (y <= 3 ? STONE : AIR), () => 0xF0,
      (x, y, z) => (x === 8 && z === 8 ? (y === 5 ? WATER_SOURCE : y === 4 ? below : NO_FLUID) : NO_FLUID),
    );
    const depth = depthFrom((x, y, z) => (x === 8 && y === 5 && z === 8 ? 1 : 0));
    const still = mesh(column(LAVA_SOURCE), depth);
    expect(allUnitFaces(still.passes[2])).toContain('8,5,8,5');
    for (const w of owning(still.passes[0], '8,4,8,4')[0]!.words) expect(flagsOf(w)).toBe(3);
    const falling = mesh(column(LAVA_FALLING), depth);
    expect(allUnitFaces(falling.passes[2])).not.toContain('8,5,8,5');
    for (const w of owning(falling.passes[0], '8,4,8,4')[0]!.words) expect(flagsOf(w)).toBe(0);
  });
});

describe('a lowered top under an occluder (SP7a spec §6.2; rulings R27 item 3)', () => {
  const FALLING = packFluid(FLUID_WATER, 0, true);
  /** Stone at y ≤ 7 and at `above` (padded indices); the fluid from `at` (padded index → byte), air elsewhere. */
  const under = (at: ReadonlyMap<number, number>, above: ReadonlySet<number>): PaddedSection => paddedFrom(
    (x, y, z) => (y <= 7 || above.has(padIndex(x, y, z)) ? STONE : AIR), () => 0xF0,
    (x, y, z) => at.get(padIndex(x, y, z)) ?? NO_FLUID,
  );
  const lid = new Set([padIndex(8, 9, 8)]);
  const depth = depthFrom((x, y, z) => (x === 8 && y === 8 && z === 8 ? 1 : 0));

  test('a lava source under stone with air beside is drawn full (ceiling-full, SP7b spec §9.2; rulings P32): no up face, its sides up to the stone (flags 0)', () => {
    const { passes } = mesh(under(new Map([[padIndex(8, 8, 8), LAVA_SOURCE]]), lid), depth);
    expect(allUnitFaces(passes[0])).toEqual(['8,8,8,0', '8,8,8,1', '8,8,8,2', '8,8,8,3']);
    // The side toward the air reaches the stone's underside: no slit between it and the block above.
    const east = passes[0].find((q) => unpackSolid(q.words[0]!).face === FACE_EAST)!;
    expect(ys(east).sort()).toEqual([64, 64, 72, 72]);
    for (const w of east.words) expect(unpackSolid(w).flags).toBe(0);
  });

  test('a level-6 water voxel under stone with air beside: its up face drawn at its corner drops (8: (2/9)/4 ≈ 0.056)', () => {
    const { passes } = mesh(under(new Map([[padIndex(8, 8, 8), packFluid(FLUID_WATER, 6)]]), lid), depth);
    expect(allUnitFaces(passes[2])).toEqual(['8,8,8,0', '8,8,8,1', '8,8,8,2', '8,8,8,3', '8,8,8,4']);
    const top = passes[2].find((q) => faceOf(q) === FACE_UP)!;
    expect(ys(top)).toEqual([72, 72, 72, 72]);
    for (const w of top.words) expect(fieldsOf(w).cornerDrop).toBe(8);
  });

  test('drawn full under stone, no up face: a falling voxel, a source with the same fluid above, and the source under the stone itself (ceiling-full, SP7b spec §9.2; rulings P32)', () => {
    const falling = mesh(under(new Map([[padIndex(8, 8, 8), FALLING]]), lid), depth).passes[2];
    expect(allUnitFaces(falling)).toEqual(['8,8,8,0', '8,8,8,1', '8,8,8,2', '8,8,8,3']);
    for (const q of falling) for (const w of q.words) expect(fieldsOf(w).cornerDrop).toBe(0);
    // Two sources at (8, 8 … 9, 8) under stone at (8, 10, 8): the lower one is drawn full (water above), the upper one
    // too (a source under the stone): neither has an up face, and their sides reach the stone (drop 0).
    const column = under(new Map([[padIndex(8, 8, 8), WATER_SOURCE], [padIndex(8, 9, 8), WATER_SOURCE]]), new Set([padIndex(8, 10, 8)]));
    const quads = mesh(column, depthFrom((x, y, z) => (x === 8 && (y === 8 || y === 9) && z === 8 ? 2 : 0))).passes[2];
    const faces = allUnitFaces(quads);
    expect(faces).not.toContain('8,8,8,4');
    expect(faces).not.toContain('8,9,8,4');
    expect(faces).toContain('8,9,8,1');
    for (const q of quads) for (const w of q.words) expect(fieldsOf(w).cornerDrop).toBe(0);
  });

  test('its light comes from the fluid voxel\'s own plane, not from the occluder (stone at light 0, as the light engine leaves it); flowing level 6 (rulings P32: a source there is drawn full)', () => {
    // A stone floor (y ≤ 7) and a stone ceiling (y 9) holding light 0; lit air and fluid between them at sky 14, block
    // 14. Sampled at the ceiling, the top would read 0 at every vertex; sampled at the voxel, its in-plane neighbours
    // are lit air.
    const lit = (at: ReadonlyMap<number, number>): PaddedSection => paddedFrom(
      (_x, y) => (y <= 7 || y === 9 ? STONE : AIR),
      (_x, y) => (y <= 7 || y === 9 ? 0 : 0xEE),
      (x, y, z) => at.get(padIndex(x, y, z)) ?? NO_FLUID,
    );
    const lavaQuads = mesh(lit(new Map([[padIndex(8, 8, 8), packFluid(FLUID_LAVA, 6)]])), depth).passes[0];
    const waterQuads = mesh(lit(new Map([[padIndex(8, 8, 8), packFluid(FLUID_WATER, 6)]])), depth).passes[2];
    const lavaTop = lavaQuads.find((q) => unpackSolid(q.words[0]!).face === FACE_UP)!;
    const waterTop = waterQuads.find((q) => faceOf(q) === FACE_UP)!;
    expect(lavaTop.words.map((w) => [unpackSolid(w).sky, unpackSolid(w).block])).toEqual([[14, 14], [14, 14], [14, 14], [14, 14]]);
    expect(waterTop.words.map((w) => [fieldsOf(w).sky, fieldsOf(w).block])).toEqual([[14, 14], [14, 14], [14, 14], [14, 14]]);
    // The sides, unchanged, sample the lit air beside them.
    const east = waterQuads.find((q) => faceOf(q) === FACE_EAST)!;
    expect(east.words.map((w) => [fieldsOf(w).sky, fieldsOf(w).block])).toEqual([[14, 14], [14, 14], [14, 14], [14, 14]]);
  });
});

describe('ceiling-full: sources under rock fill to the ceiling (SP7b spec §9.2, D11; rulings P21, P31)', () => {
  const water = (level: number): number => packFluid(FLUID_WATER, level);
  /** The drop at corner (X, Z) (blocks) of the up quad owning the unit face `x,y,z,4`. */
  const topDropAt = (quads: readonly ReadQuad[], key: string, X: number, Z: number): number => {
    const top = quads.find((q) => faceOf(q) === FACE_UP && unitFaces(q).includes(key))!;
    return fieldsOf(top.words[top.corners.findIndex((c) => c[0] === 8 * X && c[2] === 8 * Z)]!).cornerDrop;
  };

  test('a flooded cave cell (5 × 5 sources under a stone ceiling, walled): no up face, and no face at all; lava likewise', () => {
    const cell = (byte: number): PaddedSection => paddedFrom(
      (x, y, z) => (y === 8 && x >= 6 && x <= 10 && z >= 6 && z <= 10 ? AIR : STONE), () => 0xF0,
      (x, y, z) => (y === 8 && x >= 6 && x <= 10 && z >= 6 && z <= 10 ? byte : NO_FLUID),
    );
    const d = depthFrom((x, y, z) => (y === 8 && x >= 6 && x <= 10 && z >= 6 && z <= 10 ? 1 : 0));
    expect(mesh(cell(WATER_SOURCE), d).passes[2]).toEqual([]);
    expect(mesh(cell(LAVA_SOURCE), d).passes[0]).toEqual([]);
  });

  /**
   * A stepped ceiling: a channel of sources along z 8 at y 8, x 4 … 12 (stone walls, floor and ends), under stone at y 9
   * for x ≤ 8 and open above for x ≥ 9.
   */
  const stepped = paddedFrom(
    (x, y, z) => (y <= 7 || (y === 8 && (z !== 8 || x < 4 || x > 12)) || (y === 9 && x <= 8) ? STONE : AIR), () => 0xF0,
    (x, y, z) => (y === 8 && z === 8 && x >= 4 && x <= 12 ? WATER_SOURCE : NO_FLUID),
  );
  const steppedDepth = depthFrom((x, y, z) => (y === 8 && z === 8 && x >= 4 && x <= 12 ? 1 : 0));

  test('a stepped ceiling: no top under the rock; the open neighbour\'s top rises to the rock\'s edge (drop 0 on the shared edge, 1 beyond), with no face on the shared side', () => {
    const quads = mesh(stepped, steppedDepth).passes[2];
    const faces = allUnitFaces(quads);
    for (let x = 4; x <= 8; x++) expect(faces, `x ${x}`).not.toContain(`${x},8,8,4`);
    for (let x = 9; x <= 12; x++) expect(faces, `x ${x}`).toContain(`${x},8,8,4`);
    expect([topDropAt(quads, '9,8,8,4', 9, 8), topDropAt(quads, '9,8,8,4', 9, 9)]).toEqual([0, 0]);
    expect([topDropAt(quads, '9,8,8,4', 10, 8), topDropAt(quads, '9,8,8,4', 10, 9)]).toEqual([1, 1]);
    // The source under the rock and its open neighbour share full corners on that edge: neither draws the shared side.
    expect(faces).not.toContain('8,8,8,1');
    expect(faces).not.toContain('9,8,8,3');
    // The walled channel shows nothing but the open tops.
    expect(faces).toEqual([9, 10, 11, 12].map((x) => `${x},8,8,4`).sort());
  });

  test('a flowing level-3 top under rock is still drawn (lowered: drop 4 at every corner, between walls)', () => {
    const p = paddedFrom((x, y, z) => (y === 8 && x === 8 && z === 8 ? AIR : STONE), () => 0xF0,
      (x, y, z) => (x === 8 && y === 8 && z === 8 ? water(3) : NO_FLUID));
    const quads = mesh(p, depthFrom((x, y, z) => (x === 8 && y === 8 && z === 8 ? 1 : 0))).passes[2];
    expect(allUnitFaces(quads)).toEqual(['8,8,8,4']);
    for (const w of quads[0]!.words) expect(fieldsOf(w).cornerDrop).toBe(4);
  });

  test('a source under rock beside a lower open flowing neighbour: the neighbour\'s top rises to the rock on the shared edge (its corners there are full, rulings P21), so neither side of it draws a strip', () => {
    // (8, 8, 8) a source under stone at (8, 9, 8); (9, 8, 8) level 2 with air above and dry air at (10, 8, 8); stone
    // walls along z 7 and 9 and at x 7.
    const p = paddedFrom(
      (x, y, z) => (y <= 7 || (y === 8 && (z !== 8 || x < 8)) || (y === 9 && x === 8 && z === 8) ? STONE : AIR), () => 0xF0,
      (x, y, z) => (y === 8 && z === 8 ? (x === 8 ? WATER_SOURCE : x === 9 ? water(2) : NO_FLUID) : NO_FLUID),
    );
    const quads = mesh(p, depthFrom((x, y, z) => (y === 8 && z === 8 && (x === 8 || x === 9) ? 1 : 0))).passes[2];
    const faces = allUnitFaces(quads);
    expect(faces).not.toContain('8,8,8,4');
    expect(faces).not.toContain('8,8,8,1');
    expect(faces).not.toContain('9,8,8,3');
    // On the shared edge the neighbour's top is at the rock (drop 0); toward the dry air it falls to (6/9 + 0)/2 (drop 6).
    expect([topDropAt(quads, '9,8,8,4', 9, 8), topDropAt(quads, '9,8,8,4', 9, 9)]).toEqual([0, 0]);
    expect([topDropAt(quads, '9,8,8,4', 10, 8), topDropAt(quads, '9,8,8,4', 10, 9)]).toEqual([6, 6]);
    // Its side toward the dry air rises from its bottom to those corners.
    expect(faces).toContain('9,8,8,1');
  });
});

/**
 * L1's fixtures (SP7b spec §9.3), rows of a slab at y 4 (`slab`): `rows[r][c]` is the voxel (x0 + c, 4, z0 + r), '#'
 * stone, '.' air, 'S' a water source, '1' … '7' water of that level; stone elsewhere at y 4.
 * - `VALLEY` at (7, 7): two wide (x 8, 9, stone walls at x 7 and 10), sources along z 7 and 10, level 3 along z 8 and 9.
 *   Rows 8 and 9 slope along z only, (1, 1, 4, 4) and (4, 4, 1, 1) by corner (x, z), (x + 1, z), (x + 1, z + 1),
 *   (x, z + 1).
 * - `RAMP_X` at (5, 8): sources at x 5, levels 1, 1, 3 at x 6 … 8, stone at x 9 (z 8, 9, walled): corner drops 1, 2, 3, 4
 *   at x 6 … 9, equal along z.
 * - `RAMP_2` at (5, 7): the 3 × 2 voxels x 6 … 8, z 8 … 9 (levels 1 1 3 / 1 3 5), whose 4 × 3 corners hold
 *   d = 1 + (x − 6) + (z − 8), 1 … 6; a source at (5, 4, 7) and level 4 at (6, 4, 10) set its border corners, stone
 *   around. No two of its voxels share a drop tuple, so L1a merges none of them.
 */
const VALLEY = ['#SS#', '#33#', '#33#', '#SS#'];
const RAMP_X = ['S113', 'S113'];
const RAMP_2 = ['S####', '#113#', '#135#', '#4###'];
/** The ramps' six voxels (x, z). */
const RAMP_CELLS = [[6, 8], [7, 8], [8, 8], [6, 9], [7, 9], [8, 9]] as const;

/** A slab row character's fluid byte: 'S' a water source, '1' … '7' water of that level, else none. */
const slabByte = (c: string): number => (c === 'S' ? WATER_SOURCE : c >= '1' && c <= '7' ? packFluid(FLUID_WATER, Number(c)) : NO_FLUID);

/** The same for lava: 'S' a lava source, '1' … '7' lava of that level (L1 applies to lava's sloped tops too, rulings R26). */
const slabLavaByte = (c: string): number => (c === 'S' ? LAVA_SOURCE : c >= '1' && c <= '7' ? packFluid(FLUID_LAVA, Number(c)) : NO_FLUID);

/**
 * A slab at y 4 on a stone floor (y ≤ 3), air above, light from `light` (default 0xF0), from `rows` as above, its
 * fluid bytes from `byteOf` (water by default).
 */
function slab(rows: readonly string[], x0: number, z0: number, light: VoxelFn = () => 0xF0, byteOf: (c: string) => number = slabByte): PaddedSection {
  const cell = (x: number, z: number): string => rows[z - z0]?.[x - x0] ?? '#';
  return paddedFrom(
    (x, y, z) => (y <= 3 || (y === 4 && cell(x, z) === '#') ? STONE : AIR), light,
    (x, y, z) => (y === 4 ? byteOf(cell(x, z)) : NO_FLUID),
  );
}

/** `depth` 1 on every fluid voxel of the section. */
const depthOne = (p: PaddedSection): Uint8Array => depthFrom((x, y, z) => (p.fluid[padIndex(x, y, z)] !== NO_FLUID ? 1 : 0));

/**
 * The drop at top corner (X, Z) (blocks) of the water at section-local y, from the 4 voxels around it (SP7a spec
 * §6.1), computed here from `fluidRules` as each unmerged voxel takes it (water fixtures without ceilings): full with
 * water above, else the voxel's surface height; dry for a passable voxel without fluid; else solid.
 */
function refDrop(p: PaddedSection, X: number, y: number, Z: number): number {
  const code = (x: number, z: number): number => {
    const b = p.fluid[padIndex(x, y, z)]!;
    if (fluidType(b) === FLUID_WATER) return fluidType(p.fluid[padIndex(x, y + 1, z)]!) === FLUID_WATER ? CORNER_FULL : surfaceHeight(b, false);
    return b === NO_FLUID && isPassable(p.blocks[padIndex(x, y, z)]!) ? CORNER_DRY : CORNER_SOLID;
  };
  return cornerDrop(cornerHeight(code(X - 1, Z - 1), code(X, Z - 1), code(X, Z), code(X - 1, Z)));
}

interface Footprint { x0: number; z0: number; x1: number; z1: number; y: number; dropAt: (X: number, Z: number) => number }

/** A top quad's footprint in blocks (x0, z0) … (x1, z1), its voxels' section-local y, and its drop at a footprint corner. */
function footprint(q: ReadQuad): Footprint {
  const xs = q.corners.map((c) => c[0] / 8);
  const zs = q.corners.map((c) => c[2] / 8);
  const dropAt = (X: number, Z: number): number => fieldsOf(q.words[q.corners.findIndex((c) => c[0] === 8 * X && c[2] === 8 * Z)]!).cornerDrop;
  return { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs), y: q.corners[0]![1] / 8 - 1, dropAt };
}

/** Whether a quad's four vertices carry different drops (a sloped top). */
const isSloped = (q: ReadQuad): boolean => new Set(q.words.map((w) => fieldsOf(w).cornerDrop)).size > 1;

/**
 * Coplanarity, exactly in ninths: a top quad over one voxel carries that voxel's four corner drops (`refDrop`); a
 * larger one's four corner drops lie on one plane (d00 + d11 = d10 + d01), and at every voxel corner (X, Z) of its
 * footprint the plane's value equals the unmerged voxels' drop there, compared as integers scaled by the footprint's W·H.
 */
function expectCoplanar(p: PaddedSection, tops: readonly ReadQuad[]): void {
  for (const q of tops) {
    const { x0, z0, x1, z1, y, dropAt } = footprint(q);
    const W = x1 - x0;
    const H = z1 - z0;
    const [d00, d10, d11, d01] = [dropAt(x0, z0), dropAt(x1, z0), dropAt(x1, z1), dropAt(x0, z1)];
    const where = `top (${x0}, ${z0}) … (${x1}, ${z1})`;
    if (W * H === 1) {
      expect([d00, d10, d11, d01], where).toEqual([refDrop(p, x0, y, z0), refDrop(p, x1, y, z0), refDrop(p, x1, y, z1), refDrop(p, x0, y, z1)]);
      continue;
    }
    expect(d00 + d11, `${where}: planar`).toBe(d10 + d01);
    for (let X = x0; X <= x1; X++) {
      for (let Z = z0; Z <= z1; Z++) {
        expect(d00 * W * H + (d10 - d00) * (X - x0) * H + (d01 - d00) * (Z - z0) * W, `${where} at (${X}, ${Z})`).toBe(refDrop(p, X, y, Z) * W * H);
      }
    }
  }
}

describe('coplanar sloped tops merge (L1, SP7b spec §9.3, D12; rulings P38)', () => {
  const valley = slab(VALLEY, 7, 7);
  const rampX = slab(RAMP_X, 5, 8);
  const ramp2 = slab(RAMP_2, 5, 7);
  /** The two-axis ramp with sky 8 in the air over (7, 4, 8): that voxel's four vertices read 13, its neighbours' there too. */
  const dimmed = slab(RAMP_2, 5, 7, (x, y, z) => (x === 7 && y === 5 && z === 8 ? 0x80 : 0xF0));
  /** The two-axis ramp's voxels at depths 1 … 6, the rest 1. */
  const rampDepths = depthFrom((x, y, z) => (ramp2.fluid[padIndex(x, y, z)] === NO_FLUID ? 0 : x >= 6 && x <= 8 && z >= 8 && z <= 9 ? 1 + (x - 6) + 3 * (z - 8) : 1));
  /** A spill as the flowing-water tests' (levels 1 … 7 in two rows), here walled in stone. */
  const spill = slab(['S1234567', '1234567'], 0, 8);
  /** The flowing-water tests' 5 × 5 pool (x, z 6 … 10) against air. */
  const pool = slab(['.......', '.SSSSS.', '.SSSSS.', '.SSSSS.', '.SSSSS.', '.SSSSS.', '.......'], 5, 5);
  const topsOf = (p: PaddedSection, keyMask = 0, depth = depthOne(p)): ReadQuad[] => {
    const b = createMeshBuilder();
    meshFluid(p, depth, b, undefined, keyMask);
    return quadsOf(b.view(2)).filter((q) => faceOf(q) === FACE_UP);
  };
  /** The top quads covering any of the unit tops (x, 4, z) in `cells`. */
  const covering = (tops: readonly ReadQuad[], cells: ReadonlyArray<readonly [number, number]>): ReadQuad[] =>
    tops.filter((q) => cells.some(([x, z]) => unitFaces(q).includes(`${x},4,${z},4`)));
  const unitTops = (cells: ReadonlyArray<readonly [number, number]>): string[] => cells.map(([x, z]) => `${x},4,${z},4`).sort();

  test('two adjacent sloped tops with identical drops (1, 1, 4, 4) along x merge into one quad, (1, 1, 4, 4) at the rectangle\'s corners; along z (the gradient axis) they do not', () => {
    const tops = topsOf(valley);
    // The source rows (flat) and the two sloped rows, each one quad two voxels wide.
    expect(tops).toHaveLength(4);
    const row8 = covering(tops, [[8, 8], [9, 8]]);
    expect(row8).toHaveLength(1);
    const f8 = footprint(row8[0]!);
    expect([f8.x0, f8.z0, f8.x1, f8.z1]).toEqual([8, 8, 10, 9]);
    expect([f8.dropAt(8, 8), f8.dropAt(10, 8), f8.dropAt(10, 9), f8.dropAt(8, 9)]).toEqual([1, 1, 4, 4]);
    const row9 = covering(tops, [[8, 9], [9, 9]]);
    expect(row9).toHaveLength(1);
    expect(row9[0]).not.toBe(row8[0]);
    const f9 = footprint(row9[0]!);
    expect([f9.x0, f9.z0, f9.x1, f9.z1]).toEqual([8, 9, 10, 10]);
    expect([f9.dropAt(8, 9), f9.dropAt(10, 9), f9.dropAt(10, 10), f9.dropAt(8, 10)]).toEqual([4, 4, 1, 1]);
    expect(tops.filter(isSloped)).toHaveLength(2);
    expectCoplanar(valley, tops);
    expect(allUnitFaces(tops)).toEqual(unitTops([[8, 7], [9, 7], [8, 8], [9, 8], [8, 9], [9, 9], [8, 10], [9, 10]]));
  });

  test('a 3 × 2 affine ramp with a gradient on both axes (corner drops 1 + x + z, 1 … 6) and uniform light merges into one quad (L1b), split v0-v2', () => {
    // L1a merges none of its voxels: no two share a drop tuple.
    for (const [x, z] of RAMP_CELLS) {
      expect([refDrop(ramp2, x, 4, z), refDrop(ramp2, x + 1, 4, z), refDrop(ramp2, x + 1, 4, z + 1), refDrop(ramp2, x, 4, z + 1)], `voxel (${x}, ${z})`)
        .toEqual([x + z - 13, x + z - 12, x + z - 11, x + z - 12]);
    }
    const tops = topsOf(ramp2);
    const ramp = covering(tops, RAMP_CELLS);
    expect(ramp).toHaveLength(1);
    const f = footprint(ramp[0]!);
    expect([f.x0, f.z0, f.x1, f.z1]).toEqual([6, 8, 9, 10]);
    expect([f.dropAt(6, 8), f.dropAt(9, 8), f.dropAt(9, 10), f.dropAt(6, 10)]).toEqual([1, 4, 6, 3]);
    // A planar quad's two diagonals tie: split v0-v2.
    expect(ramp[0]!.index).toEqual(SPLIT_02);
    expectCoplanar(ramp2, tops);
    // The border voxels stay their own: the source's flat top and level 4's sloped one.
    expect(tops).toHaveLength(3);
    expect(allUnitFaces(tops)).toEqual(unitTops([[5, 7], [6, 10], ...RAMP_CELLS]));
  });

  test('a 3 × 2 affine ramp along x only (corner drops 1, 2, 3, 4 by x, equal along z): exact quads, at most 3 (L1a merges along z first)', () => {
    for (let X = 6; X <= 9; X++) for (const Z of [8, 9, 10]) expect(refDrop(rampX, X, 4, Z), `corner (${X}, ${Z})`).toBe(X - 5);
    const tops = topsOf(rampX);
    const ramp = covering(tops, RAMP_CELLS);
    expect(ramp.length).toBeGreaterThanOrEqual(1);
    expect(ramp.length).toBeLessThanOrEqual(3);
    expectCoplanar(rampX, tops);
    expect(allUnitFaces(ramp)).toEqual(unitTops(RAMP_CELLS));
  });

  test('the two-axis ramp with one voxel\'s light differing does not merge across it; nor with its voxels at different depths (L1b: equal depth only)', () => {
    const tops = topsOf(dimmed);
    const ramp = covering(tops, RAMP_CELLS);
    expect(ramp.length).toBeGreaterThan(1);
    const own = covering(tops, [[7, 8]]);
    expect(own).toHaveLength(1);
    expect(unitFaces(own[0]!)).toEqual(['7,4,8,4']);
    expectCoplanar(dimmed, tops);
    expect(allUnitFaces(ramp)).toEqual(unitTops(RAMP_CELLS));
    expect(covering(topsOf(ramp2, 0, rampDepths), RAMP_CELLS)).toHaveLength(6);
  });

  test('keyMask (R5\'s split): with FLUID_KEY_DROP two adjacent sloped tops with different drops stay two quads; under each of FLUID_KEY_DEPTH, FLUID_KEY_DROP and FLUID_KEY_LIGHT the sloped quads equal the unmasked mesh\'s (rulings P38)', () => {
    // x 6 and x 7 of the x ramp differ in drops ((1, 2, 2, 1) and (2, 3, 3, 2)): each stays its own quad.
    const masked = topsOf(rampX, FLUID_KEY_DROP);
    const a = covering(masked, [[6, 8]]);
    const b = covering(masked, [[7, 8]]);
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(1);
    expect(a[0]).not.toBe(b[0]);
    // Fixtures with varied drops, light and depth: the sloped quads (positions, words, split) are the unmasked ones.
    const sloped = (p: PaddedSection, depth: Uint8Array, keyMask: number): string[] =>
      topsOf(p, keyMask, depth).filter(isSloped).map((q) => JSON.stringify([q.corners, q.words, q.index])).sort();
    const cases: Array<[string, PaddedSection, Uint8Array]> = [
      ['the spill', spill, depthOne(spill)], ['the pool', pool, depthOne(pool)], ['the valley', valley, depthOne(valley)],
      ['the x ramp', rampX, depthOne(rampX)], ['the two-axis ramp', ramp2, depthOne(ramp2)], ['the dimmed ramp', dimmed, depthOne(dimmed)],
      ['the ramp by depth', ramp2, rampDepths],
    ];
    for (const [name, p, depth] of cases) {
      const plain = sloped(p, depth, 0);
      expect(plain.length, name).toBeGreaterThan(0);
      for (const m of [FLUID_KEY_DEPTH, FLUID_KEY_DROP, FLUID_KEY_LIGHT]) expect(sloped(p, depth, m), `${name}, mask ${m}`).toEqual(plain);
    }
  });

  test('the two-axis ramp in lava (pass 0, its drops in the solid word\'s flags) merges as water\'s does: one quad over the six voxels, flags (1, 4, 6, 3) at the rectangle\'s corners, split v0-v2 (rulings R26)', () => {
    const lavaRamp = slab(RAMP_2, 5, 7, undefined, slabLavaByte);
    const tops = mesh(lavaRamp, depthOne(lavaRamp)).passes[0].filter((q) => unpackSolid(q.words[0]!).face === FACE_UP);
    for (const q of tops) for (const w of q.words) expect(unpackSolid(w).layer).toBe(LAVA_LAYER);
    const ramp = covering(tops, RAMP_CELLS);
    expect(ramp).toHaveLength(1);
    const xs = ramp[0]!.corners.map((c) => c[0] / 8);
    const zs = ramp[0]!.corners.map((c) => c[2] / 8);
    expect([Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]).toEqual([6, 8, 9, 10]);
    const flagsAt = (X: number, Z: number): number => unpackSolid(ramp[0]!.words[ramp[0]!.corners.findIndex((c) => c[0] === 8 * X && c[2] === 8 * Z)]!).flags;
    expect([flagsAt(6, 8), flagsAt(9, 8), flagsAt(9, 10), flagsAt(6, 10)]).toEqual([1, 4, 6, 3]);
    expect(ramp[0]!.index).toEqual(SPLIT_02);
    // The border voxels stay their own, as in water: the source's flat top and level 4's sloped one.
    expect(tops).toHaveLength(3);
    expect(allUnitFaces(tops)).toEqual(unitTops([[5, 7], [6, 10], ...RAMP_CELLS]));
  });

  test('coplanarity: every merged top\'s corners equal the unmerged voxels\' corner drops there, and every voxel corner inside it lies on its plane (exactly in ninths)', () => {
    for (const p of [pool, spill, valley, rampX, ramp2, dimmed]) expectCoplanar(p, topsOf(p));
    expectCoplanar(ramp2, topsOf(ramp2, 0, rampDepths));
    // The pool's rim: per side its three middle voxels share a tuple and merge; the four corners stay alone; the inner
    // 3 × 3 is flat: 4 + 4 + 1 tops (17, one per sloped voxel, before L1).
    const poolTops = topsOf(pool);
    expect(poolTops).toHaveLength(9);
    expect(poolTops.filter(isSloped)).toHaveLength(8);
  });
});

describe('finite water draws flat tops, one step per level (SP7c spec D15, §2.1; rulings R55)', () => {
  /** Finite water holding `n` eighths (level 8 − n, bit 7), standing or falling. */
  const finite = (n: number, falling = false): number => packFluid(FLUID_WATER, 8 - n, falling, false, true);
  const FALLING = packFluid(FLUID_WATER, 0, true);
  const water = (level: number): number => packFluid(FLUID_WATER, level);
  /** A padded section on a stone floor (y ≤ 3) plus the voxels `stone` holds (`x,y,z`), the fluid from `at`, air elsewhere. */
  const sectionOf = (at: ReadonlyMap<string, number>, stone: ReadonlySet<string> = new Set()): PaddedSection => paddedFrom(
    (x, y, z) => (y <= 3 || stone.has(`${x},${y},${z}`) ? STONE : AIR), () => 0xF0, (x, y, z) => at.get(`${x},${y},${z}`) ?? NO_FLUID,
  );
  /** Whether `at` holds water at (x, y, z). */
  const wet = (at: ReadonlyMap<string, number>, x: number, y: number, z: number): boolean => fluidType(at.get(`${x},${y},${z}`) ?? NO_FLUID) === FLUID_WATER;
  /** `at`'s depth per section voxel: the length of its vertical run of water. */
  const depthOf = (at: ReadonlyMap<string, number>): Uint8Array => depthFrom((x, y, z) => {
    if (!wet(at, x, y, z)) return 0;
    let a = y;
    while (wet(at, x, a - 1, z)) a--;
    let e = y + 1;
    while (wet(at, x, e, z)) e++;
    return Math.min(e - a, 15);
  });
  /** The water quads of `at` meshed on its section. */
  const waterOf = (at: ReadonlyMap<string, number>, stone?: ReadonlySet<string>): ReadQuad[] => mesh(sectionOf(at, stone), depthOf(at)).passes[2];
  /** `at` with bit 7 cleared: what the mesher drew at d8f45c1, which ignored the bit. */
  const plain = (at: ReadonlyMap<string, number>): Map<string, number> => new Map([...at].map(([k, b]) => [k, b & ~FLUID_FINITE]));
  /** The water quads owning the unit face `key` (`x,y,z,face`). */
  const owning = (quads: readonly ReadQuad[], key: string): ReadQuad[] => quads.filter((q) => unitFaces(q).includes(key));
  const dropsOf = (q: ReadQuad): number[] => q.words.map((w) => fieldsOf(w).cornerDrop);
  /** The up face over voxel (x, y, z). */
  function topOf(quads: readonly ReadQuad[], x: number, y: number, z: number): ReadQuad {
    const tops = owning(quads, `${x},${y},${z},${FACE_UP}`);
    expect(tops, `one top over (${x}, ${y}, ${z})`).toHaveLength(1);
    return tops[0]!;
  }
  /**
   * Voxel (x, y, z)'s drawn top drops at its corners (x, z), (x + 1, z), (x + 1, z + 1), (x, z + 1), read off the up
   * face over it, merged or not (bilinear over the quad's corners: exact on its plane).
   */
  function topCorners(quads: readonly ReadQuad[], x: number, y: number, z: number): number[] {
    const q = topOf(quads, x, y, z);
    const px = q.corners.map((c) => c[0] / 8);
    const pz = q.corners.map((c) => c[2] / 8);
    const [x0, x1, z0, z1] = [Math.min(...px), Math.max(...px), Math.min(...pz), Math.max(...pz)];
    const at = (X: number, Z: number): number => dropsOf(q)[q.corners.findIndex((c) => c[0] / 8 === X && c[2] / 8 === Z)]!;
    const field = (X: number, Z: number): number => {
      const u = (X - x0) / (x1 - x0);
      const v = (Z - z0) / (z1 - z0);
      return (1 - u) * (1 - v) * at(x0, z0) + u * (1 - v) * at(x1, z0) + u * v * at(x1, z1) + (1 - u) * v * at(x0, z1);
    };
    return [field(x, z), field(x + 1, z), field(x + 1, z + 1), field(x, z + 1)];
  }
  /** A strip's (all four positions at the owner's top, y 40 here) drops by position `x,z`, sorted. */
  function stripDrops(q: ReadQuad): Map<string, number[]> {
    expect(ys(q), 'every strip position at the voxel\'s top').toEqual([40, 40, 40, 40]);
    const out = new Map<string, number[]>();
    q.corners.forEach((c, k) => {
      const key = `${c[0]! / 8},${c[2]! / 8}`;
      out.set(key, [...(out.get(key) ?? []), fieldsOf(q.words[k]!).cornerDrop].sort((a, b) => a - b));
    });
    return out;
  }
  /** Vertex k of `q` where it is drawn, in 1/72 block (positions are in eighths, drops in ninths): (x, y, z). */
  const drawnAt = (q: ReadQuad, k: number): [number, number, number] =>
    [q.corners[k]![0]! * 9, q.corners[k]![1]! * 9 - 8 * fieldsOf(q.words[k]!).cornerDrop, q.corners[k]![2]! * 9];
  /** Whether the segment c-d (not a point) contains the points a and b. */
  function covers(c: readonly number[], d: readonly number[], a: readonly number[], b: readonly number[]): boolean {
    const e = [d[0]! - c[0]!, d[1]! - c[1]!, d[2]! - c[2]!];
    const ee = e[0]! * e[0]! + e[1]! * e[1]! + e[2]! * e[2]!;
    if (ee === 0) return false;
    return [a, b].every((p) => {
      const w = [p[0]! - c[0]!, p[1]! - c[1]!, p[2]! - c[2]!];
      const cross = [e[1]! * w[2]! - e[2]! * w[1]!, e[2]! * w[0]! - e[0]! * w[2]!, e[0]! * w[1]! - e[1]! * w[0]!];
      const dot = e[0]! * w[0]! + e[1]! * w[1]! + e[2]! * w[2]!;
      return cross.every((k) => k === 0) && dot >= 0 && dot <= ee;
    });
  }
  /** Per side face (north, east, south, west): its top edge's two corners (dx, dz) and the neighbour across it. */
  const EDGES = [
    [FACE_NORTH, [0, 0], [1, 0], [0, -1]], [FACE_EAST, [1, 0], [1, 1], [1, 0]],
    [FACE_SOUTH, [0, 1], [1, 1], [0, 1]], [FACE_WEST, [0, 0], [0, 1], [-1, 0]],
  ] as const;
  /**
   * The sides of voxel (x, y, z)'s flat top whose edge no other water face meets: a crack. An edge is met by an edge of
   * another quad covering it (a side's or a strip's top or bottom, a neighbour's top), or lies inside the voxel's own
   * merged top; `walls` lists the sides toward an occluder, whose own face meets the edge.
   */
  function unmetEdges(quads: readonly ReadQuad[], x: number, y: number, z: number, walls: readonly number[] = []): number[] {
    const top = topOf(quads, x, y, z);
    const drop = topCorners(quads, x, y, z)[0]!;
    const Y = 72 * (y + 1) - 8 * drop;
    const unmet: number[] = [];
    for (const [f, [ax, az], [bx, bz], [nx, nz]] of EDGES) {
      if (walls.includes(f) || unitFaces(top).includes(`${x + nx},${y},${z + nz},${FACE_UP}`)) continue;
      const a = [72 * (x + ax), Y, 72 * (z + az)];
      const b = [72 * (x + bx), Y, 72 * (z + bz)];
      if (!quads.some((q) => q !== top && [0, 1, 2, 3].some((k) => covers(drawnAt(q, k), drawnAt(q, (k + 1) & 3), a, b)))) unmet.push(f);
    }
    return unmet;
  }

  test('a finite 3/8 beside a finite 7/8: both tops flat (drops 6 and 2 at all four corners), one strip on the 7/8\'s side from 3/9 up to 7/9, nothing on the 3/8\'s, no sloped top, every top edge met', () => {
    const at = new Map([['8,4,8', finite(3)], ['9,4,8', finite(7)]]);
    const quads = waterOf(at);
    expect(topCorners(quads, 8, 4, 8)).toEqual([6, 6, 6, 6]);
    expect(topCorners(quads, 9, 4, 8)).toEqual([2, 2, 2, 2]);
    const strip = owning(quads, `9,4,8,${FACE_WEST}`);
    expect(strip).toHaveLength(1);
    expect(stripDrops(strip[0]!)).toEqual(new Map([['9,8', [2, 6]], ['9,9', [2, 6]]]));
    expect(owning(quads, `8,4,8,${FACE_EAST}`)).toHaveLength(0);
    for (const q of quads.filter((q) => faceOf(q) === FACE_UP)) expect(new Set(dropsOf(q)).size, 'a flat top').toBe(1);
    expect(unmetEdges(quads, 8, 4, 8)).toEqual([]);
    expect(unmetEdges(quads, 9, 4, 8)).toEqual([]);
  });

  test('a finite 3/8 beside a full-height fall (finite or generated, two high): a flat top and one strip on the fall\'s side from 3/9 up to the block\'s top; nothing on the 3/8\'s; every top edge met', () => {
    for (const fall of [finite(2, true), FALLING]) {
      const at = new Map([['8,4,8', finite(3)], ['9,4,8', fall], ['9,5,8', fall]]);
      const quads = waterOf(at);
      expect(topCorners(quads, 8, 4, 8)).toEqual([6, 6, 6, 6]);
      const strip = owning(quads, `9,4,8,${FACE_WEST}`);
      expect(strip).toHaveLength(1);
      expect(stripDrops(strip[0]!)).toEqual(new Map([['9,8', [0, 6]], ['9,9', [0, 6]]]));
      expect(owning(quads, `8,4,8,${FACE_EAST}`)).toHaveLength(0);
      expect(unmetEdges(quads, 8, 4, 8)).toEqual([]);
    }
  });

  test('finite tops beside generated sloped water: flat, every top edge met (no crack), and the generated tops\' corners as at d8f45c1', () => {
    // A generated spill along z 8 (a source at x 4, levels 1 … 3 at x 5 … 7) ending in a finite 5/8 at x 8, a finite
    // 1/8 north of it beside generated level 4 at (7, 4, 7), and generated level 2 east of the 5/8.
    const at = new Map([
      ['4,4,8', WATER_SOURCE], ['5,4,8', water(1)], ['6,4,8', water(2)], ['7,4,8', water(3)], ['8,4,8', finite(5)],
      ['8,4,7', finite(1)], ['7,4,7', water(4)], ['9,4,8', water(2)],
    ]);
    const quads = waterOf(at);
    const before = waterOf(plain(at));
    expect(topCorners(quads, 8, 4, 8)).toEqual([4, 4, 4, 4]);
    expect(topCorners(quads, 8, 4, 7)).toEqual([8, 8, 8, 8]);
    // At d8f45c1 the same voxels shared sloped corners with their neighbours.
    expect(new Set(topCorners(before, 8, 4, 8)).size).toBeGreaterThan(1);
    expect(unmetEdges(quads, 8, 4, 8)).toEqual([]);
    expect(unmetEdges(quads, 8, 4, 7)).toEqual([]);
    for (const k of ['4,4,8', '5,4,8', '6,4,8', '7,4,8', '7,4,7', '9,4,8']) {
      const [x, y, z] = k.split(',').map(Number) as [number, number, number];
      expect(topCorners(quads, x, y, z), `the generated top at ${k}`).toEqual(topCorners(before, x, y, z));
    }
  });

  test('a lone finite 1/8 or 8/8 on stone: a flat slab (drops 8 or 1 at all four corners) with four sides from its bottom to its top; beside a stone wall, no face toward the wall; every top edge met', () => {
    for (const [n, d] of [[1, 8], [8, 1]] as const) {
      const at = new Map([['8,4,8', finite(n)]]);
      const quads = waterOf(at);
      expect(topCorners(quads, 8, 4, 8)).toEqual([d, d, d, d]);
      expect(quads, 'a top and four sides').toHaveLength(5);
      for (const f of [FACE_NORTH, FACE_EAST, FACE_SOUTH, FACE_WEST]) {
        const side = owning(quads, `8,4,8,${f}`);
        expect(side).toHaveLength(1);
        side[0]!.corners.forEach((c, k) => expect(fieldsOf(side[0]!.words[k]!).cornerDrop).toBe(c[1] === 40 ? d : 0));
      }
      expect(unmetEdges(quads, 8, 4, 8)).toEqual([]);
      const walled = waterOf(at, new Set(['7,4,8']));
      expect(owning(walled, `8,4,8,${FACE_WEST}`)).toHaveLength(0);
      expect(topCorners(walled, 8, 4, 8)).toEqual([d, d, d, d]);
      expect(unmetEdges(walled, 8, 4, 8, [FACE_WEST])).toEqual([]);
    }
  });

  test('finite water drawn full meshes as today: a finite fall onto a finite 8/8 pool voxel with finite water above it, and a finite 8/8 under stone (ceiling-full): quads equal to the same bytes without bit 7', () => {
    const at = new Map([
      ['5,4,5', finite(8)], ['5,5,5', finite(3, true)], ['5,6,5', finite(3, true)],
      ['10,4,10', finite(8)], ['10,5,10', finite(8)],
    ]);
    const stone = new Set(['10,6,10']);
    expect(waterOf(at, stone)).toEqual(waterOf(plain(at), stone));
  });
});

describe("R1's brute force in lockstep with the strips (SP7a spec §6.2, §13.3; ruling P11)", () => {
  /** A face key as `bruteFaces` builds it: ((y + 64)·256 + lz·16 + lx)·6 + face. */
  const key = (lx: number, y: number, lz: number, f: number): number => ((y + 64) * 256 + lz * 16 + lx) * 6 + f;
  const FALLING = packFluid(FLUID_WATER, 0, true);
  const water = (level: number): number => packFluid(FLUID_WATER, level);
  const lava = (level: number): number => packFluid(FLUID_LAVA, level);

  /**
   * A hand-built 3 × 3 of Published columns around (0, 0) on a stone floor (y ≤ 3), with light 0xF0, at y 4 …:
   * - a spill along z 2: a source at x 1, levels 1 … 7 at x 2 … 8;
   * - a fall: falling water at (12, 4 … 8, 12) under a source at (12, 9, 12), landing in levels 1 and 2 around it;
   * - a fall with nothing above at the seam: falling (15, 4, 6) between level 2 at x 14 and level 3 at x 16 (the east
   *   column);
   * - lava steps along z 10: a source at x 3, levels 2, 4, 6 at x 4 … 6, beside a row of water sources along z 11
   *   (x 3 … 7); lava at (7, 5, 11) over the water at (7, 4, 11), and a water source at (3, 5, 10) over the lava source;
   * - a lava fall with nothing above at (9, 4, 14) beside lava level 4 at (10, 4, 14) (Task 11: a lava strip).
   */
  function scene(): VoxelStore {
    return storeFrom(sceneFluid());
  }

  /** `scene`'s fluid, `x,y,z` → byte. */
  function sceneFluid(): Map<string, number> {
    const at = new Map<string, number>();
    const put = (x: number, y: number, z: number, f: number): void => void at.set(`${x},${y},${z}`, f);
    put(1, 4, 2, WATER_SOURCE);
    for (let k = 1; k <= 7; k++) put(1 + k, 4, 2, water(k));
    for (let y = 4; y <= 8; y++) put(12, y, 12, FALLING);
    put(12, 9, 12, WATER_SOURCE);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      put(12 + dx, 4, 12 + dz, water(1));
      put(12 + 2 * dx, 4, 12 + 2 * dz, water(2));
    }
    put(15, 4, 6, FALLING);
    put(14, 4, 6, water(2));
    put(16, 4, 6, water(3));
    put(3, 4, 10, LAVA_SOURCE);
    for (let k = 1; k <= 3; k++) put(3 + k, 4, 10, lava(2 * k));
    for (let x = 3; x <= 7; x++) put(x, 4, 11, WATER_SOURCE);
    put(7, 5, 11, LAVA_SOURCE);
    put(3, 5, 10, WATER_SOURCE);
    put(9, 4, 14, packFluid(FLUID_LAVA, 0, true));
    put(10, 4, 14, lava(4));
    return at;
  }

  /**
   * `sceneFluid` plus the 3 × 3 flooded with sources from y 48 to `top` (section 7 uniform in every column), its top
   * layer at y `top` in the centre column's x, z 2 … 13 of levels 0 … 7, some unsettled.
   */
  function floodedFluid(top: number): Map<string, number> {
    const at = sceneFluid();
    for (let z = -16; z < 32; z++) {
      for (let x = -16; x < 32; x++) {
        for (let y = 48; y <= top; y++) {
          const inner = y === top && x >= 2 && x < 14 && z >= 2 && z < 14;
          at.set(`${x},${y},${z}`, inner ? packFluid(FLUID_WATER, (x + z) & 7, false, (x & 3) === 0) : WATER_SOURCE);
        }
      }
    }
    return at;
  }

  /**
   * A hand-built 3 × 3 of Published columns around (0, 0), light 0xF0: stone at y ≤ 3 and at the voxels `stone` holds
   * (`x,y,z` keys), the fluid from `at` (`x,y,z` → byte), air elsewhere.
   */
  function storeFrom(at: ReadonlyMap<string, number>, stone: ReadonlySet<string> = new Set()): VoxelStore {
    const s = createStore({ shared: false, maxBlockBytes: 32 << 20, maxByteBytes: 32 << 20 });
    for (let cz = -1; cz <= 1; cz++) {
      for (let cx = -1; cx <= 1; cx++) {
        const w = s.claimColumn(cx, cz, 0);
        for (let sy = 0; sy < SECTIONS; sy++) {
          const blocks = new Uint16Array(4096);
          const fluid = new Uint8Array(4096);
          for (let i = 0; i < 4096; i++) {
            const [x, y, z] = [16 * cx + (i & 15), -64 + 16 * sy + (i >> 8), 16 * cz + ((i >> 4) & 15)];
            blocks[i] = y <= 3 || stone.has(`${x},${y},${z}`) ? STONE : AIR;
            fluid[i] = at.get(`${x},${y},${z}`) ?? NO_FLUID;
          }
          w.setFinal(sy, blocks, new Uint8Array(4096).fill(0xF0), fluid);
        }
        w.commit(3);
      }
    }
    return s;
  }

  /** R1's two counts of one category: mesh keys missing from brute plus repeats, and brute keys missing from the mesh. */
  function diff(mesh: Uint32Array, brute: Uint32Array): { hiddenEmitted: number; visibleMissing: number } {
    const want = new Set(brute);
    const seen = new Set<number>();
    let hiddenEmitted = 0;
    for (const k of mesh) {
      if (!want.has(k) || seen.has(k)) hiddenEmitted++;
      seen.add(k);
    }
    return { hiddenEmitted, visibleMissing: brute.filter((k) => !seen.has(k)).length };
  }

  test('a spill, a fall and lava steps (with a lava strip): bruteFaces and meshFaceCounts agree (hiddenEmitted 0, visibleMissing 0 for water and opaque)', () => {
    const s = scene();
    const brute = bruteFaces(regionView(s, -1, -1, 3, 3), 0, 0);
    // The strips are visible faces of the brute force: the seam fall's toward level 3, and water toward lava levels 4
    // and 6 (lava's corners lower); none toward the lava source at x 3, whose corners there (its 8/9 at weight 10) meet
    // water's.
    for (const k of [key(15, 4, 6, FACE_EAST), key(5, 4, 11, FACE_NORTH), key(6, 4, 11, FACE_NORTH)]) expect(brute.water).toContain(k);
    expect(brute.water).not.toContain(key(3, 4, 11, FACE_NORTH));
    // Water's up face under lava shows, and its down face over the lava source, whose top (water above, not lava) sits
    // at its corners below it; lava's faces toward water are opaque.
    expect(brute.water).toContain(key(7, 4, 11, FACE_UP));
    expect(brute.water).toContain(key(3, 5, 10, FACE_DOWN));
    for (const k of [key(7, 5, 11, FACE_DOWN), key(3, 4, 10, FACE_UP), key(4, 4, 10, FACE_SOUTH)]) expect(brute.opaque).toContain(k);
    // The lava fall's strip toward level 4 is a visible opaque face; level 4 shows nothing toward the fall.
    expect(brute.opaque).toContain(key(9, 4, 14, FACE_EAST));
    expect(brute.opaque).not.toContain(key(10, 4, 14, FACE_WEST));
    for (const o of [{ ao: true, smoothLight: true }, { ao: false, smoothLight: false }]) {
      const m = meshFaceCounts(meshColumnPayload(s.neighborhood(0, 0), createMeshScratch(), o));
      expect(diff(m.water, brute.water), 'water').toEqual({ hiddenEmitted: 0, visibleMissing: 0 });
      expect(diff(m.opaque, brute.opaque), 'opaque').toEqual({ hiddenEmitted: 0, visibleMissing: 0 });
    }
  });

  test('bit 7 on water drawn full changes nothing (SP7c spec §2.2, D15; rulings R55): the scene plus a flooded section (uniform water) meshed twice, the second with bit 7 on every falling water byte and every one with water above: payloads byte-identical', () => {
    // The scene's spill, falls and lava steps, and y 48 … 64 of the 3 × 3 flooded with sources (section 7 uniform in
    // every column, each voxel with water above) under a top layer at y 64 of levels 0 … 7 in the centre column, some
    // unsettled. Finite water drawn full (falling, or with water above) keeps today's mesh; a finite surface voxel draws
    // a flat top (the describe "finite water draws flat tops").
    const at = floodedFluid(64);
    const full = (k: string, b: number): boolean => {
      const [x, y, z] = k.split(',').map(Number) as [number, number, number];
      return fluidFalling(b) || fluidType(at.get(`${x},${y + 1},${z}`) ?? NO_FLUID) === FLUID_WATER;
    };
    const finite = new Map([...at].map(([k, b]) => [k, fluidType(b) === FLUID_WATER && full(k, b) ? b | FLUID_FINITE : b]));
    expect(finite.get('12,4,12')).toBe(packFluid(FLUID_WATER, 0, true, false, true));
    expect(finite.get('1,4,2')).toBe(WATER_SOURCE);
    expect(finite.get('3,4,10')).toBe(LAVA_SOURCE);
    const plain = storeFrom(at);
    const flagged = storeFrom(finite);
    expect(flagged.neighborhood(-1, -1).final(0, 0)!.sectionFluid(7)).toBe(WATER_SOURCE | FLUID_FINITE);
    for (const o of [{ ao: true, smoothLight: true }, { ao: false, smoothLight: false }]) {
      const want = meshColumnPayload(plain.neighborhood(0, 0), createMeshScratch(), o);
      expect(want.data.length, 'the scene meshes').toBeGreaterThan(0);
      expect(meshColumnPayload(flagged.neighborhood(0, 0), createMeshScratch(), o)).toEqual(want);
    }
  });

  test('generated water (no bit 7) meshes byte for byte as pinned, d8f45c1\'s mesh but for the depth of falls (SP7c rulings R55): the scene and the flooded section', () => {
    // The payloads' arrays, hashed in field order under both light options (`GENERATED_HASHES`), so a change to
    // generated water's mesh fails here.
    const hashOf = (p: ColumnMeshPayload): string => {
      const h = createHash('sha256');
      for (const a of [p.versions, p.connectivity, p.position, p.data, p.index, p.rows, p.spheres, p.reveal, p.revealOrder, p.revealVoxels]) {
        h.update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
      }
      return h.digest('hex').slice(0, 16);
    };
    const got = [scene(), storeFrom(floodedFluid(63))].flatMap((s) => [{ ao: true, smoothLight: true }, { ao: false, smoothLight: false }]
      .map((o) => hashOf(meshColumnPayload(s.neighborhood(0, 0), createMeshScratch(), o))));
    expect(got).toEqual(GENERATED_HASHES);
  });

  test('finite flat tops (SP7c spec D15; rulings R55) at the column\'s edges beside generated water, beside a finite fall, below a spill and alone: bruteFaces and meshFaceCounts agree (0 / 0)', () => {
    const finite = (n: number, falling = false): number => packFluid(FLUID_WATER, 8 - n, falling, false, true);
    const at = new Map<string, number>([
      // The east seam: 6/8 and 3/8 at x 14, 15 beside generated level 2 at x 16 (the east column).
      ['14,4,6', finite(6)], ['15,4,6', finite(3)], ['16,4,6', water(2)],
      // The west seam: 7/8 at x 0 beside generated level 1 at x −1 (the west column), 2/8 at x 1.
      ['0,4,9', finite(7)], ['-1,4,9', water(1)], ['1,4,9', finite(2)],
      // A 4/8 beside a finite fall two high.
      ['5,4,5', finite(4)], ['6,4,5', finite(2, true)], ['6,5,5', finite(2, true)],
      // A generated spill ending in 5/8 and 2/8.
      ['3,4,13', WATER_SOURCE], ['4,4,13', water(1)], ['5,4,13', water(2)], ['6,4,13', finite(5)], ['6,4,14', finite(2)],
      // A lone 1/8.
      ['10,4,10', finite(1)],
    ]);
    const s = storeFrom(at);
    const brute = bruteFaces(regionView(s, -1, -1, 3, 3), 0, 0);
    // The strips the flat tops need are visible faces of the brute force: 6/8 toward 3/8, the fall toward 4/8, 7/8
    // toward 2/8; 3/8 shows nothing toward 6/8.
    for (const k of [key(14, 4, 6, FACE_EAST), key(6, 4, 5, FACE_WEST), key(0, 4, 9, FACE_EAST)]) expect(brute.water).toContain(k);
    expect(brute.water).not.toContain(key(15, 4, 6, FACE_WEST));
    for (const o of [{ ao: true, smoothLight: true }, { ao: false, smoothLight: false }]) {
      const m = meshFaceCounts(meshColumnPayload(s.neighborhood(0, 0), createMeshScratch(), o));
      expect(diff(m.water, brute.water), 'water').toEqual({ hiddenEmitted: 0, visibleMissing: 0 });
      expect(diff(m.opaque, brute.opaque), 'opaque').toEqual({ hiddenEmitted: 0, visibleMissing: 0 });
    }
  });

  test('lowered tops under stone (rulings R27 item 3) and sources under stone drawn full (ceiling-full, SP7b spec §9.2; rulings P32): bruteFaces and meshFaceCounts agree (hiddenEmitted 0, visibleMissing 0 for water and opaque)', () => {
    // Each under a stone voxel at y + 1, air beside: a lava source at (3, 4, 3) (drawn full), water level 6 at (8, 4, 8),
    // lava level 4 at the seam (15, 4, 6) beside level 6 at (16, 4, 6) (the east column), falling water at (12, 4, 12)
    // (drawn full), and two water sources at (5, 4 … 5, 12) under stone at (5, 6, 12) (both drawn full).
    const at = new Map<string, number>([
      ['3,4,3', LAVA_SOURCE], ['8,4,8', water(6)], ['15,4,6', lava(4)], ['16,4,6', lava(6)], ['12,4,12', FALLING],
      ['5,4,12', WATER_SOURCE], ['5,5,12', WATER_SOURCE],
    ]);
    const s = storeFrom(at, new Set(['3,5,3', '8,5,8', '15,5,6', '16,5,6', '12,5,12', '5,6,12']));
    const brute = bruteFaces(regionView(s, -1, -1, 3, 3), 0, 0);
    expect(brute.opaque).toContain(key(15, 4, 6, FACE_UP));
    expect(brute.opaque).not.toContain(key(3, 4, 3, FACE_UP));
    expect(brute.water).toContain(key(8, 4, 8, FACE_UP));
    for (const k of [key(12, 4, 12, FACE_UP), key(5, 4, 12, FACE_UP), key(5, 5, 12, FACE_UP)]) expect(brute.water).not.toContain(k);
    // The stone's down faces toward the fluid stay (a fluid voxel's state is air).
    expect(brute.opaque).toContain(key(3, 5, 3, FACE_DOWN));
    for (const o of [{ ao: true, smoothLight: true }, { ao: false, smoothLight: false }]) {
      const m = meshFaceCounts(meshColumnPayload(s.neighborhood(0, 0), createMeshScratch(), o));
      expect(diff(m.water, brute.water), 'water').toEqual({ hiddenEmitted: 0, visibleMissing: 0 });
      expect(diff(m.opaque, brute.opaque), 'opaque').toEqual({ hiddenEmitted: 0, visibleMissing: 0 });
    }
  });

  test('ceiling-full (SP7b spec §9.2, D11): a flooded cave cell, a stepped ceiling, a source under rock beside a lower flowing voxel, lava too: bruteFaces and meshFaceCounts agree (0 / 0)', () => {
    // At y 4 on the floor, stone at y 5 over the cell and the steps' rock, walls elsewhere at y 4 around the water:
    // - a flooded cell: water sources at x 1 … 3, z 1 … 3 under stone;
    // - a stepped ceiling along z 6: sources at x 1 … 9, under stone for x ≤ 5, open above x 6 … 9 (the open tops rise to
    //   the rock's edge at x 6);
    // - a source under rock at (12, 4, 10) beside level 2 at (13, 4, 10) and dry air at (14, 4, 10), open above x 13 …;
    // - lava: sources at x 1 … 4 along z 12, under stone for x ≤ 2, beside level 2 at (5, 4, 12) and dry air at x 6.
    const at = new Map<string, number>();
    const rock = new Set<string>();
    const wet = new Set<string>();
    const put = (x: number, z: number, byte: number, roofed: boolean): void => {
      at.set(`${x},4,${z}`, byte);
      wet.add(`${x},${z}`);
      if (roofed) rock.add(`${x},5,${z}`);
    };
    for (let x = 1; x <= 3; x++) for (let z = 1; z <= 3; z++) put(x, z, WATER_SOURCE, true);
    for (let x = 1; x <= 9; x++) put(x, 6, WATER_SOURCE, x <= 5);
    put(12, 10, WATER_SOURCE, true);
    put(13, 10, water(2), false);
    for (let x = 1; x <= 4; x++) put(x, 12, LAVA_SOURCE, x <= 2);
    put(5, 12, lava(2), false);
    // Walls at y 4 around every wet voxel, except the dry air past each stream's end.
    const dry = new Set(['14,10', '6,12']);
    for (const k of wet) {
      const [x, z] = k.split(',').map(Number) as [number, number];
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const n = `${x + dx},${z + dz}`;
        if (!wet.has(n) && !dry.has(n)) rock.add(`${x + dx},4,${z + dz}`);
      }
    }
    const s = storeFrom(at, rock);
    const brute = bruteFaces(regionView(s, -1, -1, 3, 3), 0, 0);
    // No top under the rock; the open tops beside it drawn; no strip on either side of the step.
    for (const k of [key(2, 4, 2, FACE_UP), key(5, 4, 6, FACE_UP), key(12, 4, 10, FACE_UP)]) expect(brute.water).not.toContain(k);
    for (const k of [key(6, 4, 6, FACE_UP), key(13, 4, 10, FACE_UP)]) expect(brute.water).toContain(k);
    for (const k of [key(5, 4, 6, FACE_EAST), key(6, 4, 6, FACE_WEST), key(12, 4, 10, FACE_EAST), key(13, 4, 10, FACE_WEST)]) {
      expect(brute.water).not.toContain(k);
    }
    expect(brute.opaque).not.toContain(key(2, 4, 12, FACE_UP));
    for (const k of [key(3, 4, 12, FACE_UP), key(5, 4, 12, FACE_UP)]) expect(brute.opaque).toContain(k);
    expect(brute.opaque).not.toContain(key(2, 4, 12, FACE_EAST));
    for (const o of [{ ao: true, smoothLight: true }, { ao: false, smoothLight: false }]) {
      const m = meshFaceCounts(meshColumnPayload(s.neighborhood(0, 0), createMeshScratch(), o));
      expect(diff(m.water, brute.water), 'water').toEqual({ hiddenEmitted: 0, visibleMissing: 0 });
      expect(diff(m.opaque, brute.opaque), 'opaque').toEqual({ hiddenEmitted: 0, visibleMissing: 0 });
    }
  });

  test('the sloped-top merge in lava (L1 on lava\'s sloped tops, rulings R26): the two-axis ramp: bruteFaces and meshFaceCounts agree (0 / 0)', () => {
    // The lava ramp walled by stone at (8, 1), as the water fixtures' test below places the water one.
    const at = new Map<string, number>();
    const rock = new Set<string>();
    for (let z = 0; z <= RAMP_2.length + 1; z++) {
      for (let x = 7; x <= 13; x++) {
        const c = RAMP_2[z - 1]?.[x - 8] ?? '#';
        if (c === '#') rock.add(`${x},4,${z}`);
        else if (c !== '.') at.set(`${x},4,${z}`, slabLavaByte(c));
      }
    }
    const st = storeFrom(at, rock);
    const brute = bruteFaces(regionView(st, -1, -1, 3, 3), 0, 0);
    for (const o of [{ ao: true, smoothLight: true }, { ao: false, smoothLight: false }]) {
      const m = meshFaceCounts(meshColumnPayload(st.neighborhood(0, 0), createMeshScratch(), o));
      expect(diff(m.opaque, brute.opaque), 'opaque').toEqual({ hiddenEmitted: 0, visibleMissing: 0 });
      expect(diff(m.water, brute.water), 'water').toEqual({ hiddenEmitted: 0, visibleMissing: 0 });
    }
  });

  test('the sloped-top merge (L1, SP7b spec §9.3, D12): the valley, the x ramp and the two-axis ramp: bruteFaces and meshFaceCounts agree (0 / 0)', () => {
    // L1's fixtures at y 4, each walled by a ring of stone: the valley from (1, 1), the x ramp from (1, 9), the two-axis
    // ramp from (8, 1).
    const at = new Map<string, number>();
    const rock = new Set<string>();
    const place = (rows: readonly string[], x0: number, z0: number): void => {
      const w = Math.max(...rows.map((r) => r.length));
      for (let z = z0 - 1; z <= z0 + rows.length; z++) {
        for (let x = x0 - 1; x <= x0 + w; x++) {
          const c = rows[z - z0]?.[x - x0] ?? '#';
          if (c === '#') rock.add(`${x},4,${z}`);
          else if (c !== '.') at.set(`${x},4,${z}`, slabByte(c));
        }
      }
    };
    place(VALLEY, 1, 1);
    place(RAMP_X, 1, 9);
    place(RAMP_2, 8, 1);
    const s = storeFrom(at, rock);
    const brute = bruteFaces(regionView(s, -1, -1, 3, 3), 0, 0);
    for (const o of [{ ao: true, smoothLight: true }, { ao: false, smoothLight: false }]) {
      const payload = meshColumnPayload(s.neighborhood(0, 0), createMeshScratch(), o);
      const m = meshFaceCounts(payload);
      expect(diff(m.water, brute.water), 'water').toEqual({ hiddenEmitted: 0, visibleMissing: 0 });
      expect(diff(m.opaque, brute.opaque), 'opaque').toEqual({ hiddenEmitted: 0, visibleMissing: 0 });
      // Merged: 2 sources + 2 valley rows, 1 source + at most 3 x-ramp quads, 1 source + 1 ramp + 1 border top.
      expect(m.water.length).toBe(8 + 8 + 8);
      expect(m.quadsWater).toBeLessThanOrEqual(4 + 4 + 3);
    }
  });

  test('meshFaceCounts maps a side strip (four positions at one y) to its owner\'s one unit face: a water strip and a degenerate lava strip', () => {
    // Section 4 (y 0 … 15). A lava strip of pass 0 (`LAVA_LAYER`, face north, all drops 0: no height) on the z = 5 plane
    // over x 3 … 4 at position y 24 (owner (3, 2, 5)); a water strip of pass 2 (face east, drops 4 at the bottom) on the
    // x = 8 plane over z 6 … 7 at position y 88 (owner (7, 10, 6)).
    const solid = packSolid({ layer: LAVA_LAYER, face: FACE_NORTH, ao: 0, sky: 15, block: 15, tint: 0, flags: 0, variants: 2 });
    const fluidWord = (drop: number): number => packFluidWord({ layer: 0, face: FACE_EAST, sky: 15, block: 0, depth: 1, tint: 0, cornerDrop: drop });
    const payload: ColumnMeshPayload = {
      cx: 0, cz: 0, versions: new Int32Array(18), connectivity: new Uint16Array(24),
      position: new Uint8Array([24, 24, 40, 0, 32, 24, 40, 0, 32, 24, 40, 0, 24, 24, 40, 0, 64, 88, 48, 0, 64, 88, 48, 0, 64, 88, 56, 0, 64, 88, 56, 0]),
      data: new Uint32Array([solid, solid, solid, solid, fluidWord(4), fluidWord(0), fluidWord(0), fluidWord(4)]),
      index: new Uint32Array([0, 1, 2, 0, 2, 3, 0, 1, 2, 0, 2, 3]),
      rows: new Int32Array([4, 0, 0, 4, 0, 6, 4, 2, 4, 4, 6, 6]),
      spheres: new Float32Array(8), ...NO_REVEAL,
    };
    const m = meshFaceCounts(payload);
    expect([...m.opaque]).toEqual([key(3, 2, 5, FACE_NORTH)]);
    expect([...m.water]).toEqual([key(7, 10, 6, FACE_EAST)]);
    expect([m.quadsOpaque, m.quadsWater]).toEqual([1, 1]);
  });
});

/** A store holding only the centre column (0, 0), Published, its fluid and its states (air) by (x, y, z) (y absolute). */
function storeWith(fluid: VoxelFn, block: VoxelFn = () => AIR): NeighborhoodReader {
  const store = createStore({ shared: false, maxBlockBytes: 16 << 20, maxByteBytes: 16 << 20 });
  const w = store.claimColumn(0, 0, 0);
  for (let sy = 0; sy < SECTIONS; sy++) {
    const f = new Uint8Array(4096);
    const s = new Uint16Array(4096);
    for (let y = 0; y < 16; y++) {
      for (let z = 0; z < 16; z++) {
        for (let x = 0; x < 16; x++) {
          f[local(x, y, z)] = fluid(x, -64 + 16 * sy + y, z);
          s[local(x, y, z)] = block(x, -64 + 16 * sy + y, z);
        }
      }
    }
    w.setFinal(sy, s, new Uint8Array(4096), f);
  }
  w.commit(3);
  return store.neighborhood(0, 0);
}

function depthsOf(nb: NeighborhoodReader, sy: number): Uint8Array {
  const out = new Uint8Array(4096).fill(99);
  fluidDepths(nb, sy, out);
  return out;
}

describe('fluidDepths (SP4a spec §5.5; ruling P24)', () => {
  // Section 10 spans y 96 … 111. Column (0, 0): a 10-deep run whose surface is at local y 2 of section 10 (y 98),
  // so 3 voxels in section 10 and 7 in section 9 (y 89 … 98). Column (1, 0): a 20-deep run, y 80 … 99.
  // Column (2, 0): a 1-deep pond at y 100. Everything else holds no fluid.
  const SY = 10;
  const run = (x: number, y: number, z: number): number => {
    if (z !== 0) return NO_FLUID;
    if (x === 0) return y >= 89 && y <= 98 ? WATER_SOURCE : NO_FLUID;
    if (x === 1) return y >= 80 && y <= 99 ? WATER_SOURCE : NO_FLUID;
    if (x === 2) return y === 100 ? WATER_SOURCE : NO_FLUID;
    return NO_FLUID;
  };
  const nb = storeWith(run);
  const yOf = (sy: number, ly: number): number => -64 + 16 * sy + ly;

  test('a 10-deep column whose surface is at local y 2 of sy gives 10 for every voxel, in both sections', () => {
    const top = depthsOf(nb, SY);
    const below = depthsOf(nb, SY - 1);
    for (let ly = 0; ly <= 2; ly++) expect(top[local(0, ly, 0)]).toBe(10);
    for (let ly = 9; ly <= 15; ly++) expect(below[local(0, ly, 0)]).toBe(10);
    expect(yOf(SY, 2)).toBe(98);
    expect(yOf(SY - 1, 9)).toBe(89);
  });

  test('a 20-deep column gives 15', () => {
    const top = depthsOf(nb, SY);
    const below = depthsOf(nb, SY - 1);
    for (let ly = 0; ly <= 3; ly++) expect(top[local(1, ly, 0)]).toBe(15);
    for (let ly = 0; ly <= 15; ly++) expect(below[local(1, ly, 0)]).toBe(15);
  });

  test('a 1-deep pond gives 1', () => {
    expect(depthsOf(nb, SY)[local(2, 4, 0)]).toBe(1);
  });

  test('non-fluid voxels give 0', () => {
    for (const sy of [SY - 1, SY]) {
      const d = depthsOf(nb, sy);
      for (let y = 0; y < 16; y++) {
        for (let z = 0; z < 16; z++) {
          for (let x = 0; x < 16; x++) {
            if (run(x, yOf(sy, y), z) === NO_FLUID) expect(d[local(x, y, z)]).toBe(0);
          }
        }
      }
    }
  });

  test('below y −64 is non-fluid and a run ends at y 319; uniform water sections are read too', () => {
    // At (0, 0) a 3-deep run on the world's floor (y −64 … −62) and a 2-deep run at its top (y 318, 319); everywhere
    // water from y 64 to 111, so sections 8 … 10 are uniform water (no slot) and their 48-deep run reads 15.
    const nb2 = storeWith((x, y, z) => {
      if (y >= 64 && y < 112) return WATER_SOURCE;
      return x === 0 && z === 0 && (y <= -62 || y >= 318) ? WATER_SOURCE : NO_FLUID;
    });
    expect(nb2.final(0, 0)!.sectionFluid(9)).toBe(WATER_SOURCE);
    expect(depthsOf(nb2, 0)[local(0, 0, 0)]).toBe(3);
    expect(depthsOf(nb2, 0)[local(0, 2, 0)]).toBe(3);
    expect(depthsOf(nb2, 0)[local(0, 3, 0)]).toBe(0);
    expect(depthsOf(nb2, SECTIONS - 1)[local(0, 15, 0)]).toBe(2);
    expect(depthsOf(nb2, SECTIONS - 1)[local(0, 14, 0)]).toBe(2);
    expect(depthsOf(nb2, SECTIONS - 1)[local(0, 13, 0)]).toBe(0);
    for (const sy of [8, 9, 10]) expect(depthsOf(nb2, sy).every((v) => v === 15)).toBe(true);
    expect(depthsOf(nb2, 7)[local(5, 15, 5)]).toBe(0);
    expect(depthsOf(nb2, 11)[local(5, 0, 5)]).toBe(0);
  });

  test('fluidDepths returns false for a dry section and true for one with water', () => {
    // Section 0 holds no fluid (the uniform-dry return); sections SY − 1 and SY hold the runs; section SY + 1 holds
    // none either.
    expect(fluidDepths(nb, 0, new Uint8Array(4096))).toBe(false);
    expect(fluidDepths(nb, SY + 1, new Uint8Array(4096))).toBe(false);
    expect(fluidDepths(nb, SY - 1, new Uint8Array(4096))).toBe(true);
    expect(fluidDepths(nb, SY, new Uint8Array(4096))).toBe(true);
    // A uniform water section.
    const wet = storeWith((_x, y) => (y >= 64 && y < 112 ? WATER_SOURCE : NO_FLUID));
    expect(wet.final(0, 0)!.sectionFluid(9)).toBe(WATER_SOURCE);
    expect(fluidDepths(wet, 9, new Uint8Array(4096))).toBe(true);
    // A dense fluid array without a fluid voxel: every depth is 0, so the section is dry.
    const dense: Partial<ColumnView> = { sectionFluid: () => new Uint8Array(4096) };
    const fake = { cx: 0, cz: 0, final: (dx: number, dz: number) => (dx === 0 && dz === 0 ? dense : null) } as unknown as NeighborhoodReader;
    const out = new Uint8Array(4096).fill(7);
    expect(fluidDepths(fake, 5, out)).toBe(false);
    expect(out.every((v) => v === 0)).toBe(true);
  });

  test('water under or over lava keeps its own depth, lava gets 0, and a lava-only section is still wet', () => {
    // At (3, 0): a 1-deep pond at y 100 with lava on it (y 101). At (4, 0): water at y 100 on a lava pool (y 97 … 99).
    // At (5, 0): a 2-deep water run (y 98, 99) under 3 lava (y 100 … 102). Section 11 (y 112 … 127): lava at (6, 115).
    const lava = storeWith((x, y, z) => {
      if (z !== 0) return NO_FLUID;
      if (x === 3) return y === 100 ? WATER_SOURCE : y === 101 ? LAVA_SOURCE : NO_FLUID;
      if (x === 4) return y === 100 ? WATER_SOURCE : y >= 97 && y <= 99 ? LAVA_SOURCE : NO_FLUID;
      if (x === 5) return y === 98 || y === 99 ? WATER_SOURCE : y >= 100 && y <= 102 ? LAVA_SOURCE : NO_FLUID;
      if (x === 6) return y === 115 ? LAVA_SOURCE : NO_FLUID;
      return NO_FLUID;
    });
    const d = depthsOf(lava, SY);
    expect([d[local(3, 4, 0)], d[local(3, 5, 0)]]).toEqual([1, 0]);
    expect([d[local(4, 1, 0)], d[local(4, 2, 0)], d[local(4, 3, 0)], d[local(4, 4, 0)]]).toEqual([0, 0, 0, 1]);
    expect([d[local(5, 2, 0)], d[local(5, 3, 0)], d[local(5, 4, 0)], d[local(5, 6, 0)]]).toEqual([2, 2, 0, 0]);
    // The lava-only section returns true, so the mesh job still runs meshFluid for its lava; every depth is 0.
    const out = new Uint8Array(4096).fill(7);
    expect(fluidDepths(lava, SY + 1, out)).toBe(true);
    expect(out.every((v) => v === 0)).toBe(true);
    // A uniform lava section likewise.
    const sea = storeWith((_x, y) => (y >= 112 && y < 128 ? LAVA_SOURCE : NO_FLUID));
    expect(sea.final(0, 0)!.sectionFluid(SY + 1)).toBe(LAVA_SOURCE);
    expect(fluidDepths(sea, SY + 1, out.fill(7))).toBe(true);
    expect(out.every((v) => v === 0)).toBe(true);
  });

  /** Column (0, 0) as `at` gives it by absolute y, everything else dry, its states from `blocks` (else air): its depths by y. */
  const depthsAt = (at: ReadonlyMap<number, number>, blocks: ReadonlyMap<number, number> = new Map()): Map<number, number> => {
    const one = storeWith((x, y, z) => (x === 0 && z === 0 ? at.get(y) ?? NO_FLUID : NO_FLUID), (_x, y) => blocks.get(y) ?? AIR);
    const sections = Array.from({ length: SECTIONS }, (_, sy) => depthsOf(one, sy));
    return new Map([...at.keys()].map((y) => [y, sections[(y + 64) >> 4]![local(0, (y + 64) & 15, 0)]!]));
  };
  /** `value` at every y from `y0` to `y1`. */
  const span = (y0: number, y1: number, value: number): Array<[number, number]> => Array.from({ length: y1 - y0 + 1 }, (_, k) => [y0 + k, value]);
  const FALL = packFluid(FLUID_WATER, 0, true);
  const LIP = packFluid(FLUID_WATER, 3);

  test('falling water has FALLING_DEPTH whatever its length, across sections; the lake under it keeps its own run; its lip reads as the fall', () => {
    // A 6-deep lake (y 84 … 89), a 20-block fall into it (y 90 … 109, over the seam at y 96) and the flow that feeds it.
    const d = depthsAt(new Map([...span(84, 89, WATER_SOURCE), ...span(90, 109, FALL), [110, LIP]]));
    expect(d).toEqual(new Map([...span(84, 89, 6), ...span(90, 109, FALLING_DEPTH), [110, FALLING_DEPTH]]));
    // One falling voxel, permanent or finite, reads the same; falling lava reads 0.
    const finiteFall = packFluid(FLUID_WATER, 5, true, false, true);
    expect(depthsAt(new Map([[70, FALL], [80, finiteFall], [90, packFluid(FLUID_LAVA, 0, true)]]))).toEqual(new Map([[70, FALLING_DEPTH], [80, FALLING_DEPTH], [90, 0]]));
  });

  test('a fall that breaks or joins again changes no other falling voxel\'s depth', () => {
    const whole = new Map(span(70, 119, FALL));
    const before = depthsAt(whole);
    for (const gap of [70, 95, 96, 118]) {
      const broken = new Map(whole);
      broken.delete(gap);
      for (const [y, v] of depthsAt(broken)) expect(v, `y ${y}, the gap at ${gap}`).toBe(before.get(y));
    }
  });

  test('standing water over a fall keeps its own run where that is deeper', () => {
    const d = depthsAt(new Map([...span(80, 99, FALL), ...span(100, 107, WATER_SOURCE)]));
    expect([d.get(99), d.get(100), d.get(107)]).toEqual([FALLING_DEPTH, 8, 8]);
  });

  const SMALL = packFluid(FLUID_WATER, 0, false, false, true);

  test('small standing water right over a fall reads FALLING_DEPTH in every voxel, however long its run', () => {
    // 2 and 12 voxels in one section, 20 over a seam, 40 over three sections: past the window of the upper ones.
    for (const n of [2, 12, 20, 40]) {
      const d = depthsAt(new Map([...span(80, 89, FALL), ...span(90, 89 + n, SMALL)]));
      expect(d, `${n} long`).toEqual(new Map(span(80, 89 + n, FALLING_DEPTH)));
    }
    // Over rock or lava, or on the world's floor, it stays a standing column.
    const rock = new Map([[89, STONE]]);
    expect(depthsAt(new Map(span(90, 101, SMALL)), rock)).toEqual(new Map(span(90, 101, 12)));
    expect(depthsAt(new Map(span(90, 129, SMALL)), rock)).toEqual(new Map(span(90, 129, 15)));
    expect(depthsAt(new Map([[89, LAVA_SOURCE], ...span(90, 101, SMALL)]))).toEqual(new Map([[89, 0], ...span(90, 101, 12)]));
    expect(depthsAt(new Map(span(-64, -53, SMALL)))).toEqual(new Map(span(-64, -53, 12)));
  });

  test('small standing water right over a dry voxel water falls into reads FALLING_DEPTH too, as over the fall it makes there next', () => {
    // Air, a block that holds water and one that water washes away. The foot at y 90, and at y 96 and 80, on a seam.
    expect([FLUID_MODE[LADDER], FLUID_MODE[TORCH]]).toEqual([FLUID_MODE_HOLD, FLUID_MODE_DISPLACE]);
    for (const under of [AIR, LADDER, TORCH]) {
      for (const foot of [80, 90, 96]) {
        for (const n of [2, 12, 20, 40]) {
          const d = depthsAt(new Map(span(foot, foot + n - 1, SMALL)), new Map([[foot - 1, under]]));
          expect(d, `${n} long from y ${foot}, over state ${under}`).toEqual(new Map(span(foot, foot + n - 1, FALLING_DEPTH)));
        }
      }
    }
    // One voxel without bit 7 keeps the run's own length, over air as over a fall.
    expect(depthsAt(new Map(span(90, 101, WATER_SOURCE)))).toEqual(new Map(span(90, 101, 12)));
    expect(depthsAt(new Map([...span(90, 100, SMALL), [101, WATER_SOURCE]]))).toEqual(new Map(span(90, 101, 12)));
    expect(depthsAt(new Map([...span(90, 128, SMALL), [129, WATER_SOURCE]]))).toEqual(new Map(span(90, 129, 15)));
  });

  test('water hanging over air that nothing has woken reads FALLING_DEPTH, and so does a pool whose floor is gone', () => {
    const w = createSimWorld({ x0: 0, y0: 64, z0: 0, w: 16, h: 48, d: 16 }, (y) => (y <= 64 ? STONE : AIR));
    w.generate();
    const sim = createScenarioSim({ name: 'pastedPool', world: w, edits: [], seeds: [], meta: { box: [0, 64, 0, 16, 48, 16] } });
    /** A voxel written by hand by the sim's rule (`still`: its water small), the engine told of no edit: nothing wakes. */
    const still = (x: number, y: number, z: number, value: number): void => {
      expect(w.edit({ x, y, z, op: 'set', value, expect: w.value(x, y, z), still: true })).toBe(true);
    };
    /** After a minute: nothing pending or moved; the depths of the pool's surface along x 1 … 12. */
    const surface = (): number[] => {
      const before = w.snapshot();
      for (let t = 0; t < 1200; t++) sim.tick();
      expect(sim.pendingCount()).toBe(0);
      for (let y = 80; y <= 92; y++) for (let z = 0; z < 8; z++) for (let x = 0; x < 14; x++) expect(w.value(x, y, z)).toBe(before.valueAt(x, y, z));
      const d = depthsOf(storeWith((x, y, z) => w.value(x, y, z) & 0xFF, (x, y, z) => w.value(x, y, z) >> 8), (92 + 64) >> 4);
      return Array.from({ length: 12 }, (_, i) => d[local(1 + i, (92 + 64) & 15, 3)]!);
    };
    // A walled pool 12 deep, x 1 … 12 and y 81 … 92, its floor at y 80 only under x 1 … 6.
    for (let y = 80; y <= 92; y++) {
      for (let z = 0; z < 8; z++) {
        for (let x = 0; x < 14; x++) {
          const wall = x === 0 || x === 13 || z === 0 || z === 7;
          still(x, y, z, wall || (y === 80 && x <= 6) ? STONE << 8 : y === 80 ? AIR << 8 : (AIR << 8) | WATER_SOURCE);
        }
      }
    }
    expect(surface()).toEqual([12, 12, 12, 12, 12, 12, ...new Array<number>(6).fill(FALLING_DEPTH)]);
    for (let z = 1; z < 7; z++) for (let x = 1; x <= 6; x++) still(x, 80, z, AIR << 8);
    expect(surface()).toEqual(new Array<number>(12).fill(FALLING_DEPTH));
  });

  test('a lake or a sea over a fall keeps at least FALLING_DEPTH, its own run where deeper', () => {
    for (const [n, depth] of [[2, FALLING_DEPTH], [8, 8], [40, 15]] as const) {
      const d = depthsAt(new Map([...span(80, 89, FALL), ...span(90, 89 + n, WATER_SOURCE)]));
      expect(d, `${n} deep`).toEqual(new Map([...span(80, 89, FALLING_DEPTH), ...span(90, 89 + n, depth)]));
    }
  });

  test('one voxel without bit 7 anywhere in the run keeps the old rule: small water in it reads as the rest does', () => {
    // Without the bit: permanent water, or a small lake's that nothing has touched yet.
    const fall = span(80, 89, FALL);
    const falls = span(80, 89, FALLING_DEPTH);
    const at = (...run: Array<[number, number]>): Map<number, number> => depthsAt(new Map([...fall, ...run]));
    const twelve = new Map([...falls, ...span(90, 101, 12)]);
    expect(at(...span(90, 93, SMALL), ...span(94, 101, WATER_SOURCE)), 'small under').toEqual(twelve);
    expect(at(...span(90, 97, WATER_SOURCE), ...span(98, 101, SMALL)), 'small over').toEqual(twelve);
    expect(at(...span(90, 95, WATER_SOURCE), [96, SMALL], ...span(97, 101, WATER_SOURCE)), 'small within').toEqual(twelve);
    // The voxel without the bit 39 above the fall, out of the window of the sections under it.
    expect(at(...span(90, 128, SMALL), [129, WATER_SOURCE]), 'far above').toEqual(new Map([...falls, ...span(90, 129, 15)]));
    expect(at([90, WATER_SOURCE], ...span(91, 129, SMALL)), 'far below').toEqual(new Map([...falls, ...span(90, 129, 15)]));
  });

  test('a small run is followed past the window only where the window does not show its end, each section fetched once per (x, z)', () => {
    /** The sections `fluidDepths` fetches for section `sy` of a chunk whose 256 stacks all hold `at` among `block`, in order. */
    const readsOf = (at: (y: number) => number, sy: number, block = STONE): number[] => {
      const reads: number[] = [];
      const centre: Partial<ColumnView> = {
        sectionFluid(s: number) {
          reads.push(s);
          return Uint8Array.from({ length: 4096 }, (_, i) => at(16 * s + (i >> 8)));
        },
        fluid: (_x, y) => at(y + 64),
        block: () => block,
      };
      fluidDepths({ cx: 0, cz: 0, final: () => centre } as unknown as NeighborhoodReader, sy, new Uint8Array(4096));
      return reads;
    };
    const pool = (y0: number, y1: number, under: number) => (y: number): number => (y >= y0 && y <= y1 ? SMALL : y < y0 ? under : NO_FLUID);
    // Both ends in the window, or its foot there on rock: the section and its two neighbours, once.
    expect(readsOf(pool(82, 93, FALL), 5)).toEqual([5, 4, 6]);
    expect(readsOf(pool(82, 93, NO_FLUID), 5, AIR)).toEqual([5, 4, 6]);
    expect(readsOf(pool(82, 200, NO_FLUID), 5)).toEqual([5, 4, 6]);
    // 100 long (y 40 … 139, sections 2 … 8), read from section 5: 4 to 2 for its foot, 6 to 8 for its head.
    const once = [4, 3, 2, 6, 7, 8];
    expect(readsOf(pool(40, 139, FALL), 5)).toEqual([5, 4, 6, ...Array.from({ length: 256 }, () => once).flat()]);
  });

  test('every section of two neighbouring chunks agrees with the definition voxel by voxel', () => {
    // Per (x, z) a random stack of runs (rock, air, lava, falling, small, permanent; 1 … 40 long) from y −64 to 319, a
    // value its state and its fluid byte. The columns x 15 and 16, either side of the chunk border, hold the same stack.
    const KINDS = [STONE << 8, AIR << 8, LADDER << 8, LAVA_SOURCE, FALL, packFluid(FLUID_WATER, 5, true, false, true), SMALL, SMALL, packFluid(FLUID_WATER, 3, false, false, true), WATER_SOURCE, LIP];
    let s = 1;
    const next = (n: number): number => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return Math.floor((s / 2 ** 32) * n);
    };
    const stacks = Array.from({ length: 32 * 16 }, () => {
      const stack = new Uint32Array(384);
      for (let y = 0; y < 384;) {
        const kind = KINDS[next(KINDS.length)]!;
        for (let n = 1 + next(next(3) === 0 ? 40 : 6); n > 0 && y < 384; n--) stack[y++] = kind;
      }
      return stack;
    });
    for (let z = 0; z < 16; z++) stacks[z * 32 + 16] = stacks[z * 32 + 15]!;
    const water = (b: number): boolean => fluidType(b) === FLUID_WATER;
    const standing = (b: number): boolean => water(b) && !fluidFalling(b);
    /** The definition, from the whole column. */
    const depthAt = (stack: Uint32Array, y: number): number => {
      if (!water(stack[y]!)) return 0;
      if (fluidFalling(stack[y]!)) return FALLING_DEPTH;
      let a = y;
      let e = y + 1;
      while (a > 0 && standing(stack[a - 1]!)) a--;
      while (e < 384 && standing(stack[e]!)) e++;
      const run = Math.min(e - a, 15);
      const under = a === 0 ? STONE << 8 : stack[a - 1]!;
      const fall = water(under);
      const opens = fall || ((under & 255) === NO_FLUID && isPassable(under >> 8));
      if (opens && stack.subarray(a, e).every((b) => (b & FLUID_FINITE) !== 0)) return FALLING_DEPTH;
      return fall ? Math.max(run, FALLING_DEPTH) : run;
    };
    const store = createStore({ shared: false, maxBlockBytes: 16 << 20, maxByteBytes: 16 << 20 });
    for (const cx of [0, 1]) {
      const w = store.claimColumn(cx, 0, 0);
      for (let sy = 0; sy < SECTIONS; sy++) {
        const values = Array.from({ length: 4096 }, (_, i) => stacks[((i >> 4) & 15) * 32 + 16 * cx + (i & 15)]![16 * sy + (i >> 8)]!);
        w.setFinal(sy, Uint16Array.from(values, (v) => v >> 8), new Uint8Array(4096), Uint8Array.from(values, (v) => v & 255));
      }
      w.commit(3);
    }
    const wrong: string[] = [];
    for (const cx of [0, 1]) {
      for (let sy = 0; sy < SECTIONS; sy++) {
        const d = depthsOf(store.neighborhood(cx, 0), sy);
        for (let i = 0; i < 4096; i++) {
          const [x, y, z] = [16 * cx + (i & 15), 16 * sy + (i >> 8), (i >> 4) & 15];
          const want = depthAt(stacks[z * 32 + x]!, y);
          if (d[i] !== want) wrong.push(`${x},${y - 64},${z}: ${d[i]}, not ${want}`);
        }
      }
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  test("a section whose own fluid is uniform 0 fills zeros and reads no other section", () => {
    const reads: number[] = [];
    const centre: Partial<ColumnView> = {
      sectionFluid(sy: number) {
        reads.push(sy);
        return NO_FLUID;
      },
    };
    const fake = { cx: 0, cz: 0, final: (dx: number, dz: number) => (dx === 0 && dz === 0 ? centre : null) } as unknown as NeighborhoodReader;
    const out = new Uint8Array(4096).fill(7);
    expect(fluidDepths(fake, 5, out)).toBe(false);
    expect(out.every((v) => v === 0)).toBe(true);
    expect(reads).toEqual([5]);
  });
});
