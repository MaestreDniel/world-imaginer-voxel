/**
 * The padded greedy mesher of opaque and cutout cubes (SP4a spec §5.2-§5.5; master §4.4), over one section's 18³
 * padded view (`world/store/padded.ts`):
 * - **visibility:** a neighbour occludes a face when it is PASS opaque with the facing bit in `fullFaces`; an opaque
 *   face is drawn against a non-occluder, a cutout face against a non-occluder that is a different block, except for
 *   leaves (below). Opaque faces go to pass 0, cutout to pass 1;
 *   PASS none and translucent states are not meshed here (water is `mesh/fluid.ts`'s, and SP4a has no translucent
 *   state), nor are `SHAPE` box states (`mesh/boxes.ts`'s; SP5a spec §1.3) and cross states (plants; SP8a spec §4.6);
 * - **leaves** (SP8a spec §4.6; the pass is double-sided, so two faces on one plane would flicker): between two leaves
 *   one face is drawn, the one looking east, south or up; glass and ice draw none towards a leaf, which draws its own;
 *   towards water and lava, listed or not, a leaf keeps its whole face, so a shallow flow opens no hole above it (the
 *   cutout material's depth offset puts the leaf before the water on their one plane);
 * - **glass against water, lava and ice** (SP5a spec §1.3, D12): a glass face is not drawn against a voxel holding water
 *   or lava, whose own face is drawn there (both materials are double-sided, so two coplanar faces would flicker), nor
 *   against ice, while ice's face against glass is; in a reveal mesh (SP7b spec §4.2, D30) a glass face toward a fluid
 *   voxel the `listed` mask marks (fluid listed for a spring offset not yet done) is drawn as against air, so no hole
 *   shows in a pane beside a hidden flow (static meshes pass no mask and cull as before);
 * - **ice against water and lava** (SP8b1 spec §4.4): ice is drawn opaque, so it is solid towards fluids: it draws its face
 *   there, listed or not, and the fluid leaves out its own on that plane (`iceCovers`, which `mesh/fluid.ts` reads too).
 *   SP8d, which makes ice see-through, takes this back to glass's rule;
 * - **AO** per vertex from the two edge voxels s1, s2 and the corner c on the face's air side, "opaque" meaning PASS
 *   opaque with `fullFaces` 63: `ao2 = (s1 ∧ s2) ? 3 : s1 + s2 + c`, its factor `AO_FACTORS[ao2]`;
 * - **smooth light** per vertex and channel: `⌊(2·sum + n) / (2n)⌋` over the face voxel F and the non-opaque edge
 *   and corner voxels, the corner skipped when both edges are opaque (round half up, integers only);
 * - **merge:** per axis and slice, a 16 × 16 mask of two u32 keys, `(layer, tint, face, ao×4, pass)` and
 *   `(sky×4, block×4)`; faces merge only when both keys are equal, so a merged quad's interpolated values are exact;
 * - **diagonal** (plan, project 09's rule, `09-density-terrain/src/mesher.ts:330-332`): a quad splits along v1-v3 when
 *   `AO_FACTORS[ao2 v1] + AO_FACTORS[ao2 v3] > AO_FACTORS[ao2 v0] + AO_FACTORS[ao2 v2]`, else along v0-v2.
 *
 * With `ao` off every `ao2` is 0; with `smoothLight` off every vertex carries F's light. `layer` is the first layer of
 * the tile the face shows (`FACE_LAYER`), `flags` and `variants` follow from it (`LAYER_BITS`; both `mesh/tiles.ts`,
 * SP8a spec §4.2), `tint` is `TINT[state]` and the mesh pass is the state's. Key A holds the layer and the pass, not the
 * state, so two states that show one tile merge. The face tables, the corner light, the merge loop and the corner
 * positions are `mesh/faces.ts`'s, shared with `mesh/fluid.ts`.
 */
