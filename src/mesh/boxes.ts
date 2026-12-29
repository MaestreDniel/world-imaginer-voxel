/**
 * The provisional box mesher (SP5a spec §1.3, D12), until SP8d's `SHAPE_BOXES` replaces this file: every `SHAPE` box
 * state (torch, wall torch, ladder) of one section's 18³ padded view gets its pieces, flat quads read from a table built
 * once, in the cutout pass (1). A ladder's are the six faces of its box (`world/blocks/provisionalBoxes.ts`, shared with
 * the raycast). A torch's are drawn thinner than its box, which stays for aiming (SP8a spec §4.6): four upright sheets
 * that cross into a stick 4 px thick with a rag round its head, a lid on the rag, a cap under the stick's foot, and a
 * flame on two crossed sheets through the axis, so that it has one tip from every side.
 * Positions are whole 1/8 units; a piece that stands on a half one says so in two bits of `flags`, and the vertex shader
 * adds it (`mesh/tiles.ts`). A piece on the voxel's boundary is culled when the neighbour across it is a `SHAPE` cube
 * state (opaque or cutout, so a ladder on glass leaves no coplanar face) or holds water or lava (whose own faces are
 * drawn there), except, in a reveal mesh (SP7b spec §4.2, D30; the plan's Spec correction 7), a fluid voxel the `listed`
 * mask marks, counted as air; a piece inside the voxel is always drawn. Between two ladders of one state, one above the
 * other, neither the up nor the down face is drawn: both would lie on one plane and show through the tile's holes as a
 * bar at every joint. Every vertex carries AO 1 (`ao2` 0) and the box voxel's own light, whatever the options, and the
 * solid word's `layer`, `flags` and `variants` of the tile each face shows (`mesh/tiles.ts`), `face` and `tint`, as
 * `meshSolid` writes them. Quads split along v0-v2 and never merge; the corner order and winding are `mesh/faces.ts`'s.
 */
import { REGISTRY, SHAPE, STATE_TYPE } from '../world/blocks/index';
import { FLUID_LAVA, FLUID_WATER, fluidType } from '../world/blocks/fluid';
import { FACE_DOWN, FACE_EAST, FACE_NORTH, FACE_SOUTH, FACE_UP, FACE_WEST, SHAPE_BOX, SHAPE_CUBE } from '../world/blocks/kinds';
import { boxOf } from '../world/blocks/provisionalBoxes';
import type { PaddedSection } from '../world/store/padded';
import type { MeshBuilder } from './builder';
import { AXIS_N, AXIS_U, AXIS_V, ORIGIN, SIGN, STRIDE } from './faces';
import { DEFAULT_MESH_TABLES, type MeshOptions, type MeshTables } from './greedy';
import { PACK_LAYOUT } from './packing';
import { FACE_LAYER, FLAG_GLOW, FLAG_HALF, FLAG_HALF_X, LAYER_BITS } from './tiles';

// Imported values are read through top-level aliases (vitest's bench mode turns import reads into getters; SP4a Task P1).
const REG = REGISTRY;
const SHAPE_OF = SHAPE;
const TYPE_OF = STATE_TYPE;
const BOX = SHAPE_BOX;
const CUBE = SHAPE_CUBE;
const WATER = FLUID_WATER;
const LAVA = FLUID_LAVA;
const typeOf = fluidType;
const BOX_OF = boxOf;
const FACE_LAYER_OF = FACE_LAYER;
const BITS_OF_LAYER = LAYER_BITS;
const GLOW = FLAG_GLOW;
const HALF = FLAG_HALF;
const HALF_X = FLAG_HALF_X;
const NORTH = FACE_NORTH;
const EAST = FACE_EAST;
const SOUTH = FACE_SOUTH;
const WEST = FACE_WEST;
const UP = FACE_UP;
const DOWN = FACE_DOWN;
const AX_N = AXIS_N;
const AX_U = AXIS_U;
const AX_V = AXIS_V;
const ORIGIN_AT = ORIGIN;
const SIGNS = SIGN;
const STRIDES = STRIDE;
const TABLES = DEFAULT_MESH_TABLES;
const LAYOUT = PACK_LAYOUT;

const SOLID = LAYOUT.solid;
const FACE_SHIFT = SOLID.face.offset;
const SKY_SHIFT = SOLID.sky.offset;
const BLOCK_SHIFT = SOLID.block.offset;
const TINT_SHIFT = SOLID.tint.offset;
const FLAGS_SHIFT = SOLID.flags.offset;

/** The cutout pass (`MESH_PASS_CUTOUT`). */
const PASS_BOX = 1;
const LADDER_TYPE = REG.typeId('ladder');
/** Eighths per block. */
const EIGHTHS = 8;

