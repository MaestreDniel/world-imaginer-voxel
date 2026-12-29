/** A painted tile as a picture on a 2D canvas (SP8a spec §4.4, §4.5): the climate's tint applied and the mask resolved. */
import type { TileName } from '../../core/tiles';
import { tintRatio, type ClimatePoint } from '../../textures/climateColors';
import { TILE_INFO } from '../../textures/layers';
import { byteOfLinear, LINEAR_OF_BYTE } from '../../textures/painters/core/palette';

/**
 * The pixels of `rgba` (tile `t`, any size) as the game shows them in a climate; null is the meadow, whose colours the
 * tiles hold. On an opaque tile alpha is the tint mask (128 none, 255 whole) and leaves as 255; on a cutout tile it is
 * the hole and stays, and the tint covers every pixel.
 */
export function tilePixels(t: TileName, rgba: Uint8Array, climate: ClimatePoint | null): Uint8ClampedArray {
  const { cutout, tint } = TILE_INFO[t];
  const out = new Uint8ClampedArray(rgba);
  const ratio = tint === 'none' || climate === null ? null : tintRatio(tint, climate.t, climate.h);
  for (let p = 0; p < rgba.length; p += 4) {
    const alpha = rgba[p + 3]!;
    if (ratio !== null) {
      const weight = cutout ? 1 : (alpha - 128) / 127;
      for (let c = 0; c < 3; c++) {
        out[p + c] = byteOfLinear(Math.min(1, LINEAR_OF_BYTE[rgba[p + c]!]! * (1 + (ratio[c]! - 1) * weight)));
      }
    }
    if (!cutout) out[p + 3] = 255;
  }
  return out;
}
