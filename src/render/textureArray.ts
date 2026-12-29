import { DataArrayTexture, NearestFilter, RGBAFormat, SRGBColorSpace, UnsignedByteType } from 'three';
import { TILE_NAMES } from '../core/tiles';
import { LAYER_COUNT, LAYER_TILE, LOG_END_COLOR, TILE_INFO } from '../textures/layers';

/**
 * The flat-colour texture array (SP4a spec §6.3, D14; SP8a spec §4.1): the layers of `textures/layers.ts`, 32 × 32 RGBA8
 * each, every texel its tile's target colour, stored sRGB; the painted array's stand-in.
 */

/** The log end's colour lives in the layer table since SP8a. */
export { LOG_END_COLOR };

/** Texels along a tile's side. */
const SIDE = 32;
/** A cutout tile's texel is drawn whole; an opaque tile's alpha is its tint mask, 255 tinted and 128 not (never cut). */
const ALPHA_FULL = 255;
const ALPHA_UNTINTED = 128;

/**
 * The flat-colour array: 32 × 32 × `LAYER_COUNT`, each layer its tile's `target`, alpha 255 on cutout tiles and on
 * `grass_top` (tinted whole), 128 on the rest; sRGB, nearest, no mipmaps.
 */
export function createFlatColorArray(): DataArrayTexture {
  const bytes = 4 * SIDE * SIDE;
  const data = new Uint8Array(bytes * LAYER_COUNT);
  for (let l = 0; l < LAYER_COUNT; l++) {
    const name = TILE_NAMES[LAYER_TILE[l]!]!;
    const { target, cutout } = TILE_INFO[name];
    const at = bytes * l;
    data.set([...target, cutout || name === 'grass_top' ? ALPHA_FULL : ALPHA_UNTINTED], at);
    // The rest of the layer from its first texel, the copied run doubling.
    for (let n = 4; n < bytes; n *= 2) data.copyWithin(at + n, at, at + Math.min(n, bytes - n));
  }
  const texture = new DataArrayTexture(data, SIDE, SIDE, LAYER_COUNT);
  texture.format = RGBAFormat;
  texture.type = UnsignedByteType;
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}