/** A flat piece of a box state: its face, and its place in sixteenths of a block (2 px) from the voxel's corner. */
export interface Piece {
  readonly face: number;
  readonly at: readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];
  /** Its face does not darken it: a flame. */
  readonly glows?: boolean;
}

/** The torches' pieces; the wall torch faces north, its wall at z 16. */
const TORCHES: Readonly<Record<'torch' | 'wall_torch', readonly Piece[]>> = {
  torch: [
    { face: NORTH, at: [6, 0, 7, 10, 6, 7] }, { face: EAST, at: [9, 0, 6, 9, 6, 10] },
    { face: SOUTH, at: [6, 0, 9, 10, 6, 9] }, { face: WEST, at: [7, 0, 6, 7, 6, 10] },
    { face: UP, at: [6, 6, 6, 10, 6, 10] }, { face: DOWN, at: [7, 0, 7, 9, 0, 9] },
    { face: EAST, at: [8, 6, 6, 8, 12, 10], glows: true }, { face: SOUTH, at: [6, 6, 8, 10, 12, 8], glows: true },
  ],
  wall_torch: [
    { face: NORTH, at: [6, 4, 14, 10, 10, 14] }, { face: EAST, at: [9, 4, 12, 9, 10, 16] },
    { face: SOUTH, at: [6, 4, 16, 10, 10, 16] }, { face: WEST, at: [7, 4, 12, 7, 10, 16] },
    { face: UP, at: [6, 10, 12, 10, 10, 16] }, { face: DOWN, at: [7, 4, 14, 9, 4, 16] },
    { face: EAST, at: [8, 10, 12, 8, 16, 16], glows: true }, { face: SOUTH, at: [6, 10, 15, 10, 16, 15], glows: true },
  ],
};

/** `p` turned by one clockwise quarter seen from +y: (x, z) → (16 − z, x), and north → east → south → west. */
function turned(p: Piece): Piece {
  const [x0, y0, z0, x1, y1, z1] = p.at;
  return { ...p, face: p.face < UP ? (p.face + 1) % 4 : p.face, at: [16 - z1, y0, x0, 16 - z0, y1, x1] };
}

/** The six faces of the box of state `s`. */
function facesOfBox(s: number): readonly Piece[] {
  const box = new Uint8Array(6);
  if (!BOX_OF(s, box)) throw new Error(`boxes: ${REG.stateKey(s)} has no box`);
  return SIGNS.map((sign, face) => {
    const at: [number, number, number, number, number, number] = [2 * box[0]!, 2 * box[1]!, 2 * box[2]!, 2 * box[3]!, 2 * box[4]!, 2 * box[5]!];
    const an = AX_N[face]!;
    if (sign > 0) at[an] = at[an + 3]!;
    else at[an + 3] = at[an]!;
    return { face, at };
  });
}

/** Bytes a piece takes in the table: its face, its six corners in whole eighths, its `flags`, 1 when it lies on the voxel's boundary. */
const PIECE_BYTES = 9;
const FLAGS_AT = 7;
const EDGE_AT = 8;

/**
 * A piece's bytes. A corner on an odd sixteenth is packed as the eighth before it, with its axis' half bit: only x and z
 * have one, on an upright piece its own axis alone, on a cap both, where the two ends must be alike. Whether the piece
 * lies on the voxel's boundary is read here, before the halves are cut off. A piece that cannot be packed throws, and with
 * it the table's build, when the module loads.
 */
export function packed({ face, at, glows }: Piece): readonly number[] {
  const an = AX_N[face]!;
  let flags = glows ? GLOW : 0;
  let ok = at[an] === at[an + 3] && !(glows && face >= UP);
  for (let a = 0; a < 3; a++) {
    const half = at[a]! & 1;
    ok &&= half === (at[a + 3]! & 1);
    if (half === 0) continue;
    ok &&= a !== 1 && (face === DOWN || (face < UP && a === an));
    flags |= face === DOWN && a === 0 ? HALF_X : HALF;
  }
  if (!ok) throw new Error(`boxes: the piece ${at.join(' ')} on face ${face} cannot be packed`);
  return [face, ...at.map((v) => v >> 1), flags, at[an] === (SIGNS[face]! > 0 ? 2 * EIGHTHS : 0) ? 1 : 0];
}

/** Per state, where its pieces begin and end in `PIECES`. */
const FROM = new Uint16Array(SHAPE_OF.length);
const TO = new Uint16Array(SHAPE_OF.length);

