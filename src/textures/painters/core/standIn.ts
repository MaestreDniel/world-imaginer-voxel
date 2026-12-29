/** What a painter is, and the flat tile that stands where none is painted yet (SP8a spec §4.4). */
import type { TileName } from '../../../core/tiles';
import { TILE_INFO } from '../../layers';

const INFO = TILE_INFO;

/** All variants of one tile: each 32 × 32 × 4 bytes, sRGB, row 0 at the top. */
export type Painter = (tile: TileName) => readonly Uint8Array[];

/**
 * Every variant the flat target. Alpha is 255 on a cutout tile, where it is the hole, and on `grass_top`, tinted all
 * over; elsewhere 128, untinted.
 */
export const standIn: Painter = (tile) => {
  const { variants, cutout, target } = INFO[tile];
  const rgba = new Uint8Array(4 * 32 * 32);
  const alpha = cutout || tile === 'grass_top' ? 255 : 128;
  for (let i = 0; i < rgba.length; i += 4) {
    rgba.set(target, i);
    rgba[i + 3] = alpha;
  }
  return Array.from({ length: variants }, () => rgba.slice());
};
