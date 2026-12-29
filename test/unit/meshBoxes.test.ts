/**
 * The provisional boxes (SP5a spec §1.3, D12): the per-facing boxes of `world/blocks/provisionalBoxes.ts` and
 * `meshBoxes`, which emits a ladder's box and the torches' pieces (SP8a spec §4.6) into the cutout pass, a face on the
 * voxel's boundary culled against a `SHAPE` cube state or a voxel holding water or lava, AO 1 and the voxel's own light.
 */
import { describe, expect, test } from 'vitest';
import { TILE_NAMES } from '../../src/core/tiles';
import { meshBoxes, packed, type Piece } from '../../src/mesh/boxes';
import { createMeshBuilder, type MeshBuilder } from '../../src/mesh/builder';
import { DEFAULT_MESH_TABLES, type MeshOptions } from '../../src/mesh/greedy';
import { unpackSolid } from '../../src/mesh/packing';
import { FLAG_GLOW, FLAG_HALF, FLAG_HALF_X } from '../../src/mesh/tiles';
import { LAYER_TILE, TILE_INFO } from '../../src/textures/layers';
import { AIR, GLASS, LADDER, REGISTRY, SHAPE, STONE, TORCH, WALL_TORCH } from '../../src/world/blocks/index';
import { LAVA_SOURCE, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { SHAPE_BOX } from '../../src/world/blocks/kinds';
import { BOXES, boxOf } from '../../src/world/blocks/provisionalBoxes';
import { padIndex, type PaddedSection } from '../../src/world/store/padded';
import { layerOf, paddedFrom, quadsOf, type ReadQuad, type VoxelFn } from './fixtures/padded';

const ON: MeshOptions = { ao: true, smoothLight: true };
const NORMAL: ReadonlyArray<readonly [number, number, number]> = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];

interface Meshed {
  readonly b: MeshBuilder;
  readonly passes: readonly [ReadQuad[], ReadQuad[], ReadQuad[]];
}

function mesh(p: PaddedSection, o: MeshOptions = ON): Meshed {
  const b = createMeshBuilder();
  meshBoxes(p, o, b);
  return { b, passes: [quadsOf(b.view(0)), quadsOf(b.view(1)), quadsOf(b.view(2))] };
}

const faceOf = (q: ReadQuad): number => unpackSolid(q.words[0]!).face;
const facesOf = (quads: readonly ReadQuad[]): number[] => quads.map(faceOf).sort();

/** A section holding `state` at (8, 8, 8) and `around(x, y, z)` elsewhere, with the fluid bytes of `fluid`; light 0xF0. */
function single(state: number, around: VoxelFn = () => AIR, fluid: VoxelFn = () => 0): PaddedSection {
  return paddedFrom((x, y, z) => (x === 8 && y === 8 && z === 8 ? state : around(x, y, z)), () => 0xF0, fluid);
}

/** The state of `type` facing `facing`. */
const facing = (type: number, f: string): number => REGISTRY.withProp(type, 'facing', f);

/** The bounds of a quad's corners, as [x0, y0, z0, x1, y1, z1] in eighths. */
function bounds(q: ReadQuad): number[] {
  const lo = [0, 1, 2].map((a) => Math.min(...q.corners.map((c) => c[a]!)));
  const hi = [0, 1, 2].map((a) => Math.max(...q.corners.map((c) => c[a]!)));
  return [...lo, ...hi];
}

/** The bounds of a quad's corners in sixteenths from the voxel (8, 8, 8)'s corner, with the half eighths its word's flags add. */
function sixteenths(q: ReadQuad): number[] {
  const { flags, face } = unpackSolid(q.words[0]!);
  const half = [0, 0, 0];
  if (face < 4 && (flags & FLAG_HALF) !== 0) half[face % 2 === 1 ? 0 : 2] = 1;
  if (face === 5) {
    half[0] = (flags & FLAG_HALF_X) !== 0 ? 1 : 0;
    half[2] = (flags & FLAG_HALF) !== 0 ? 1 : 0;
  }
  return bounds(q).map((v, i) => 2 * (v - 64) + half[i % 3]!);
}

