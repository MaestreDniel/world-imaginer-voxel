/**
 * The crossed plants (SP8a spec §4.6): `meshCross` gives each plant two sheets from corner to corner of its voxel, in the
 * cutout pass, with the voxel's own light; `meshColumnPayload` holds them, its sphere wide enough for the vertex shader's
 * shift.
 */
import { describe, expect, test } from 'vitest';
import { TILE_ID } from '../../src/core/tiles';
import { crossShift } from '../../src/core/placement';
import { createMeshBuilder } from '../../src/mesh/builder';
import { createMeshScratch, MESH_PASS_CUTOUT, meshColumnPayload, payloadProblem, ROW_INTS, type ColumnMeshPayload } from '../../src/mesh/column';
import { meshCross } from '../../src/mesh/cross';
import type { MeshOptions } from '../../src/mesh/greedy';
import { unpackSolid } from '../../src/mesh/packing';
import { FIRST_LAYER } from '../../src/textures/layers';
import { AIR, FERN, OAK_LEAVES, POPPY, STONE, TORCH } from '../../src/world/blocks/index';
import type { PaddedSection } from '../../src/world/store/padded';
import { SECTIONS } from '../../src/world/store/columnTable';
import { createStore } from '../../src/world/store/store';
import { paddedFrom, paddedFromMap, quadsOf, type ReadQuad } from './fixtures/padded';

const ON: MeshOptions = { ao: true, smoothLight: true };

/** The quads of passes 0, 1 and 2. */
function mesh(p: PaddedSection): readonly [ReadQuad[], ReadQuad[], ReadQuad[]] {
  const b = createMeshBuilder();
  meshCross(p, ON, b);
  return [quadsOf(b.view(0)), quadsOf(b.view(1)), quadsOf(b.view(2))];
}

describe('meshCross (SP8a spec §4.6)', () => {
  test('a fern is two sheets of its voxel, corner to corner, with its own light', () => {
    const b = createMeshBuilder();
    meshCross(paddedFromMap('@ 8 8 8\nF', { F: FERN }, { light: () => 0xA3 }), { ao: true, smoothLight: true }, b);
    const [p, q, ...rest] = quadsOf(b.view(1));
    expect(rest).toEqual([]);
    expect(p!.corners).toEqual([[65, 64, 65], [71, 64, 71], [71, 72, 71], [65, 72, 65]]);
    expect(q!.corners).toEqual([[65, 64, 71], [71, 64, 65], [71, 72, 65], [65, 72, 71]]);
    for (const [quad, face] of [[p!, 6], [q!, 7]] as const) for (const w of quad.words) {
      const f = unpackSolid(w);
      expect([f.face, f.layer, f.ao, f.sky, f.block, f.tint, f.variants, f.flags]).toEqual([face, FIRST_LAYER[TILE_ID.fern], 0, 10, 3, 1, 2, 0]);
    }
  });

  test('the light is the plant\'s own voxel\'s, not its neighbours\'', () => {
    const lit = (x: number, y: number, z: number): number => (x === 8 && y === 8 && z === 8 ? 0x5E : 0xF0);
    const words = mesh(paddedFromMap('@ 8 8 8\nF', { F: FERN }, { light: lit }))[1].flatMap((q) => q.words).map(unpackSolid);
    expect(words.map((f) => [f.sky, f.block])).toEqual(Array.from({ length: 8 }, () => [5, 14]));
  });

  test('a poppy takes no tint', () => {
    const words = mesh(paddedFromMap('@ 8 8 8\nP', { P: POPPY }))[1].flatMap((q) => q.words).map(unpackSolid);
    expect(words).toHaveLength(8);
    for (const f of words) expect([f.tint, f.layer]).toEqual([0, FIRST_LAYER[TILE_ID.poppy]]);
  });

  test('a torch, a leaf and a stone give nothing', () => {
    expect(mesh(paddedFromMap('@ 4 8 8\nT.L.S', { T: TORCH, L: OAK_LEAVES, S: STONE }))).toEqual([[], [], []]);
  });

  test('plants in the 26 voxels around the section give nothing', () => {
    const outside = (v: number): boolean => v < 0 || v > 15;
    expect(mesh(paddedFrom((x, y, z) => (outside(x) || outside(y) || outside(z) ? FERN : AIR)))).toEqual([[], [], []]);
  });

  test('a plant beside others and beside stone keeps both sheets, in the corners of the section too; passes 0 and 2 stay empty', () => {
    const at = (x: number, y: number, z: number): number => ((x === 0 || x === 15) && (y === 0 || y === 15) && (z === 0 || z === 15) ? FERN : STONE);
    const [opaque, cutout, water] = mesh(paddedFrom(at));
    expect(cutout).toHaveLength(16);
    expect([opaque, water]).toEqual([[], []]);
  });
});