/** Every box state's pieces, the plain ones by face and then the glowing ones by face. */
const PIECES: Uint8Array = (() => {
  const shapes = new Map<number, readonly Piece[]>();
  for (const [name, north] of Object.entries(TORCHES)) {
    let pieces = north;
    for (let q = 0; q < 4; q++) {
      const s = REG.rotateState(REG.DEFAULT_STATE[REG.typeId(name)]!, q);
      if (!shapes.has(s)) shapes.set(s, pieces);
      pieces = pieces.map(turned);
    }
  }
  const bytes: number[] = [];
  for (let s = 0; s < REG.stateCount; s++) {
    if (SHAPE_OF[s] !== BOX) continue;
    FROM[s] = bytes.length;
    const order = (p: Piece): number => (p.glows ? 6 : 0) + p.face;
    for (const p of [...(shapes.get(s) ?? facesOfBox(s))].sort((a, b) => order(a) - order(b))) bytes.push(...packed(p));
    TO[s] = bytes.length;
  }
  return Uint8Array.from(bytes);
})();

/** Scratch reused by every call (the mesher runs one section at a time): the voxel's corner, a quad. */
const AT = new Uint8Array(3);
const CORNERS = new Uint8Array(12);
const WORDS = new Uint32Array(4);

/**
 * Meshes the box states of the padded section `p` into `b`'s cutout pass (pass 1), adding to what `b` holds (SP5a spec
 * §1.3; SP8a spec §4.6). `o` keeps the meshers' common signature; `t` supplies `tint` and `faceLayer`; `listed` (or
 * null) is `meshSolid`'s D30 mask.
 */
export function meshBoxes(p: PaddedSection, o: MeshOptions, b: MeshBuilder, t: MeshTables = TABLES, listed: Uint8Array | null = null): void {
  void o; // A box state's pieces take AO 1 and the voxel's own light under any options (spec §1.3).
  const { blocks, light, fluid } = p;
  const tint = t.tint;
  const faceLayer = t.faceLayer ?? FACE_LAYER_OF;
  const sy = STRIDES[1];
  const sz = STRIDES[2];
  for (let y = 0; y < 16; y++) {
    for (let z = 0; z < 16; z++) {
      for (let x = 0; x < 16; x++) {
        const v = ORIGIN_AT + y * sy + z * sz + x;
        const s = blocks[v]!;
        if (SHAPE_OF[s] !== BOX) continue;
        const lf = light[v]!;
        const base = tint[s]! << TINT_SHIFT | (lf >> 4) << SKY_SHIFT | (lf & 15) << BLOCK_SHIFT;
        AT[0] = EIGHTHS * x;
        AT[1] = EIGHTHS * y;
        AT[2] = EIGHTHS * z;
        for (let i = FROM[s]!, end = TO[s]!; i < end; i += PIECE_BYTES) {
          const f = PIECES[i]!;
          const an = AX_N[f]!;
          if (PIECES[i + EDGE_AT] === 1) {
            const q = v + SIGNS[f]! * STRIDES[an];
            if (SHAPE_OF[blocks[q]!] === CUBE) continue;
            if (f >= UP && blocks[q] === s && TYPE_OF[s] === LADDER_TYPE) continue;
            const ft = typeOf(fluid[q]!);
            if ((ft === WATER || ft === LAVA) && (listed === null || listed[q] === 0)) continue;
          }
          const au = AX_U[f]!;
          const av = AX_V[f]!;
          const lo = i + 1; // x0, y0, z0
          const hi = i + 4; // x1, y1, z1
          const n = AT[an]! + PIECES[lo + an]!;
          const u0 = AT[au]! + PIECES[lo + au]!;
          const u1 = AT[au]! + PIECES[hi + au]!;
          const v0 = AT[av]! + PIECES[lo + av]!;
          const v1 = AT[av]! + PIECES[hi + av]!;
          // v0 = (u0, v0), v1 = (u1, v0), v2 = (u1, v1), v3 = (u0, v1): counter-clockwise seen from outside.
          CORNERS[an] = n;
          CORNERS[3 + an] = n;
          CORNERS[6 + an] = n;
          CORNERS[9 + an] = n;
          CORNERS[au] = u0;
          CORNERS[av] = v0;
          CORNERS[3 + au] = u1;
          CORNERS[3 + av] = v0;
          CORNERS[6 + au] = u1;
          CORNERS[6 + av] = v1;
          CORNERS[9 + au] = u0;
          CORNERS[9 + av] = v1;
          const layer = faceLayer[6 * s + f]!;
          const word = (base | layer | BITS_OF_LAYER[layer]! | PIECES[i + FLAGS_AT]! << FLAGS_SHIFT | f << FACE_SHIFT) >>> 0;
          WORDS[0] = word;
          WORDS[1] = word;
          WORDS[2] = word;
          WORDS[3] = word;
          b.quad(PASS_BOX, CORNERS, WORDS, false);
        }
      }
    }
  }
}