import { FULL_FACES, GLASS, ICE, PASS, SHAPE, TINT } from '../world/blocks/index';
import { FLUID_LAVA, FLUID_WATER, fluidType } from '../world/blocks/fluid';
import { ALL_FACES, PASS_CUTOUT, PASS_OPAQUE, SHAPE_BOX, SHAPE_CROSS } from '../world/blocks/kinds';
import { LEAVES } from '../world/blocks/tags';
import type { PaddedSection } from '../world/store/padded';
import type { MeshBuilder, MeshPass } from './builder';
import { AXIS_N, AXIS_U, AXIS_V, OPPOSITE, ORIGIN, SIGN, STRIDE, cornerLight, mergeSlice, quadCorners, type QuadSink } from './faces';
import { PACK_LAYOUT } from './packing';
import { FACE_LAYER, LAYER_BITS } from './tiles';

export { LAVA_LAYER } from './tiles';

// Imported values are read through top-level aliases: vitest's bench mode turns every read of an import binding into
// a tracked getter, which the per-face loops below would pay thousands of times per section (SP4a Task P1).
const PASS_OF = PASS;
const FULL_FACES_OF = FULL_FACES;
const TINT_OF = TINT;
const LEAVES_OF = LEAVES;
const SHAPE_OF = SHAPE;
const BOX = SHAPE_BOX;
const CROSS = SHAPE_CROSS;
const GLASS_STATE = GLASS;
const ICE_STATE = ICE;
const WATER = FLUID_WATER;
const LAVA = FLUID_LAVA;
const typeOf = fluidType;
const ALL = ALL_FACES;
const OPAQUE = PASS_OPAQUE;
const CUTOUT = PASS_CUTOUT;
const AX_N = AXIS_N;
const AX_U = AXIS_U;
const AX_V = AXIS_V;
const OPP = OPPOSITE;
const ORIGIN_AT = ORIGIN;
const SIGNS = SIGN;
const STRIDES = STRIDE;
const CORNER_LIGHT = cornerLight;
const MERGE_SLICE = mergeSlice;
const QUAD_CORNERS = quadCorners;
const LAYOUT = PACK_LAYOUT;
const FACE_LAYER_OF = FACE_LAYER;
const BITS_OF_LAYER = LAYER_BITS;

/** The per-state tables the mesher reads (the registry's `PASS`, `FULL_FACES`, `TINT` and `LEAVES`, or injected ones). */
export interface MeshTables {
  readonly pass: Uint8Array;
  readonly fullFaces: Uint8Array;
  readonly tint: Uint8Array;
  /** Per state, non-zero for a leaves state, whose faces follow the rules of leaves (SP8a spec §4.6). Absent: no leaves. */
  readonly leaves?: Uint8Array;
  /** Per state and face (`6 · state + face`), the layer it shows. Absent: `FACE_LAYER`; tests give invented states theirs. */
  readonly faceLayer?: Uint16Array;
}

/** The registry's own tables (never written). */
export const DEFAULT_MESH_TABLES: MeshTables = { pass: PASS_OF, fullFaces: FULL_FACES_OF, tint: TINT_OF, leaves: LEAVES_OF };

export interface MeshOptions {
  readonly ao: boolean;
  readonly smoothLight: boolean;
  /**
   * Test-only: the merge-key parts `meshFluid` drops (`fluid.ts`' `FLUID_KEY_*`; R5's split, SP7a spec §6.5, D27).
   * Absent (the page's options): none.
   */
  readonly fluidKeyMask?: number;
}

/**
 * Whether a block of state `s` draws the one face between it and a fluid held by a voxel of state `holder`, the fluid
 * none (SP8b1 spec §4.4): ice, until SP8d makes it see-through. Not where a leaf holds the fluid: ice draws no face
 * towards a leaf, so the fluid keeps its own behind the leaf's. The one rule for both `meshSolid` and `meshFluid`.
 */
export function iceCovers(s: number, holder: number, leaves: Uint8Array | undefined): boolean {
  return s === ICE_STATE && (leaves === undefined || leaves[holder] === 0);
}