const unionOf = (all: readonly number[][]): number[] =>
  [0, 1, 2].map((a) => Math.min(...all.map((b) => b[a]!))).concat([3, 4, 5].map((a) => Math.max(...all.map((b) => b[a]!))));
const flagsOf = (q: ReadQuad): number => unpackSolid(q.words[0]!).flags;

/** The pieces of the two torches (SP8a spec §4.6) in the order they are drawn: face, box in sixteenths, flags. */
const TORCH_PIECES = [
  [0, [6, 0, 7, 10, 6, 7], 8], [1, [9, 0, 6, 9, 6, 10], 8], [2, [6, 0, 9, 10, 6, 9], 8], [3, [7, 0, 6, 7, 6, 10], 8],
  [4, [6, 6, 6, 10, 6, 10], 0], [5, [7, 0, 7, 9, 0, 9], 9], [1, [8, 6, 6, 8, 12, 10], 1], [2, [6, 6, 8, 10, 12, 8], 1],
] as const;
const WALL_TORCH_PIECES = [
  [0, [6, 4, 14, 10, 10, 14], 0], [1, [9, 4, 12, 9, 10, 16], 8], [2, [6, 4, 16, 10, 10, 16], 0], [3, [7, 4, 12, 7, 10, 16], 8],
  [4, [6, 10, 12, 10, 10, 16], 0], [5, [7, 4, 14, 9, 4, 16], 1], [1, [8, 10, 12, 8, 16, 16], 1], [2, [6, 10, 15, 10, 16, 15], 9],
] as const;
const piecesOf = (quads: readonly ReadQuad[]) => quads.map((q) => [faceOf(q), sixteenths(q), flagsOf(q)]);

/** The box of `state` read through `boxOf`, or null. */
function boxOfState(state: number): number[] | null {
  const out = new Uint8Array(6);
  return boxOf(state, out) ? [...out] : null;
}

