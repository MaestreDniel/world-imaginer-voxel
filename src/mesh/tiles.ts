/**
 * The mesher's view of the layer table (SP8a spec §4.1, §4.2): the layer each face of a state shows, and the bits of
 * the solid word that follow from a layer. The mesher writes a tile's first layer; the shader picks the variant and the
 * turn of each block, so neither ever splits a quad.
 */
import { TILE_ID, TILE_NAMES } from '../core/tiles';
import { FIRST_LAYER, mayTurn, TILE_INFO } from '../textures/layers';
import { FACE_TEX } from '../world/blocks/index';
import { PACK_LAYOUT } from './packing';

const NAMES = TILE_NAMES;
const IDS = TILE_ID;
const FIRST = FIRST_LAYER;
const INFO = TILE_INFO;
const MAY_TURN = mayTurn;
const TEX = FACE_TEX;
const LAYOUT = PACK_LAYOUT;
const SOLID = LAYOUT.solid;

/** The `randomRotate` bit of `flags`: the shader may turn the tile, a quarter turn by block. */
export const FLAG_RANDOM_ROTATE = 4;

/**
 * Bits of `flags` that `mesh/boxes.ts` writes and the cutout material reads (SP8a spec §4.6). On an upright face (0-3):
 * its shade does not darken it (a flame), and the plane stands half an eighth of a block further along +x or +z.
 */
export const FLAG_GLOW = 1;
export const FLAG_HALF = 8;
/** On an underside (5), whose place `FLAG_HALF` moves along +z: this moves it half an eighth along +x. */
export const FLAG_HALF_X = 1;

/** Per state and face (`6 · state + face`), the first layer of the tile the face shows; `MAX_STATES` × 6 entries. */
export const FACE_LAYER: Uint16Array = Uint16Array.from(TEX, (tile) => FIRST[tile]!);

/** By a tile's first layer, its bits of the solid word: `flags` (may be turned) and `variants` (variants − 1); else 0. */
export const LAYER_BITS: Uint32Array = new Uint32Array(1 << SOLID.layer.bits);
for (const t of NAMES) {
  LAYER_BITS[FIRST[IDS[t]]!] = (MAY_TURN(t) ? FLAG_RANDOM_ROTATE : 0) << SOLID.flags.offset | (INFO[t].variants - 1) << SOLID.variants.offset;
}

/** Lava's layer: no state shows it, `mesh/fluid.ts` writes it. Its `LAYER_BITS` has flags 0, free for the corner drop. */
export const LAVA_LAYER: number = FIRST[IDS.lava]!;
