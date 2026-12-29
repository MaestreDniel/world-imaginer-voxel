/** What a painter is, and the flat tile that stands where none is painted yet (SP8a spec §4.4). */
import type { TileName } from '../../../core/tiles';
import { TILE_INFO } from '../../layers';

const INFO = TILE_INFO;

/** All variants of one tile: each 32 × 32 × 4 bytes, sRGB, row 0 at the top. */
export type Painter = (tile: TileName) => readonly Uint8Array[];

/** A torch's sheets are 8 px wide (`mesh/boxes.ts`), its stick 4: columns 14-17, and 0-3 or 28-31 against a wall. */
const inStick = (k: number): boolean => k < 4 || (k >= 14 && k < 18) || k >= 28;

/**
 * Every variant the flat target. Alpha is 255 on a cutout tile, where it is the hole, and on `grass_top`, tinted all
 * over; elsewhere 128, untinted. A torch is clear beside its stick.
 */
export const standIn: Painter = (tile) => {
  const { variants, cutout, target } = INFO[tile];
  const rgba = new Uint8Array(4 * 32 * 32);
  const alpha = cutout || tile === 'grass_top' ? 255 : 128;
  for (let i = 0; i < rgba.length; i += 4) {
    rgba.set(target, i);
    const x = (i >> 2) & 31, y = i >> 7;
    const clear = tile === 'torch_top' ? !inStick(x) || !inStick(y) : (tile === 'torch' || tile === 'wall_torch') && !inStick(x);
    rgba[i + 3] = clear ? 0 : alpha;
  }
  return Array.from({ length: variants }, () => rgba.slice());
};