/** The brightness factor of each `ao2` (09's table, SP4a spec §5.3); the shaders apply it. */
export const AO_FACTORS: readonly number[] = Object.freeze([1, 0.8, 0.6, 0.45]);
/** `AO_FACTORS` in hundredths, so the diagonal rule compares exact integers (a tie such as 1 + 0.6 = 0.8 + 0.8 stays a tie). */
const AO_WEIGHT: readonly number[] = [100, 80, 60, 45];

/**
 * True when a quad whose corners have these `ao2` splits along v1-v3 (the builder's `flip`), false for v0-v2:
 * `AO_FACTORS[a1] + AO_FACTORS[a3] > AO_FACTORS[a0] + AO_FACTORS[a2]` (plan; project 09's rule).
 */
export function flipDiagonal(a0: number, a1: number, a2: number, a3: number): boolean {
  return AO_WEIGHT[a1]! + AO_WEIGHT[a3]! > AO_WEIGHT[a0]! + AO_WEIGHT[a2]!;
}

const SOLID = LAYOUT.solid;
const FACE_SHIFT = SOLID.face.offset;
const AO_SHIFT = SOLID.ao.offset;
const SKY_SHIFT = SOLID.sky.offset;
const BLOCK_SHIFT = SOLID.block.offset;
const TINT_SHIFT = SOLID.tint.offset;
const FULL = ALL;

/** Key A's bits: layer 0-9, tint 10-12, face 17-19, ao2 of v0 … v3 20-27, bit 28 "cutout", and bit 31 "a face here". */
const KA_TINT = 10;
const KA_FACE = 17;
const KA_AO = 20;
const KA_CUTOUT = 1 << 28;
const KA_PRESENT = 0x80000000;
const LAYER_MASK = 0x3FF;

/**
 * The key masks of one slice (index v·16 + u), reused by every call (the mesher runs one section at a time). Opaque and
 * cutout faces have two keys, so the third mask `mergeSlice` compares stays all zero.
 */
const MASK_A = new Uint32Array(256);
const MASK_B = new Uint32Array(256);
const NO_KEY = new Uint32Array(256);
const VERTS = new Uint16Array(4);
const CORNERS = new Uint8Array(12);
const WORDS = new Uint32Array(4);

/**
 * Meshes the opaque and cutout cube faces of the padded section `p` into `b` (passes 0 and 1), adding to what `b` holds
 * (SP4a spec §5.2-§5.5; SP5a spec §1.3: box states are `meshBoxes`'; SP8a spec §4.6: crossed plants are skipped).
 * `listed` (SP7b spec §4.2, D30; the mesh job's `MeshScratch.revealListed`, 18³ by `padIndex`, or null): where it is 1, a
 * cutout face toward that voxel skips its fluid clause; the same-block rule and the glass/ice rule are unchanged, and a
 * leaf and ice have no fluid clause.
 */