describe('meshColumnPayload and the plants', () => {
  const FLOOR = 4, X = 15, Y = 6, Z = 7, SY = 10;

  /**
   * The payload of a column of stone up to section 10's fourth layer, with `plant` at (15, 6, 7), off the floor: the
   * X-ray's film lies on every block with open air over it, so a plant on the floor would open a hole in it.
   */
  function payload(plant: number): ColumnMeshPayload {
    const s = createStore({ shared: false, maxBlockBytes: 4 << 20, maxByteBytes: 4 << 20 });
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const w = s.claimColumn(dx, dz, 0);
      for (let sy = 0; sy < SECTIONS; sy++) {
        const blocks = new Uint16Array(4096).fill(sy < SY ? STONE : AIR);
        if (sy === SY) {
          blocks.fill(STONE, 0, FLOOR * 256);
          if (dx === 0 && dz === 0) blocks[Y * 256 + Z * 16 + X] = plant;
        }
        w.setFinal(sy, blocks, new Uint8Array(4096).fill(0xF0), new Uint8Array(4096));
      }
      w.commit(3);
    }
    return meshColumnPayload(s.neighborhood(0, 0), createMeshScratch(), ON);
  }
  /** What a payload draws, a row each: its section, pass, corners, words, indices and sphere. */
  const rowsOf = (p: ColumnMeshPayload) => Array.from({ length: p.rows.length / ROW_INTS }, (_, r) => {
    const [sy, pass, v, vn, i, n] = [...p.rows.subarray(ROW_INTS * r, ROW_INTS * (r + 1))] as [number, number, number, number, number, number];
    return {
      sy, pass, position: [...p.position.subarray(4 * v, 4 * (v + vn))], data: [...p.data.subarray(v, v + vn)],
      index: [...p.index.subarray(i, i + n)], sphere: [...p.spheres.subarray(4 * r, 4 * r + 4)],
    };
  });

  test('one plant adds two quads in pass 1 and nothing else', () => {
    const bare = payload(AIR), grown = payload(FERN);
    expect(payloadProblem(grown)).toBeNull();
    const cutout = rowsOf(grown).filter((r) => r.pass === MESH_PASS_CUTOUT);
    expect(cutout.map((r) => [r.sy, r.data.length, r.index.length])).toEqual([[SY, 8, 12]]);
    const others = (p: ColumnMeshPayload) => rowsOf(p).filter((r) => r.pass !== MESH_PASS_CUTOUT);
    expect(others(grown)).toEqual(others(bare));
    expect(grown.connectivity).toEqual(bare.connectivity);
  });

  test('the row\'s sphere holds the plant wherever the shader shifts it, so none is culled in sight', () => {
    const [x, y, z, r] = rowsOf(payload(FERN)).find((row) => row.pass === MESH_PASS_CUTOUT)!.sphere as [number, number, number, number];
    const shift = new Float64Array(2);
    let most = 0;
    for (let i = 0; i < 4096; i++) {
      crossShift(i & 63, i >> 6, shift);
      for (const cx of [X + 1 / 8, X + 7 / 8]) for (const cy of [Y, Y + 1]) for (const cz of [Z + 1 / 8, Z + 7 / 8]) {
        most = Math.max(most, Math.sqrt((cx + shift[0]! - x) ** 2 + (cy - y) ** 2 + (cz + shift[1]! - z) ** 2));
      }
    }
    expect(most).toBeGreaterThan(0.9);
    expect(most).toBeLessThanOrEqual(r);
  });
});