describe('provisional boxes', () => {
  test('BOXES face north, in eighths: torch x 3-5, y 0-5, z 3-5; wall_torch x 3-5, y 2-7, z 6-8; ladder x 0-8, y 0-8, z 7-8', () => {
    expect(BOXES.torch).toEqual([3, 0, 3, 5, 5, 5]);
    expect(BOXES.wall_torch).toEqual([3, 2, 6, 5, 7, 8]);
    expect(BOXES.ladder).toEqual([0, 0, 7, 8, 8, 8]);
  });

  test('a wall torch facing east and a ladder facing south: the boxes rotated (each facing by rotateState\'s quarter turns)', () => {
    expect(boxOfState(TORCH)).toEqual([3, 0, 3, 5, 5, 5]);
    // Facing is away from the wall: the stick and the plate sit against the wall behind them.
    expect(boxOfState(facing(WALL_TORCH, 'north'))).toEqual([3, 2, 6, 5, 7, 8]);
    expect(boxOfState(facing(WALL_TORCH, 'east'))).toEqual([0, 2, 3, 2, 7, 5]);
    expect(boxOfState(facing(WALL_TORCH, 'south'))).toEqual([3, 2, 0, 5, 7, 2]);
    expect(boxOfState(facing(WALL_TORCH, 'west'))).toEqual([6, 2, 3, 8, 7, 5]);
    expect(boxOfState(facing(LADDER, 'north'))).toEqual([0, 0, 7, 8, 8, 8]);
    expect(boxOfState(facing(LADDER, 'east'))).toEqual([0, 0, 0, 1, 8, 8]);
    expect(boxOfState(facing(LADDER, 'south'))).toEqual([0, 0, 0, 8, 8, 1]);
    expect(boxOfState(facing(LADDER, 'west'))).toEqual([7, 0, 0, 8, 8, 8]);
    // meshBoxes draws them turned: the quads of a south ladder span exactly its box, those of an east wall torch its pieces.
    const ladder = mesh(single(facing(LADDER, 'south'))).passes[1];
    expect(facesOf(ladder)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(unionOf(ladder.map(bounds))).toEqual([0, 0, 0, 8, 8, 1].map((v) => 64 + v));
    const torch = mesh(single(facing(WALL_TORCH, 'east'))).passes[1];
    expect(facesOf(torch)).toEqual([0, 1, 2, 2, 3, 3, 4, 5]);
    expect(unionOf(torch.map(sixteenths))).toEqual([0, 4, 6, 4, 16, 10]);
  });

  test('every SHAPE box state has a box, and no other state has one (boxOf leaves out alone)', () => {
    for (let s = 0; s < REGISTRY.stateCount; s++) {
      const out = new Uint8Array([9, 9, 9, 9, 9, 9]);
      const has = boxOf(s, out);
      expect(has, REGISTRY.stateKey(s)).toBe(SHAPE[s] === SHAPE_BOX);
      if (has) {
        expect(out[0]! < out[3]! && out[1]! < out[4]! && out[2]! < out[5]! && out[3]! <= 8 && out[4]! <= 8 && out[5]! <= 8, REGISTRY.stateKey(s)).toBe(true);
      } else {
        expect([...out]).toEqual([9, 9, 9, 9, 9, 9]);
      }
    }
  });
});

describe('meshBoxes', () => {
  test('a torch is a stick of four sheets, a lid, a cap and two crossed flames', () => {
    // The torch's own light is sky 9, block 14; every neighbour has 0xF0, which the faces must not take.
    const p = single(TORCH);
    p.light[padIndex(8, 8, 8)] = 0x9E;
    const { passes } = mesh(p);
    expect(passes[0]).toEqual([]);
    expect(passes[2]).toEqual([]);
    const quads = passes[1];
    expect([FLAG_GLOW, FLAG_HALF, FLAG_HALF_X]).toEqual([1, 8, 1]);
    expect(piecesOf(quads)).toEqual(TORCH_PIECES);
    for (const [i, q] of quads.entries()) {
      const f = faceOf(q);
      // Counter-clockwise seen from outside: (v1 − v0) × (v2 − v0) points along the outward normal.
      const [v0, v1, v2] = [q.corners[0]!, q.corners[1]!, q.corners[2]!];
      const e1 = [v1[0] - v0[0], v1[1] - v0[1], v1[2] - v0[2]] as const;
      const e2 = [v2[0] - v0[0], v2[1] - v0[1], v2[2] - v0[2]] as const;
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      expect(n.map((c) => Math.sign(c) + 0), `face ${f} winding`).toEqual(NORMAL[f]);
      for (const w of q.words) {
        // The layer and the variants are the face's tile's: the lid and the cap show other tiles than the sheets.
        const layer = layerOf(TORCH, f);
        const tile = TILE_NAMES[LAYER_TILE[layer]!]!;
        expect(unpackSolid(w)).toEqual({
          layer, face: f, ao: 0, sky: 9, block: 14, tint: DEFAULT_MESH_TABLES.tint[TORCH],
          flags: TORCH_PIECES[i]![2], variants: TILE_INFO[tile].variants - 1,
        });
      }
    }
  });

  test('a wall torch facing north is the same stick, in halves, on the wall south of it', () => {
    expect(piecesOf(mesh(single(WALL_TORCH)).passes[1])).toEqual(WALL_TORCH_PIECES);
  });

  test('a wall torch on stone, in all four facings: 7 quads, the side towards the wall gone, both flames there, no two on one plane, the stick on the wall', () => {
    // The wall by facing: the voxel behind the torch, the face towards it, its axis and its plane in sixteenths.
    const walls = [
      ['north', [8, 8, 9], 2, 2, 16], ['east', [7, 8, 8], 3, 0, 0], ['south', [8, 8, 7], 0, 2, 0], ['west', [9, 8, 8], 1, 0, 16],
    ] as const;
    for (const [name, [wx, wy, wz], back, axis, wall] of walls) {
      const state = facing(WALL_TORCH, name);
      const quads = mesh(single(state, (x, y, z) => (x === wx && y === wy && z === wz ? STONE : AIR))).passes[1];
      expect(quads, name).toHaveLength(7);
      const glows = quads.filter((q) => faceOf(q) < 4 && (flagsOf(q) & FLAG_GLOW) !== 0);
      const plain = quads.filter((q) => !glows.includes(q));
      expect(facesOf(plain), name).toEqual([0, 1, 2, 3, 4, 5].filter((f) => f !== back));
      expect(glows.map((q) => faceOf(q) % 2).sort(), `${name}: the two flames cross`).toEqual([0, 1]);
      const planes = quads.map((q) => { const f = faceOf(q); const a = [2, 0, 2, 0, 1, 1][f]!; return `${a}:${sixteenths(q)[a]}`; });
      expect(new Set(planes).size, `${name}: ${planes.join(' ')}`).toBe(7);
      expect(planes, name).not.toContain(`${axis}:${wall}`);
      // The stick's foot is 4 px deep, from its front sheet to the wall's plane, and the two sheets at its sides reach the wall.
      const cap = sixteenths(plain.find((q) => faceOf(q) === 5)!);
      expect([cap[axis], cap[axis + 3]], name).toEqual(wall === 0 ? [0, 2] : [14, 16]);
      const front = sixteenths(plain.find((q) => faceOf(q) === (back + 2) % 4)!);
      expect(front[axis], name).toBe(wall === 0 ? 2 : 14);
      for (const f of [(back + 1) % 4, (back + 3) % 4]) {
        expect(sixteenths(plain.find((q) => faceOf(q) === f)!)[wall === 0 ? axis : axis + 3], `${name}, face ${f}`).toBe(wall);
      }
    }
  });

  test('a ladder\'s words have flags 0, in all four facings', () => {
    for (const f of ['north', 'east', 'south', 'west']) {
      const quads = mesh(single(facing(LADDER, f))).passes[1];
      expect(quads, f).toHaveLength(6);
      expect(quads.flatMap((q) => q.words.map((w) => unpackSolid(w).flags)), f).toEqual(new Array(24).fill(0));
    }
  });

  test('a ladder on glass: its back face culled', () => {
    // A north-facing ladder hangs on the wall south of it (+z); its back face is the south face at z 8.
    const behind = (x: number, y: number, z: number): number => (x === 8 && y === 8 && z === 9 ? GLASS : AIR);
    expect(facesOf(mesh(single(LADDER, behind)).passes[1])).toEqual([0, 1, 3, 4, 5]);
    const onStone = (x: number, y: number, z: number): number => (x === 8 && y === 8 && z === 9 ? STONE : AIR);
    expect(facesOf(mesh(single(LADDER, onStone)).passes[1])).toEqual([0, 1, 3, 4, 5]);
    // In the open, and beside a torch (a box state, not a cube), every face is drawn; the torch's own quads lie at
    // x ≥ 72 + 3 eighths, so the ladder's are those ending at x ≤ 72.
    expect(facesOf(mesh(single(LADDER)).passes[1])).toEqual([0, 1, 2, 3, 4, 5]);
    const beside = (x: number, y: number, z: number): number => (x === 9 && y === 8 && z === 8 ? TORCH : AIR);
    expect(facesOf(mesh(single(LADDER, beside)).passes[1].filter((q) => bounds(q)[3]! <= 72))).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test('ladders one above the other, in all four facings: no face at a joint, so no two quads on one plane; a single one keeps its 6', () => {
    for (const f of ['north', 'east', 'south', 'west']) {
      const state = facing(LADDER, f);
      const stack = mesh(single(state, (x, y, z) => (x === 8 && (y === 7 || y === 9) && z === 8 ? state : AIR))).passes[1];
      expect(stack, f).toHaveLength(14);
      expect(new Set(stack.map((q) => bounds(q).join(' '))).size, f).toBe(14);
      // The stack's two ends keep their caps: the lowest ladder's down face and the highest one's up face.
      expect(stack.filter((q) => faceOf(q) >= 4).map((q) => [faceOf(q), bounds(q)[1]]), f).toEqual([[5, 56], [4, 80]]);
      expect(mesh(single(state)).passes[1], f).toHaveLength(6);
      // Across both of the section's borders too: a ladder through the whole padded view has its four sides alone.
      const shaft = mesh(paddedFrom((x, _y, z) => (x === 8 && z === 8 ? state : AIR))).passes[1];
      expect(shaft, f).toHaveLength(64);
      expect(shaft.filter((q) => faceOf(q) >= 4), f).toEqual([]);
    }
  });

  test('a ladder over one of another facing keeps its faces, and so does a torch over a torch', () => {
    const over = (state: number, below: number): PaddedSection => single(state, (x, y, z) => (x === 8 && y === 7 && z === 8 ? below : AIR));
    expect(mesh(over(LADDER, facing(LADDER, 'east'))).passes[1]).toHaveLength(12);
    expect(mesh(over(TORCH, TORCH)).passes[1]).toHaveLength(2 * TORCH_PIECES.length);
    expect(mesh(over(WALL_TORCH, WALL_TORCH)).passes[1]).toHaveLength(2 * WALL_TORCH_PIECES.length);
  });

  test('a torch under water: none of its faces culled but the one on the boundary is', () => {
    // Water in every neighbour; only the stick's cap (y 0) lies on the voxel's boundary.
    const wet = (x: number, y: number, z: number): number => (x === 8 && y === 8 && z === 8 ? 0 : WATER_SOURCE);
    const quads = mesh(single(TORCH, () => AIR, wet)).passes[1];
    expect(facesOf(quads)).toEqual([0, 1, 1, 2, 2, 3, 4]);
  });

  test('a ladder whose back faces lava: back face culled', () => {
    const lava = (x: number, y: number, z: number): number => (x === 8 && y === 8 && z === 9 ? LAVA_SOURCE : 0);
    expect(facesOf(mesh(single(LADDER, () => AIR, lava)).passes[1])).toEqual([0, 1, 3, 4, 5]);
    // A south-facing ladder (x 0-8, z 0-1) has its south face at z 1, inside the voxel: lava south of it culls nothing.
    expect(facesOf(mesh(single(facing(LADDER, 'south'), () => AIR, lava)).passes[1])).toEqual([0, 1, 2, 3, 4, 5]);
  });

  test('a piece that cannot be packed stops the table\'s build: an odd height, an odd corner in a side\'s or a lid\'s own plane, one that is not flat, a glowing lid', () => {
    const piece = (face: number, at: Piece['at'], glows = false): Piece => ({ face, at, glows });
    // The torch's first side packs: whole eighths, and the half one along its own axis in its flags.
    expect(packed(piece(0, [6, 0, 7, 10, 6, 7]))).toEqual([0, 3, 0, 3, 5, 3, 3, FLAG_HALF, 0]);
    const wrong: Record<string, Piece> = {
      'an odd y': piece(0, [6, 1, 7, 10, 6, 7]),
      'two odd y': piece(0, [6, 1, 7, 10, 7, 7]),
      'an odd corner in a side\'s plane': piece(0, [5, 0, 7, 10, 6, 7]),
      'two odd corners in a side\'s plane': piece(1, [9, 0, 5, 9, 6, 9]),
      'odd corners in a lid\'s plane': piece(4, [7, 6, 6, 9, 6, 10]),
      'a cap with one odd corner': piece(5, [7, 0, 7, 10, 0, 9]),
      'a cap at an odd y': piece(5, [7, 1, 7, 9, 1, 9]),
      'not flat': piece(0, [6, 0, 6, 10, 6, 8]),
      'a glowing lid': piece(4, [6, 6, 6, 10, 6, 10], true),
    };
    for (const [name, p] of Object.entries(wrong)) expect(() => packed(p), name).toThrow('cannot be packed');
  });

  test('non-box states emit nothing', () => {
    for (const s of [AIR, STONE, GLASS]) expect(mesh(single(s)).b.view(1).vertices, REGISTRY.stateKey(s)).toBe(0);
  });
});