export function meshSolid(p: PaddedSection, o: MeshOptions, b: MeshBuilder, t: MeshTables = DEFAULT_MESH_TABLES, listed: Uint8Array | null = null): void {
  const { blocks, light, fluid } = p;
  const pass = t.pass;
  const full = t.fullFaces;
  const tint = t.tint;
  const leaves = t.leaves;
  const faceLayer = t.faceLayer ?? FACE_LAYER_OF;
  /** 1 when the state is opaque for AO, smooth light and connectivity (PASS opaque, `fullFaces` 63), else 0. */
  const solid = (s: number): number => (pass[s] === OPAQUE && full[s] === FULL ? 1 : 0);
  const sink: QuadSink = (f, d, i, j, w, h, ka, kb) => emit(f, d, i, j, w, h, ka, kb, b);
  for (let f = 0; f < 6; f++) {
    const sa = STRIDES[AX_N[f]!];
    const su = STRIDES[AX_U[f]!];
    const sv = STRIDES[AX_V[f]!];
    const normal = SIGNS[f]! * sa;
    const oppBit = 1 << OPP[f]!;
    const faceBits = f << KA_FACE;
    for (let d = 0; d < 16; d++) {
      let any = false;
      for (let j = 0; j < 16; j++) {
        for (let i = 0; i < 16; i++) {
          const m = j * 16 + i;
          MASK_A[m] = 0;
          const v = ORIGIN_AT + d * sa + i * su + j * sv;
          const s = blocks[v]!;
          const ps = pass[s];
          if ((ps !== OPAQUE && ps !== CUTOUT) || SHAPE_OF[s] === BOX || SHAPE_OF[s] === CROSS) continue;
          const q = v + normal;
          const ns = blocks[q]!;
          if (pass[ns] === OPAQUE && (full[ns]! & oppBit) !== 0) continue;
          if (ps === CUTOUT) {
            const leaf = leaves !== undefined && leaves[s] !== 0;
            if (leaves !== undefined && leaves[ns] !== 0) {
              if (!leaf || !(f === 1 || f === 2 || f === 4)) continue; // the pair's one face: east, south, up
            } else if (!leaf) {
              if (ns === s) continue;
              if (s === GLASS_STATE && ns === ICE_STATE) continue;
              // A fluid voxel listed for a not-done offset counts as air (D30).
              const ft = typeOf(fluid[q]!);
              if ((ft === WATER || ft === LAVA) && !iceCovers(s, ns, leaves) && (listed === null || listed[q] === 0)) continue;
            }
          }
          MASK_B[m] = CORNER_LIGHT(light, blocks, solid, o, q, su, sv, VERTS);
          MASK_A[m] = (KA_PRESENT | faceLayer[6 * s + f]! | tint[s]! << KA_TINT | faceBits | (VERTS[0]! & 3) << KA_AO
            | (VERTS[1]! & 3) << (KA_AO + 2) | (VERTS[2]! & 3) << (KA_AO + 4) | (VERTS[3]! & 3) << (KA_AO + 6)
            | (ps === CUTOUT ? KA_CUTOUT : 0)) >>> 0;
          any = true;
        }
      }
      if (any) MERGE_SLICE(f, d, MASK_A, MASK_B, NO_KEY, sink);
    }
  }
}

/**
 * Writes one merged quad: corners in 1/8 units, the four data words from the keys (the layer with its `LAYER_BITS`), and
 * its diagonal, into the pass key A names.
 */
function emit(f: number, d: number, i: number, j: number, w: number, h: number, ka: number, kb: number, b: MeshBuilder): void {
  QUAD_CORNERS(f, d, i, j, w, h, CORNERS);
  const layer = ka & LAYER_MASK;
  const base = (layer | BITS_OF_LAYER[layer]! | f << FACE_SHIFT | (ka >>> KA_TINT & 7) << TINT_SHIFT) >>> 0;
  const a0 = ka >>> KA_AO & 3;
  const a1 = ka >>> (KA_AO + 2) & 3;
  const a2 = ka >>> (KA_AO + 4) & 3;
  const a3 = ka >>> (KA_AO + 6) & 3;
  WORDS[0] = (base | a0 << AO_SHIFT | (kb & 15) << SKY_SHIFT | (kb >>> 16 & 15) << BLOCK_SHIFT) >>> 0;
  WORDS[1] = (base | a1 << AO_SHIFT | (kb >>> 4 & 15) << SKY_SHIFT | (kb >>> 20 & 15) << BLOCK_SHIFT) >>> 0;
  WORDS[2] = (base | a2 << AO_SHIFT | (kb >>> 8 & 15) << SKY_SHIFT | (kb >>> 24 & 15) << BLOCK_SHIFT) >>> 0;
  WORDS[3] = (base | a3 << AO_SHIFT | (kb >>> 12 & 15) << SKY_SHIFT | (kb >>> 28 & 15) << BLOCK_SHIFT) >>> 0;
  const mp: MeshPass = (ka & KA_CUTOUT) !== 0 ? 1 : 0;
  b.quad(mp, CORNERS, WORDS, flipDiagonal(a0, a1, a2, a3));
}
