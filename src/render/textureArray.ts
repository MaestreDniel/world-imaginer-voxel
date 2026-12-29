import type { CompressedArrayTexture } from 'three';
import { LOG_END_COLOR } from '../textures/layers';
import { flatTiles } from '../textures/paint';
import { createTileArray } from './tileArray';

/**
 * The flat-colour texture array (SP4a spec §6.3, D14; SP8a spec §4.1): the layers of `textures/layers.ts`, every texel
 * its tile's target colour; the painted array's stand-in.
 */

/** The log end's colour lives in the layer table since SP8a. */
export { LOG_END_COLOR };

/** The tile array (`tileArray.ts`) over the flat tiles: alpha 255 on cutout tiles and on `grass_top`, 128 on the rest. */
export function createFlatColorArray(): CompressedArrayTexture {
  return createTileArray(flatTiles()).texture;
}
