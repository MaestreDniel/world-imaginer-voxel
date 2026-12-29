/**
 * The crossed plants' mesher (SP8a spec §4.6): every `SHAPE` cross state (short grass, fern, dandelion, poppy) of one
 * section's 18³ padded view gets two upright sheets in the cutout pass (1), whose material draws both sides, each from
 * one corner of the voxel to the opposite one, an eighth of a block inside its sides: face 6 from (1, z 1) to (7, z 7)
 * eighths, face 7 from (1, z 7) to (7, z 1), y 0 to 8. Nothing culls them and they cull nothing. Every vertex carries
 * AO 1 (`ao2` 0), the plant's own voxel's light, whatever the options, and the first layer and variants of its tile
 * (`mesh/tiles.ts`). The shift of up to a quarter of a block is the vertex shader's (`terrain.glsl.ts`), so the positions
 * here are the voxel's own.
 */
import { SHAPE } from '../world/blocks/index';
import { SHAPE_CROSS } from '../world/blocks/kinds';
import type { PaddedSection } from '../world/store/padded';
import type { MeshBuilder } from './builder';
import { ORIGIN, STRIDE } from './faces';
import { DEFAULT_MESH_TABLES, type MeshOptions, type MeshTables } from './greedy';
import { PACK_LAYOUT } from './packing';
import { FACE_LAYER, LAYER_BITS } from './tiles';

// Imported values are read through top-level aliases (vitest's bench mode turns import reads into getters; SP4a Task P1).
const SHAPE_OF = SHAPE;
const CROSS = SHAPE_CROSS;
const FACE_LAYER_OF = FACE_LAYER;
const BITS_OF_LAYER = LAYER_BITS;
const ORIGIN_AT = ORIGIN;
const STRIDES = STRIDE;
const TABLES = DEFAULT_MESH_TABLES;
const LAYOUT = PACK_LAYOUT;

const SOLID = LAYOUT.solid;
const FACE_SHIFT = SOLID.face.offset;
const SKY_SHIFT = SOLID.sky.offset;
const BLOCK_SHIFT = SOLID.block.offset;
const TINT_SHIFT = SOLID.tint.offset;

/** The cutout pass (`MESH_PASS_CUTOUT`). */
const PASS_CROSS = 1;
/** The face codes of the two sheets, after the six faces of a cube. */
const FIRST_SHEET = 6;
const SHEETS = 2;
/** Eighths per block, and how far a sheet's upright edges stand from the voxel's sides. */
const EIGHTHS = 8;
const INSET = 1;

/** Scratch reused by every call (the mesher runs one section at a time). */
const CORNERS = new Uint8Array(12);
const WORDS = new Uint32Array(4);

/**
 * Meshes the crossed plants of the padded section `p` into `b`'s cutout pass (pass 1), adding to what `b` holds. `o`
 * keeps the meshers' common signature; `t` supplies `tint` and `faceLayer`, of which a plant shows face 0's.
 */
export function meshCross(p: PaddedSection, o: MeshOptions, b: MeshBuilder, t: MeshTables = TABLES): void {
  void o; // A sheet takes AO 1 and the voxel's own light under any options.
  const { blocks, light } = p;
  const tint = t.tint;
  const faceLayer = t.faceLayer ?? FACE_LAYER_OF;
  const sy = STRIDES[1];
  const sz = STRIDES[2];
  for (let y = 0; y < 16; y++) {
    for (let z = 0; z < 16; z++) {
      for (let x = 0; x < 16; x++) {
        const v = ORIGIN_AT + y * sy + z * sz + x;
        const s = blocks[v]!;
        if (SHAPE_OF[s] !== CROSS) continue;
        const lf = light[v]!;
        const layer = faceLayer[6 * s]!;
        const base = tint[s]! << TINT_SHIFT | (lf >> 4) << SKY_SHIFT | (lf & 15) << BLOCK_SHIFT | layer | BITS_OF_LAYER[layer]!;
        const x0 = EIGHTHS * x + INSET;
        const x1 = EIGHTHS * (x + 1) - INSET;
        const y0 = EIGHTHS * y;
        const y1 = EIGHTHS * (y + 1);
        const near = EIGHTHS * z + INSET;
        const far = EIGHTHS * (z + 1) - INSET;
        for (let k = 0; k < SHEETS; k++) {
          const z0 = k === 0 ? near : far;
          const z1 = k === 0 ? far : near;
          CORNERS[0] = x0;
          CORNERS[1] = y0;
          CORNERS[2] = z0;
          CORNERS[3] = x1;
          CORNERS[4] = y0;
          CORNERS[5] = z1;
          CORNERS[6] = x1;
          CORNERS[7] = y1;
          CORNERS[8] = z1;
          CORNERS[9] = x0;
          CORNERS[10] = y1;
          CORNERS[11] = z0;
          const word = (base | (FIRST_SHEET + k) << FACE_SHIFT) >>> 0;
          WORDS[0] = word;
          WORDS[1] = word;
          WORDS[2] = word;
          WORDS[3] = word;
          b.quad(PASS_CROSS, CORNERS, WORDS, false);
        }
      }
    }
  }
}
